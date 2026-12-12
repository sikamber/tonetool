declare module "signalsmith-stretch" {
  /** The node `SignalsmithStretch` makes: an AudioWorkletNode that plays buffers it was given at any rate, keeping the pitch. */
  export interface StretchNode extends AudioWorkletNode {
    /** Change what it does at the audio-clock time `output` (default now), dropping changes scheduled after that. */
    schedule(change: { output?: number; active?: boolean; input?: number; rate?: number; semitones?: number }): void;
    /** Add audio (one array per channel, all as long) after what it has; the arrays can be transferred. */
    addBuffers(buffers: Float32Array[], transfer?: Transferable[]): Promise<number>;
    dropBuffers(): Promise<void>;
    stop(when?: number): void;
  }
  export default function SignalsmithStretch(audioContext: BaseAudioContext, options?: AudioWorkletNodeOptions): Promise<StretchNode>;
}
