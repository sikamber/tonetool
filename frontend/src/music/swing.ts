import type { Measure, Piece, Swing } from "../api/types";
import { beatLength } from "./meter";

/** Notes played as written. */
export const STRAIGHT: Swing = { amount: 0.5, unit: "eighth" };

/** The swing of every measure: its own mark, else that of the measure before in notated order (straight before the first). */
export function measureSwings(piece: Piece): Swing[] {
  let current: Swing = STRAIGHT;
  return piece.measures.map((measure) => {
    current = measure.swing ?? current;
    return current;
  });
}

/**
 * Where a point in a stretch of music falls when pairs of notes swing, in quarter notes.
 *
 * The music is cut into stretches of `block` quarter notes from the start (a beat for swung eighths, an
 * eighth for swung sixteenths). In each, the first half of the written time is stretched to `amount` of it
 * and the second half squeezed into the rest, so a pair of equal notes becomes long and short (0.667: 2:1) and
 * anything inside a half (a run of 16ths in a swung eighth, a triplet) is stretched or squeezed with it. The
 * stretches themselves, and the barlines, do not move.
 */
export function swingWarp(position: number, amount: number, block: number): number {
  const index = Math.floor(position / block + 1e-9);
  const within = position / block - index; // 0 to 1 through the stretch
  const warped = within < 0.5 ? within * (amount / 0.5) : amount + (within - 0.5) * ((1 - amount) / 0.5);
  return (index + warped) * block;
}

/**
 * Whether a point in time, in quarter notes on the beat grid, is where binary music puts notes: a multiple of
 * a 64th note (a sixteenth of a quarter). Triplets (a third or a sixth of a beat) and quintuplets are not.
 */
const onBinaryGrid = (grid: number): boolean => Math.abs(grid * 16 - Math.round(grid * 16)) < 0.02;

/**
 * A function that turns a time in a measure, in written quarter notes from its start, into the time it is
 * played at under `swing` (the identity where nothing swings).
 *
 * `positions` are the times in the measure where the music that is being played starts and ends notes (one
 * voice's, say). A beat (or eighth, for swung sixteenths) in which any of them is not binary, a triplet or a
 * quintuplet, is not swung at all: the notes of a tuplet are meant to be evenly spaced, and swinging them would
 * squeeze and stretch them. Beats around it still swing.
 *
 * Swung eighths need a meter that beats in simple units (not 6/8, 12/8: their eighths already go in threes);
 * swung sixteenths swing within each eighth, in any meter. A pickup measure (the first one, when it is
 * shorter than a full bar) starts partway through the beat grid, so its notes are warped as the end of a bar.
 */
export function measureWarp(
  measure: Pick<Measure, "index" | "length" | "beats_per_bar" | "beat_unit">,
  swing: Swing,
  positions: readonly number[] = [],
): (quarters: number) => number {
  if (swing.amount <= STRAIGHT.amount) return (quarters) => quarters;
  if (swing.unit === "eighth" && beatLength(measure) === 1.5) return (quarters) => quarters; // compound meter
  const block = swing.unit === "eighth" ? 1 : 0.5;
  const fullBar = (measure.beats_per_bar * 4) / measure.beat_unit;
  const shift = measure.index === 0 ? Math.max(0, fullBar - measure.length) : 0;
  const stretch = (grid: number) => Math.floor(grid / block + 1e-9); // which beat (or eighth) a point is in
  const tuplets = new Set(positions.filter((p) => !onBinaryGrid(p + shift)).map((p) => stretch(p + shift)));
  return (quarters) => {
    const grid = quarters + shift;
    return tuplets.has(stretch(grid)) ? quarters : swingWarp(grid, swing.amount, block) - shift;
  };
}
