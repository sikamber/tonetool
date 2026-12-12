import { useCallback } from "react";
import type { TrackSummary } from "../api/types";
import { VoiceType } from "../music/voiceType";
import { useSettings } from "./settings";
import { voiceMemory } from "./voiceMemory";

/** The setting of someone who would rather choose a voice for each song. */
export const NO_VOICE_TYPE = "none";

/** The person's voice type, remembered in this browser: a `VoiceType.code`, `NO_VOICE_TYPE`, or "" while not asked. */
export function useVoiceType(): [string, (code: string) => void] {
  const [{ code }, change] = useSettings("tonetool.voiceType", { code: "" });
  const set = useCallback((next: string) => change({ code: next }), [change]);
  return [code, set];
}

/**
 * The voice a piece comes up with, or null where there is nothing to go by: the one chosen for this piece
 * before, else the one that fits the person's voice type.
 */
export function defaultVoice(piece: { id: string; tracks: readonly TrackSummary[] }, voiceType: string): string | null {
  return voiceMemory.recall(piece.id, piece.tracks) ?? VoiceType.parse(voiceType)?.trackIn(piece.tracks) ?? null;
}
