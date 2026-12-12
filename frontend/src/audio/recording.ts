export type RecordingStatus = "loading" | "ready" | "failed";

/**
 * Where a recording starts for playback that begins at `position` (seconds on the piece's timeline), given
 * that the piece's first bar is `offset` seconds into the recording: how long to wait before it starts
 * sounding and where in the file it starts. Null if the recording has already ended by then.
 */
export function placeRecording(position: number, offset: number, duration: number): { delay: number; from: number } | null {
  const at = position + offset; // the position in the file
  if (at >= duration) return null;
  return at >= 0 ? { delay: 0, from: at } : { delay: -at, from: 0 };
}

/**
 * A piece's recording as one more source on the player's clock: fetched and decoded once, then started
 * wherever playback starts. It is as long as it is, so it needs no scheduling ahead, only a start and a stop.
 * The level is its own (volume and mute), not part of the voices' balance.
 */
export class Recording {
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  private readonly output: GainNode;
  private disposed = false;
  status: RecordingStatus = "loading";

  /** `onChange` is called when loading finishes or fails. */
  constructor(
    private readonly ctx: AudioContext,
    destination: AudioNode,
    url: string,
    private readonly onChange: () => void,
  ) {
    this.output = ctx.createGain();
    this.output.connect(destination);
    void this.load(url);
  }

  get ready(): boolean {
    return this.status === "ready";
  }

  /** Sound from the piece's position `position`, which is the audio clock's time `when`. */
  start(when: number, position: number, offset: number): void {
    this.stop();
    if (!this.buffer) return;
    const placed = placeRecording(position, offset, this.buffer.duration);
    if (!placed) return;
    const source = this.ctx.createBufferSource();
    source.buffer = this.buffer;
    source.connect(this.output);
    source.start(when + placed.delay, placed.from);
    source.onended = () => {
      source.disconnect();
      if (this.source === source) this.source = null;
    };
    this.source = source;
  }

  stop(): void {
    const source = this.source;
    this.source = null;
    if (!source) return;
    source.onended = null;
    try {
      source.stop();
    } catch {
      // never started: nothing to stop
    }
    source.disconnect();
  }

  /** Set the level (0 to 1; 0 when muted), smoothed so it does not click. */
  setLevel(level: number): void {
    this.output.gain.setTargetAtTime(level, this.ctx.currentTime, 0.01);
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
    this.output.disconnect();
  }

  private async load(url: string): Promise<void> {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      const buffer = await this.ctx.decodeAudioData(await response.arrayBuffer());
      if (this.disposed) return;
      this.buffer = buffer;
      this.status = "ready";
    } catch (error) {
      if (this.disposed) return;
      console.error("the recording could not be loaded", error);
      this.status = "failed";
    }
    this.onChange();
  }
}
