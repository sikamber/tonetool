import { describe, expect, it } from "vitest";
import type { Piece } from "../api/types";
import type { VoiceSettings } from "../audio/voiceChannel";
import { makePiece } from "../music/testPieces";
import { PracticeSet, slug } from "./practiceSet";

const voicesFor = (piece: Piece, instrumentId = "piano"): VoiceSettings[] =>
  piece.tracks.map((t) => ({ trackId: t.id, volume: 0.4, pan: 0.3, muted: true, instrumentId }));

const choir = (labels: string[], title = "Test"): Piece => {
  const piece = makePiece({ tracks: labels.map((_, i) => `T${i}`), bars: [{ notes: {} }], sections: [[[0, 0]]] });
  piece.title = title;
  piece.tracks.forEach((t, i) => (t.label = labels[i]!));
  return piece;
};

const byName = (set: PracticeSet) => Object.fromEntries(set.files().map((f) => [f.name, f]));

describe("slug", () => {
  it("keeps Danish letters and collapses the rest", () => {
    expect(slug("Blåbær på Ærø!")).toBe("Blåbær_på_Ærø");
    expect(slug("  ?! ")).toBe("");
  });
});

describe("PracticeSet", () => {
  it("makes a tutti plus solo/prominent/stereo/missing for every voice, named after piece and voice", () => {
    const piece = choir(["Sopran", "Alt", "Tenor", "Bas"], "Sønderjysk sang");
    const files = new PracticeSet(piece, voicesFor(piece)).files();
    expect(files).toHaveLength(1 + 4 * 4);
    expect(files[0]!.name).toBe("Sønderjysk_sang_tutti");
    expect(files.map((f) => f.name)).toContain("Sønderjysk_sang_Alt_prominent");
    expect(files.map((f) => f.name)).toContain("Sønderjysk_sang_Alt_missing");
  });

  it("has the recording in the prominent, stereo and missing files, and in neither the tutti nor the solo", () => {
    const piece = choir(["S", "A", "T"]);
    const files = byName(new PracticeSet(piece, voicesFor(piece), 0.3));
    expect(files["Test_tutti"]!.recording).toBeNull();
    expect(files["Test_A_solo"]!.recording).toBeNull();
    expect(files["Test_A_prominent"]!.recording).toEqual({ volume: 0.3, pan: 0 });
    expect(files["Test_A_stereo"]!.recording!.pan).toBe(1); // with the other voices, on the right
    expect(files["Test_A_missing"]!.recording!.pan).toBe(0);
  });

  it("holds the recording to the average volume of the voices in each file, as the mixer does", () => {
    const piece = choir(["S", "A", "T"]);
    const files = byName(new PracticeSet(piece, voicesFor(piece), 0.3));
    const share = 1 / Math.sqrt(2); // each of the two others
    expect(files["Test_A_prominent"]!.recording!.volume).toBeCloseTo(0.3); // the average, 0.47, is higher: not held
    expect(files["Test_A_stereo"]!.recording!.volume).toBeCloseTo((1 + 2 * share) / 3);
    expect(files["Test_A_missing"]!.recording!.volume).toBeCloseTo(2 / 3); // the missing voice counts as 0
  });

  it("missing leaves out only the voice", () => {
    const piece = choir(["S", "A", "T"]);
    const file = byName(new PracticeSet(piece, voicesFor(piece)))["Test_A_missing"]!;
    expect(file.voices.map((v) => [v.trackId, v.muted, v.volume])).toEqual([["T0", false, 1], ["T1", true, 1], ["T2", false, 1]]);
  });

  it("gives a single voice only the tutti", () => {
    const piece = choir(["Solo"]);
    expect(new PracticeSet(piece, voicesFor(piece)).files().map((f) => f.kind)).toEqual(["tutti"]);
  });

  it("tutti resets the mixer but keeps instruments", () => {
    const piece = choir(["S", "A"]);
    const tutti = new PracticeSet(piece, voicesFor(piece, "other-instrument")).files()[0]!;
    expect(tutti.voices).toEqual(
      piece.tracks.map((t) => ({ trackId: t.id, volume: 1, pan: 0, muted: false, instrumentId: "other-instrument" })),
    );
  });

  it("solo mutes everyone else", () => {
    const piece = choir(["S", "A", "T"]);
    const solo = byName(new PracticeSet(piece, voicesFor(piece)))["Test_A_solo"]!;
    expect(solo.voices.map((v) => [v.trackId, v.muted])).toEqual([["T0", true], ["T1", false], ["T2", true]]);
  });

  it("prominent scales the others so together they sit at othersVolume", () => {
    const piece = choir(["S", "A", "T", "B"]);
    const file = byName(new PracticeSet(piece, voicesFor(piece), 0.3))["Test_S_prominent"]!;
    const [featured, ...others] = file.voices;
    expect(featured!.volume).toBe(1);
    const each = 0.3 / Math.sqrt(3);
    others.forEach((v) => expect(v.volume).toBeCloseTo(each));
    // incoherent sum of the others' levels equals othersVolume
    expect(Math.sqrt(others.reduce((sum, v) => sum + v.volume ** 2, 0))).toBeCloseTo(0.3);
  });

  it("stereo puts the voice hard left and the others hard right, balanced", () => {
    const piece = choir(["S", "A", "T", "B"]);
    const file = byName(new PracticeSet(piece, voicesFor(piece)))["Test_T_stereo"]!;
    const [featured, others] = [file.voices[2]!, file.voices.filter((_, i) => i !== 2)];
    expect([featured.pan, featured.volume]).toEqual([-1, 1]);
    others.forEach((v) => expect([v.pan, v.volume]).toEqual([1, 1 / Math.sqrt(3)]));
  });

  it("adds the track id when two labels collide", () => {
    const piece = choir(["Alt", "Alt"]);
    const names = new PracticeSet(piece, voicesFor(piece)).files().map((f) => f.name);
    expect(names).toContain("Test_Alt_T0_solo");
    expect(names).toContain("Test_Alt_T1_solo");
  });

  it("rejects a negative background volume", () => {
    const piece = choir(["S", "A"]);
    expect(() => new PracticeSet(piece, voicesFor(piece), -1)).toThrow();
  });
});
