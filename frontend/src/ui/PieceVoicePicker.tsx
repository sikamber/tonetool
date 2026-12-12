import type { PieceSummary } from "../api/types";
import { useT } from "../i18n/I18nProvider";
import { PieceList } from "./PieceList";

/**
 * Choosing what to play in two steps: first a piece, then one of its voices. Nothing is chosen until the
 * voice is: `onChoose` gets both together, so a choice of voice is never lost to the choice of piece.
 * The piece picked in the first step (`pickedId`, null for the first step itself) is kept by the caller.
 *
 * Used on the start page. `current` marks the piece and voice being played, if any.
 */
export function PieceVoicePicker({
  pieces,
  pickedId,
  onPick,
  onChoose,
  current = null,
}: {
  pieces: readonly PieceSummary[];
  pickedId: string | null;
  onPick: (pieceId: string | null) => void;
  onChoose: (pieceId: string, trackId: string) => void;
  current?: { pieceId: string; trackId: string } | null;
}) {
  const t = useT();
  const picked = pieces.find((p) => p.id === pickedId) ?? null;
  if (picked === null) {
    return (
      <section>
        <PieceList pieces={[...pieces]} selectedId={current?.pieceId ?? null} onSelect={onPick} />
      </section>
    );
  }
  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium text-zinc-100">{t("picker.chooseVoice")}</h3>
        <button
          type="button"
          aria-label={t("picker.back")}
          title={t("picker.back")}
          onClick={() => onPick(null)}
          className="rounded-md border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
        >
          {t("picker.backShort")}
        </button>
      </div>
      <div role="group" aria-label={t("header.voiceInFocus")} className="flex flex-wrap gap-2 text-sm">
        {picked.tracks.map((track) => {
          const isCurrent = current?.pieceId === picked.id && current.trackId === track.id;
          return (
            <button
              key={track.id}
              type="button"
              aria-pressed={isCurrent}
              onClick={() => onChoose(picked.id, track.id)}
              className={`rounded-full border px-3 py-1.5 ${isCurrent ? "border-amber-400 bg-amber-400/15 text-amber-200" : "border-zinc-500 text-zinc-100 hover:border-zinc-300 hover:bg-zinc-800"}`}
            >
              {track.label}
            </button>
          );
        })}
      </div>
    </section>
  );
}
