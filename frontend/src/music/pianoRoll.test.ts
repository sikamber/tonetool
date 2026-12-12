import { describe, expect, it } from "vitest";
import { PianoRollLayout, pitchName } from "./pianoRoll";
import { makePiece } from "./testPieces";
import { TimelineBuilder } from "./timeline";

// 4/4 at 120 bpm: a quarter is 0.5 s, a bar 2 s
const piece = () =>
  makePiece({
    tracks: ["T0", "T1"],
    bars: [
      { notes: { T0: [[72, 0, 2], [74, 2, 2]], T1: [[48, 0, 4]] }, key: { tonic: "C", mode: "major" } },
      { notes: { T0: [[76, 0, 4]], T1: [[50, 0, 4]] } }, // stays in C major
    ],
    sections: [[[0, 0]], [[1, 1]]],
  });
const timeline = () => new TimelineBuilder(piece()).build();
const layout = (extra = {}) => new PianoRollLayout(timeline(), { pixelsPerSecond: 100, rowHeight: 10, ...extra });

describe("pitchName", () => {
  it("names pitches with their octave", () => {
    expect([60, 61, 69, 48, 12, 0].map(pitchName)).toEqual(["C4", "C#4", "A4", "C3", "C0", "C-1"]);
  });
});

describe("PianoRollLayout", () => {
  it("puts time to the right and higher notes higher up", () => {
    const l = layout();
    const byPitch = (p: number) => l.rects.find((r) => r.pitch === p)!;
    expect(byPitch(72).x).toBe(0);
    expect(byPitch(74).x).toBe(100); // 1 s at 100 px/s
    expect(byPitch(76).x).toBe(200);
    expect(byPitch(76).y).toBeLessThan(byPitch(72).y);
    expect(byPitch(72).y - byPitch(74).y).toBe(20); // two semitones, 10 px a row
    expect(byPitch(72).width).toBe(99); // 1 s minus a 1 px gap
    expect(byPitch(72).height).toBe(9);
  });

  it("covers the whole piece and all the pitches with a margin", () => {
    const l = layout();
    expect(l.width).toBe(400); // 4 s
    expect([l.lowPitch, l.highPitch]).toEqual([47, 77]);
    expect(l.height).toBe((77 - 47 + 1) * 10);
    expect(l.rows).toHaveLength(31);
    expect(l.rows[0]!.pitch).toBe(77); // highest row first
    expect(l.rows.at(-1)!.pitch).toBe(47);
    expect(l.rows.every((row, i) => row.y === i * 10)).toBe(true);
  });

  it("labels C rows and marks black keys", () => {
    const l = layout();
    expect(l.rows.filter((r) => r.label).map((r) => r.label)).toEqual(["C5", "C4", "C3"]);
    expect(l.rows.find((r) => r.pitch === 61 || r.pitch === 49)!.isBlackKey).toBe(true);
    expect(l.rows.find((r) => r.pitch === 62)!.isBlackKey).toBe(false);
  });

  it("colours by the key in each stretch, which stays until a bar sets another", () => {
    const l = layout();
    expect(l.keyRegions.map((r) => [r.x, r.endX, r.colors.hasKey])).toEqual([[0, 400, true]]); // one key: one stretch
    expect(l.sections.map((s) => [s.x, s.endX])).toEqual([[0, 200], [200, 400]]);
    const modulating = makePiece({
      bars: [
        { notes: { T0: [[62, 0, 4]] }, key: { tonic: "C", mode: "major" } },
        { notes: { T0: [[62, 0, 4]] }, key: { tonic: "D", mode: "major" } },
      ],
      sections: [[[0, 1]]], // the key changes within a section
    });
    const m = new PianoRollLayout(new TimelineBuilder(modulating).build(), { pixelsPerSecond: 100, rowHeight: 10 });
    expect(m.rects.map((r) => r.color.syllable)).toEqual(["re", "do"]); // the same D is re in C and do in D
    expect(m.keyRegions.map((r) => [r.x, r.endX])).toEqual([[0, 200], [200, 400]]);
    expect(m.colorsAt(10).offsetOf(62)).toBe(2);
    expect(m.colorsAt(250).offsetOf(62)).toBe(0);
    const none = new PianoRollLayout(new TimelineBuilder(makePiece({ bars: [{ notes: {} }], sections: [[[0, 0]]] })).build(), {
      pixelsPerSecond: 100,
      rowHeight: 10,
    });
    expect(none.keyRegions[0]!.colors.hasKey).toBe(false);
  });

  it("colours each note by its place in the key", () => {
    const l = layout();
    expect(l.rects.find((r) => r.pitch === 72)!.color.syllable).toBe("do");
    expect(l.rects.find((r) => r.pitch === 74)!.color.syllable).toBe("re");
    expect(l.rects.find((r) => r.pitch === 76)!.color.syllable).toBe("mi");
  });

  it("prints each voice's syllables, each up to where the next one starts", () => {
    const sung = makePiece({
      tracks: ["T0", "T1"],
      bars: [{ notes: { T0: [[60, 0, 1, undefined, [["1", "Ju", "middle"]]], [62, 1, 1, undefined, [["1", "et"]]]], T1: [[48, 0, 4, undefined, [["1", "la"]]]] } }],
      sections: [[[0, 0]]],
      lyricNumbers: ["1"],
    });
    const l = new PianoRollLayout(new TimelineBuilder(sung).build(), { pixelsPerSecond: 100, rowHeight: 10 });
    expect(l.lyricsBetween("T0", 0, 1000).map((m) => [m.text, m.x, m.textX])).toEqual([["Ju-", 0, 0], ["et", 50, 50]]);
    expect(l.lyricsBetween("T1", 0, 1000).map((m) => m.text)).toEqual(["la"]);
    expect(l.lyricsBetween("T0", 60, 1000).map((m) => m.text)).toEqual(["et"]); // "Ju-" ends at 21
    expect(l.lyricsBetween("nobody", 0, 1000)).toEqual([]);
  });

  it("spreads syllables that crowd each other both ways, in order, around their notes", () => {
    const sung = makePiece({
      tracks: ["T0"],
      bars: [{ notes: { T0: [[60, 1, 1, undefined, [["1", "Ju", "middle"]]], [62, 2, 1, undefined, [["1", "et"]]], [64, 3, 1, undefined, [["1", "ta"]]]] } }],
      sections: [[[0, 0]]],
      lyricNumbers: ["1"],
    });
    const l = new PianoRollLayout(new TimelineBuilder(sung).build(), { pixelsPerSecond: 20, rowHeight: 10 });
    const marks = l.lyricsBetween("T0", 0, 1000);
    expect(marks.map((m) => m.text)).toEqual(["Juet", "", "ta"]); // one word, written together
    expect(marks[2]!.textX).toBeGreaterThan(marks[0]!.endX);
    expect(marks[0]!.textX).toBeLessThan(marks[0]!.x);
    expect(marks[2]!.textX).toBeGreaterThan(marks[2]!.x);
  });

  it("places the chords over the roll, each up to where the next begins", () => {
    const withChords = makePiece({
      bars: [
        { notes: { T0: [[60, 0, 4]] }, chords: [[0, "C"], [2, "G/B"]] },
        { notes: { T0: [[62, 0, 4]] } }, // no chord: G/B goes on
        { notes: { T0: [[64, 0, 4]] }, chords: [[0, "Am7"]] },
      ],
      sections: [[[0, 2]]],
    });
    const l = new PianoRollLayout(new TimelineBuilder(withChords).build(), { pixelsPerSecond: 100, rowHeight: 10 });
    expect(l.chords.map((c) => [c.symbol, c.x, c.limitX])).toEqual([["C", 0, 100], ["G/B", 100, 400], ["Am7", 400, 600]]);
    expect(l.chordsBetween(120, 130).map((c) => c.symbol)).toEqual(["G/B"]);
    expect(l.chordsBetween(250, 450).map((c) => c.symbol)).toEqual(["G/B", "Am7"]);
    expect(layout().chords).toEqual([]);
  });

  it("prints the melody voice's words for a voice that sings other ones, and nothing where they are the same", () => {
    const sung = makePiece({
      tracks: ["T0", "T1"],
      bars: [
        { notes: { T0: [[72, 0, 2, undefined, [["1", "Mor", "begin"]]], [74, 2, 2, undefined, [["1", "ning", "end"]]]], T1: [[48, 0, 4, undefined, [["1", "du"]]]] }, melody: "T0" },
        { notes: { T0: [[72, 0, 4, undefined, [["1", "la"]]]], T1: [[48, 0, 4, undefined, [["1", "la"]]]] } }, // the same words
      ],
      sections: [[[0, 1]]],
      lyricNumbers: ["1"],
    });
    const l = new PianoRollLayout(new TimelineBuilder(sung).build(), { pixelsPerSecond: 100, rowHeight: 10 });
    expect(l.hasMelody).toBe(true);
    expect(l.melodyLyricsBetween("T1", 0, 1000).map((m) => [m.text, m.x, m.textX])).toEqual([["Mor-", 0, 0], ["ning", 100, 100]]);
    expect(l.melodyLyricsBetween("T1", 110, 1000).map((m) => m.text)).toEqual(["ning"]);
    expect(l.melodyLyricsBetween("T0", 0, 1000)).toEqual([]); // the melody voice itself
    expect(layout().hasMelody).toBe(false);
  });

  it("tells where a voice sings, and where a pitch is", () => {
    const l = layout();
    expect(l.pitchesOf("T0")).toEqual({ low: 72, high: 76, median: 74 }); // 72, 74, 76
    expect(l.pitchesOf("T1")).toEqual({ low: 48, high: 50, median: 50 }); // 48, 50
    expect(l.pitchesOf("nobody")).toBeNull();
    expect(l.yOfPitch(l.highPitch)).toBe(0);
    expect(l.yOfPitch(72) - l.yOfPitch(74)).toBe(20); // two semitones at 10 px
  });

  it("always has at least an octave of rows", () => {
    const one = makePiece({ bars: [{ notes: { T0: [[60, 0, 4]] } }], sections: [[[0, 0]]] });
    const l = new PianoRollLayout(new TimelineBuilder(one).build(), { pixelsPerSecond: 50, rowHeight: 8 });
    expect(l.highPitch - l.lowPitch).toBeGreaterThanOrEqual(12);
    expect(l.lowPitch).toBeLessThan(60);
    expect(l.highPitch).toBeGreaterThan(60);
    const empty = makePiece({ bars: [{ notes: {} }], sections: [[[0, 0]]] });
    expect(new PianoRollLayout(new TimelineBuilder(empty).build(), { pixelsPerSecond: 50, rowHeight: 8 }).rects).toEqual([]);
  });

  it("lists every performed bar with its printed number, in order", () => {
    const repeated = makePiece({
      bars: [{ notes: {} }, { notes: {} }],
      sections: [[[0, 1]], [[0, 1]]], // the two bars are played twice
    });
    const l = new PianoRollLayout(new TimelineBuilder(repeated).build(), { pixelsPerSecond: 100, rowHeight: 10 });
    expect(l.bars).toEqual([{ number: "1", x: 0 }, { number: "2", x: 200 }, { number: "1", x: 400 }, { number: "2", x: 600 }]);
  });

  it("marks where the sections start", () => {
    expect(layout().sections.map(({ id, name, x }) => ({ id, name, x }))).toEqual([
      { id: "s1", name: "S1", x: 0 },
      { id: "s2", name: "S2", x: 200 },
    ]);
  });

  it("converts between time and x", () => {
    const l = layout();
    expect(l.timeToX(2.5)).toBe(250);
    expect(l.xToTime(250)).toBe(2.5);
  });

  it("finds the notes in a scrolled window, including long ones that began before it", () => {
    const l = layout();
    const pitches = (x0: number, x1: number) => l.rectsBetween(x0, x1).map((r) => r.pitch).sort();
    expect(pitches(0, 50)).toEqual([48, 72]); // the bass note spans all of bar 1
    expect(pitches(150, 190)).toEqual([48, 74]);
    expect(pitches(250, 300)).toEqual([50, 76]); // bar 2; the first bass note ended at x = 199
    expect(pitches(1000, 1100)).toEqual([]);
    expect(pitches(0, 400)).toHaveLength(l.rects.length);
  });
});
