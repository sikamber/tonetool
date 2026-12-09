export interface PitchPoint {
  /** Position in the piece, in seconds. */
  sec: number;
  /** Fractional MIDI note number. */
  midi: number;
}

/** Silence longer than this (seconds) ends a line; a shorter dropout is bridged. */
const MAX_GAP = 0.08;

/**
 * What was sung, as lines over the time of the piece: one run of points for each stretch of
 * continuous singing. Points are kept at the position in the piece where they were sung, so going back
 * (a seek, a loop, stop and play) replaces what lay ahead of that position.
 */
export class PitchTrace {
  private readonly runs: PitchPoint[][] = [];

  get lines(): readonly (readonly PitchPoint[])[] {
    return this.runs;
  }

  add(sec: number, midi: number): void {
    this.dropFrom(sec);
    const run = this.runs.at(-1);
    const last = run?.at(-1);
    if (run && last && sec - last.sec <= MAX_GAP) run.push({ sec, midi });
    else this.runs.push([{ sec, midi }]);
  }

  clear(): void {
    this.runs.length = 0;
  }

  /** Forget the points at or after `sec`: the music is being sung over again from there. */
  private dropFrom(sec: number): void {
    for (let run = this.runs.at(-1); run; run = this.runs.at(-1)) {
      while (run.length > 0 && run.at(-1)!.sec >= sec) run.pop();
      if (run.length > 0) return;
      this.runs.pop();
    }
  }
}
