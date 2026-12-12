import { describe, expect, it } from "vitest";
import { VoiceMemory } from "./voiceMemory";

const tracks = [{ id: "T0" }, { id: "T1" }];

const fakeStore = (text: string | null = null) => {
  let value = text;
  return { getItem: () => value, setItem: (_: string, next: string) => void (value = next) };
};

describe("VoiceMemory", () => {
  it("remembers the voice of each piece, also on the next visit", () => {
    const store = fakeStore();
    const memory = new VoiceMemory(() => store);
    memory.remember("a", "T1");
    memory.remember("b", "T0");
    const later = new VoiceMemory(() => store);
    expect([later.recall("a", tracks), later.recall("b", tracks)]).toEqual(["T1", "T0"]);
  });

  it("has nothing for a piece not seen, or for a voice the piece no longer has", () => {
    const memory = new VoiceMemory(() => fakeStore('{"a":"T9"}'));
    expect(memory.recall("a", tracks)).toBeNull();
    expect(memory.recall("b", tracks)).toBeNull();
  });

  it("works for as long as the page where nothing can be stored or what is stored is no use", () => {
    const blocked = new VoiceMemory(() => {
      throw new Error("blocked");
    });
    blocked.remember("a", "T1");
    expect(blocked.recall("a", tracks)).toBe("T1");
    expect(new VoiceMemory(() => fakeStore("not json")).recall("a", tracks)).toBeNull();
  });
});
