// Runs on the audio thread. It only copies samples out, because blocking here
// would cause dropouts; pitch detection happens on the main thread.

declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: unknown): void;

/** About 11 ms at 48 kHz, which sets the rate of pitch updates. */
const HOP_SIZE = 512;

class CaptureProcessor extends AudioWorkletProcessor {
  private hop = new Float32Array(HOP_SIZE);
  private filled = 0;

  process(inputs: Float32Array[][]): boolean {
    // The input has no channels until the mic stream delivers audio.
    const samples = inputs[0]?.[0];
    if (!samples) {
      return true;
    }

    let offset = 0;
    while (offset < samples.length) {
      const count = Math.min(samples.length - offset, HOP_SIZE - this.filled);
      this.hop.set(samples.subarray(offset, offset + count), this.filled);
      this.filled += count;
      offset += count;

      if (this.filled === HOP_SIZE) {
        this.port.postMessage(this.hop, [this.hop.buffer]);
        this.hop = new Float32Array(HOP_SIZE);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor("capture", CaptureProcessor);

export {};
