import type { TrackSummary } from "../api/types";

/** What a person sings, of the eight parts of a choir that may be split: S1, S2, A1, A2, T1, T2, B1, B2. */
export class VoiceType {
  static readonly ALL: readonly VoiceType[] = (["S", "A", "T", "B"] as const).flatMap((kind) => [new VoiceType(kind, 1), new VoiceType(kind, 2)]);

  private constructor(
    private readonly kind: "S" | "A" | "T" | "B",
    private readonly part: 1 | 2,
  ) {}

  get code(): string {
    return `${this.kind}${this.part}`;
  }

  static parse(code: string): VoiceType | null {
    return VoiceType.ALL.find((v) => v.code === code) ?? null;
  }

  /**
   * The track of a piece that someone with this voice sings, or null if it has none of the kind. Where the
   * kind is one voice, that one (an S2 sings "Sopran"); where it is split, the one whose name has this part's
   * number ("Alt 2", "A2"), else the first for a 1 and the last for a 2.
   */
  trackIn(tracks: readonly TrackSummary[]): string | null {
    const family = tracks.filter((t) => t.voice === this.kind);
    const numbered = family.find((t) => Number(/\d+/.exec(t.label)?.[0]) === this.part);
    return (numbered ?? family.at(this.part === 1 ? 0 : -1))?.id ?? null;
  }
}
