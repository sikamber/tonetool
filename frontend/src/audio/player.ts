import { audioUrl } from "../api/client";
import type { Piece } from "../api/types";
import { PlaybackCursor } from "../music/cursor";
import { Timeline, TimelineBuilder, type ScheduledNote } from "../music/timeline";
import { Metronome } from "./metronome";
import { limitedRecordingVolume, masterGain } from "./mixes";
import { Recording, type RecordingStatus } from "./recording";
import { defaultVoices, VoiceChannel, type VoiceSettings } from "./voiceChannel";

export type PlayerStatus = "stopped" | "playing" | "paused";

/** The piece's recording, if it has one: whether it is ready to play (and to be stretched), and its own level. */
export interface RecordingState {
  status: RecordingStatus;
  /** Whether it can play at another speed than its own (the notated tempo, unless the recording says it differs). */
  stretcher: RecordingStatus;
  volume: number; // 0..1
  muted: boolean;
}

/** Everything the UI renders from. A new object is created on every change. */
export interface PlayerState {
  status: PlayerStatus;
  tempoScale: number;
  /** Whether a click sounds on every beat. */
  metronome: boolean;
  voices: readonly VoiceSettings[];
  /** The person's own total volume, 0 to 1, on top of the balance between the voices. */
  masterVolume: number;
  /** The recording that plays with the piece, which follows its tempo; null if it has none. */
  recording: RecordingState | null;
}

const TICK_MS = 25;
const LOOKAHEAD_SEC = 0.15;
/** Hidden tabs throttle timers (to ~1 s), so schedule much further ahead while hidden. */
const HIDDEN_LOOKAHEAD_SEC = 2;
/** Gap between pressing play and the first sound, so nothing is scheduled in the past. */
const START_LEAD_SEC = 0.05;
/** Time constant for changes of the master gain, so a mix change does not click. */
const MASTER_SMOOTHING = 0.02;

/**
 * Plays a piece with Web Audio: one `VoiceChannel` per track, a look-ahead scheduler, and
 * transport (play / pause / stop / seek / start from section).
 *
 * UI code subscribes with `useSyncExternalStore(player.subscribe, player.getState)`. The playback
 * position changes continuously, so it is read on demand via `position` instead of being state.
 */
export class Player {
  private readonly ctx = new AudioContext();
  private readonly master: GainNode;
  private readonly channels = new Map<string, VoiceChannel>();
  private readonly metronome: Metronome;
  private recording: Recording | null = null;
  private recordingFile: string | null = null; // the file `recording` was made from
  private timeline: Timeline;
  private state: PlayerState;
  private readonly listeners = new Set<() => void>();

  private cursor: PlaybackCursor | null = null;
  private nextBeat = 0; // index in the timeline's beats of the first one not yet considered
  private timer: ReturnType<typeof setInterval> | null = null;
  private resumeAt = 0; // timeline position (seconds) when stopped or paused
  private startedAtPosition = 0; // timeline position at the moment of the last start
  private startedAtContext = 0; // AudioContext time of that moment

  /** `pieceId` is where the piece's recording is fetched from. */
  constructor(
    private piece: Piece,
    readonly pieceId: string,
  ) {
    this.timeline = new TimelineBuilder(piece).build();
    // Headroom: voices add up, so scale the sum by 1/sqrt(n). No compressor: its behaviour
    // differs between browsers.
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.metronome = new Metronome(this.ctx, this.ctx.destination); // not through the master: its level should not depend on the voice count

    const voices = defaultVoices(piece);
    for (const voice of voices) this.channels.set(voice.trackId, new VoiceChannel(this.ctx, voice, this.master));
    this.state = { status: "stopped", tempoScale: 1, metronome: false, voices, masterVolume: 1, recording: null };
    this.updateMaster(voices, 1, true);
    this.followRecording(piece);
  }

  // --- state for the UI -------------------------------------------------------------------

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = (): PlayerState => this.state;

  get duration(): number {
    return this.timeline.duration;
  }

  getTimeline(): Timeline {
    return this.timeline;
  }

  /** Current position in seconds, compensated for output latency so it matches what is heard. */
  get position(): number {
    if (this.state.status !== "playing") return this.resumeAt;
    const elapsed = this.ctx.currentTime - this.startedAtContext - this.outputLatency();
    return clamp(this.startedAtPosition + elapsed, this.startedAtPosition, this.duration);
  }

  // --- transport --------------------------------------------------------------------------

  async play(): Promise<void> {
    if (this.state.status === "playing") return;
    await this.ctx.resume(); // must follow a user gesture (autoplay policy)
    this.begin(this.resumeAt >= this.duration ? 0 : this.resumeAt);
  }

  pause(): void {
    if (this.state.status !== "playing") return;
    this.resumeAt = this.position;
    this.halt("paused");
  }

  stop(): void {
    this.resumeAt = 0;
    this.halt("stopped");
  }

  /** Jump to a position; keeps playing if it was playing. */
  seek(seconds: number): void {
    const target = clamp(seconds, 0, this.duration);
    if (this.state.status === "playing") this.begin(target);
    else this.resumeAt = target;
    this.emit({});
  }

  /** Start (or jump to) the start of a section and play. */
  async playFromSection(sectionId: string): Promise<void> {
    const start = this.timeline.sectionStart(sectionId);
    await this.ctx.resume();
    this.begin(start);
  }

  // --- mixing -----------------------------------------------------------------------------

  setVoice(trackId: string, change: Partial<Omit<VoiceSettings, "trackId">>): void {
    const voices = this.state.voices.map((v) => (v.trackId === trackId ? { ...v, ...change } : v));
    const updated = voices.find((v) => v.trackId === trackId);
    if (!updated) throw new Error(`no track ${JSON.stringify(trackId)}`);
    this.channels.get(trackId)!.apply(updated);
    this.updateMaster(voices, this.state.masterVolume);
    if (this.state.recording) this.applyRecordingLevel(this.state.recording, this.state.masterVolume, voices);
    this.emit({ voices });
  }

  /** Change the volume, pan or mute of several voices at once (a mix), with one update for the UI. */
  setVoices(changes: readonly ({ trackId: string } & Partial<Omit<VoiceSettings, "trackId">>)[]): void {
    const byTrack = new Map(changes.map((c) => [c.trackId, c] as const));
    for (const id of byTrack.keys()) if (!this.channels.has(id)) throw new Error(`no track ${JSON.stringify(id)}`);
    const voices = this.state.voices.map((v) => ({ ...v, ...byTrack.get(v.trackId) }));
    for (const voice of voices) if (byTrack.has(voice.trackId)) this.channels.get(voice.trackId)!.apply(voice);
    this.updateMaster(voices, this.state.masterVolume);
    if (this.state.recording) this.applyRecordingLevel(this.state.recording, this.state.masterVolume, voices);
    this.emit({ voices });
  }

  /** The person's total volume, 0 to 1 (the balance between the voices is not touched). */
  setMasterVolume(volume: number): void {
    const masterVolume = clamp(volume, 0, 1);
    this.updateMaster(this.state.voices, masterVolume);
    if (this.state.recording) this.applyRecordingLevel(this.state.recording, masterVolume);
    this.emit({ masterVolume });
  }

  /** Set the master gain for these voices and total volume: loudness stays level whatever the mix (see `masterGain`). */
  private updateMaster(voices: readonly VoiceSettings[], masterVolume: number, immediate = false): void {
    const gain = masterGain(voices, masterVolume);
    const now = this.ctx.currentTime;
    if (immediate) this.master.gain.setValueAtTime(gain, now);
    else this.master.gain.setTargetAtTime(gain, now, MASTER_SMOOTHING);
  }

  /** Change the level of the recording (volume 0 to 1, or muted). */
  setRecording(change: Partial<Pick<RecordingState, "volume" | "muted">>): void {
    const current = this.state.recording;
    if (!current) return;
    const recording = { ...current, ...change, volume: clamp(change.volume ?? current.volume, 0, 1) };
    this.applyRecordingLevel(recording);
    this.emit({ recording });
  }

  setMetronome(on: boolean): void {
    this.emit({ metronome: on }); // applies to the beats not yet scheduled
  }

  /** Change the tempo (1 = as notated). The musical position is kept. */
  setTempoScale(scale: number): void {
    const wasPlaying = this.state.status === "playing";
    const position = this.position;
    const ratio = this.state.tempoScale / scale; // timeline times are proportional to 1/scale
    this.timeline = new TimelineBuilder(this.piece, scale).build();
    this.resumeAt = position * ratio; // (a begin() below starts the recording again at its new speed)
    this.state = { ...this.state, tempoScale: scale };
    if (wasPlaying) this.begin(this.resumeAt);
    this.emit({});
  }

  /**
   * Follow a changed piece (the sections were edited, or a new score replaced the notes): rebuild
   * the timeline and stop, since the old position no longer means anything. The mixer settings and
   * the audio context are kept. The tracks must be the same ones, which the server guarantees.
   * Changes to anything else (title, labels) need no rebuild and do not interrupt playback.
   */
  updatePiece(piece: Piece): void {
    const placementChanged =
      piece.audio?.offset_sec !== this.piece.audio?.offset_sec || piece.audio?.tempo_scale !== this.piece.audio?.tempo_scale;
    const sameMusic = piece.sections === this.piece.sections && piece.measures === this.piece.measures;
    const gainChanged = piece.audio?.gain !== this.piece.audio?.gain;
    this.piece = piece;
    this.followRecording(piece);
    if (gainChanged && this.state.recording) this.applyRecordingLevel(this.state.recording); // the level at 100 % moved: no need to restart
    if (sameMusic) {
      // moved against the music while it plays: carry on from the same place
      if (placementChanged && this.state.status === "playing") this.begin(this.position);
      return;
    }
    this.timeline = new TimelineBuilder(piece, this.state.tempoScale).build();
    this.stop();
  }

  dispose(): void {
    this.halt("stopped");
    this.listeners.clear();
    for (const channel of this.channels.values()) channel.disconnect();
    this.metronome.disconnect();
    this.recording?.dispose();
    void this.ctx.close();
  }

  // --- scheduling -------------------------------------------------------------------------

  private begin(position: number): void {
    this.silence();
    this.resumeAt = position;
    this.startedAtPosition = position;
    this.startedAtContext = this.ctx.currentTime + START_LEAD_SEC;
    this.cursor = new PlaybackCursor(this.timeline, position);
    this.nextBeat = this.timeline.beats.findIndex((b) => b.startSec >= position - 1e-6);
    if (this.nextBeat < 0) this.nextBeat = this.timeline.beats.length;
    for (const note of this.cursor.takeHeld()) this.schedule(note);
    this.startRecording();
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.emit({ status: "playing" });
    this.tick();
  }

  private tick(): void {
    if (!this.cursor) return;
    const lookahead = typeof document !== "undefined" && document.hidden ? HIDDEN_LOOKAHEAD_SEC : LOOKAHEAD_SEC;
    const horizon = this.startedAtPosition + (this.ctx.currentTime - this.startedAtContext) + lookahead;
    for (const note of this.cursor.takeUntil(horizon)) this.schedule(note);
    this.scheduleBeats(horizon);
    if (this.position >= this.duration) {
      this.stop();
    }
  }

  private schedule(note: ScheduledNote): void {
    this.channels.get(note.trackId)?.play({
      pitch: note.pitch,
      when: this.startedAtContext + (note.startSec - this.startedAtPosition),
      duration: note.durationSec,
      attack: note.attack,
    });
  }

  /** Hands the beats due before `horizon` to the metronome (or passes over them, if it is off). */
  private scheduleBeats(horizon: number): void {
    const beats = this.timeline.beats;
    while (this.nextBeat < beats.length && beats[this.nextBeat]!.startSec < horizon) {
      const beat = beats[this.nextBeat++]!;
      if (this.state.metronome) this.metronome.click(this.startedAtContext + (beat.startSec - this.startedAtPosition), beat.accent);
    }
  }

  /** Stop the scheduler and silence everything already handed to the audio graph. */
  private silence(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.cursor = null;
    for (const channel of this.channels.values()) channel.restart();
    this.metronome.stop();
    this.recording?.stop();
  }

  /**
   * How many seconds of the recording go by in a second of playback. The piece at tempo scale s takes 1/s of
   * the time the tempo marks say, and a recording that runs at `tempo_scale` f of the marks (see `PieceAudio`)
   * takes 1/f; so its speed is s / f.
   */
  private get recordingSpeed(): number {
    const speed = this.state.tempoScale / (this.piece.audio?.tempo_scale ?? 1);
    return Math.abs(speed - 1) < 1e-9 ? 1 : speed;
  }

  /** Start the recording to match the playback that started at `startedAtPosition` (see `begin`). */
  private startRecording(): void {
    this.recording?.start(this.startedAtContext, this.startedAtPosition, this.piece.audio?.offset_sec ?? 0, this.recordingSpeed);
  }

  /** Make the recording the piece's current one: load it if the piece has a new file, drop it if it has none. */
  private followRecording(piece: Piece): void {
    const file = piece.audio?.filename ?? null;
    if (file === this.recordingFile) return;
    this.recordingFile = file;
    this.recording?.dispose();
    this.recording = null;
    if (file === null) {
      this.emit({ recording: null });
      return;
    }
    const previous = this.state.recording;
    const recording = new Recording(this.ctx, this.ctx.destination, audioUrl(this.pieceId, file), () => {
      if (this.recording !== recording) return;
      this.emit({ recording: { ...this.state.recording!, status: recording.status, stretcher: recording.stretcher } });
      // loaded while playing: join in at the position playback has reached
      if (this.state.status === "playing" && !recording.started) this.joinRecording();
    });
    this.recording = recording;
    const state: RecordingState = { status: "loading", stretcher: "loading", volume: previous?.volume ?? 1, muted: previous?.muted ?? false };
    this.applyRecordingLevel(state);
    this.emit({ recording: state });
  }

  /** Start the recording at the current position, for when it was not ready as playback began. */
  private joinRecording(): void {
    const lead = START_LEAD_SEC;
    const position = this.startedAtPosition + (this.ctx.currentTime - this.startedAtContext) + lead;
    this.recording?.start(this.ctx.currentTime + lead, position, this.piece.audio?.offset_sec ?? 0, this.recordingSpeed);
  }

  /**
   * The recording's own level is its slider (held to the average of the voices, see `limitedRecordingVolume`)
   * times the `gain` it was saved with (its level at 100 %). It is not one of the voices (their gain is
   * balanced against each other), so the total volume reaches it here.
   */
  private applyRecordingLevel(state: RecordingState, masterVolume = this.state.masterVolume, voices = this.state.voices): void {
    const volume = limitedRecordingVolume(state.volume, voices);
    this.recording?.setLevel(state.muted ? 0 : volume * (this.piece.audio?.gain ?? 1) * masterVolume);
  }

  private halt(status: PlayerStatus): void {
    this.silence();
    this.emit({ status });
  }

  private outputLatency(): number {
    const ctx = this.ctx as AudioContext & { outputLatency?: number };
    return ctx.outputLatency ?? ctx.baseLatency ?? 0;
  }

  private emit(change: Partial<PlayerState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }
}

const clamp = (x: number, low: number, high: number): number => Math.min(high, Math.max(low, x));
