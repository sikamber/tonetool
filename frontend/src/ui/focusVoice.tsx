import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Piece } from "../api/types";

/**
 * The voice the panels concentrate on (the lyrics are its, the piano roll draws its notes in colour
 * and the others' in grey): the one that was chosen if the piece still has it, else the first voice.
 */
export function resolveFocus(tracks: readonly { id: string }[], chosen: string | null): string {
  return tracks.find((t) => t.id === chosen)?.id ?? tracks[0]?.id ?? "";
}

interface FocusState {
  chosen: string | null;
  choose: (trackId: string) => void;
}

const FocusContext = createContext<FocusState | null>(null);

/**
 * Holds the choice of voice for the panels below it. A panel does not need the page to hand it the
 * voice, nor another panel to have a way to choose one: it asks `useFocusVoice`, which works (with the
 * first voice, and a choice that does nothing) even where no provider is above it. `initial` is the
 * voice to start with, and `onChosen` is told the voice chosen (that one too), as for remembering it.
 */
export function FocusVoiceProvider({
  initial = null,
  onChosen,
  children,
}: {
  initial?: string | null;
  onChosen?: (trackId: string) => void;
  children: ReactNode;
}) {
  const [chosen, choose] = useState<string | null>(initial);
  useEffect(() => {
    if (chosen !== null) onChosen?.(chosen);
    // `onChosen` is only told about changes of the choice
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen]);
  const value = useMemo(() => ({ chosen, choose }), [chosen]);
  return <FocusContext.Provider value={value}>{children}</FocusContext.Provider>;
}

/** The id of the voice in focus for `piece`, and a way to change it. */
export function useFocusVoice(piece: Pick<Piece, "tracks">): { focus: string; setFocus: (trackId: string) => void } {
  const state = useContext(FocusContext);
  return { focus: resolveFocus(piece.tracks, state?.chosen ?? null), setFocus: state?.choose ?? (() => {}) };
}
