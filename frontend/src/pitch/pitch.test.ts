import { describe, expect, it } from "vitest";
import { PitchEstimator, WINDOW_SIZE } from "./pitchEstimator";
import { frequencyToMidi, PitchSmoother } from "./pitchSmoother";
import { PitchTrace } from "./pitchTrace";

const SAMPLE_RATE = 48000;

function tone(frequency: number): Float32Array {
  const samples = new Float32Array(WINDOW_SIZE);
  for (let i = 0; i < WINDOW_SIZE; i++) samples[i] = 0.5 * Math.sin((2 * Math.PI * frequency * i) / SAMPLE_RATE);
  return samples;
}

describe("PitchEstimator", () => {
  const estimator = new PitchEstimator(SAMPLE_RATE);

  it.each([110, 261.63, 440, 880])("detects a %f Hz tone", (frequency) => {
    expect(estimator.estimate(tone(frequency))).toBeCloseTo(frequency, 0);
  });

  it("finds no pitch in silence", () => {
    expect(estimator.estimate(new Float32Array(WINDOW_SIZE))).toBeNull();
  });
});

describe("PitchSmoother", () => {
  it("maps A4 to MIDI 69 and keeps the cents", () => {
    expect(frequencyToMidi(440)).toBeCloseTo(69);
    expect(new PitchSmoother().update(440 * 2 ** (30 / 1200))).toBeCloseTo(69.3);
  });

  it("rejects a single octave error", () => {
    const smoother = new PitchSmoother();
    for (let i = 0; i < 4; i++) smoother.update(220);
    expect(smoother.update(440)).toBeCloseTo(57);
  });

  it("reports no pitch for an unvoiced frame and starts afresh after a long one", () => {
    const smoother = new PitchSmoother();
    smoother.update(220);
    expect(smoother.update(null)).toBeNull();
    for (let i = 0; i < 5; i++) smoother.update(null);
    expect(smoother.update(440)).toBeCloseTo(69);
  });
});

describe("PitchTrace", () => {
  it("bridges a short dropout and breaks at a long one", () => {
    const trace = new PitchTrace();
    trace.add(1, 60);
    trace.add(1.05, 60);
    trace.add(2, 62);
    expect(trace.lines.map((line) => line.length)).toEqual([2, 1]);
  });

  it("replaces what lay ahead when the position goes back", () => {
    const trace = new PitchTrace();
    for (const sec of [1, 1.02, 1.04, 3, 3.02]) trace.add(sec, 60);
    trace.add(1.03, 64);
    expect(trace.lines.map((line) => line.map((p) => p.sec))).toEqual([[1, 1.02, 1.03]]);
  });

  it("clears", () => {
    const trace = new PitchTrace();
    trace.add(1, 60);
    trace.clear();
    expect(trace.lines).toEqual([]);
  });
});
