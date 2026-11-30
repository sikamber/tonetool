import type { Piece } from "../api/types";
import { DEFAULT_INSTRUMENT_ID, instrumentById, type InstrumentVoice, type NoteEvent } from "./instruments";

export interface VoiceSettings {
  trackId: string;
  volume: number; // 0..1
  pan: number; // -1 (left) .. 1 (right)
  muted: boolean;
  instrumentId: string;
}

/** Every track of a piece at the defaults: full volume, centred, unmuted, default instrument. */
export function defaultVoices(piece: Piece): VoiceSettings[] {
  return piece.tracks.map((t) => ({
    trackId: t.id,
    volume: 1,
    pan: 0,
    muted: false,
    instrumentId: DEFAULT_INSTRUMENT_ID,
  }));
}

/** Time constant for parameter changes, so sliders don't click. */
const SMOOTHING = 0.01;

/**
 * One voice's signal path: instrument -> volume -> pan -> destination.
 *
 * The instrument is created once and lives as long as the channel (or until another instrument is
 * chosen); `restart()` releases whatever is sounding or scheduled, so playback can stop or jump.
 */
export class VoiceChannel {
  private readonly volume: GainNode;
  private readonly panner: StereoPannerNode;
  private instrumentId: string;
  private voice: InstrumentVoice;

  constructor(
    private readonly ctx: BaseAudioContext,
    settings: VoiceSettings,
    destination: AudioNode,
  ) {
    this.volume = ctx.createGain();
    this.panner = ctx.createStereoPanner();
    this.volume.connect(this.panner).connect(destination);
    this.instrumentId = settings.instrumentId;
    this.voice = this.createVoice();
    this.apply(settings, true);
  }

  /** Resolves when the instrument's samples are loaded. An offline render must await this before scheduling. */
  ready(): Promise<void> {
    return this.voice.ready;
  }

  /**
   * Push new settings to the audio graph (takes effect at once, including for held notes). Changes
   * are smoothed to avoid clicks, except when `immediate`, used for the initial values. A different
   * instrument replaces the old one, which is released.
   */
  apply(settings: VoiceSettings, immediate = false): void {
    const now = this.ctx.currentTime;
    const volume = settings.muted ? 0 : settings.volume;
    if (immediate) {
      this.volume.gain.setValueAtTime(volume, now);
      this.panner.pan.setValueAtTime(settings.pan, now);
    } else {
      this.volume.gain.setTargetAtTime(volume, now, SMOOTHING);
      this.panner.pan.setTargetAtTime(settings.pan, now, SMOOTHING);
    }
    if (settings.instrumentId !== this.instrumentId) {
      this.voice.dispose();
      this.instrumentId = settings.instrumentId;
      this.voice = this.createVoice();
    }
  }

  play(note: NoteEvent): void {
    this.voice.play(note);
  }

  /** Release everything sounding or scheduled so far. */
  restart(): void {
    this.voice.stop();
  }

  disconnect(): void {
    this.voice.dispose();
    this.volume.disconnect();
    this.panner.disconnect();
  }

  private createVoice(): InstrumentVoice {
    const voice = instrumentById(this.instrumentId).create(this.ctx, this.volume);
    voice.ready.catch((error) => console.error(`instrument ${this.instrumentId} failed to load`, error));
    return voice;
  }
}
