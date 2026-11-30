/** Instruments: sampled sounds that turn notes into audio. Swappable per voice, even mid-playback. */

export interface NoteEvent {
  pitch: number; // MIDI note number
  when: number; // AudioContext time the note starts
  duration: number; // seconds
  /** False: joins a note already held, so it is played as a softer re-strike. */
  attack: boolean;
}

/** One loaded instrument, playing into a fixed destination. Owned by a `VoiceChannel`. */
export interface InstrumentVoice {
  /** Resolves when the samples are loaded. Notes played earlier are held back until then. */
  readonly ready: Promise<void>;
  /** Schedules a note; works the same on a live and an offline context. */
  play(note: NoteEvent): void;
  /** Releases every note that is sounding or scheduled (they fade over the instrument's release time). */
  stop(): void;
  /** Stops everything and disconnects. The voice must not be used afterwards. */
  dispose(): void;
}

/** A kind of instrument: an id and label for the mixer, and how to build a voice of it. */
export interface Instrument {
  readonly id: string;
  readonly label: string;
  create(ctx: BaseAudioContext, destination: AudioNode): InstrumentVoice;
}
