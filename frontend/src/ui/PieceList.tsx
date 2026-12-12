import type { PieceSummary } from "../api/types";
import { useT } from "../i18n/I18nProvider";

interface Props {
  pieces: PieceSummary[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** One narrow column without the space under it, for inside a dropdown. */
  compact?: boolean;
}

export function PieceList({ pieces, selectedId, onSelect, compact = false }: Props) {
  const t = useT();
  if (pieces.length === 0) {
    return <p className="text-zinc-400">{t("list.empty")}</p>;
  }
  return (
    <ul className={compact ? "grid gap-2" : "mb-8 grid gap-2 sm:grid-cols-2"}>
      {pieces.map((piece) => {
        const selected = piece.id === selectedId;
        return (
          <li key={piece.id}>
            <button
              type="button"
              disabled={piece.error != null}
              onClick={() => onSelect(piece.id)}
              aria-pressed={selected}
              className={`w-full rounded-lg border px-4 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${
                selected
                  ? "border-amber-400 bg-zinc-900"
                  : "border-zinc-800 bg-zinc-900/50 hover:border-zinc-600"
              }`}
            >
              <div className="font-medium">{piece.title}</div>
              <div className="text-xs text-zinc-400">
                {piece.error
                  ? piece.error
                  : `${piece.tracks.map((track) => track.label).join(" · ")} — ${t("list.sections", { count: piece.section_count })}`}
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
