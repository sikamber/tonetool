import { describe, expect, it } from "vitest";
import { limitedRecordingVolume, MIX_KINDS, masterGain, Mixes, recordingCap } from "./mixes";

const ids = ["S", "A", "T", "B"];
const mixes = new Mixes(ids);
const of = (kind: Parameters<Mixes["settings"]>[0], featured = "A") =>
  Object.fromEntries(mixes.settings(kind, featured).map((v) => [v.trackId, v]));

describe("Mixes", () => {
  it("solo mutes everybody but the voice", () => {
    expect(ids.map((id) => of("solo")[id]!.muted)).toEqual([true, false, true, true]);
    expect(ids.every((id) => of("solo")[id]!.volume === 1 && of("solo")[id]!.pan === 0)).toBe(true);
  });

  it("prominent keeps the voice at full volume and puts the others together at 0.3", () => {
    const mix = of("prominent");
    expect(mix.A!.volume).toBe(1);
    const others = ["S", "T", "B"].map((id) => mix[id]!.volume);
    expect(others[0]).toBeCloseTo(0.3 / Math.sqrt(3));
    expect(Math.sqrt(others.reduce((sum, v) => sum + v * v, 0))).toBeCloseTo(0.3); // voices add up incoherently
    expect(ids.some((id) => mix[id]!.muted)).toBe(false);
  });

  it("stereo puts the voice on the left and the others on the right", () => {
    const mix = of("stereo");
    expect(mix.A).toMatchObject({ pan: -1, volume: 1 });
    expect(mix.S).toMatchObject({ pan: 1 });
    expect(mix.S!.volume).toBeCloseTo(1 / Math.sqrt(3));
  });

  it("even has everyone at full volume in the middle, whatever the voice", () => {
    for (const featured of ["S", "nobody"]) {
      const mix = new Mixes(ids).settings("even", featured);
      expect(mix.every((v) => v.volume === 1 && v.pan === 0 && !v.muted)).toBe(true);
    }
  });

  it("missing is even with the voice muted", () => {
    const mix = of("missing");
    expect(ids.map((id) => mix[id]!.muted)).toEqual([false, true, false, false]);
    expect(ids.every((id) => mix[id]!.volume === 1 && mix[id]!.pan === 0)).toBe(true);
  });

  it("keeps the order of the voices, and copes with a piece of one voice", () => {
    expect(mixes.settings("even", "S").map((v) => v.trackId)).toEqual(ids);
    expect(new Mixes(["X"]).settings("prominent", "X")).toEqual([{ trackId: "X", volume: 1, pan: 0, muted: false }]);
  });

  it("does not take a negative level for the others", () => {
    expect(() => new Mixes(ids, -1)).toThrow();
  });
});

describe("masterGain", () => {
  const v = (volume: number, muted = false) => ({ volume, muted });

  it("is 1/sqrt(n) for n voices at full volume: the headroom live playback always had", () => {
    expect(masterGain(Array.from({ length: 7 }, () => v(1)))).toBeCloseTo(1 / Math.sqrt(7));
    expect(masterGain([v(1)])).toBe(1);
  });

  it("makes up for voices that are quiet or muted, so a mix is as loud as the tutti", () => {
    const mix = new Mixes(["a", "b", "c", "d", "e", "f", "g"]);
    const loudness = (kind: Parameters<Mixes["settings"]>[0]) => {
      const voices = mix.settings(kind, "a");
      const power = voices.reduce((sum, m) => sum + (m.muted ? 0 : m.volume ** 2), 0);
      return masterGain(voices) * Math.sqrt(power); // the level of the sum of voices that add up in power
    };
    for (const kind of ["even", "solo", "prominent", "stereo", "missing"] as const) expect(loudness(kind)).toBeCloseTo(1);
    expect(masterGain(mix.settings("prominent", "a"))).toBeGreaterThan(0.9); // not the 0.38 it was
  });

  it("scales by the person's total volume, and never makes up for more than the headroom", () => {
    expect(masterGain([v(1), v(1)], 0.5)).toBeCloseTo(0.5 / Math.sqrt(2));
    expect(masterGain([v(0.1)])).toBe(1); // one very quiet voice is not blown up to full volume
    expect(masterGain([v(0.1)], 0.5)).toBe(0.5);
  });

  it("is harmless when nothing sounds", () => {
    expect(masterGain([])).toBe(1);
    expect(masterGain([v(1, true)])).toBe(1);
    expect(masterGain([v(0)])).toBe(1);
  });
});

describe("Mixes.matching", () => {
  const ids = ["S", "A", "T", "B"];
  const mixes = new Mixes(ids);

  it("recognises each mix around the voice it was made for", () => {
    for (const kind of MIX_KINDS) {
      // even is the same around every voice, so it is found as itself whichever way round
      expect(mixes.matching(mixes.settings(kind, "A"), "A")).toBe(kind);
    }
  });

  it("is null once anything was adjusted by hand, or for another voice than the mix was made around", () => {
    const adjusted = mixes.settings("prominent", "A").map((v) => (v.trackId === "T" ? { ...v, volume: v.volume + 0.1 } : v));
    expect(mixes.matching(adjusted, "A")).toBeNull();
    expect(mixes.matching(mixes.settings("stereo", "A"), "S")).toBeNull();
    expect(mixes.matching(mixes.settings("solo", "A").slice(1), "A")).toBeNull(); // a voice missing
  });

  it("lets a mix be carried to another voice", () => {
    const kind = mixes.matching(mixes.settings("stereo", "S"), "S");
    expect(mixes.settings(kind!, "T").find((v) => v.trackId === "T")).toMatchObject({ pan: -1 });
  });
});

describe("recordingCap", () => {
  const voice = (volume: number, muted = false) => ({ volume, muted });

  it("is the average volume of the voices, a muted one counting as 0", () => {
    expect(recordingCap([voice(1), voice(1), voice(1), voice(1)])).toBe(1);
    expect(recordingCap([voice(1), voice(0.5)])).toBeCloseTo(0.75);
    expect(recordingCap([voice(1), voice(1), voice(1, true), voice(0.4, true)])).toBeCloseTo(0.5);
  });

  it("is 0 when no voice sounds, and does not limit a piece without voices", () => {
    expect(recordingCap([voice(1, true), voice(0.8, true)])).toBe(0);
    expect(recordingCap([])).toBe(1);
  });

  it("limits the volume the recording sounds at, but only downwards", () => {
    expect(limitedRecordingVolume(1, [voice(1), voice(0.5)])).toBeCloseTo(0.75);
    expect(limitedRecordingVolume(0.3, [voice(1), voice(0.5)])).toBe(0.3);
    expect(limitedRecordingVolume(0.3, [voice(1, true)])).toBe(0);
  });

  it("follows the predominant mix: the voices' average is above the 0.3 the recording gets there", () => {
    const mixes = new Mixes(["a", "b", "c", "d"]);
    const mix = mixes.settings("prominent", "a");
    expect(limitedRecordingVolume(mixes.recording("prominent")!.volume, mix)).toBe(0.3);
  });
});
