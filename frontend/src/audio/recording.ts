import type { StretchNode } from "signalsmith-stretch";

export type RecordingStatus = "loading" | "ready" | "failed";

/**
 * Where a recording starts for playback that begins at `position` (seconds on the piece's timeline), given
 * that the piece's first bar is `offset` seconds into the recording: how long to wait before it starts
 * sounding (in real time) and where in the file it starts. Null if the recording has already ended by then.
 *
 * `speed` is how many seconds of the recording go by in a second of playback: 1 when it runs as it is, 0.5
 * when it is slowed to half. `position` is in playback time, so it counts for `speed` seconds of the file each.
 */
export function placeRecording(position: number, offset: number, duration: number, speed = 1): { delay: number; from: number } | null {
  const at = offset + position * speed; // the position in the file
  if (at >= duration) return null;
  return at >= 0 ? { delay: 0, from: at } : { delay: -at / speed, from: 0 };
}

/**
 * A piece's recording as one more source on the player's clock: fetched and decoded once, then started
 * wherever playback starts. It is as long as it is, so it needs no scheduling ahead, only a start and a stop.
 * The level is its own (volume and mute), not part of the voices' balance.
 *
 * At its own speed it plays as a plain buffer source (exactly as recorded). At any other it goes through
 * Signalsmith Stretch, an AudioWorklet that changes the speed and keeps the pitch; that is loaded in the
 * background once the file is decoded (`stretcher` says how it went), and only then can the recording be
 * slowed down or sped up.
 */
export class Recording {
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  private stretcherNode: StretchNode | null = null;
  private stretching = false; // the stretch node was told to play and has not been stopped
  private readonly output: GainNode;
  private disposed = false;
  status: RecordingStatus = "loading";
  /** Whether the recording can be played at another speed than its own. */
  stretcher: RecordingStatus = "loading";

  /** Resolves when loading is over, whether it worked or not (see `status` and `stretcher`). */
  readonly settled: Promise<void>;

  /**
   * `onChange` is called when loading finishes or fails. `stretch: false` leaves the stretcher out, for a
   * recording that is only ever played at its own speed.
   */
  constructor(
    private readonly ctx: BaseAudioContext,
    destination: AudioNode,
    url: string,
    private readonly onChange: () => void = () => {},
    private readonly stretch = true,
  ) {
    this.output = ctx.createGain();
    this.output.connect(destination);
    this.settled = this.load(url);
  }

  get ready(): boolean {
    return this.status === "ready";
  }

  /** Whether it can sound at this `speed` (see `placeRecording`) now. */
  canPlayAt(speed: number): boolean {
    return this.ready && (speed === 1 || this.stretcher === "ready");
  }

  /** Whether it has been started and has not been stopped (it may have played to the end). */
  get started(): boolean {
    return this.source !== null || this.stretching;
  }

  /** Sound from the piece's position `position`, which is the audio clock's time `when`, at `speed` (see `placeRecording`). */
  start(when: number, position: number, offset: number, speed = 1): void {
    this.stop();
    if (!this.buffer || !this.canPlayAt(speed)) return;
    const placed = placeRecording(position, offset, this.buffer.duration, speed);
    if (!placed) return;
    if (speed !== 1) {
      this.stretcherNode!.schedule({ output: when + placed.delay, active: true, input: placed.from, rate: speed });
      this.stretching = true;
      return;
    }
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
    if (this.stretching) this.stretcherNode?.stop();
    this.stretching = false;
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

  /** Set the level (0 to 1; 0 when muted), smoothed so it does not click unless `immediate` (for the start of an offline render). */
  setLevel(level: number, immediate = false): void {
    if (immediate) this.output.gain.setValueAtTime(level, this.ctx.currentTime);
    else this.output.gain.setTargetAtTime(level, this.ctx.currentTime, 0.01);
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
    this.stretcherNode?.disconnect();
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
      this.onChange();
      if (this.stretch) await this.prepareStretch(buffer);
    } catch (error) {
      if (this.disposed) return;
      console.error("the recording could not be loaded", error);
      this.status = "failed";
      this.stretcher = "failed";
    }
    this.onChange();
  }

  /** Load the stretcher and give it the recording; a recording is still played at its own speed if this fails. */
  private async prepareStretch(buffer: AudioBuffer): Promise<void> {
    try {
      const { default: createStretch } = await import("signalsmith-stretch");
      // the default options: one input (left unconnected), since the library fails while idle on a node without one
      const node = await createStretch(this.ctx);
      if (this.disposed) {
        node.disconnect();
        return;
      }
      node.connect(this.output);
      const left = buffer.getChannelData(0).slice(); // copies, which go to the worklet (a mono recording is sent as both sides)
      const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1).slice() : left.slice();
      await node.addBuffers([left, right], [left.buffer, right.buffer]);
      if (this.disposed) {
        node.disconnect();
        return;
      }
      this.stretcherNode = node;
      this.stretcher = "ready";
    } catch (error) {
      if (this.disposed) return;
      console.error("the recording could not be prepared for other speeds", error);
      this.stretcher = "failed";
    }
  }
}
