import { useEffect } from "react";
import type { Player } from "../audio/player";

/** What the space bar needs to know about the key press and the element that has the focus. */
export interface SpaceKey {
  key: string;
  repeat: boolean;
  defaultPrevented: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  target: {
    tagName: string;
    type?: string;
    isContentEditable?: boolean;
    /** True if the control got the focus from the keyboard (Tab), false if it was clicked. */
    focusVisible?: boolean;
  } | null;
}

const TEXT_INPUTS = new Set(["text", "search", "number", "email", "url", "password", "tel", "date", "time", "datetime-local"]);

/**
 * Whether the space bar should start or pause playback. Not while typing (a field, a list, an editable
 * area), and not on a button, link, checkbox or summary that a person has tabbed to, where space belongs
 * to that control. A control that only has the focus because it was clicked does not keep the space bar
 * from playing: otherwise clicking a voice button and then pressing space would press it again.
 */
export function spaceTogglesPlayback(event: SpaceKey): boolean {
  if (event.key !== " " || event.repeat || event.defaultPrevented) return false;
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
  const target = event.target;
  if (!target) return true;
  const tag = target.tagName.toUpperCase();
  if (target.isContentEditable || tag === "TEXTAREA" || tag === "SELECT") return false;
  if (tag === "INPUT") {
    const type = (target.type ?? "text").toLowerCase();
    if (TEXT_INPUTS.has(type)) return false;
    if (type !== "range") return !target.focusVisible; // a checkbox or button-like input: space is theirs if tabbed to
    return true; // a slider ignores the space bar
  }
  if (tag === "BUTTON" || tag === "A" || tag === "SUMMARY") return !target.focusVisible;
  return true;
}

/** Space starts playback, or pauses it while it plays: the same as the Play/Pause button. */
export function useSpaceToPlay(player: Player, playing: boolean): void {
  useEffect(() => {
    let handled = false;
    // How the focus last moved. The browser's own `:focus-visible` turns on for a clicked button as
    // soon as a key is pressed, so it cannot tell us: a pointer press means a control was clicked, Tab
    // that the keyboard moved the focus.
    let focusedByKeyboard = false;
    const onPointerDown = () => {
      focusedByKeyboard = false;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Tab") focusedByKeyboard = true;
      const el = event.target instanceof HTMLElement ? event.target : null;
      handled = spaceTogglesPlayback({
        key: event.key,
        repeat: event.repeat,
        defaultPrevented: event.defaultPrevented,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        shiftKey: event.shiftKey,
        target: el && {
          tagName: el.tagName,
          type: el instanceof HTMLInputElement ? el.type : undefined,
          isContentEditable: el.isContentEditable,
          focusVisible: focusedByKeyboard,
        },
      });
      if (!handled) return;
      event.preventDefault(); // not a scroll of the page, nor a click on the button that was clicked last
      if (playing) player.pause();
      else void player.play();
    };
    // a button is clicked when the space bar is released: keep that from happening after we have handled it
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === " " && handled) {
        event.preventDefault();
        handled = false;
      }
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [player, playing]);
}
