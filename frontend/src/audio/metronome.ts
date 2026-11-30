import type { Beat } from "../music/timeline";

const CLICK_SECONDS = 0.04;
/** The click is a damped tone plus a burst of noise, as short as a woodblock: a click, not a beep. */
const NORMAL = { hz: 1500, decay: 0.004 };
const ACCENT = { hz: 2300, decay: 0.006 };
const NOISE_DECAY = 0.0015;
const LEVEL = 0.5;

/**
 * Plays metronome clicks. Like the instruments it works the same on a live and an offline
 * context. Clicks are only a few milliseconds long, so `stop` just cuts the ones already scheduled.
 */
export class Metronome {
  private readonly normal: AudioBuffer;
  private readonly accent: AudioBuffer;
  private readonly output: GainNode;
  private readonly active = new Set<AudioBufferSourceNode>();

  constructor(
    private readonly ctx: BaseAudioContext,
    destination: AudioNode,
  ) {
    this.normal = this.makeClick(NORMAL);
    this.accent = this.makeClick(ACCENT);
    this.output = ctx.createGain();
    this.output.gain.value = LEVEL;
    this.output.connect(destination);
  }

  click(when: number, accent: boolean): void {
    const source = this.ctx.createBufferSource();
    source.buffer = accent ? this.accent : this.normal;
    source.connect(this.output);
    source.start(when);
    this.active.add(source);
    source.onended = () => {
      this.active.delete(source);
      source.disconnect();
    };
  }

  /** Schedules the clicks of `beats` at their own times (for an offline render). */
  clickAll(beats: readonly Beat[]): void {
    for (const beat of beats) this.click(beat.startSec, beat.accent);
  }

  /** Cuts every click that is playing or scheduled. */
  stop(): void {
    for (const source of this.active) source.stop();
  }

  disconnect(): void {
    this.stop();
    this.output.disconnect();
  }

  private makeClick({ hz, decay }: { hz: number; decay: number }): AudioBuffer {
    const rate = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(1, Math.ceil(CLICK_SECONDS * rate), rate);
    const data = buffer.getChannelData(0);
    let seed = 12345; // the same noise every time, so every click is alike
    for (let i = 0; i < data.length; i++) {
      const t = i / rate;
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const noise = seed / 2 ** 31 - 1;
      data[i] = Math.exp(-t / decay) * 0.8 * Math.sin(2 * Math.PI * hz * t) + Math.exp(-t / NOISE_DECAY) * 0.5 * noise;
    }
    return buffer;
  }
}
