/**
 * The value of `Section.lyric_number` that means "whichever lyric the note has": for a section whose voices
 * have their lyrics on different lines from note to note (a voice split in two, notated as two lyric lines,
 * with only ever one of them on a note), so that no one line has to be chosen for the section.
 */
export const ANY_LYRIC_LINE = "any";

/**
 * The lyric a note sings in a section that sings `line` (a `Lyric.number`, `ANY_LYRIC_LINE`, or null for none):
 * the one on that line, or for "any" the first the note has (the lowest-numbered line). Undefined if there is none.
 */
export function lyricOnLine<L extends { number: string }>(lyrics: readonly L[] | null | undefined, line: string | null | undefined): L | undefined {
  if (line == null || !lyrics) return undefined;
  if (line !== ANY_LYRIC_LINE) return lyrics.find((l) => l.number === line);
  const order = (l: L): number => (/^\d+$/.test(l.number) ? Number(l.number) : Number.POSITIVE_INFINITY);
  return [...lyrics].sort((a, b) => order(a) - order(b) || a.number.localeCompare(b.number))[0];
}
