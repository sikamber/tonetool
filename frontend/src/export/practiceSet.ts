import type { Piece } from "../api/types";
import { limitedRecordingVolume, Mixes, type MixKind, type RecordingMix } from "../audio/mixes";
import type { VoiceSettings } from "../audio/voiceChannel";

export type PracticeKind = "tutti" | "solo" | "prominent" | "stereo" | "missing";

/** File-name-safe version of `text`: letters (any script) and digits are kept, runs of the rest become `_`. */
export function slug(text: string): string {
  return text.replace(/[^\p{L}\p{N}_]+/gu, "_").replace(/^_+|_+$/g, "");
}

export interface PracticeFile {
  kind: PracticeKind;
  trackId: string | null; // the featured voice; null for the tutti file
  name: string; // file name without extension
  voices: VoiceSettings[]; // the complete mix for this file
  /**
   * The piece's recording in this file, if it has one and the file takes it (see `Mixes.recording`), as loud as
   * the mix says but no louder than the voices of the file are on average (see `recordingCap`), as in the mixer.
   */
  recording: RecordingMix | null;
}

/**
 * The practice files for one piece: a tutti, plus for every voice the voice alone, the voice
 * prominent, the voice panned left against the rest panned right, and everything but the voice. The
 * recording of the piece, if it has one, is in the prominent, stereo and missing files.
 *
 * `base` carries what is shared by every file (here: each voice's instrument); volume, pan and
 * mute in it are ignored, since each file defines its own.
 *
 * `othersVolume` is the *combined* level of all the other voices in the prominent files, relative to
 * the featured voice. Voices add up, so with n other voices each one is scaled by 1/sqrt(n). The
 * stereo files use the same rule so that the featured voice on the left is about as loud as
 * everyone else together on the right.
 */
export class PracticeSet {
  private readonly mixes: Mixes;

  constructor(
    private readonly piece: Piece,
    private readonly base: readonly VoiceSettings[],
    othersVolume = Mixes.OTHERS_VOLUME,
  ) {
    this.mixes = new Mixes(piece.tracks.map((t) => t.id), othersVolume);
  }

  /** Name prefix shared by everything exported from this piece. */
  get prefix(): string {
    return slug(this.piece.title) || "practice";
  }

  /** Tutti first, then each voice's solo, prominent, stereo and missing files. A single voice only gets the tutti. */
  files(): PracticeFile[] {
    const files: PracticeFile[] = [
      {
        kind: "tutti",
        trackId: null,
        name: `${this.prefix}_tutti`,
        voices: this.withInstruments(this.mixes.settings("even", "")),
        recording: null, // the tutti does not take it
      },
    ];
    if (this.piece.tracks.length < 2) return files;

    const slugs = this.voiceSlugs();
    const kinds = ["solo", "prominent", "stereo", "missing"] as const;
    for (const track of this.piece.tracks) {
      for (const kind of kinds) {
        const voices = this.withInstruments(this.mixes.settings(kind, track.id));
        files.push({
          kind,
          trackId: track.id,
          name: `${this.prefix}_${slugs.get(track.id)}_${kind}`,
          voices,
          recording: this.recordingIn(kind, voices),
        });
      }
    }
    return files;
  }

  /** The recording's share of a `kind` of file with these `voices`: what `Mixes.recording` says, held to the voices' average. */
  private recordingIn(kind: MixKind, voices: readonly VoiceSettings[]): RecordingMix | null {
    const mix = this.mixes.recording(kind);
    return mix && { ...mix, volume: limitedRecordingVolume(mix.volume, voices) };
  }

  /** A mix with the instruments of `base` added: what the files are rendered with. */
  private withInstruments(mix: readonly { trackId: string; volume: number; pan: number; muted: boolean }[]): VoiceSettings[] {
    const byTrack = new Map(mix.map((m) => [m.trackId, m] as const));
    return this.base.map((voice) => ({ ...voice, ...byTrack.get(voice.trackId)! }));
  }

  /** File-name part for each track id: its label, with the id added if labels collide. */
  private voiceSlugs(): Map<string, string> {
    const slugs = new Map(this.piece.tracks.map((t) => [t.id, slug(t.label) || t.id] as const));
    if (new Set(slugs.values()).size < slugs.size) {
      return new Map([...slugs].map(([id, s]) => [id, `${s}_${id}`] as const));
    }
    return slugs;
  }
}
