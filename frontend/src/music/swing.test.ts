import { describe, expect, it } from "vitest";
import type { Swing } from "../api/types";
import { measureSwings, measureWarp, STRAIGHT, swingWarp } from "./swing";
import { makePiece } from "./testPieces";
import { TimelineBuilder } from "./timeline";

const TRIPLET = 2 / 3;
const swing = (amount: number, unit: Swing["unit"] = "eighth"): Swing => ({ amount, unit });

describe("swingWarp", () => {
  it("delays the second eighth of each beat and leaves the beats where they are", () => {
    expect([0, 1, 2, 4].map((x) => swingWarp(x, TRIPLET, 1))).toEqual([0, 1, 2, 4]);
    expect(swingWarp(0.5, TRIPLET, 1)).toBeCloseTo(TRIPLET); // the "and" is two thirds of the way through
    expect(swingWarp(1.5, TRIPLET, 1)).toBeCloseTo(1 + TRIPLET);
  });

  it("stretches what is inside a half along with it: a swung eighth pair of sixteenths", () => {
    expect(swingWarp(0.25, TRIPLET, 1)).toBeCloseTo(1 / 3);
    expect(swingWarp(0.75, TRIPLET, 1)).toBeCloseTo(0.5 * (TRIPLET + 1)); // halfway through the short half
  });

  it("changes nothing at 0.5, and never goes backwards", () => {
    for (const x of [0, 0.1, 0.5, 0.9, 1.7]) expect(swingWarp(x, 0.5, 1)).toBeCloseTo(x);
    let last = -1;
    for (let x = 0; x <= 4; x += 0.05) {
      const w = swingWarp(x, 0.8, 1);
      expect(w).toBeGreaterThanOrEqual(last);
      last = w;
    }
  });

  it("swings sixteenths within each eighth when the stretch is half a quarter", () => {
    expect(swingWarp(0.25, TRIPLET, 0.5)).toBeCloseTo(1 / 3);
    expect(swingWarp(0.5, TRIPLET, 0.5)).toBeCloseTo(0.5); // the eighth itself is where it was
    expect(swingWarp(0.75, TRIPLET, 0.5)).toBeCloseTo(0.5 + 1 / 3);
  });
});

describe("measureWarp", () => {
  const bar = (extra = {}) => ({ index: 3, length: 4, beats_per_bar: 4, beat_unit: 4, ...extra });

  it("is the identity for straight playing", () => {
    expect(measureWarp(bar(), STRAIGHT)(1.5)).toBe(1.5);
  });

  it("does not swing the eighths of a compound meter, which already go in threes, but does swing its sixteenths", () => {
    const sixEight = bar({ length: 3, beats_per_bar: 6, beat_unit: 8 });
    expect(measureWarp(sixEight, swing(TRIPLET))(0.5)).toBe(0.5);
    expect(measureWarp(sixEight, swing(TRIPLET, "sixteenth"))(0.25)).toBeCloseTo(1 / 3);
  });

  it("puts the notes of a pickup measure on the beat grid of the bar they lead into", () => {
    const pickup = bar({ index: 0, length: 0.5 }); // one eighth: the "and" of beat 4
    expect(measureWarp(pickup, swing(TRIPLET))(0)).toBeCloseTo(1 / 6); // the "and" of beat 4 falls two thirds of the way: 1/6 of a quarter later
    expect(measureWarp(pickup, swing(TRIPLET))(0.5)).toBeCloseTo(0.5); // and it ends on the downbeat, where it was
    expect(measureWarp({ ...pickup, index: 5 }, swing(TRIPLET))(0)).toBe(0); // only the first measure leads into the next
  });
});

describe("tuplets are not swung", () => {
  const bar = { index: 3, length: 4, beats_per_bar: 4, beat_unit: 4 };
  const third = 1 / 3;

  it("leaves a beat alone where the voice plays triplets, and swings the beats around it", () => {
    const warp = measureWarp(bar, swing(TRIPLET), [0, third, 2 * third, 1, 1.5, 2]); // beat 1 in threes, beat 2 two eighths
    for (const x of [0, third, 2 * third, 1]) expect(warp(x)).toBeCloseTo(x);
    expect(warp(1.5)).toBeCloseTo(1 + TRIPLET); // beat 2 swings
  });

  it("leaves a beat alone for a quarter-note triplet too, across the two beats it covers", () => {
    const warp = measureWarp(bar, swing(TRIPLET), [0, 2 * third, 4 * third, 2]);
    for (const x of [0.5, 2 * third, 1.25, 4 * third]) expect(warp(x)).toBeCloseTo(x);
  });

  it("still swings binary subdivisions: sixteenths, and thirty-seconds", () => {
    const warp = measureWarp(bar, swing(TRIPLET), [0, 0.25, 0.5, 0.625]);
    expect(warp(0.25)).toBeCloseTo(1 / 3);
    expect(warp(0.5)).toBeCloseTo(TRIPLET);
    expect(warp(0.625)).not.toBeCloseTo(0.625);
  });

  it("leaves the eighths of a swung-sixteenths piece that are in threes alone, and swings the other eighths", () => {
    const warp = measureWarp(bar, swing(TRIPLET, "sixteenth"), [0, third, 2 * third, 1, 1.25, 1.5]);
    for (const x of [third, 2 * third]) expect(warp(x)).toBeCloseTo(x);
    expect(warp(1.25)).toBeCloseTo(1 + 1 / 3); // a sixteenth pair in the second beat swings
  });

  it("knows nothing is a tuplet when it is told nothing", () => {
    expect(measureWarp(bar, swing(TRIPLET))(0.5)).toBeCloseTo(TRIPLET);
  });
});

describe("measureSwings", () => {
  it("carries a mark forward in notated order, and is straight before the first", () => {
    const piece = makePiece({
      bars: [{ notes: {} }, { notes: {}, swing: swing(TRIPLET) }, { notes: {} }, { notes: {}, swing: swing(0.5) }],
      sections: [[[0, 3]]],
    });
    expect(measureSwings(piece).map((s) => Math.round(s.amount * 1000) / 1000)).toEqual([0.5, 0.667, 0.667, 0.5]);
  });
});

describe("swung playback", () => {
  // 4/4 at 120 bpm: a quarter is 0.5 s
  const eighths = (extra: { swing?: Swing } = {}) => ({
    notes: { T0: [[60, 0, 0.5], [62, 0.5, 0.5], [64, 1, 1]] as [number, number, number][] },
    ...extra,
  });
  const notes = (piece: ReturnType<typeof makePiece>) =>
    new TimelineBuilder(piece).build().notes.map((n) => [n.startSec, n.durationSec].map((x) => Math.round(x * 1000) / 1000));

  it("makes a pair of eighths long and short, and leaves the quarter after them alone", () => {
    const straight = makePiece({ bars: [eighths()], sections: [[[0, 0]]] });
    const swung = makePiece({ bars: [eighths({ swing: swing(TRIPLET) })], sections: [[[0, 0]]] });
    expect(notes(straight)).toEqual([[0, 0.25], [0.25, 0.25], [0.5, 0.5]]);
    expect(notes(swung)).toEqual([[0, 0.333], [0.333, 0.167], [0.5, 0.5]]);
  });

  it("does not change how long a bar is, and goes on into the bars after the mark", () => {
    const piece = makePiece({ bars: [eighths({ swing: swing(TRIPLET) }), eighths()], sections: [[[0, 1]]] });
    const timeline = new TimelineBuilder(piece).build();
    expect(timeline.spans.map((s) => [s.startSec, s.endSec])).toEqual([[0, 2], [2, 4]]);
    expect(notes(piece).slice(3)).toEqual([[2, 0.333], [2.333, 0.167], [2.5, 0.5]]); // bar 2 has no mark of its own
  });

  it("swings sixteenths within the eighth, and chord symbols with the notes", () => {
    const piece = makePiece({
      bars: [
        {
          notes: { T0: [[60, 0, 0.25], [62, 0.25, 0.25]] },
          swing: swing(TRIPLET, "sixteenth"),
          chords: [[0.25, "G"]],
        },
      ],
      sections: [[[0, 0]]],
    });
    expect(notes(piece)).toEqual([[0, 0.167], [0.167, 0.083]]);
    expect(new TimelineBuilder(piece).build().chords[0]!.startSec).toBeCloseTo(0.167);
  });

  it("plays triplets as written while the eighths next to them swing, each voice by itself", () => {
    const third = 1 / 3;
    const piece = makePiece({
      tracks: ["T0", "T1"],
      bars: [
        {
          swing: swing(TRIPLET),
          notes: {
            // T0: a triplet in beat 1, then two eighths in beat 2. T1: two eighths in beat 1 (swung, whatever T0 does)
            T0: [[60, 0, third], [62, third, third], [64, 2 * third, third], [65, 1, 0.5], [67, 1.5, 0.5]],
            T1: [[48, 0, 0.5], [50, 0.5, 0.5]],
          },
        },
      ],
      sections: [[[0, 0]]],
    });
    const rounded = (trackId: string) =>
      new TimelineBuilder(piece).build().notesFor(trackId).map((n) => [n.startSec, n.durationSec].map((x) => Math.round(x * 1000) / 1000));
    expect(rounded("T0")).toEqual([[0, 0.167], [0.167, 0.167], [0.333, 0.167], [0.5, 0.333], [0.833, 0.167]]);
    expect(rounded("T1")).toEqual([[0, 0.333], [0.333, 0.167]]);
  });

  it("keeps a tied note joined across the swing", () => {
    const piece = makePiece({
      bars: [{ notes: { T0: [[60, 0.5, 0.5], [60, 1, 1, true]] }, swing: swing(TRIPLET) }],
      sections: [[[0, 0]]],
    });
    expect(notes(piece)).toEqual([[0.333, 0.667]]); // one note from the swung "and" of beat 1 through beat 2
  });
});
