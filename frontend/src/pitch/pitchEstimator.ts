import { PitchDetector } from "pitchy";

/** About 43 ms at 48 kHz: over three periods of a low E2 (82 Hz). */
export const WINDOW_SIZE = 2048;

const MIN_CLARITY = 0.9;
const MIN_VOLUME_DECIBELS = -45;
/** Roughly a low bass to a high soprano. Anything outside is treated as a bad frame. */
const MIN_FREQUENCY = 65;
const MAX_FREQUENCY = 1400;

export class PitchEstimator {
  private readonly detector = PitchDetector.forFloat32Array(WINDOW_SIZE);

  constructor(readonly sampleRate: number) {
    this.detector.minVolumeDecibels = MIN_VOLUME_DECIBELS;
  }

  /** Returns the frequency in Hz, or null if the window has no clear pitch. */
  estimate(window: Float32Array): number | null {
    const [frequency, clarity] = this.detector.findPitch(window, this.sampleRate);
    if (clarity < MIN_CLARITY || frequency < MIN_FREQUENCY || frequency > MAX_FREQUENCY) {
      return null;
    }
    return frequency;
  }
}
