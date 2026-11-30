import type { Measure } from "../api/types";
import { lyricText, melodyNotesByPosition } from "./melodyLyrics";
import type { ScheduledNote, SectionSpan, Timeline } from "./timeline";

/**
 * What a voice sings in one bar, as a line of text: the first lyric line it has there, with the
 * syllables of a word joined ("Mor-" "ning" is "Morning"). "" if it sings no words.
 */
export function barLyrics(measure: Pick<Measure, "voices">, trackId: string): string {
  const lines = new Map<string, { text: string; open: boolean }>(); // by lyric line; `open`: the word goes on
  for (const note of measure.voices?.[trackId]?.notes ?? []) {
    for (const lyric of note.lyrics ?? []) {
      const line = lines.get(lyric.number) ?? { text: "", open: false };
      line.text += (line.open || line.text === "" ? "" : " ") + lyric.text;
      line.open = lyric.syllabic === "begin" || lyric.syllabic === "middle";
      lines.set(lyric.number, line);
    }
  }
  const first = [...lines.keys()].sort((x, y) => Number(x) - Number(y) || x.localeCompare(y))[0];
  return first === undefined ? "" : lines.get(first)!.text;
}

/** One sung syllable, with when its note starts and stops (seconds, at the timeline's tempo). */
export interface LyricSyllable {
  text: string;
  startSec: number;
  endSec: number;
}

/** Syllables written together: "Ju" "le" "træ" "et" is one word. */
export interface LyricWord {
  syllables: LyricSyllable[];
}

export interface LyricLine {
  section: SectionSpan;
  /** What this voice sings in the line; empty if it rests through the bars the line covers. */
  words: LyricWord[];
  /**
   * What the melody voice sings in the same bars: all of it where it is not the same words as this voice's
   * (over the whole line), and nothing where it is the same. Empty also where the melody voice rests: see
   * `melodySilent`.
   */
  melody: LyricWord[];
  /** The melody voice is another voice and rests through the line, while this voice sings (show an ellipsis). */
  melodySilent: boolean;
  /** The voice the `melody` words are sung by. */
  melodyTrackId: string | null;
  /** Which stretch of bars between line starts this line is (counted over the whole performance). */
  group: number;
}

export interface SectionLyrics {
  section: SectionSpan;
  lines: LyricLine[];
}

/**
 * The lyrics of one voice, laid out for reading: per section, in lines of words made of syllables.
 *
 * Which syllable sounds where comes from the timeline (it already knows which lyric line each
 * section sings). Where a line of text starts is stored on the measures (`Measure.line_start`: the
 * score's own system breaks, or every few bars, and editable): a section starts a line, and so does
 * the first syllable in each bar marked as starting one. A word is never split across lines.
 *
 * Where the melody voice (`Measure.melody`) sings other words than this voice (which may be humming
 * "du"), a line also carries those words as `melody`, to be shown with it: compared over the whole line,
 * so all of them or none. A line in which this voice rests but the melody voice sings has `words` empty,
 * and one in which the melody voice rests but this voice sings has `melodySilent` (the box shows an
 * ellipsis for the one that rests).
 */
export class LyricsView {
  readonly sections: readonly SectionLyrics[];
  private readonly syllables: readonly LyricSyllable[];
  private readonly groups = new Map<number, number>(); // performed bar -> its line group

  constructor(
    private readonly timeline: Timeline,
    readonly trackId: string,
  ) {
    const sections: SectionLyrics[] = [];
    const all: LyricSyllable[] = [];
    const melody = melodyNotesByPosition(timeline, trackId);
    let group = -1;
    for (const span of timeline.spans) {
      if (span.lineStart || timeline.spans[span.position - 1]?.sectionId !== span.sectionId) group += 1; // a section starts a line too
      this.groups.set(span.position, group);
    }
    for (const section of timeline.sections) {
      const notes = timeline.notes.filter((n) => n.trackId === trackId && n.sectionId === section.id && n.syllable);
      if (notes.length === 0) continue;
      const lines = new Map(this.layOut(notes, section).map((line) => [line.group, line]));
      const positionsByLine = new Map<number, number[]>();
      for (const span of timeline.spans) {
        if (span.sectionId !== section.id) continue;
        const key = this.groups.get(span.position)!;
        positionsByLine.set(key, [...(positionsByLine.get(key) ?? []), span.position]);
      }
      for (const [key, positions] of positionsByLine) {
        const withMelody = positions.filter((p) => melody.has(p)); // the bars where another voice has the melody
        if (withMelody.length === 0) continue;
        const theirs = withMelody.flatMap((p) => melody.get(p)!);
        const mine = notes.filter((n) => withMelody.includes(n.position));
        if (lyricText(mine) === lyricText(theirs)) continue; // the same words, or none from either: nothing to add
        const line = lines.get(key) ?? { section, words: [], melody: [], melodySilent: false, melodyTrackId: null, group: key };
        line.melody = this.joinWords(theirs);
        line.melodySilent = theirs.length === 0;
        line.melodyTrackId = timeline.spans[withMelody[0]!]!.melody;
        lines.set(key, line);
      }
      sections.push({ section, lines: [...lines.values()].sort((a, b) => a.group - b.group) });
      all.push(...sections.at(-1)!.lines.flatMap((l) => l.words.flatMap((w) => w.syllables)));
    }
    this.sections = sections;
    this.syllables = all;
  }

  get isEmpty(): boolean {
    return this.syllables.length === 0;
  }

  /** The syllable being sung at `seconds`: the last one that has started, or null before the first. */
  syllableAt(seconds: number): LyricSyllable | null {
    let low = 0;
    let high = this.syllables.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (this.syllables[mid]!.startSec <= seconds) low = mid + 1;
      else high = mid;
    }
    return low === 0 ? null : this.syllables[low - 1]!;
  }

  /**
   * Index in `sections` of the section being sung at `seconds`: the last one that has started (0
   * before the first). A voice that rests through a section keeps showing the one before.
   */
  sectionIndexAt(seconds: number): number {
    let low = 0;
    let high = this.sections.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (this.sections[mid]!.section.startSec <= seconds) low = mid + 1;
      else high = mid;
    }
    return Math.max(0, low - 1);
  }

  private layOut(notes: ScheduledNote[], section: SectionSpan): LyricLine[] {
    const lines: LyricLine[] = [];
    let line: LyricLine | null = null;
    let word: LyricWord | null = null;
    let previous: ScheduledNote | null = null;
    for (const note of notes) {
      const syllable: LyricSyllable = {
        text: note.syllable!.text,
        startSec: note.startSec,
        endSec: note.startSec + note.durationSec,
      };
      if (word && previous?.syllable?.continues) {
        word.syllables.push(syllable); // the word goes on
      } else {
        if (line === null || (previous && this.startsNewLine(previous, note))) {
          line = { section, words: [], melody: [], melodySilent: false, melodyTrackId: null, group: this.groups.get(note.position)! };
          lines.push(line);
        }
        word = { syllables: [syllable] };
        line.words.push(word);
      }
      previous = note;
    }
    return lines;
  }

  /** Notes with syllables as words: the syllables of a word that goes on are put together. */
  private joinWords(notes: readonly ScheduledNote[]): LyricWord[] {
    const result: LyricWord[] = [];
    let open = false;
    for (const note of notes) {
      const syllable = { text: note.syllable!.text, startSec: note.startSec, endSec: note.startSec + note.durationSec };
      if (open) result.at(-1)!.syllables.push(syllable);
      else result.push({ syllables: [syllable] });
      open = note.syllable!.continues;
    }
    return result;
  }

  /** The first syllable in a bar that starts a line, where the previous syllable was in another bar. */
  private startsNewLine(previous: ScheduledNote, next: ScheduledNote): boolean {
    return next.position !== previous.position && this.timeline.spans[next.position]!.lineStart;
  }
}
