import { describe, expect, it } from "vitest";
import type { TrackSummary } from "../api/types";
import { VoiceType } from "./voiceType";

const track = (id: string, label: string, voice: TrackSummary["voice"]): TrackSummary => ({ id, label, voice });
const split = [track("T0", "Solist", "other"), track("T1", "Sopran 1", "S"), track("T2", "Sopran 2", "S"), track("T3", "Alt2", "A"), track("T4", "Alt1", "A"), track("T5", "Bas", "B")];

const trackFor = (code: string, tracks = split) => VoiceType.parse(code)!.trackIn(tracks);

describe("VoiceType", () => {
  it("is the part with its number where the voice is split", () => {
    expect([trackFor("S1"), trackFor("S2"), trackFor("A1"), trackFor("A2")]).toEqual(["T1", "T2", "T4", "T3"]);
  });

  it("is the one voice of its kind where it is not split", () => {
    expect([trackFor("B1"), trackFor("B2")]).toEqual(["T5", "T5"]);
  });

  it("goes by the order of the parts where their names have no numbers", () => {
    const tracks = [track("T0", "Tenor high", "T"), track("T1", "Tenor low", "T")];
    expect([trackFor("T1", tracks), trackFor("T2", tracks)]).toEqual(["T0", "T1"]);
  });

  it("is nothing in a piece without its kind", () => {
    expect(trackFor("T1")).toBeNull();
  });

  it("is made only from the eight codes", () => {
    expect(VoiceType.ALL.map((v) => v.code)).toEqual(["S1", "S2", "A1", "A2", "T1", "T2", "B1", "B2"]);
    expect(VoiceType.parse("")).toBeNull();
    expect(VoiceType.parse("none")).toBeNull();
  });
});
