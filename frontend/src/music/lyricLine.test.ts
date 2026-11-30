import { describe, expect, it } from "vitest";
import { ANY_LYRIC_LINE, lyricOnLine } from "./lyricLine";

const l = (number: string, text: string) => ({ number, text });

describe("lyricOnLine", () => {
  const both = [l("2", "li"), l("1", "la")];

  it("takes the lyric on the line that was asked for", () => {
    expect(lyricOnLine(both, "1")?.text).toBe("la");
    expect(lyricOnLine(both, "2")?.text).toBe("li");
    expect(lyricOnLine(both, "3")).toBeUndefined();
  });

  it("takes the first lyric the note has for 'any': the lowest-numbered, whatever else is there", () => {
    expect(lyricOnLine(both, ANY_LYRIC_LINE)?.text).toBe("la");
    expect(lyricOnLine([l("2", "li")], ANY_LYRIC_LINE)?.text).toBe("li"); // only ever one, on line 2
    expect(lyricOnLine([l("10", "ten"), l("9", "nine")], ANY_LYRIC_LINE)?.text).toBe("nine"); // numerically, not as text
    expect(lyricOnLine([l("x", "word"), l("3", "three")], ANY_LYRIC_LINE)?.text).toBe("three");
  });

  it("is undefined for a note with no lyrics, or a section that sings none", () => {
    expect(lyricOnLine([], ANY_LYRIC_LINE)).toBeUndefined();
    expect(lyricOnLine(undefined, ANY_LYRIC_LINE)).toBeUndefined();
    expect(lyricOnLine(both, null)).toBeUndefined();
  });
});
