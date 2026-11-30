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

  it("reads the first lyric of each note for a section that sings any line, and only its own line otherwise", () => {
    // a voice whose lyrics change line from note to note, one at a time (a split voice written as two lyric lines)
    const piece = makePiece({
      bars: [bar(q(0, [["2", "du"]]), q(1, [["1", "la"], ["2", "li"]]), q(2, [["3", "x"]]), q(3, null))],
      sections: [[[0, 0]], [[0, 0]]],
      lyricNumbers: ["any", "1"],
    });
    expect(texts(view(piece))).toEqual([[["du", "la", "x"]], [["la"]]]);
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

    describe("over a whole line", () => {
      const w = (text: string, offset: number): NoteSpec => [60, offset, 2, undefined, syl(text)];
      /** One line of two bars (T0 has the melody): [T0's notes in bar 1, bar 2, T1's notes in bar 1, bar 2]. */
      const line = (t0a: NoteSpec[], t0b: NoteSpec[], t1a: NoteSpec[], t1b: NoteSpec[]) =>
        makePiece({
          tracks: ["T0", "T1"],
          bars: [
            { notes: { T0: t0a, T1: t1a }, lineStart: true, melody: "T0" },
            { notes: { T0: t0b, T1: t1b } },
          ],
          sections: [[[0, 1]]],
          lyricNumbers: ["1"],
        });
      const viewOf = (piece: ReturnType<typeof makePiece>, id: string) => new LyricsView(new TimelineBuilder(piece).build(), id);
      const melodyTexts = (v: LyricsView) => v.sections.map((s) => s.lines.map((l) => l.melody.map((x) => x.syllables.map((y) => y.text).join("")).join(" ")));

      it("shows all of the melody's line when only some of its bars differ, not just those bars", () => {
        const piece = line([w("Turn", 0), w("down", 2)], [w("the", 0), w("lights", 2)], [w("Turn", 0), w("down", 2)], [w("du", 0), w("du", 2)]);
        const v = viewOf(piece, "T1");
        expect(melodyTexts(v)).toEqual([["Turn down the lights"]]); // bar 1 is the same words, bar 2 is not
        expect(texts(v)).toEqual([[["Turn", "down", "du", "du"]]]);
      });

      it("shows none of it when the whole line is the same words", () => {
        const same = [w("Turn", 0), w("down", 2)];
        const v = viewOf(line(same, [w("the", 0), w("lights", 2)], same, [w("the", 0), w("lights", 2)]), "T1");
        expect(melodyTexts(v)).toEqual([[""]]);
        expect(v.sections[0]!.lines[0]!.melodySilent).toBe(false);
      });

      it("marks a line in which the melody voice rests while this voice sings", () => {
        const v = viewOf(line([], [], [w("du", 0), w("du", 2)], [w("du", 0)]), "T1");
        const only = v.sections[0]!.lines[0]!;
        expect(only.melody).toEqual([]);
        expect(only.melodySilent).toBe(true);
        expect(only.melodyTrackId).toBe("T0");
        expect(texts(v)).toEqual([[["du", "du", "du"]]]);
      });

      it("has no words for this voice in a line where it rests while the melody voice sings", () => {
        // line 1 (bars 1-2): T1 rests while T0 sings; line 2 (bar 3): both sing, so the voice has a section to show
        const piece = makePiece({
          tracks: ["T0", "T1"],
          bars: [
            { notes: { T0: [w("Turn", 0), w("down", 2)] }, lineStart: true, melody: "T0" },
            { notes: { T0: [w("the", 0)] } },
            { notes: { T0: [w("lights", 0)], T1: [w("du", 0)] }, lineStart: true },
          ],
          sections: [[[0, 2]]],
          lyricNumbers: ["1"],
        });
        const v = viewOf(piece, "T1");
        const [first, second] = v.sections[0]!.lines;
        expect(first!.words).toEqual([]);
        expect(first!.melody.map((x) => x.syllables.map((y) => y.text).join("")).join(" ")).toBe("Turn down the");
        expect(first!.melodySilent).toBe(false);
        expect(second!.words.length).toBe(1); // "du" against the melody's "lights"
        expect(second!.melody.length).toBe(1);
      });
    });
  });
});
