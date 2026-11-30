import { describe, expect, it } from "vitest";
import { spaceTogglesPlayback, type SpaceKey } from "./spaceToPlay";

const press = (target: SpaceKey["target"], extra: Partial<SpaceKey> = {}): boolean =>
  spaceTogglesPlayback({
    key: " ",
    repeat: false,
    defaultPrevented: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    target,
    ...extra,
  });

describe("spaceTogglesPlayback", () => {
  it("plays from the page itself and from things that are not controls", () => {
    expect(press({ tagName: "BODY" })).toBe(true);
    expect(press({ tagName: "CANVAS" })).toBe(true);
    expect(press(null)).toBe(true);
  });

  it("leaves the space bar to fields where one types or chooses", () => {
    expect(press({ tagName: "INPUT", type: "text" })).toBe(false);
    expect(press({ tagName: "INPUT", type: "number" })).toBe(false);
    expect(press({ tagName: "TEXTAREA" })).toBe(false);
    expect(press({ tagName: "SELECT" })).toBe(false);
    expect(press({ tagName: "DIV", isContentEditable: true })).toBe(false);
  });

  it("plays when a slider has the focus, since a slider does nothing with the space bar", () => {
    expect(press({ tagName: "INPUT", type: "range", focusVisible: true })).toBe(true);
  });

  it("leaves buttons, links and checkboxes to the keyboard, but not after they were only clicked", () => {
    expect(press({ tagName: "BUTTON", focusVisible: true })).toBe(false);
    expect(press({ tagName: "A", focusVisible: true })).toBe(false);
    expect(press({ tagName: "INPUT", type: "checkbox", focusVisible: true })).toBe(false);
    expect(press({ tagName: "BUTTON", focusVisible: false })).toBe(true);
    expect(press({ tagName: "INPUT", type: "checkbox", focusVisible: false })).toBe(true);
  });

  it("ignores other keys, key repeat, shortcuts and key presses something else has handled", () => {
    expect(press({ tagName: "BODY" }, { key: "Enter" })).toBe(false);
    expect(press({ tagName: "BODY" }, { repeat: true })).toBe(false);
    expect(press({ tagName: "BODY" }, { ctrlKey: true })).toBe(false);
    expect(press({ tagName: "BODY" }, { shiftKey: true })).toBe(false);
    expect(press({ tagName: "BODY" }, { defaultPrevented: true })).toBe(false);
  });
});
