import { describe, expect, it } from "vitest";
import { resolveFocus } from "./focusVoice";

const tracks = [{ id: "T0" }, { id: "T1" }, { id: "T2" }];

describe("resolveFocus", () => {
  it("is the voice that was chosen", () => {
    expect(resolveFocus(tracks, "T1")).toBe("T1");
  });

  it("is the first voice when nothing was chosen, or the choice is not a voice of this piece", () => {
    expect(resolveFocus(tracks, null)).toBe("T0");
    expect(resolveFocus(tracks, "T9")).toBe("T0"); // e.g. left over from another piece, or a voice that was removed
  });

  it("is empty for a piece without voices", () => {
    expect(resolveFocus([], null)).toBe("");
  });
});
