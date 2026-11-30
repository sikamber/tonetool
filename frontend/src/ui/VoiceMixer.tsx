import type { Piece } from "../api/types";
import { usePlayerState } from "../audio/hooks";
import { INSTRUMENTS } from "../audio/instruments";
import { Mixes, type MixKind } from "../audio/mixes";
import type { Player } from "../audio/player";
import { useFocusVoice } from "./focusVoice";

const panLabel = (pan: number): string =>
  Math.abs(pan) < 0.05 ? "C" : `${Math.abs(Math.round(pan * 100))}${pan < 0 ? "L" : "R"}`;

/** The mix shortcuts, in the order they are shown: what each does is in its tooltip. */
const SHORTCUTS: readonly { kind: MixKind; label: string; hint: (voice: string) => string }[] = [
  { kind: "solo", label: "Solo", hint: (voice) => `${voice} alone` },
  { kind: "prominent", label: "Predominant", hint: (voice) => `${voice} at full volume, the others quiet` },
  { kind: "stereo", label: "Stereo", hint: (voice) => `${voice} on the left, the others on the right` },
  { kind: "even", label: "Even", hint: () => "Every voice at full volume, in the middle" },
  { kind: "missing", label: "Missing", hint: (voice) => `Every voice at full volume, in the middle, except ${voice}: what you sing along to` },
];

/**
 * Volume, pan, instrument and mute of every voice, one to a row (shown in a popup of the playback bar),
 * under buttons that set them all at once around the voice in focus: solo, predominant, stereo, even and
 * missing. The mixes are those of the practice set, which uses the same rules.
 */
export function VoiceMixer({ piece, player }: { piece: Piece; player: Player }) {
  const { voices, masterVolume } = usePlayerState(player);
  const labels = new Map(piece.tracks.map((t) => [t.id, t.label]));
  const { focus } = useFocusVoice(piece);
  const focusLabel = labels.get(focus) ?? focus;
  const hasChoice = INSTRUMENTS.length > 1; // with one instrument there is nothing to choose
  const mixes = new Mixes(piece.tracks.map((t) => t.id));

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-zinc-800 px-3 pt-3 pb-3">
        <label className="flex min-w-0 items-center gap-2 text-xs text-zinc-400" title="Everything, louder or quieter, without changing the balance between the voices">
          Total volume
          <input
            type="range"
            aria-label="Total volume"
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
        <span className="mr-1 text-xs text-zinc-400">Mix for {focusLabel}</span>
        {SHORTCUTS.map(({ kind, label, hint }) => (
          <button
            key={kind}
            type="button"
            title={hint(focusLabel)}
            onClick={() => player.setVoices(mixes.settings(kind, focus))}
            className="rounded-md border border-zinc-600 px-2.5 py-1 text-sm text-zinc-100 hover:bg-zinc-800"
          >
            {label}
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
                <span className="w-7 shrink-0">Vol</span>
                <input
                  type="range"
                  aria-label={`${label} volume`}
                  min={0}
                  max={1}
                  step={0.01}
                  value={voice.volume}
                  onChange={(e) => player.setVoice(voice.trackId, { volume: Number(e.target.value) })}
                  className="min-w-0 flex-1"
                />
              </label>
              <label className="col-span-2 flex min-w-0 items-center gap-2 text-xs text-zinc-400 sm:col-span-1">
                <span className="w-7 shrink-0">Pan</span>
                <input
                  type="range"
                  aria-label={`${label} pan`}
                  min={-1}
                  max={1}
                  step={0.05}
                  value={voice.pan}
                  onChange={(e) => player.setVoice(voice.trackId, { pan: Number(e.target.value) })}
                  onDoubleClick={() => player.setVoice(voice.trackId, { pan: 0 })}
                  className="min-w-0 flex-1"
                />
                <span className="w-8 shrink-0 text-right font-mono tabular-nums">{panLabel(voice.pan)}</span>
              </label>
              {hasChoice && (
                <select
                  aria-label={`${label} instrument`}
                  value={voice.instrumentId}
                  onChange={(e) => player.setVoice(voice.trackId, { instrumentId: e.target.value })}
                  className="col-span-2 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-sm sm:col-span-1"
                >
                  {INSTRUMENTS.map((instrument) => (
                    <option key={instrument.id} value={instrument.id}>
                      {instrument.label}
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
                Mute
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
