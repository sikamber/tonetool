import { describe, expect, it } from "vitest";
import { voiceNamed } from "./voiceMatch";

const tracks = [
  { id: "T0", label: "Soprano" },
  { id: "T1", label: "Alto" },
];

describe("voiceNamed", () => {
  it("finds the voice with the name, whatever its id is in this piece", () => {
    expect(voiceNamed(tracks, "Alto")).toBe("T1");
    expect(voiceNamed([{ id: "T5", label: "Alto" }], "Alto")).toBe("T5");
  });

  it("ignores case and spaces at the ends", () => {
    expect(voiceNamed(tracks, " alto ")).toBe("T1");
  });

  it("is null when the piece has no such voice, or nothing is asked for", () => {
    expect(voiceNamed(tracks, "Tenor")).toBeNull();
    expect(voiceNamed(tracks, undefined)).toBeNull();
    expect(voiceNamed(tracks, "")).toBeNull();
  });
});
