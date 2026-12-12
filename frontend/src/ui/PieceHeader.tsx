import { useState, type ReactNode } from "react";
import type { Piece, PieceSummary } from "../api/types";
import { useT } from "../i18n/I18nProvider";
import { useFocusVoice } from "./focusVoice";
import { PieceList } from "./PieceList";
import { Popup } from "./Popup";
import { voiceNamed } from "./voiceMatch";
import { defaultVoice } from "./voiceChoice";

const chooser =
  "group flex max-w-full items-baseline gap-2 rounded-md py-1 pl-1 pr-2 text-left hover:bg-zinc-900 aria-expanded:bg-zinc-900";

function Chevron() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="self-center text-zinc-500 group-hover:text-zinc-300">
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

/**
 * The top of the player page: the title of the piece and the voice in focus, each with a chevron of its own
 * that opens a list to choose another. Choosing a voice changes it at once. Choosing another piece goes to
 * it, with its default voice (see `defaultVoice`); a piece without one gets the voice of the same name if it
 * has one (Alto stays Alto) and otherwise its first voice. (The
 * lyrics are the voice's, and the piano roll shows its notes in colour and the others' in grey.)
 */
export function PieceHeader({
  piece,
  pieces,
  selectedId,
  onSelect,
  voiceType,
  children,
}: {
  piece: Piece;
  pieces: readonly PieceSummary[];
  selectedId: string;
  /** Go to another piece with this voice in focus (null: its first). */
  onSelect: (pieceId: string, trackId: string | null) => void;
  /** The person's voice type, for the voice another piece comes up with. */
  voiceType: string;
  /** What stands at the right end of the header. */
  children?: ReactNode;
}) {
  const t = useT();
  const { focus, setFocus } = useFocusVoice(piece);
  const [open, setOpen] = useState<"piece" | "voice" | null>(null); // one list at a time
  const voice = piece.tracks.find((t) => t.id === focus);
  const toggle = (name: "piece" | "voice") => (next: boolean) => setOpen(next ? name : open === name ? null : open);

  const choosePiece = (pieceId: string) => {
    setOpen(null);
    if (pieceId === selectedId) return;
    const target = pieces.find((p) => p.id === pieceId);
    // a piece with a default voice comes up with it; else the voice of the same name goes along
    onSelect(pieceId, target && !defaultVoice(target, voiceType) ? voiceNamed(target.tracks, voice?.label) : null);
  };

  return (
    <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
      <Popup
        label={t("header.choosePiece")}
        open={open === "piece"}
        onOpenChange={toggle("piece")}
        align="left"
        buttonClass={chooser}
        panelClass="max-h-[75vh] w-[min(34rem,calc(100vw-2rem))] overflow-y-auto p-4"
        button={
          <>
            <span className="text-xl font-medium">{piece.title}</span>
            <Chevron />
          </>
        }
      >
        <PieceList compact pieces={[...pieces]} selectedId={selectedId} onSelect={choosePiece} />
      </Popup>
      <Popup
        label={t("header.chooseVoice")}
        open={open === "voice"}
        onOpenChange={toggle("voice")}
        align="left"
        buttonClass={chooser}
        panelClass="w-[min(34rem,calc(100vw-2rem))] p-4"
        button={
          <>
            <span className="text-sm text-zinc-300">{voice?.label}</span>
            <Chevron />
          </>
        }
      >
        <div role="group" aria-label={t("header.voiceInFocus")} className="flex flex-wrap gap-2 text-sm">
          {piece.tracks.map((track) => (
            <button
              key={track.id}
              type="button"
              aria-pressed={track.id === focus}
              onClick={() => {
                setFocus(track.id);
                setOpen(null);
              }}
              className={`rounded-full border px-3 py-1.5 ${track.id === focus ? "border-amber-400 bg-amber-400/15 text-amber-200" : "border-zinc-500 text-zinc-100 hover:border-zinc-300 hover:bg-zinc-800"}`}
            >
              {track.label}
            </button>
          ))}
        </div>
      </Popup>
      <div className="ml-auto self-center">{children}</div>
    </header>
  );
}
