import type { VoiceSettings } from "./voiceChannel";

/** The ways of mixing a piece around one voice (the "featured" one) that the app offers. */
export type MixKind =
  /** The voice alone. */
  | "solo"
  /** The voice at full volume, the others quiet. */
  | "prominent"
  /** The voice on the left, the others on the right. */
  | "stereo"
  /** Everybody at full volume in the middle (the featured voice does not matter). */
  | "even"
  /** Everybody at full volume in the middle except the voice, which is muted: what is left when it is missing. */
  | "missing";

/** Every kind of mix, in the order `Mixes.matching` looks for them. */
export const MIX_KINDS: readonly MixKind[] = ["prominent", "solo", "stereo", "missing", "even"];

/** What a mix decides for a voice: its volume, pan and mute (not its instrument). */
export type VoiceMix = Pick<VoiceSettings, "trackId" | "volume" | "pan" | "muted">;

/** What a mix decides for the piece's recording, if the mix has it: its volume (before its own level) and pan. */
export type RecordingMix = Pick<VoiceSettings, "volume" | "pan">;

/**
 * The gain of the master output for a mix, which keeps its total loudness the same however the voices
 * are balanced. Voices add up (their powers do), so the gain is 1 over the root of the summed squares of
 * the volumes of the voices that sound: all of n voices at full volume gives 1/sqrt(n), the headroom
 * live playback has always had, and a mix of one voice at full volume and the others quiet gives about
 * 1, instead of staying as quiet as the mix it was turned down from. `total` is the person's own total
 * volume (0 to 1) on top.
 */
export function masterGain(voices: readonly Pick<VoiceSettings, "volume" | "muted">[], total = 1): number {
  const power = voices.reduce((sum, v) => sum + (v.muted ? 0 : v.volume * v.volume), 0);
  return power > 0 ? Math.min(total / Math.sqrt(power), MAX_MASTER_GAIN * total) : total;
}

/**
 * The highest volume the recording's slider may be at: the average volume of the voices, those that are muted
 * counting as 0, so the recording is never louder than the voices are on average (and is silent with none sounding).
 */
export function recordingCap(voices: readonly Pick<VoiceSettings, "volume" | "muted">[]): number {
  if (voices.length === 0) return 1; // a piece without voices has nothing to be louder than
  return voices.reduce((sum, v) => sum + (v.muted ? 0 : v.volume), 0) / voices.length;
}

/** The volume the recording sounds at: its slider's, but no more than `recordingCap` of these voices. */
export function limitedRecordingVolume(volume: number, voices: readonly Pick<VoiceSettings, "volume" | "muted">[]): number {
  return Math.min(volume, recordingCap(voices));
}

/** The most the master gain makes up for, so a single quiet voice is not blown up to full volume. */
export const MAX_MASTER_GAIN = 1;

/**
 * The mixes of a piece's voices, in one place for the practice set and for the shortcuts of the mixer.
 *
 * `othersVolume` is the *combined* level of all the other voices in the prominent mix, relative to the
 * featured voice. Voices add up, so with n other voices each one is scaled by 1/sqrt(n). The stereo mix
 * uses the same rule so that the featured voice on the left is about as loud as everyone else together
 * on the right.
 */
export class Mixes {
  static readonly OTHERS_VOLUME = 0.3;
  static readonly STEREO_PAN = 1;

  constructor(
    private readonly trackIds: readonly string[],
    private readonly othersVolume = Mixes.OTHERS_VOLUME,
  ) {
    if (othersVolume < 0) throw new Error("othersVolume must not be negative");
  }

  /**
   * Which mix `voices` currently are around `featuredId`, if they are exactly one of them (nothing
   * adjusted by hand since), else null. Used to carry a mix over to another voice.
   */
  matching(voices: readonly VoiceMix[], featuredId: string): MixKind | null {
    const same = (a: VoiceMix, b: VoiceMix) =>
      Math.abs(a.volume - b.volume) < 1e-6 && Math.abs(a.pan - b.pan) < 1e-6 && a.muted === b.muted;
    for (const kind of MIX_KINDS) {
      const expected = this.settings(kind, featuredId);
      const current = new Map(voices.map((v) => [v.trackId, v] as const));
      if (expected.every((e) => { const c = current.get(e.trackId); return c !== undefined && same(c, e); })) return kind;
    }
    return null;
  }

  /**
   * The recording's place in this mix, or null if the mix leaves it out. The recording stands for the other
   * voices, so it takes their place: in the predominant mix as quiet as they are together, in the stereo
   * mix on their side (right), in the missing-voice mix at full volume. The voice alone and the tutti do not have it.
   */
  recording(kind: MixKind): RecordingMix | null {
    switch (kind) {
      case "prominent":
        return { volume: this.othersVolume, pan: 0 };
      case "stereo":
        return { volume: 1, pan: Mixes.STEREO_PAN };
      case "missing":
        return { volume: 1, pan: 0 };
      case "solo":
      case "even":
        return null;
    }
  }

  /** The volume, pan and mute of every voice in this mix. Every voice starts from volume 1, centre, unmuted. */
  settings(kind: MixKind, featuredId: string): VoiceMix[] {
    const share = this.trackIds.length > 1 ? 1 / Math.sqrt(this.trackIds.length - 1) : 1;
    return this.trackIds.map((trackId) => {
      const featured = trackId === featuredId;
      const base: VoiceMix = { trackId, volume: 1, pan: 0, muted: false };
      switch (kind) {
        case "even":
          return base;
        case "solo":
          return { ...base, muted: !featured };
        case "missing":
          return { ...base, muted: featured };
        case "prominent":
          return { ...base, volume: featured ? 1 : this.othersVolume * share };
        case "stereo":
          return featured
            ? { ...base, pan: -Mixes.STEREO_PAN }
            : { ...base, pan: Mixes.STEREO_PAN, volume: share };
      }
    });
  }
}
