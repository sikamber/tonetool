const A4_MIDI = 69;
const A4_FREQUENCY = 440;

/** Fractional MIDI note number: 69 is A4, and 0.01 is one cent. */
export function frequencyToMidi(frequency: number): number {
  return A4_MIDI + 12 * Math.log2(frequency / A4_FREQUENCY);
}

/** Odd, so the median is always a real measurement. About 50 ms at a 512-sample hop. */
const MEDIAN_FRAMES = 5;
/** Unvoiced frames after which the history is dropped, so the next note starts afresh. */
const MAX_UNVOICED_FRAMES = 3;

/**
 * Turns the per-frame frequencies of a `PitchEstimator` into a steady pitch for drawing as a line. The
 * median filter rejects single-frame octave errors but, unlike a note tracker, does not snap to
 * semitones: the line should show the slides and the vibrato.
 */
export class PitchSmoother {
  private recent: number[] = [];
  private unvoiced = 0;

  /** The smoothed pitch as a fractional MIDI number, or null if this frame has no clear pitch. */
  update(frequency: number | null): number | null {
    if (frequency === null) {
      if (++this.unvoiced > MAX_UNVOICED_FRAMES) this.recent = [];
      return null;
    }
    this.unvoiced = 0;
    this.recent.push(frequencyToMidi(frequency));
    if (this.recent.length > MEDIAN_FRAMES) this.recent.shift();
    const sorted = [...this.recent].sort((a, b) => a - b);
    return sorted[sorted.length >> 1]!;
  }
}
