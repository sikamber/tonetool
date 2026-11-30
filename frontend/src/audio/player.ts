import type { Piece } from "../api/types";
import { PlaybackCursor } from "../music/cursor";
import { Timeline, TimelineBuilder, type ScheduledNote } from "../music/timeline";
import { Metronome } from "./metronome";
import { masterGain } from "./mixes";
import { defaultVoices, VoiceChannel, type VoiceSettings } from "./voiceChannel";

export type PlayerStatus = "stopped" | "playing" | "paused";

/** Everything the UI renders from. A new object is created on every change. */
export interface PlayerState {
  status: PlayerStatus;
  tempoScale: number;
  /** Whether a click sounds on every beat. */
  metronome: boolean;
  voices: readonly VoiceSettings[];
  /** The person's own total volume, 0 to 1, on top of the balance between the voices. */
  masterVolume: number;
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
  private timeline: Timeline;
  private state: PlayerState;
  private readonly listeners = new Set<() => void>();

  private cursor: PlaybackCursor | null = null;
  private nextBeat = 0; // index in the timeline's beats of the first one not yet considered
  private timer: ReturnType<typeof setInterval> | null = null;
  private resumeAt = 0; // timeline position (seconds) when stopped or paused
  private startedAtPosition = 0; // timeline position at the moment of the last start
  private startedAtContext = 0; // AudioContext time of that moment

  constructor(private piece: Piece) {
    this.timeline = new TimelineBuilder(piece).build();
    // Headroom: voices add up, so scale the sum by 1/sqrt(n). No compressor: its behaviour
    // differs between browsers.
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.metronome = new Metronome(this.ctx, this.ctx.destination); // not through the master: its level should not depend on the voice count

    const voices = defaultVoices(piece);
    for (const voice of voices) this.channels.set(voice.trackId, new VoiceChannel(this.ctx, voice, this.master));
    this.state = { status: "stopped", tempoScale: 1, metronome: false, voices, masterVolume: 1 };
    this.updateMaster(voices, 1, true);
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
    this.emit({ voices });
  }

  /** Change the volume, pan or mute of several voices at once (a mix), with one update for the UI. */
  setVoices(changes: readonly ({ trackId: string } & Partial<Omit<VoiceSettings, "trackId">>)[]): void {
    const byTrack = new Map(changes.map((c) => [c.trackId, c] as const));
    for (const id of byTrack.keys()) if (!this.channels.has(id)) throw new Error(`no track ${JSON.stringify(id)}`);
    const voices = this.state.voices.map((v) => ({ ...v, ...byTrack.get(v.trackId) }));
    for (const voice of voices) if (byTrack.has(voice.trackId)) this.channels.get(voice.trackId)!.apply(voice);
    this.updateMaster(voices, this.state.masterVolume);
    this.emit({ voices });
  }

  /** The person's total volume, 0 to 1 (the balance between the voices is not touched). */
  setMasterVolume(volume: number): void {
    const masterVolume = clamp(volume, 0, 1);
    this.updateMaster(this.state.voices, masterVolume);
    this.emit({ masterVolume });
  }

  /** Set the master gain for these voices and total volume: loudness stays level whatever the mix (see `masterGain`). */
  private updateMaster(voices: readonly VoiceSettings[], masterVolume: number, immediate = false): void {
    const gain = masterGain(voices, masterVolume);
    const now = this.ctx.currentTime;
    if (immediate) this.master.gain.setValueAtTime(gain, now);
    else this.master.gain.setTargetAtTime(gain, now, MASTER_SMOOTHING);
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
    this.resumeAt = position * ratio;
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
    const sameMusic = piece.sections === this.piece.sections && piece.measures === this.piece.measures;
    this.piece = piece;
    if (sameMusic) return;
    this.timeline = new TimelineBuilder(piece, this.state.tempoScale).build();
    this.stop();
  }

  dispose(): void {
    this.halt("stopped");
    this.listeners.clear();
    for (const channel of this.channels.values()) channel.disconnect();
    this.metronome.disconnect();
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
