import { describe, expect, it } from "vitest";
import { mergeSettings } from "./settings";

const defaults = { zoom: 60, follow: true, showChords: true };

describe("mergeSettings", () => {
  it("is the defaults when nothing was stored, or what was stored is not usable", () => {
    expect(mergeSettings(defaults, null)).toEqual(defaults);
    expect(mergeSettings(defaults, "nonsense")).toEqual(defaults);
    expect(mergeSettings(defaults, [1, 2])).toEqual(defaults);
  });

  it("takes the stored values that fit, and the defaults for the rest", () => {
    expect(mergeSettings(defaults, { zoom: 120, follow: false })).toEqual({ zoom: 120, follow: false, showChords: true });
  });

  it("ignores keys it does not know and values of the wrong type", () => {
    expect(mergeSettings(defaults, { zoom: "wide", follow: 1, showChords: false, removedOption: true })).toEqual({
      zoom: 60,
      follow: true,
      showChords: false,
    });
    expect(mergeSettings(defaults, { zoom: Number.NaN })).toEqual(defaults);
  });
});
