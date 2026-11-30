import { describe, expect, it } from "vitest";
import { PlaybackCursor } from "./cursor";
import { describeSection } from "./sections";
import { beatLength, Timeline, TimelineBuilder } from "./timeline";
import { makePiece, type BarSpec } from "./testPieces";

const whole = (pitch: number): BarSpec => ({ notes: { T0: [[pitch, 0, 4]] } });
const build = (piece: ReturnType<typeof makePiece>, scale = 1): Timeline => new TimelineBuilder(piece, scale).build();
const spanOf = (t: Timeline, pitch: number) =>
  t.notes.filter((n) => n.pitch === pitch).map((n) => [round(n.startSec), round(n.startSec + n.durationSec)]);
const round = (x: number) => Math.round(x * 1000) / 1000;

// bars 0-2 repeat with a 1st (bar 2) and 2nd (bar 3) ending, then bars 4-5: same shape as endings.musicxml
const endings = () =>
  makePiece({
    bars: [whole(60), whole(62), whole(64), whole(65), whole(67), whole(69)],
    sections: [[[0, 2]], [[0, 1], [3, 3]], [[4, 5]]],
  });

describe("unrolling", () => {
  it("plays sections in order with a source-measure map", () => {
    const t = build(endings()); // whole-note bars at 120 bpm = 2 s
    expect(t.spans.map((s) => s.sourceMeasure)).toEqual([0, 1, 2, 0, 1, 3, 4, 5]);
    expect(t.duration).toBeCloseTo(16);
    expect(t.spanAt(0).sourceMeasure).toBe(0);
    expect(t.spanAt(6.5).sourceMeasure).toBe(0); // second pass through bar 1
    expect(t.spanAt(15.9).sourceMeasure).toBe(5);
  });

  it("repeats notes with the right times", () => {
    const soprano = build(endings()).notesFor("T0");
    expect(soprano.map((n) => round(n.startSec))).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
    expect(soprano.map((n) => n.sourceMeasure)).toEqual([0, 1, 2, 0, 1, 3, 4, 5]);
  });

  it("tags spans and notes with sections and finds where sections start", () => {
    const t = build(endings());
    expect(t.sections.map((s) => [s.id, s.startSec, s.endSec])).toEqual([
      ["s1", 0, 6],
      ["s2", 6, 12],
      ["s3", 12, 16],
    ]);
    expect(t.sectionStart("s2")).toBe(6);
    expect(t.sectionAt(5.99).id).toBe("s1");
    expect(t.sectionAt(6).id).toBe("s2");
    expect(t.sectionAt(99).id).toBe("s3");
    expect(t.notes.filter((n) => n.sectionId === "s2").map((n) => n.pitch)).toEqual([60, 62, 65]);
    expect(() => t.sectionStart("nope")).toThrow(/have s1,s2,s3/);
  });

  it("scales time with the tempo", () => {
    const piece = endings();
    expect(build(piece, 0.5).duration).toBeCloseTo(32);
    expect(build(piece, 2).duration).toBeCloseTo(8);
    expect(() => new TimelineBuilder(piece, 0)).toThrow();
  });

  it("rejects segments outside the piece", () => {
    const piece = makePiece({ bars: [whole(60)], sections: [[[0, 3]]] });
    expect(() => build(piece)).toThrow(/outside/);
  });

  it("carries tempo marks forward in notated order", () => {
    const piece = makePiece({
      bars: [whole(60), { ...whole(62), tempo: 60 }, whole(64)],
      sections: [[[0, 0]], [[2, 2]]], // jumps over the bar with the mark; bar 2 still inherits 60
    });
    const t = build(piece);
    expect(t.spans.map((s) => s.endSec - s.startSec)).toEqual([2, 4]);
  });

  it("beats in dotted units in compound meters", () => {
    expect(beatLength({ beat_unit: 8, beats_per_bar: 6 })).toBe(1.5);
    expect(beatLength({ beat_unit: 8, beats_per_bar: 3 })).toBe(0.5);
    expect(beatLength({ beat_unit: 4, beats_per_bar: 4 })).toBe(1);
  });
});

describe("ties", () => {
  // bar = 2 s at 120 bpm, quarter = 0.5 s
  const bars: BarSpec[] = [
    { notes: { T0: [[72, 0, 2], [76, 2, 2, false]] } },
    { notes: { T0: [[76, 0, 4, true]] } },
    { notes: { T0: [[76, 0, 4, true]] } },
  ];

  it("extends a held note through every link of a chain", () => {
    const piece = makePiece({ bars, sections: [[[0, 2]]] });
    const t = build(piece);
    expect(spanOf(t, 76)).toEqual([[1, 6]]);
    expect(t.notes.filter((n) => n.pitch === 76).map((n) => n.attack)).toEqual([true]);
  });

  it("stops where a jump breaks the chain, entering without attack", () => {
    // bar 3 sounds in between, so the tied 76 in bar 2 has nothing to continue
    const piece = makePiece({ bars: [...bars, whole(60)], sections: [[[0, 0]], [[3, 3]], [[2, 2]]] });
    const t = build(piece);
    expect(spanOf(t, 76)).toEqual([[1, 2], [4, 6]]);
    expect(t.notes.filter((n) => n.pitch === 76).map((n) => n.attack)).toEqual([true, false]);
  });

  it("continues through a jump that is contiguous in time", () => {
    const piece = makePiece({ bars, sections: [[[0, 0]], [[2, 2]]] });
    expect(spanOf(build(piece), 76)).toEqual([[1, 4]]);
  });

  it("continues across a section boundary", () => {
    const piece = makePiece({ bars, sections: [[[0, 0]], [[1, 2]]] });
    expect(spanOf(build(piece), 76)).toEqual([[1, 6]]);
  });
});

describe("ties across endings, chords and jumps", () => {
  // quarter = 0.5 s at 120 bpm. Pitches: C5 72, E5 76, G5 79, A5 81.
  const bar = (...notes: [number, number, number, boolean?][]): BarSpec => ({ notes: { T0: notes } });

  it("holds a tie into both endings on the second pass, with no re-strike", () => {
    const piece = makePiece({
      bars: [
        bar([72, 0, 2], [76, 2, 2, false]),
        bar([76, 0, 2, true], [79, 2, 2]), // 1st ending
        bar([76, 0, 2, true], [81, 2, 2]), // 2nd ending
        bar([72, 0, 4]),
      ],
      sections: [[[0, 1]], [[0, 0], [2, 3]]], // order 0,1,0,2,3
    });
    const t = build(piece);
    expect(t.spans.map((s) => s.sourceMeasure)).toEqual([0, 1, 0, 2, 3]);
    const e5 = t.notes.filter((n) => n.pitch === 76);
    expect(spanOf(t, 76)).toEqual([[1, 3], [5, 7]]);
    expect(e5.every((n) => n.attack)).toBe(true);
  });

  it("stops a tie into the first ending only when the second pass takes the second ending", () => {
    const piece = makePiece({
      bars: [
        bar([72, 0, 2], [76, 2, 2]),
        bar([76, 0, 2, true], [79, 2, 2]),
        bar([81, 0, 2], [81, 2, 2]),
      ],
      sections: [[[0, 1]], [[0, 0], [2, 2]]], // order 0,1,0,2
    });
    // first pass: bar 0's E5 is held into the first ending (1-3 s). Second pass: bar 2 has nothing
    // to continue it, so it stops at the end of bar 0 (5-6 s).
    expect(spanOf(build(piece), 76)).toEqual([[1, 3], [5, 6]]);
  });

  it("enters a tied continuation with nothing to continue, without attack", () => {
    const piece = makePiece({
      bars: [bar([72, 0, 2], [76, 2, 2, true]), bar([76, 0, 4, true]), bar([76, 0, 4, true])],
      sections: [[[1, 1]]], // e.g. a looped section that begins mid-tie
    });
    const t = build(piece);
    expect(spanOf(t, 76)).toEqual([[0, 2]]);
    expect(t.notes.map((n) => n.attack)).toEqual([false]);
  });

  it("holds each pitch of a tied chord", () => {
    const piece = makePiece({
      bars: [bar([72, 0, 2], [76, 2, 2], [79, 2, 2]), bar([76, 0, 2, true], [79, 0, 2, true])],
      sections: [[[0, 1]]],
    });
    const t = build(piece);
    expect(spanOf(t, 76)).toEqual([[1, 3]]);
    expect(spanOf(t, 79)).toEqual([[1, 3]]);
    expect(t.notes.every((n) => n.attack)).toBe(true);
  });

  it("merges a continuation that lands right after the same pitch instead of re-striking", () => {
    const piece = makePiece({
      bars: [bar([72, 0, 2], [76, 2, 2]), bar(), bar([76, 0, 4, true])],
      sections: [[[0, 0]], [[2, 2]]],
    });
    expect(spanOf(build(piece), 76)).toEqual([[1, 4]]);
  });

  it("plays an arbitrary order of measures, including a repeated one", () => {
    const piece = makePiece({
      bars: [whole(60), whole(62), whole(64), whole(65)],
      sections: [[[3, 3], [3, 3], [0, 0]]],
    });
    expect(build(piece).spans.map((s) => s.sourceMeasure)).toEqual([3, 3, 0]);
  });
});

describe("PlaybackCursor", () => {
  const piece = makePiece({
    bars: [{ notes: { T0: [[60, 0, 2], [62, 2, 2]] } }, { notes: { T0: [[64, 0, 4]] } }],
    sections: [[[0, 1]]],
  });
  const timeline = build(piece); // 60: 0-1s, 62: 1-2s, 64: 2-4s

  it("hands out each note once, in order", () => {
    const cursor = new PlaybackCursor(timeline, 0);
    expect(cursor.takeHeld()).toEqual([]);
    expect(cursor.takeUntil(1.5).map((n) => n.pitch)).toEqual([60, 62]);
    expect(cursor.takeUntil(1.5)).toEqual([]);
    expect(cursor.takeUntil(10).map((n) => n.pitch)).toEqual([64]);
  });

  it("joins notes that are already sounding, without attack and cut to the remainder", () => {
    const cursor = new PlaybackCursor(timeline, 3);
    const held = cursor.takeHeld();
    expect(held.map((n) => [n.pitch, n.startSec, n.durationSec, n.attack])).toEqual([[64, 3, 1, false]]);
    expect(cursor.takeHeld()).toEqual([]);
    expect(cursor.takeUntil(10)).toEqual([]);
  });

  it("starts exactly on a note boundary with that note attacking", () => {
    const cursor = new PlaybackCursor(timeline, 1);
    expect(cursor.takeHeld()).toEqual([]);
    expect(cursor.takeUntil(1.1).map((n) => [n.pitch, n.attack])).toEqual([[62, true]]);
  });
});

describe("describeSection", () => {
  it("uses printed bar numbers", () => {
    const piece = endings();
    expect(describeSection(piece, piece.sections[1]!)).toBe("1-2, 4");
  });
});

describe("beats", () => {
  it("has a beat every quarter in 4/4, accented on the first of each performed bar", () => {
    const t = build(makePiece({ bars: [whole(60), whole(62)], sections: [[[0, 1]], [[1, 1]]] })); // 120 bpm: bars are 2 s
    expect(t.beats.map((b) => [b.startSec, b.accent])).toEqual(
      [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5].map((sec, i) => [sec, i % 4 === 0]),
    );
  });

  it("follows the tempo scale", () => {
    const t = build(makePiece({ bars: [whole(60)], sections: [[[0, 0]]] }), 0.5);
    expect(t.beats.map((b) => b.startSec)).toEqual([0, 1, 2, 3]);
  });
});

describe("keys", () => {
  const K = (tonic: string, mode: "major" | "minor") => ({ tonic, mode });

  const name = (key: { tonic: string; mode: string } | null) => key && `${key.tonic} ${key.mode}`;

  it("keeps a key until a later bar sets another, like a tempo", () => {
    const t = build(
      makePiece({
        bars: [{ ...whole(60), key: K("C", "major") }, whole(62), { ...whole(64), key: K("A", "minor") }, whole(65)],
        sections: [[[0, 0]], [[1, 1]], [[2, 2]], [[3, 3]]],
      }),
    );
    expect(t.spans.map((s) => name(s.key))).toEqual(["C major", "C major", "A minor", "A minor"]);
    expect(t.sections.map((s) => name(s.key))).toEqual(["C major", "C major", "A minor", "A minor"]);
  });

  it("can change within a section, and follows the notated order wherever the performance jumps", () => {
    const bars = [whole(60), { ...whole(62), key: K("D", "major") }, whole(64)];
    const t = build(makePiece({ bars, sections: [[[0, 2]], [[0, 0]]] }));
    expect(t.spans.map((s) => s.key?.tonic ?? null)).toEqual([null, "D", "D", null]); // bar 1 is before the mark in the score
    expect(t.sections.map((s) => s.key?.tonic ?? null)).toEqual([null, null]);
  });

  it("has no key before the first one is set", () => {
    const t = build(makePiece({ bars: [whole(60), { ...whole(62), key: K("D", "major") }], sections: [[[0, 0]], [[1, 1]]] }));
    expect(t.sections.map((s) => s.key?.tonic ?? null)).toEqual([null, "D"]);
  });
});
