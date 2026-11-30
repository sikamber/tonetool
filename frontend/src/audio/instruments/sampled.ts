import { SampleLoader, Scheduler, type Smplr } from "smplr";
import { fetchSample } from "./samples";
import type { Instrument, InstrumentVoice, NoteEvent } from "./types";

/** Velocity of a struck note, and of one that joins a held note. Both fall in one piano sample layer. */
export const STRIKE_VELOCITY = 80;
export const JOINED_VELOCITY = 70;

/** smplr only starts a note once it is this close; we schedule ahead ourselves, so want "always". */
const DISPATCH_IMMEDIATELY_MS = 1e9;

/** The smplr options every sampled instrument is built with. */
export interface SamplerOptions {
  destination: AudioNode;
  loader: SampleLoader;
  scheduler: Scheduler;
}

const loaders = new WeakMap<BaseAudioContext, SampleLoader>();

/** One loader per audio context, so an instrument's samples are downloaded and decoded once, however many voices use it. */
function loaderFor(ctx: BaseAudioContext): SampleLoader {
  let loader = loaders.get(ctx);
  if (!loader) loaders.set(ctx, (loader = SampleLoader(ctx, { storage: { fetch: fetchSample } })));
  return loader;
}

/**
 * An instrument played from samples with smplr. `level` is a gain that makes the instruments about
 * equally loud (measured by rendering a held note of each): switching should change the timbre, not the volume.
 *
 * Every voice has its own smplr instrument, but they all use the same samples. The loader only
 * remembers a sample once it has arrived, so voices that started loading together would each
 * download all of them. So the first voice of an instrument loads, and the others begin once it is
 * done and find everything in the loader.
 */
export class SampledInstrument implements Instrument {
  private readonly firstLoad = new WeakMap<BaseAudioContext, Promise<unknown>>();

  constructor(
    readonly id: string,
    readonly label: string,
    private readonly level: number,
    private readonly build: (ctx: BaseAudioContext, options: SamplerOptions) => Smplr,
  ) {}

  create(ctx: BaseAudioContext, destination: AudioNode): InstrumentVoice {
    const trim = ctx.createGain();
    trim.gain.value = this.level;
    trim.connect(destination);
    const build = () =>
      this.build(ctx, {
        destination: trim,
        loader: loaderFor(ctx),
        scheduler: Scheduler(ctx, { lookaheadMs: DISPATCH_IMMEDIATELY_MS }),
      });
    const earlier = this.firstLoad.get(ctx);
    const voice = new SampledVoice(build, trim, earlier ?? Promise.resolve());
    if (!earlier) this.firstLoad.set(ctx, voice.ready.catch(() => {})); // if it failed, the next voice tries again
    return voice;
  }
}

class SampledVoice implements InstrumentVoice {
  readonly ready: Promise<void>;
  private sampler: Smplr | null = null;
  private loaded = false;
  private disposed = false;

  constructor(
    build: () => Smplr,
    private readonly trim: GainNode,
    after: Promise<unknown>,
  ) {
    this.ready = after
      .catch(() => {})
      .then(() => {
        if (this.disposed) return;
        this.sampler = build();
        return this.sampler.ready;
      })
      .then(() => {
        this.loaded = true;
      });
    // reported by whoever awaits `ready` (an export says why it failed); live playback has nobody to tell, so say it in the console
    this.ready.catch((error) => console.error("an instrument could not be loaded:", error));
  }

  play(note: NoteEvent): void {
    const start = () =>
      this.sampler?.start({
        note: note.pitch,
        time: note.when,
        duration: note.duration,
        velocity: note.attack ? STRIKE_VELOCITY : JOINED_VELOCITY,
      });
    // Once loaded, schedule at once: an OfflineAudioContext needs everything scheduled before it renders.
    if (this.loaded) start();
    else void this.ready.then(start, () => {});
  }

  stop(): void {
    this.sampler?.stop();
  }

  dispose(): void {
    this.disposed = true;
    this.sampler?.dispose();
    this.trim.disconnect();
  }
}
