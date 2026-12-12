import type { ReactElement } from "react";
import type { Piece } from "../api/types";
import type { Player } from "../audio/player";
import type { MessageKey } from "../i18n/translate";
import { LyricsPane } from "./LyricsPane";
import { PianoRoll } from "./PianoRoll";
import { SectionStrip } from "./SectionStrip";

/**
 * What every panel is given: the piece as currently edited and the player it follows. Anything else
 * that panels share (the voice in focus, see `useFocusVoice`) they ask for themselves, so that no panel
 * needs another to be on the page.
 */
export interface PanelProps {
  piece: Piece;
  player: Player;
}

/**
 * One way of looking at the playback: the piano roll, the lyrics, the current section. A panel is
 * a class, not just a component, so that what the page needs to know about it (its id, and what
 * the setting that shows or hides it is called) lives next to it and the page needs no per-panel code:
 * adding a panel means writing a subclass and adding it to `PLAYBACK_PANELS`.
 */
export abstract class PlaybackPanel {
  abstract readonly id: string;
  /** The label of the page setting that shows this panel. */
  abstract readonly showLabel: MessageKey;
  abstract render(props: PanelProps): ReactElement;
}

class SectionsPanel extends PlaybackPanel {
  readonly id = "sections";
  readonly showLabel = "sections.show";
  render(props: PanelProps): ReactElement {
    return <SectionStrip {...props} />;
  }
}

class LyricsPanel extends PlaybackPanel {
  readonly id = "lyrics";
  readonly showLabel = "lyrics.showBox";
  render(props: PanelProps): ReactElement {
    return <LyricsPane {...props} />;
  }
}

class PianoRollPanel extends PlaybackPanel {
  readonly id = "piano-roll";
  readonly showLabel = "roll.show";
  render(props: PanelProps): ReactElement {
    return <PianoRoll {...props} />;
  }
}

/** The panels of the player page, in the order they are shown. */
export const PLAYBACK_PANELS: readonly PlaybackPanel[] = [
  new SectionsPanel(),
  new LyricsPanel(),
  new PianoRollPanel(),
];
