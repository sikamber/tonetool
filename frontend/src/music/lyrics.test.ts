import { describe, expect, it } from "vitest";
import { LyricsView } from "./lyrics";
import { makePiece, type BarSpec, type LyricSpec, type NoteSpec } from "./testPieces";
import { TimelineBuilder } from "./timeline";

// 4/4 at 120 bpm: a quarter note is 0.5 s
const syl = (text: string, syllabic: LyricSpec[2] = "single", number = "1"): LyricSpec[] => [[number, text, syllabic]];
const bar = (...notes: [number, number, number, boolean | undefined, LyricSpec[]][]): BarSpec => ({ notes: { T0: notes } });
const q = (offset: number, lyrics: LyricSpec[] | null, duration = 1): [number, number, number, boolean | undefined, LyricSpec[]] => [
  60,
  offset,
  duration,
  undefined,
  lyrics ?? [],
];

const view = (piece: ReturnType<typeof makePiece>) => new LyricsView(new TimelineBuilder(piece).build(), "T0");
const texts = (v: LyricsView) => v.sections.map((s) => s.lines.map((l) => l.words.map((w) => w.syllables.map((x) => x.text).join(""))));

describe("LyricsView", () => {
  it("joins the syllables of a word, whatever their flags say about where it begins", () => {
    // like the real score: "Ju" and "le" and "træ" are all 'middle', "et" has no flag
    const piece = makePiece({
      bars: [bar(q(0, syl("Ju", "middle")), q(1, syl("le", "middle")), q(2, syl("træ", "middle")), q(3, syl("et")))],
      sections: [[[0, 0]]],
      lyricNumbers: ["1"],
    });
    expect(texts(view(piece))).toEqual([[["Juletræet"]]]);
  });

  it("starts a new line in the first syllable of each bar that starts a line", () => {
    const piece = makePiece({
      bars: [
        { ...bar(q(0, syl("Hej,")), q(2, syl("du."))), lineStart: true },
        bar(q(0, syl("Og")), q(1, syl("så"))),
        { ...bar(q(1, syl("nu"))), lineStart: true }, // the voice rests on the first beat: its first syllable still starts the line
        bar(q(0, syl("ja"))),
      ],
      sections: [[[0, 3]]],
      lyricNumbers: ["1"],
    });
    expect(texts(view(piece))).toEqual([[["Hej,", "du.", "Og", "så"], ["nu", "ja"]]]);
  });

  it("ignores punctuation and rests: the lines are the stored ones", () => {
    const piece = makePiece({
      bars: [bar(q(0, syl("Hej.")), q(2, syl("du")))],
      sections: [[[0, 0]]],
      lyricNumbers: ["1"],
    });
    expect(texts(view(piece))).toEqual([[["Hej.", "du"]]]);
  });

  it("never splits a word across lines, and starts each section on a line of its own", () => {
    const piece = makePiece({
      bars: [{ ...bar(q(0, syl("Ju", "begin"))), lineStart: true }, { ...bar(q(0, syl("le", "end"))), lineStart: true }, bar(q(0, syl("x")))],
      sections: [[[0, 1]], [[2, 2]]],
      lyricNumbers: ["1", "1"],
    });
    expect(texts(view(piece))).toEqual([[["Jule"]], [["x"]]]);
  });

  it("gives each section the lyric line it sings", () => {
    const piece = makePiece({
      bars: [bar(q(0, [["1", "one"], ["2", "two"]]), q(1, [["1", "uno"], ["2", "dos"]]))],
      sections: [[[0, 0]], [[0, 0]]],
      lyricNumbers: ["1", "2"],
    });
    expect(texts(view(piece))).toEqual([[["one", "uno"]], [["two", "dos"]]]);
  });

  it("leaves out sections without lyrics and is empty when there are none", () => {
    const piece = makePiece({ bars: [bar(q(0, syl("a")))], sections: [[[0, 0]]] });
    expect(view(piece).isEmpty).toBe(true);
    expect(view(piece).sections).toEqual([]);
  });

  it("finds the syllable being sung at a time", () => {
    const piece = makePiece({
      bars: [bar(q(0, syl("a")), q(1, syl("b")), q(2, syl("c")))],
      sections: [[[0, 0]]],
      lyricNumbers: ["1"],
    });
    const v = view(piece);
    expect(v.syllableAt(0)?.text).toBe("a");
    expect(v.syllableAt(0.9)?.text).toBe("b");
    expect(v.syllableAt(1.0)?.text).toBe("c"); // b starts at 0.5 s, c at 1.0 s
    expect(v.syllableAt(99)?.text).toBe("c");
  });

  it("finds the section being sung, and keeps the last one through a rest", () => {
    const piece = makePiece({
      bars: [bar(q(0, [["1", "a."], ["2", "x."]]), q(2, [["1", "b"], ["2", "y"]]))],
      sections: [[[0, 0]], [[0, 0]]],
      lyricNumbers: ["1", "2"],
    });
    const v = view(piece); // each pass is 2 s long
    expect(v.sections.map((s) => s.section.id)).toEqual(["s1", "s2"]);
    expect([-1, 0, 1.9, 2, 3.9, 99].map((t) => v.sectionIndexAt(t))).toEqual([0, 0, 0, 1, 1, 1]);
  });

  it("reads another voice and follows the tempo", () => {
    const piece = makePiece({
      tracks: ["T0", "T1"],
      bars: [{ notes: { T0: [[60, 0, 4, undefined, syl("x")]], T1: [[64, 0, 4, undefined, syl("y")]] } }],
      sections: [[[0, 0]]],
      lyricNumbers: ["1"],
    });
    const slow = new LyricsView(new TimelineBuilder(piece, 0.5).build(), "T1");
    expect(texts(slow)).toEqual([[["y"]]]);
    expect(slow.sections[0]!.lines[0]!.words[0]!.syllables[0]!.endSec).toBeCloseTo(4);
  });

  describe("with a melody voice", () => {
    // T0 has the words, T1 hums; one bar per line
    const bars = [
      { ...bar(q(0, syl("Turn")), q(2, syl("down"))), lineStart: true, melody: "T0" },
      { ...bar(q(0, syl("the")), q(2, syl("lights"))), lineStart: true },
      { ...bar(q(0, syl("Lay")), q(2, syl("down"))), lineStart: true },
    ];
    const withHum = (hum: (bar: number) => NoteSpec[]) =>
      makePiece({
        tracks: ["T0", "T1"],
        bars: bars.map((b, i) => ({ ...b, notes: { T0: b.notes.T0!, T1: hum(i) } })),
        sections: [[[0, 2]]],
        lyricNumbers: ["1"],
      });
    const hums = (i: number): NoteSpec[] => (i === 1 ? [] : [[48, 0, 2, undefined, syl("du")], [48, 2, 2, undefined, syl("du")]]);
    const viewOf = (piece: ReturnType<typeof makePiece>, id: string) => new LyricsView(new TimelineBuilder(piece).build(), id);
    const melodyTexts = (v: LyricsView) => v.sections.map((s) => s.lines.map((l) => l.melody.map((w) => w.syllables.map((x) => x.text).join("")).join(" ")));

    it("gives a humming voice the melody's words with each line, and the lines where it rests", () => {
      const v = viewOf(withHum(hums), "T1");
      expect(texts(v)).toEqual([[["du", "du"], [], ["du", "du"]]]); // it rests through the second line
      expect(melodyTexts(v)).toEqual([["Turn down", "the lights", "Lay down"]]);
      expect(v.sections[0]!.lines.map((l) => l.melodyTrackId)).toEqual(["T0", "T0", "T0"]);
    });

    it("shows nothing extra where the voice sings the same words, or is the melody voice itself", () => {
      const same = (i: number): NoteSpec[] => bars[i]!.notes.T0!.map(([p, o, d, , l]) => [p - 12, o, d, undefined, l!]);
      expect(melodyTexts(viewOf(withHum(same), "T1"))).toEqual([["", "", ""]]);
      expect(melodyTexts(viewOf(withHum(hums), "T0"))).toEqual([["", "", ""]]);
    });

    it("follows the melody voice when another bar sets it", () => {
      const piece = withHum(hums);
      piece.measures[1]!.melody = "T1"; // from the second bar T1 is the melody voice: it rests in bar 2 and hums in bar 3
      expect(melodyTexts(viewOf(piece, "T0"))).toEqual([["", "", "du du"]]);
    });
  });
});
