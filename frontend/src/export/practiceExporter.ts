import { zipSync } from "fflate";
import type { Piece } from "../api/types";
import { audioUrl } from "../api/client";
import { limitedRecordingVolume } from "../audio/mixes";
import type { PlayerState } from "../audio/player";
import { defaultVoices, type VoiceSettings } from "../audio/voiceChannel";
import { TimelineBuilder, type Timeline } from "../music/timeline";
import { encode, MIME, type AudioFormat } from "./encoders";
import { Mixdown, type RecordingPart } from "./mixdown";
import { PracticeSet } from "./practiceSet";

export interface ExportedFile {
  name: string; // including extension
  bytes: Uint8Array;
  mime: string;
}

export type Progress = (done: number, total: number, name: string) => void;

/**
 * Exports a piece as audio files using the player's current settings.
 *
 * `single` is the mix as it sounds right now (every voice's volume, pan, mute and instrument, at
 * the current tempo and total volume, with the metronome if it is on, and the piece's recording if it has one and it is not muted). `zip` is the same set of files as `tonetool practice`: tutti plus each voice
 * solo / prominent / stereo / missing. It ignores the player's settings and always uses the defaults (as
 * notated tempo, default instrument), so the set is the same whatever the mixer looks like.
 */
export class PracticeExporter {
  /** `pieceId` is where the piece's recording is fetched from. */
  constructor(
    private readonly piece: Piece,
    private readonly pieceId: string,
  ) {}

  async single(state: PlayerState, format: AudioFormat): Promise<ExportedFile> {
    const name = `${new PracticeSet(this.piece, state.voices).prefix}_mix`;
    const level = state.recording && !state.recording.muted ? limitedRecordingVolume(state.recording.volume, state.voices) : 0; // as it sounds
    const recording = this.recording({ volume: level, pan: 0 }, state.tempoScale);
    return this.renderFile(this.timeline(state), state.voices, name, format, state.metronome, state.masterVolume, recording);
  }

  async zip(format: AudioFormat, onProgress?: Progress): Promise<ExportedFile> {
    const set = new PracticeSet(this.piece, defaultVoices(this.piece));
    const files = set.files();
    const timeline = new TimelineBuilder(this.piece).build();
    const entries: Record<string, [Uint8Array, { level: 0 }]> = {};
    for (const [i, file] of files.entries()) {
      onProgress?.(i, files.length, file.name);
      const exported = await this.renderFile(timeline, file.voices, file.name, format, false, 1, this.recording(file.recording, 1));
      entries[exported.name] = [exported.bytes, { level: 0 }]; // audio is already compressed: just store
    }
    onProgress?.(files.length, files.length, "");
    return { name: `${set.prefix}_practice.zip`, bytes: zipSync(entries), mime: MIME.zip };
  }

  /** The recording as it goes into a file with this `mix` of it at this tempo scale; null if the piece has none or the file leaves it out. */
  private recording(mix: { volume: number; pan: number } | null, tempoScale: number): RecordingPart | null {
    const audio = this.piece.audio;
    if (!audio || !mix) return null;
    const speed = tempoScale / (audio.tempo_scale ?? 1);
    return {
      url: audioUrl(this.pieceId, audio.filename),
      offset: audio.offset_sec,
      speed: Math.abs(speed - 1) < 1e-9 ? 1 : speed,
      level: mix.volume * audio.gain,
      pan: mix.pan,
    };
  }

  private timeline(state: PlayerState): Timeline {
    return new TimelineBuilder(this.piece, state.tempoScale).build();
  }

  private async renderFile(
    timeline: Timeline,
    voices: readonly VoiceSettings[],
    name: string,
    format: AudioFormat,
    metronome = false,
    volume = 1,
    recording: RecordingPart | null = null,
  ): Promise<ExportedFile> {
    const pcm = await new Mixdown(timeline).render(voices, metronome, volume, recording);
    return { name: `${name}.${format}`, bytes: await encode(pcm, format), mime: MIME[format] };
  }
}

/** Hand a file to the browser's download mechanism. */
export function downloadFile(file: ExportedFile): void {
  const url = URL.createObjectURL(new Blob([file.bytes as BlobPart], { type: file.mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
