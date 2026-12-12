import { useCallback } from "react";
import { MIX_KINDS, type MixKind } from "../audio/mixes";
import { useSettings } from "./settings";

/** The mix a person likes a piece to open with, around their voice; remembered in this browser. */
export function useMixChoice(): [MixKind, (kind: MixKind) => void] {
  const [{ kind }, change] = useSettings("tonetool.mix", { kind: "prominent" });
  const set = useCallback((next: MixKind) => change({ kind: next }), [change]);
  return [MIX_KINDS.find((k) => k === kind) ?? "prominent", set];
}
