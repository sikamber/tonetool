import captureWorkletUrl from "./capture.worklet.ts?worker&url";

export interface MicrophoneSession {
  sampleRate: number;
  stop(): Promise<void>;
}

/** Starts capturing the default input. Must be called from a user gesture. */
export async function startMicrophone(
  onSamples: (samples: Float32Array) => void,
): Promise<MicrophoneSession> {
  const stream = await navigator.mediaDevices.getUserMedia({
    // These are tuned for speech and can distort sustained notes.
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });

  try {
    const context = new AudioContext({ latencyHint: "interactive" });
    await context.audioWorklet.addModule(captureWorkletUrl);

    const source = context.createMediaStreamSource(stream);
    const capture = new AudioWorkletNode(context, "capture", { numberOfInputs: 1 });
    capture.port.onmessage = (event: MessageEvent<Float32Array>) => onSamples(event.data);

    // The destination keeps the node running. The processor writes nothing to its
    // output, so the mic is not played back.
    source.connect(capture).connect(context.destination);
    await context.resume();

    return {
      sampleRate: context.sampleRate,
      async stop() {
        capture.port.onmessage = null;
        stream.getTracks().forEach((track) => track.stop());
        await context.close();
      },
    };
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop());
    throw error;
  }
}
