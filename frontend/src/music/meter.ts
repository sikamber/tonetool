import type { Measure } from "../api/types";

/** Length of one metronome beat in quarter notes (compound meters beat in dotted units). */
export function beatLength(measure: Pick<Measure, "beat_unit" | "beats_per_bar">): number {
  if (measure.beat_unit === 8 && measure.beats_per_bar % 3 === 0 && measure.beats_per_bar > 3) {
    return 1.5;
  }
  return 4 / measure.beat_unit;
}
