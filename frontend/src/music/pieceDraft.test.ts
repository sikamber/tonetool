import { describe, expect, it } from "vitest";
import { errorMessages } from "../api/client";
import { formatRanges, parseRanges, PieceDraft } from "./pieceDraft";
import { makePiece } from "./testPieces";

// six bars, two sections: A = bars 1-3, B = bars 4-6; bars 1-3 carry lyric lines 1 and 2, bars 4-6 line 1
const piece = () =>
  makePiece({
    tracks: ["T0", "T1"],
    bars: Array.from({ length: 6 }, (_, i) => ({
      notes: { T0: [[60, 0, 4, false, i < 3 ? [["1", "a"], ["2", "b"]] : [["1", "c"]]]] },
    })),
    sections: [[[0, 2]], [[3, 5]]],
  });

describe("parseRanges", () => {
  it("reads ranges and single bars, counting from 1", () => {
    expect(parseRanges("1-12, 15", 24)).toEqual({ ok: true, segments: [{ start: 0, end: 11 }, { start: 14, end: 14 }] });
    expect(parseRanges(" 3 ", 6)).toEqual({ ok: true, segments: [{ start: 2, end: 2 }] });
    expect(parseRanges("1 - 2;4", 6)).toEqual({ ok: true, segments: [{ start: 0, end: 1 }, { start: 3, end: 3 }] });
  });

  it.each([
    ["", /at least one/],
    ["abc", /not a bar/],
    ["0-3", /start at 1/],
    ["5-3", /backwards/],
    ["2-9", /past the last bar \(6\)/],
    ["1-", /not a bar/],
  ])("rejects %j", (text, message) => {
    const result = parseRanges(text, 6);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(message);
  });

  it("round-trips through formatRanges", () => {
    const segments = [{ start: 0, end: 11 }, { start: 14, end: 14 }];
    expect(formatRanges(segments)).toBe("1-12, 15");
    expect(parseRanges(formatRanges(segments), 24)).toEqual({ ok: true, segments });
  });
});

describe("PieceDraft", () => {
  it("starts clean and is not changed by operations (immutable)", () => {
    const original = piece();
    const draft = PieceDraft.from(original);
    draft.setTitle("x").addSection().removeSection("s1");
    expect(draft.dirty).toBe(false);
    expect(draft.piece).toBe(original);
  });

  it("edits the title and tracks, and is clean again when changed back", () => {
    const draft = PieceDraft.from(piece());
    const edited = draft.setTitle("Ny titel").setTrack("T1", { label: "Alt 1", voice: "A" });
    expect(edited.dirty).toBe(true);
    expect(edited.toEdits().title).toBe("Ny titel");
    expect(edited.toEdits().tracks).toEqual([
      { id: "T0", label: "T0", voice: "other" },
      { id: "T1", label: "Alt 1", voice: "A" },
    ]);
    expect(edited.setTitle("Test").setTrack("T1", { label: "T1", voice: "other" }).dirty).toBe(false);
  });

  it("sets and clears swing marks, carried forward like the tempo, and is clean again when changed back", () => {
    const swung = { amount: 0.667, unit: "sixteenth" as const };
    const draft = PieceDraft.from(makePiece({ bars: [{ notes: {} }, { notes: {} }, { notes: {} }, { notes: {} }], sections: [[[0, 3]]] }));
    expect(draft.swings.map((x) => x.amount)).toEqual([0.5, 0.5, 0.5, 0.5]);
    const edited = draft.setMeasure(2, { swing: swung });
    expect(edited.dirty).toBe(true);
    expect(edited.swings.map((x) => x.unit + x.amount)).toEqual(["eighth0.5", "eighth0.5", "sixteenth0.667", "sixteenth0.667"]);
    expect(edited.toEdits().measures.map((m) => m.swing)).toEqual([null, null, swung, null]);
    expect(edited.swingBefore(2)?.amount).toBe(0.5); // clearing the mark on bar 3 gives what comes before, not its own
    expect(edited.swingBefore(0)).toBeNull();
    expect(edited.setMeasure(2, { swing: null }).dirty).toBe(false);
  });

  it("sets and clears the key marks of bars, and is clean again when changed back", () => {
    const draft = PieceDraft.from(
      makePiece({
        bars: [{ notes: {}, key: { tonic: "C", mode: "major" } }, { notes: {} }, { notes: {} }],
        sections: [[[0, 2]]],
      }),
    );
    expect(draft.keys.map((k) => k?.tonic)).toEqual(["C", "C", "C"]);
    expect([0, 1, 2].map((i) => draft.keyBefore(i)?.tonic ?? null)).toEqual([null, "C", "C"]);
    const modulated = draft.setMeasure(2, { key: { tonic: "D", mode: "major" } });
    expect(modulated.dirty).toBe(true);
    expect(modulated.toEdits().measures.map((m) => m.key?.tonic ?? null)).toEqual(["C", null, "D"]);
    expect(modulated.keys.map((k) => k?.tonic)).toEqual(["C", "C", "D"]);
    expect(modulated.keyBefore(2)?.tonic).toBe("C"); // clearing the mark on bar 3 gives C, not the D it has now
    expect(modulated.setMeasure(2, { key: null }).dirty).toBe(false);
    expect(draft.setMeasure(0, { key: null }).keys).toEqual([null, null, null]);
  });

  it("sets the melody voice per bar, carrying it forward, and lists what each voice sings there", () => {
    const sung = makePiece({
      tracks: ["T0", "T1"],
      bars: [
        { notes: { T0: [[60, 0, 2, undefined, [["1", "Mor", "begin"]]], [62, 2, 2, undefined, [["1", "ning", "end"]]]], T1: [[48, 0, 4, undefined, [["1", "du"]]]] }, melody: "T0" },
        { notes: {} },
      ],
      sections: [[[0, 1]]],
    });
    const draft = PieceDraft.from(sung);
    expect(draft.melodies).toEqual(["T0", "T0"]);
    expect(draft.lyricsIn(0, "T0")).toBe("Morning");
    expect(draft.lyricsIn(0, "T1")).toBe("du");
    expect(draft.lyricsIn(1, "T0")).toBe("");
    const changed = draft.setMeasure(1, { melody: "T1" });
    expect(changed.melodies).toEqual(["T0", "T1"]);
    expect([changed.melodyBefore(0), changed.melodyBefore(1)]).toEqual([null, "T0"]); // not the T1 that bar 2 has now
    expect(changed.toEdits().measures.map((m) => m.melody)).toEqual(["T0", "T1"]);
    expect(changed.setMeasure(1, { melody: null }).dirty).toBe(false);
  });

  describe("bars", () => {
    const bars = makePiece({ bars: [{ notes: {} }, { notes: {} }, { notes: {} }, { notes: {} }], sections: [[[0, 3]]], tempo: 100 });

    it("lists every bar's tempo mark in the edits, null where it is inherited", () => {
      expect(PieceDraft.from(bars).toEdits().measures).toEqual([
        { index: 0, tempo: 100, line_start: true, key: null, melody: null, swing: null },
        { index: 1, tempo: null, line_start: false, key: null, melody: null, swing: null },
        { index: 2, tempo: null, line_start: false, key: null, melody: null, swing: null },
        { index: 3, tempo: null, line_start: false, key: null, melody: null, swing: null },
      ]);
    });

    it("sets where lyric lines start, and is clean again when changed back", () => {
      const edited = PieceDraft.from(bars).setMeasure(2, { line_start: true });
      expect(edited.dirty).toBe(true);
      expect(edited.toEdits().measures.map((m) => m.line_start)).toEqual([true, false, true, false]);
      expect(edited.setMeasure(2, { line_start: false }).dirty).toBe(false);
    });

    it("sets and clears a mark, and is clean again when it is changed back", () => {
      const edited = PieceDraft.from(bars).setMeasure(2, { tempo: 80 });
      expect(edited.dirty).toBe(true);
      expect(edited.toEdits().measures.map((m) => m.tempo)).toEqual([100, null, 80, null]);
      expect(edited.setMeasure(2, { tempo: null }).dirty).toBe(false);
      expect(PieceDraft.from(bars).setMeasure(0, { tempo: 90 }).toEdits().measures[0]!.tempo).toBe(90);
    });

    it("gives the tempo each bar plays at, a mark carrying forward until the next", () => {
      const edited = PieceDraft.from(bars).setMeasure(1, { tempo: 60 }).setMeasure(3, { tempo: 120 });
      expect(edited.tempos).toEqual([100, 60, 60, 120]);
      expect(PieceDraft.from(bars).tempos).toEqual([100, 100, 100, 100]);
    });

    it("leaves the other bars and everything else alone", () => {
      const edited = PieceDraft.from(bars).setMeasure(1, { tempo: 60 });
      expect(edited.piece.sections).toBe(bars.sections);
      expect(edited.piece.measures[0]).toBe(bars.measures[0]);
    });
  });

  it("adds a section over the whole piece with a free id", () => {
    const added = PieceDraft.from(piece()).addSection();
    const section = added.piece.sections.at(-1)!;
    expect(section).toMatchObject({ id: "s3", segments: [{ start: 0, end: 5 }], lyric_number: "any" }); // reads the first lyric of each note
    expect(new Set(added.piece.sections.map((s) => s.id)).size).toBe(3);
    // an id that is already taken is skipped
    const crowded = PieceDraft.from(piece()).renameSection("s2", "B");
    crowded.piece.sections[1]!.id = "s3";
    expect(crowded.addSection().piece.sections.at(-1)!.id).toBe("s4");
  });

  it("removes sections but never the last one", () => {
    const draft = PieceDraft.from(piece());
    const one = draft.removeSection("s1");
    expect(one.piece.sections.map((s) => s.id)).toEqual(["s2"]);
    expect(one.removeSection("s2")).toBe(one);
  });

  it("moves sections within the order", () => {
    const draft = PieceDraft.from(piece());
    expect(draft.moveSection("s2", -1).piece.sections.map((s) => s.id)).toEqual(["s2", "s1"]);
    expect(draft.moveSection("s1", -1)).toBe(draft);
    expect(draft.moveSection("s2", 1)).toBe(draft);
    expect(draft.moveSection("nope", 1)).toBe(draft);
    expect(draft.moveSection("s2", -1).dirty).toBe(true);
  });

  it("changes name, bars and lyric line of one section", () => {
    const edited = PieceDraft.from(piece())
      .renameSection("s1", "Vers 1")
      .setSegments("s1", [{ start: 0, end: 1 }])
      .setLyricNumber("s2", "1");
    expect(edited.piece.sections.map((s) => [s.name, s.segments, s.lyric_number ?? null])).toEqual([
      ["Vers 1", [{ start: 0, end: 1 }], null],
      ["S2", [{ start: 3, end: 5 }], "1"],
    ]);
  });

  it("lists the lyric lines present in a section's bars", () => {
    const draft = PieceDraft.from(piece());
    expect(draft.availableLyricNumbers("s1")).toEqual(["1", "2"]);
    expect(draft.availableLyricNumbers("s2")).toEqual(["1"]);
    expect(draft.setSegments("s1", [{ start: 0, end: 5 }]).availableLyricNumbers("s1")).toEqual(["1", "2"]);
    expect(draft.availableLyricNumbers("nope")).toEqual([]);
  });

  it("reverts, and rebases on what the server saved", () => {
    const draft = PieceDraft.from(piece()).setTitle("x");
    expect(draft.revert().dirty).toBe(false);
    expect(draft.revert().piece.title).toBe("Test");
    const saved = { ...draft.piece };
    const rebased = draft.savedAs(saved);
    expect(rebased.dirty).toBe(false);
    expect(rebased.revert().piece.title).toBe("x");
  });

  it("keeps its changes when only the recording of the stored piece changed", () => {
    const stored = piece();
    const draft = PieceDraft.from(stored).setTitle("x");
    const audio = { filename: "audio-1.mp3", offset_sec: 1, gain: 1, tempo_scale: null };
    const followed = draft.followStored({ ...stored, audio });
    expect(followed.piece.title).toBe("x");
    expect(followed.piece.audio).toEqual(audio);
    expect(followed.dirty).toBe(true);
    expect(followed.revert().piece.audio).toEqual(audio);
    expect(draft.followStored({ ...stored, title: "other" }).piece.title).toBe("other"); // anything else starts again
  });
});

describe("errorMessages", () => {
  it("passes a plain message through", () => {
    expect(errorMessages("segment 0-99 outside 0-5", "fallback")).toEqual(["segment 0-99 outside 0-5"]);
  });

  it("flattens request-validation errors", () => {
    const detail = [
      { loc: ["body", "title"], msg: "String should have at least 1 character", type: "string_too_short" },
      { loc: ["body", "sections", 0, "segments"], msg: "Value error, segment start 3 > end 1" },
    ];
    expect(errorMessages(detail, "fallback")).toEqual([
      "title: String should have at least 1 character",
      "sections.0.segments: segment start 3 > end 1",
    ]);
  });

  it("falls back when there is nothing to show", () => {
    expect(errorMessages(undefined, "500 Internal Server Error")).toEqual(["500 Internal Server Error"]);
    expect(errorMessages([], "x")).toEqual(["x"]);
  });
});
