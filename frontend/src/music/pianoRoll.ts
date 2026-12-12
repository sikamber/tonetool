import type { Key } from "../api/types";
import { KeyColors, type NoteColor } from "./keyColors";
import { melodyNotesFor } from "./melodyLyrics";
import type { Timeline } from "./timeline";

export interface PianoRollOptions {
  pixelsPerSecond: number;
  rowHeight: number;
  measureLyric?: MeasureLyric;
}

export interface NoteRect {
  x: number;
  y: number;
  width: number;
  height: number;
  trackId: string;
  pitch: number;
  color: NoteColor;
}

/** A syllable to print under the notes, and where. */
export interface LyricMark {
  trackId: string;
  /** Where its note starts. */
  x: number;
  /** Where the text starts: at `x`, or further right if the syllable before it is still running (see `placeSyllables`). */
  textX: number;
  /** Where the text ends. */
  endX: number;
  syllable: string;
  /** True if the word goes on in the next syllable. */
  continues: boolean;
  /**
   * What to print at `textX`: the syllable ("Ju-" if the word goes on). Where crowded syllables of one word
   * are written together, the first has all of them ("Julet") and the others have nothing.
   */
  text: string;
}

/** The width in pixels of a lyric as the painter prints it; `melody` for the melody voice's words, which are set smaller. */
export type MeasureLyric = (text: string, melody: boolean) => number;

/** A chord symbol to print over the notes, from where it is written to where the next chord begins. */
export interface ChordMark {
  symbol: string;
  x: number;
  limitX: number;
}

export interface PitchRow {
  pitch: number;
  y: number;
  /** "C4" on C rows, otherwise null. */
  label: string | null;
  isBlackKey: boolean;
}

export interface SectionMark {
  id: string;
  name: string;
  x: number;
  endX: number;
}

/** Where a bar starts, with its printed number. */
export interface BarMark {
  number: string;
  x: number;
}

/** A stretch of the performance in one key (a new one starts where a bar sets another key). */
export interface KeyRegion {
  x: number;
  endX: number;
  colors: KeyColors;
}

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const BLACK_KEYS = new Set([1, 3, 6, 8, 10]);
const MIN_RANGE = 12; // at least an octave of rows
const GAP = 1; // pixels between notes that follow each other
// about what a character takes, for where there is no canvas to measure on
const estimateLyric: MeasureLyric = (text, melody) => text.length * (melody ? 6 : 7);
const SYLLABLE_SPACE = 4; // pixels kept free between two words

/**
 * Sets where each syllable of one voice (in order) is printed: under its note, or where that would run it into
 * a neighbour, in a group with the neighbours that are spread over the room they need, as near their notes
 * as can be (the group is centred on them, so the push goes both left and right). The syllables stay in order
 * on one row and none is cut off; the roll's left edge is the limit to the left. Syllables of one word that
 * end up in a group need no hyphen or space between them and are written together.
 */
function placeSyllables(marks: LyricMark[], width: (text: string) => number): void {
  const alone = (m: LyricMark): number => width(m.continues ? `${m.syllable}-` : m.syllable);
  // from where a mark starts to where the next one of its group does
  const advance = (m: LyricMark): number => (m.continues ? width(m.syllable) : width(m.syllable) + SYLLABLE_SPACE);
  // groups of marks next to each other: where the first one starts, and for the mean of the starts the notes
  // would give it (`sum` / `count`) and how much room the group takes
  interface Group { first: number; count: number; sum: number; width: number; start: number }
  const groups: Group[] = [];
  marks.forEach((m, i) => {
    let g: Group = { first: i, count: 1, sum: m.x, width: alone(m), start: m.x };
    for (let prev = groups.at(-1); prev && prev.start + prev.width + SYLLABLE_SPACE > g.start; prev = groups.at(-1)) {
      groups.pop();
      const last = marks[g.first - 1]!;
      const shift = prev.width - alone(last) + advance(last);
      const count = prev.count + g.count;
      const sum = prev.sum + g.sum - g.count * shift;
      g = { first: prev.first, count, sum, width: shift + g.width, start: Math.max(0, sum / count) };
    }
    groups.push(g);
  });
  for (const g of groups) {
    let x = g.start;
    let head: LyricMark | null = null; // the first syllable of the word being written together
    for (let i = g.first; i < g.first + g.count; i++) {
      const m = marks[i]!;
      const goesOn = m.continues && i < g.first + g.count - 1;
      const text = goesOn ? m.syllable : m.continues ? `${m.syllable}-` : m.syllable;
      m.textX = x;
      if (head) {
        head.text += text;
        head.endX = x + width(text);
        m.text = "";
        m.endX = x;
      } else {
        m.text = text;
        m.endX = x + width(text);
      }
      head = goesOn ? (head ?? m) : null;
      x += advance(m);
    }
  }
}

/** Name of a MIDI pitch with its octave: 60 is "C4". */
export const pitchName = (pitch: number): string => `${NOTE_NAMES[pitch % 12]}${Math.floor(pitch / 12) - 1}`;

/**
 * Where everything goes in a piano roll: time runs to the right, pitch upwards, in pixels.
 *
 * Pure geometry, so it can be tested without a canvas. Rectangles are in x order, which lets the
 * view find the ones in a scrolled window by binary search instead of looking at every note.
 */
export class PianoRollLayout {
  private readonly timeline: Timeline;
  readonly rects: readonly NoteRect[];
  readonly rows: readonly PitchRow[];
  private readonly lyrics = new Map<string, LyricMark[]>();
  private readonly melodyLyrics = new Map<string, LyricMark[]>(); // by the voice they are shown for, made when asked
  /** True if the piece names a melody voice anywhere, so there is a row for its words under the notes. */
  readonly hasMelody: boolean;
  readonly sections: readonly SectionMark[];
  readonly keyRegions: readonly KeyRegion[];
  /** Every performed bar, in order (a repeated bar appears each time it is played). */
  readonly bars: readonly BarMark[];
  readonly chords: readonly ChordMark[];
  readonly lowPitch: number;
  readonly highPitch: number;
  readonly width: number;
  readonly height: number;
  private readonly widest: number;

  constructor(
    timeline: Timeline,
    private readonly options: PianoRollOptions,
  ) {
    this.timeline = timeline;
    this.hasMelody = timeline.spans.some((s) => s.melody !== null);
    const { pixelsPerSecond, rowHeight } = options;
    const keys = new Map<string, KeyColors>(); // one per distinct key
    const colorsOf = (key: Key | null): KeyColors => {
      const id = key ? `${key.tonic} ${key.mode}` : "";
      if (!keys.has(id)) keys.set(id, new KeyColors(key));
      return keys.get(id)!;
    };
    this.sections = timeline.sections.map((s) => ({
      id: s.id,
      name: s.name,
      x: s.startSec * pixelsPerSecond,
      endX: s.endSec * pixelsPerSecond,
    }));
    const regions: KeyRegion[] = [];
    const regionKeys: string[] = [];
    for (const span of timeline.spans) {
      const id = span.key ? `${span.key.tonic} ${span.key.mode}` : "";
      const x = span.startSec * pixelsPerSecond;
      const endX = span.endSec * pixelsPerSecond;
      if (regionKeys.at(-1) === id) regions.at(-1)!.endX = endX;
      else {
        regions.push({ x, endX, colors: colorsOf(span.key) });
        regionKeys.push(id);
      }
    }
    this.keyRegions = regions;
    this.bars = timeline.spans.map((s) => ({ number: s.number, x: s.startSec * pixelsPerSecond }));
    this.chords = timeline.chords.map((c) => ({ symbol: c.symbol, x: c.startSec * pixelsPerSecond, limitX: c.endSec * pixelsPerSecond }));
    const pitches = timeline.notes.map((n) => n.pitch);
    const low = pitches.length ? Math.min(...pitches) - 1 : 59;
    const high = pitches.length ? Math.max(...pitches) + 1 : 72;
    const missing = Math.max(0, MIN_RANGE - (high - low));
    this.lowPitch = Math.max(0, low - Math.floor(missing / 2));
    this.highPitch = Math.min(127, high + Math.ceil(missing / 2));
    this.height = (this.highPitch - this.lowPitch + 1) * rowHeight;
    this.width = Math.max(1, timeline.duration * pixelsPerSecond);

    this.rects = timeline.notes.map((n) => ({
        x: n.startSec * pixelsPerSecond,
        y: (this.highPitch - n.pitch) * rowHeight,
        width: Math.max(2, n.durationSec * pixelsPerSecond - GAP),
        height: rowHeight - GAP,
        trackId: n.trackId,
        pitch: n.pitch,
        color: colorsOf(timeline.spans[n.position]?.key ?? null).colorOf(n.pitch),
      }));
    for (const n of timeline.notes) {
      if (!n.syllable) continue;
      const own = this.lyrics.get(n.trackId) ?? [];
      const x = n.startSec * pixelsPerSecond;
      own.push({ trackId: n.trackId, x, textX: x, endX: x, syllable: n.syllable.text, continues: n.syllable.continues, text: "" });
      this.lyrics.set(n.trackId, own);
    }
    const measure = options.measureLyric ?? estimateLyric;
    for (const marks of this.lyrics.values()) placeSyllables(marks, (text) => measure(text, false));
    this.widest = this.rects.reduce((w, r) => Math.max(w, r.width), 0);

    const rows: PitchRow[] = [];
    for (let pitch = this.highPitch; pitch >= this.lowPitch; pitch--) {
      rows.push({
        pitch,
        y: (this.highPitch - pitch) * rowHeight,
        label: pitch % 12 === 0 ? pitchName(pitch) : null,
        isBlackKey: BLACK_KEYS.has(pitch % 12),
      });
    }
    this.rows = rows;
  }

  get rowHeight(): number {
    return this.options.rowHeight;
  }

  timeToX(seconds: number): number {
    return seconds * this.options.pixelsPerSecond;
  }

  xToTime(x: number): number {
    return x / this.options.pixelsPerSecond;
  }

  /** The notes that overlap the horizontal window [x0, x1]. */
  rectsBetween(x0: number, x1: number): NoteRect[] {
    const first = this.firstIndexAtOrAfter(x0 - this.widest);
    const found: NoteRect[] = [];
    for (let i = first; i < this.rects.length; i++) {
      const rect = this.rects[i]!;
      if (rect.x >= x1) break;
      if (rect.x + rect.width >= x0) found.push(rect);
    }
    return found;
  }

  /** The vertical position of the top of the row of a pitch. */
  yOfPitch(pitch: number): number {
    return (this.highPitch - pitch) * this.options.rowHeight;
  }

  /** The lowest, highest and median pitch of a voice's notes (null if it has none): where on the roll it sings. */
  pitchesOf(trackId: string): { low: number; high: number; median: number } | null {
    const pitches = this.rects.filter((r) => r.trackId === trackId).map((r) => r.pitch).sort((a, b) => a - b);
    if (pitches.length === 0) return null;
    return { low: pitches[0]!, high: pitches.at(-1)!, median: pitches[pitches.length >> 1]! };
  }

  /** The colours of the key at horizontal position `x` (those of the first stretch before the start). */
  colorsAt(x: number): KeyColors {
    const region = this.keyRegions.findLast((r) => r.x <= x) ?? this.keyRegions[0];
    return region?.colors ?? new KeyColors(null);
  }

  /** The syllables of one voice whose text may reach the horizontal window [x0, x1]. */
  lyricsBetween(trackId: string, x0: number, x1: number): LyricMark[] {
    return (this.lyrics.get(trackId) ?? []).filter((m) => m.textX < x1 && m.endX >= x0);
  }

  /** The chords whose text may reach the horizontal window [x0, x1]. */
  chordsBetween(x0: number, x1: number): ChordMark[] {
    return this.chords.filter((c) => c.x < x1 && c.limitX >= x0);
  }

  /**
   * The words of the melody voice to print, faintly, for a voice that sings other words than it (see
   * `melodyNotesFor`), whose text may reach the horizontal window [x0, x1].
   */
  melodyLyricsBetween(trackId: string, x0: number, x1: number): LyricMark[] {
    let marks = this.melodyLyrics.get(trackId);
    if (!marks) {
      const notes = [...melodyNotesFor(this.timeline, trackId).values()].flat().sort((a, b) => a.startSec - b.startSec);
      marks = notes.map((n) => {
        const x = n.startSec * this.options.pixelsPerSecond;
        return { trackId: n.trackId, x, textX: x, endX: x, syllable: n.syllable!.text, continues: n.syllable!.continues, text: "" };
      });
      const measure = this.options.measureLyric ?? estimateLyric;
      placeSyllables(marks, (text) => measure(text, true));
      this.melodyLyrics.set(trackId, marks);
    }
    return marks.filter((m) => m.textX < x1 && m.endX >= x0);
  }

  private firstIndexAtOrAfter(x: number): number {
    let low = 0;
    let high = this.rects.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (this.rects[mid]!.x >= x) high = mid;
      else low = mid + 1;
    }
    return low;
  }
}
