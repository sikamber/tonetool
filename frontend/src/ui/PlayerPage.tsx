import { Fragment, useEffect, useRef } from "react";
import { usePiece } from "../api/hooks";
import type { Piece, PieceSummary } from "../api/types";
import { usePlayer } from "../audio/hooks";
import { Mixes } from "../audio/mixes";
import { useT } from "../i18n/I18nProvider";
import type { Player } from "../audio/player";
import { FocusVoiceProvider, useFocusVoice } from "./focusVoice";
import { PLAYBACK_PANELS } from "./panels";
import { PageSettings, useShownPanels } from "./PageSettings";
import { PieceHeader } from "./PieceHeader";
import { TransportBar } from "./TransportBar";
import { voiceMemory } from "./voiceMemory";

interface Props {
  summary: PieceSummary;
  /** Every piece, for choosing another one from the header. */
  pieces: readonly PieceSummary[];
  /** Go to another piece, with this voice in focus. */
  onSelect: (id: string, trackId: string | null) => void;
}

export function PlayerPage({ summary, pieces, onSelect }: Props) {
  const t = useT();
  const piece = usePiece(summary.id);
  if (piece.isPending) return <p className="text-zinc-400">{t("app.loading")}</p>;
  if (piece.isError) return <p className="text-red-400">{t("app.pieceError", { message: piece.error.message })}</p>;
  return <PieceView piece={piece.data} {...{ summary, pieces, onSelect }} />;
}

/**
 * The mix and the voice in focus: a new piece starts with the predominant mix around the voice (that voice
 * at full volume, the others quiet), and when another voice is put in focus the mix goes with it, as
 * long as it is still one of the shortcut mixes around the old voice (see `Mixes.matching`): predominant
 * stays predominant, stereo stays stereo. A mix that has been adjusted by hand is left alone.
 */
function MixFollowsVoice({ piece, player }: { piece: Piece; player: Player }) {
  const { focus } = useFocusVoice(piece);
  const previous = useRef<string | null>(null);
  useEffect(() => {
    const mixes = new Mixes(piece.tracks.map((t) => t.id));
    if (previous.current === null) {
      player.setVoices(mixes.settings("prominent", focus));
    } else if (previous.current !== focus) {
      const kind = mixes.matching(player.getState().voices, previous.current);
      if (kind) player.setVoices(mixes.settings(kind, focus));
    }
    previous.current = focus;
    // the piece's voices do not change while it is open; only the focus matters here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player, focus]);
  return null;
}

function PieceView({ piece, summary, pieces, onSelect }: Props & { piece: Piece }) {
  const player = usePlayer(piece, summary.id);
  const [shown, changeShown] = useShownPanels();
  if (!player) return null;

  return (
    <FocusVoiceProvider
      key={summary.id}
      initial={voiceMemory.recall(summary.id, piece.tracks)}
      onChosen={(trackId) => voiceMemory.remember(summary.id, trackId)}
    >
      <MixFollowsVoice piece={piece} player={player} />
      <TransportBar piece={piece} player={player} />
      <main className="space-y-6 pb-20">
        <PieceHeader piece={piece} pieces={pieces} selectedId={summary.id} onSelect={onSelect}>
          <PageSettings shown={shown} change={changeShown} />
        </PieceHeader>
        {PLAYBACK_PANELS.filter((panel) => shown[panel.id]).map((panel) => (
          <Fragment key={panel.id}>{panel.render({ piece, player })}</Fragment>
        ))}
      </main>
    </FocusVoiceProvider>
  );
}
