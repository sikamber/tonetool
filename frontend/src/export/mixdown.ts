import { Metronome } from "../audio/metronome";
import { Recording } from "../audio/recording";
import { VoiceChannel, type VoiceSettings } from "../audio/voiceChannel";
import type { Timeline } from "../music/timeline";
import { limitPeak, type Pcm } from "./encoders";

/** The piece's recording as a file takes it: where it comes from, how it sits on the timeline, and how loud and where in the stereo image. */
export interface RecordingPart {
  url: string;
  /** Seconds into the file at which the piece begins (`PieceAudio.offset_sec`). */
  offset: number;
  /** Seconds of the file per second of the render: the tempo scale over the file's own (see `placeRecording`). */
  speed: number;
  /** The level, 0 and up: the recording's volume in the mix times its gain. */
  level: number;
  pan: number;
}

/**
 * Renders a timeline with a given mix to audio, faster than real time, using the same instruments
 * and voice channels as live playback.
 *
 * Unlike live playback there is no 1/sqrt(n) headroom on the output. The
 * result is only scaled down if it would clip, so a solo voice is quieter than the tutti.
 */
export class Mixdown {
  static readonly SAMPLE_RATE = 44100;
  /** Room after the last note for instrument release tails. All files get it, so lengths match. */
  static readonly TAIL_SEC = 0.5;

  constructor(private readonly timeline: Timeline) {}

  /**
   * `metronome` adds a click on every beat; `recording` mixes in the piece's recording; `volume` (0 to 1) is
   * the person's total volume, applied last.
   */
  async render(voices: readonly VoiceSettings[], metronome = false, volume = 1, recording: RecordingPart | null = null): Promise<Pcm> {
    const sampleRate = Mixdown.SAMPLE_RATE;
    const frames = Math.ceil((this.timeline.duration + Mixdown.TAIL_SEC) * sampleRate);
    const ctx = new OfflineAudioContext(2, frames, sampleRate);
    for (const voice of voices) {
      if (voice.muted || voice.volume <= 0) continue;
      const channel = new VoiceChannel(ctx, voice, ctx.destination);
      await channel.ready(); // sampled instruments must be loaded before notes are scheduled
      for (const note of this.timeline.notesFor(voice.trackId)) {
        channel.play({ pitch: note.pitch, when: note.startSec, duration: note.durationSec, attack: note.attack });
      }
    }
    if (recording && recording.level > 0) await this.addRecording(ctx, recording);
    if (metronome) new Metronome(ctx, ctx.destination).clickAll(this.timeline.beats);
    const buffer = await ctx.startRendering();
    const pcm: Pcm = {
      sampleRate,
      channels: [buffer.getChannelData(0), buffer.getChannelData(1)],
    };
    limitPeak(pcm);
    if (volume !== 1) for (const channel of pcm.channels) for (let i = 0; i < channel.length; i++) channel[i]! *= volume;
    return pcm;
  }

  /**
   * Where a recording goes to be at `pan`: straight to the output when centred. Otherwise it is made mono first, because
   * a stereo panner moves the whole left channel into the right one at full pan, which would be twice as loud as the
   * voices that sit there; as mono it keeps the level of what is in the middle of it, as they do.
   */
  private panned(ctx: OfflineAudioContext, pan: number): AudioNode {
    if (pan === 0) return ctx.destination;
    const mono = ctx.createGain();
    mono.channelCount = 1;
    mono.channelCountMode = "explicit";
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    mono.connect(panner).connect(ctx.destination);
    return mono;
  }

  /** Fetch and decode the recording (and prepare the stretcher, unless it is at its own speed) and start it with the piece. */
  private async addRecording(ctx: OfflineAudioContext, part: RecordingPart): Promise<void> {
    const recording = new Recording(ctx, this.panned(ctx, part.pan), part.url, () => {}, part.speed !== 1);
    await recording.settled;
    if (recording.status !== "ready") throw new Error("the recording could not be loaded");
    if (!recording.canPlayAt(part.speed)) throw new Error("the recording could not be stretched to this tempo");
    recording.setLevel(part.level, true);
    recording.start(0, 0, part.offset, part.speed);
  }
}
