import { PitchEstimator, WINDOW_SIZE } from "../pitch/pitchEstimator";
import { PitchSmoother } from "../pitch/pitchSmoother";
import { startMicrophone, type MicrophoneSession } from "./microphone";

/**
 * Listens to the microphone and reports the pitch of the voice about every 11 ms. The browser asks for
 * the microphone in `start`, and not before.
 */
export class PitchListener {
  private constructor(private readonly session: MicrophoneSession) {}

  /**
   * `onPitch` gets the pitch as a fractional MIDI number (null where there is no clear pitch) and how many
   * seconds ago the middle of the sound it was measured on was heard.
   */
  static async start(onPitch: (midi: number | null, age: number) => void): Promise<PitchListener> {
    const window = new Float32Array(WINDOW_SIZE);
    const smoother = new PitchSmoother();
    let estimator: PitchEstimator | null = null;
    let filled = 0;

    const session = await startMicrophone((samples) => {
      // Slide the window along, keeping the newest samples at the end.
      window.copyWithin(0, samples.length);
      window.set(samples, WINDOW_SIZE - samples.length);
      filled = Math.min(filled + samples.length, WINDOW_SIZE);
      if (estimator && filled === WINDOW_SIZE) {
        onPitch(smoother.update(estimator.estimate(window)), WINDOW_SIZE / 2 / estimator.sampleRate);
      }
    });
    estimator = new PitchEstimator(session.sampleRate);
    return new PitchListener(session);
  }

  stop(): Promise<void> {
    return this.session.stop();
  }
}
