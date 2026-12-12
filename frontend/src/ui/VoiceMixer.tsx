import type { Piece } from "../api/types";
import { useT } from "../i18n/I18nProvider";
import { hasMessage, type Translate } from "../i18n/translate";
import { usePlayerState } from "../audio/hooks";
import { INSTRUMENTS } from "../audio/instruments";
import { Mixes, recordingCap, type MixKind } from "../audio/mixes";
import type { Player } from "../audio/player";
import { useFocusVoice } from "./focusVoice";

/** An instrument by its translated name, or the name it was given if it has none. */
const instrumentLabel = (instrument: { id: string; label: string }, t: Translate): string => {
  const key = `instrument.${instrument.id}`;
  return hasMessage(key) ? t(key) : instrument.label;
};

const panLabel = (pan: number, t: Translate): string =>
  Math.abs(pan) < 0.05 ? t("pan.center") : `${Math.abs(Math.round(pan * 100))}${pan < 0 ? t("pan.left") : t("pan.right")}`;

/** The mix shortcuts, in the order they are shown: what each does is in its tooltip. */
export const MIX_SHORTCUTS: readonly MixKind[] = ["solo", "prominent", "stereo", "even", "missing"];

/**
 * Volume, pan, instrument and mute of every voice, one to a row (shown in a popup of the playback bar),
 * under buttons that set them all at once around the voice in focus: solo, predominant, stereo, even and
 * missing. The mixes are those of the practice set, which uses the same rules.
 */
export function VoiceMixer({ piece, player }: { piece: Piece; player: Player }) {
  const t = useT();
  const { voices, masterVolume, recording, tempoScale } = usePlayerState(player);
  const stretched = Math.abs(tempoScale / (piece.audio?.tempo_scale ?? 1) - 1) > 1e-9; // the recording is not at its own speed
  const recordingMax = recordingCap(voices); // the recording is never louder than the voices are on average
  const labels = new Map(piece.tracks.map((t) => [t.id, t.label]));
  const { focus } = useFocusVoice(piece);
  const focusLabel = labels.get(focus) ?? focus;
  const hasChoice = INSTRUMENTS.length > 1; // with one instrument there is nothing to choose
  const mixes = new Mixes(piece.tracks.map((t) => t.id));

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-zinc-800 px-3 pt-3 pb-3">
        <label className="flex min-w-0 items-center gap-2 text-xs text-zinc-400" title={t("mixer.totalVolumeHint")}>
          {t("mixer.totalVolume")}
          <input
            type="range"
            aria-label={t("mixer.totalVolume")}
            min={0}
            max={1}
            step={0.01}
            value={masterVolume}
            onChange={(e) => player.setMasterVolume(Number(e.target.value))}
            className="w-40"
          />
          <span className="w-10 font-mono tabular-nums">{Math.round(masterVolume * 100)}%</span>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800 p-3">
        <span className="mr-1 text-xs text-zinc-400">{t("mixer.mixFor", { voice: focusLabel })}</span>
        {MIX_SHORTCUTS.map((kind) => (
          <button
            key={kind}
            type="button"
            title={t(`mix.${kind}.hint`, { voice: focusLabel })}
            onClick={() => player.setVoices(mixes.settings(kind, focus))}
            className="rounded-md border border-zinc-600 px-2.5 py-1 text-sm text-zinc-100 hover:bg-zinc-800"
          >
            {t(`mix.${kind}`)}
          </button>
        ))}
      </div>
      <ul className="divide-y divide-zinc-800">
        {voices.map((voice) => {
          const label = labels.get(voice.trackId) ?? voice.trackId;
          return (
            <li key={voice.trackId} className={`grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 p-3 ${hasChoice ? "sm:grid-cols-[8rem_1fr_1fr_9rem_4rem]" : "sm:grid-cols-[8rem_1fr_1fr_4rem]"}`}>
              <span className="font-medium">{label}</span>
              <label className="col-span-2 flex min-w-0 items-center gap-2 text-xs text-zinc-400 sm:col-span-1">
                <span className="w-7 shrink-0">{t("mixer.vol")}</span>
                <input
                  type="range"
                  aria-label={t("mixer.volumeOf", { voice: label })}
                  min={0}
                  max={1}
                  step={0.01}
                  value={voice.volume}
                  onChange={(e) => player.setVoice(voice.trackId, { volume: Number(e.target.value) })}
                  className="min-w-0 flex-1"
                />
              </label>
              <label className="col-span-2 flex min-w-0 items-center gap-2 text-xs text-zinc-400 sm:col-span-1">
                <span className="w-7 shrink-0">{t("mixer.pan")}</span>
                <input
                  type="range"
                  aria-label={t("mixer.panOf", { voice: label })}
                  min={-1}
                  max={1}
                  step={0.05}
                  value={voice.pan}
                  onChange={(e) => player.setVoice(voice.trackId, { pan: Number(e.target.value) })}
                  onDoubleClick={() => player.setVoice(voice.trackId, { pan: 0 })}
                  className="min-w-0 flex-1"
                />
                <span className="w-8 shrink-0 text-right font-mono tabular-nums">{panLabel(voice.pan, t)}</span>
              </label>
              {hasChoice && (
                <select
                  aria-label={t("mixer.instrumentOf", { voice: label })}
                  value={voice.instrumentId}
                  onChange={(e) => player.setVoice(voice.trackId, { instrumentId: e.target.value })}
                  className="col-span-2 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-sm sm:col-span-1"
                >
                  {INSTRUMENTS.map((instrument) => (
                    <option key={instrument.id} value={instrument.id}>
                      {instrumentLabel(instrument, t)}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                aria-pressed={voice.muted}
                onClick={() => player.setVoice(voice.trackId, { muted: !voice.muted })}
                className={`col-start-2 row-start-1 justify-self-end rounded-md border px-2 py-1 text-sm sm:col-start-auto sm:row-start-auto sm:justify-self-auto ${
                  voice.muted ? "border-red-400 bg-red-400/15 text-red-200" : "border-zinc-700 hover:bg-zinc-800"
                }`}
              >
                {t("mixer.mute")}
              </button>
            </li>
          );
        })}
        {recording && (
          <li className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 p-3 sm:grid-cols-[8rem_1fr_1fr_4rem]">
            <span className="font-medium">{t("mixer.recording")}</span>
            <label className="col-span-2 flex min-w-0 items-center gap-2 text-xs text-zinc-400 sm:col-span-1" title={t("mixer.recordingLimit")}>
              <span className="w-7 shrink-0">{t("mixer.vol")}</span>
              <input
                type="range"
                aria-label={t("mixer.recordingVolume")}
                min={0}
                max={recordingMax}
                step={0.01}
                disabled={recordingMax === 0}
                value={Math.min(recording.volume, recordingMax)}
                onChange={(e) => player.setRecording({ volume: Number(e.target.value) })}
                className="min-w-0 flex-1"
              />
            </label>
            <span className="col-span-2 text-xs text-zinc-400 sm:col-span-1" role="status">
              {(recording.status === "loading" || (recording.status === "ready" && recording.stretcher === "loading" && stretched)) && t("mixer.recordingLoading")}
              {recording.status === "failed" && <span className="text-red-400">{t("mixer.recordingFailed")}</span>}
              {recording.status === "ready" && recording.stretcher === "failed" && stretched && <span className="text-amber-300/80">{t("mixer.recordingTempo")}</span>}
            </span>
            <button
              type="button"
              aria-pressed={recording.muted}
              onClick={() => player.setRecording({ muted: !recording.muted })}
              className={`col-start-2 row-start-1 justify-self-end rounded-md border px-2 py-1 text-sm sm:col-start-auto sm:row-start-auto sm:justify-self-auto ${
                recording.muted ? "border-red-400 bg-red-400/15 text-red-200" : "border-zinc-700 hover:bg-zinc-800"
              }`}
            >
              {t("mixer.mute")}
            </button>
          </li>
        )}
      </ul>
    </>
  );
}
