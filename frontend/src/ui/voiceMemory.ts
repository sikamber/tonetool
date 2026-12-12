const STORAGE_KEY = "tonetool.voices";

type Store = Pick<Storage, "getItem" | "setItem">;

/**
 * The voice last in focus in each piece, remembered in this browser. If the browser will not store it, it
 * lasts as long as the page.
 */
export class VoiceMemory {
  private readonly voices: Map<string, string>; // piece id -> track id

  /** `store` is where to keep it between visits; it may refuse, by throwing. */
  constructor(private readonly store: () => Store) {
    this.voices = this.read();
  }

  /** The voice remembered for a piece, or null if there is none or the piece no longer has it. */
  recall(pieceId: string, tracks: readonly { id: string }[]): string | null {
    const voice = this.voices.get(pieceId);
    return tracks.some((t) => t.id === voice) ? voice! : null;
  }

  remember(pieceId: string, trackId: string): void {
    this.voices.set(pieceId, trackId);
    try {
      this.store().setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(this.voices)));
    } catch {
      // not stored: still remembered on this page
    }
  }

  private read(): Map<string, string> {
    try {
      const stored: unknown = JSON.parse(this.store().getItem(STORAGE_KEY) ?? "{}");
      if (typeof stored !== "object" || stored === null || Array.isArray(stored)) return new Map();
      return new Map(Object.entries(stored).filter((e): e is [string, string] => typeof e[1] === "string"));
    } catch {
      return new Map(); // no storage (private window, blocked), or not JSON
    }
  }
}

export const voiceMemory = new VoiceMemory(() => window.localStorage);
