import { describe, expect, it } from "vitest";
import { placeRecording } from "./recording";

describe("placeRecording", () => {
  it("starts at the offset when playing from the start", () => {
    expect(placeRecording(0, 2.5, 100)).toEqual({ delay: 0, from: 2.5 });
  });

  it("starts that much further in when playing from the middle", () => {
    expect(placeRecording(10, 2.5, 100)).toEqual({ delay: 0, from: 12.5 });
  });

  it("waits when the recording begins after the piece does (a negative offset)", () => {
    expect(placeRecording(0, -1.5, 100)).toEqual({ delay: 1.5, from: 0 });
    expect(placeRecording(1, -1.5, 100)).toEqual({ delay: 0.5, from: 0 });
    expect(placeRecording(2, -1.5, 100)).toEqual({ delay: 0, from: 0.5 });
  });

  it("is silent once the recording has ended", () => {
    expect(placeRecording(98, 2, 100)).toBeNull();
    expect(placeRecording(99, 0, 100)).toEqual({ delay: 0, from: 99 });
  });
});
