import type { Track } from "../api/types";
import { useT } from "../i18n/I18nProvider";
import type { PieceDraft } from "../music/pieceDraft";

const input = "rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-sm";
const MAX_TEXT = 48;

const clip = (text: string): string => (text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1)}…` : text);

/**
 * The voice that carries the main lyrics from one bar on, as a dropdown. Each voice is listed with what
 * it sings in this bar, so the list also shows who has the words (the others may be humming).
 *
 * A bar with a mark of its own (`marked`) shows its voice normally; one without shows the voice it
 * inherits from the mark before, dimmed, as the first option; choosing another voice puts a mark here.
 */
export function MelodyField({
  draft,
  index,
  label,
  onChange,
}: {
  draft: PieceDraft;
  index: number;
  label: string;
  onChange: (melody: string | null) => void;
}) {
  const t = useT();
  const measure = draft.piece.measures[index];
  const marked = measure?.melody != null;
  const inherited = draft.melodyBefore(index); // what choosing the first option gives, whatever this bar's own mark is
  const describe = (track: Track): string => {
    const text = draft.lyricsIn(index, track.id);
    return text ? t("melody.sings", { voice: track.label, text: clip(text) }) : t("melody.noWords", { voice: track.label });
  };
  const inheritedTrack = draft.piece.tracks.find((t) => t.id === inherited);
  return (
    <select
      aria-label={label}
      value={marked ? (measure?.melody ?? "") : ""}
      title={marked ? t("melody.markTitle") : t("melody.inheritedTitle")}
      onChange={(e) => onChange(e.target.value || null)}
      className={`${input} min-w-0 max-w-xs ${marked ? "text-zinc-100" : "text-zinc-500"}`}
    >
      <option value="">{inheritedTrack ? `↳ ${describe(inheritedTrack)}` : t("melody.none")}</option>
      {draft.piece.tracks.map((track) => (
        <option key={track.id} value={track.id}>
          {describe(track)}
        </option>
      ))}
    </select>
  );
}
