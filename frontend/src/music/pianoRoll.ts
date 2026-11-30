import type { Key } from "../api/types";
import { KeyColors, type NoteColor } from "./keyColors";
import { melodyNotesFor } from "./melodyLyrics";
import type { Timeline } from "./timeline";

export interface PianoRollOptions {
  pixelsPerSecond: number;
  rowHeight: number;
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

/** A syllable to print under the notes: what it says ("Ju-" if the word goes on) and where it may be drawn. */
export interface LyricMark {
  trackId: string;
  /** Where its note starts. */
  x: number;
  /** Where the text must stop: where the voice's next syllable starts (a little way past the last one). */
  limitX: number;
  text: string;
}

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
const LAST_SYLLABLE_ROOM = 120; // pixels the last syllable of a voice may use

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
      const previous = own.at(-1);
      if (previous) previous.limitX = x;
      own.push({ trackId: n.trackId, x, limitX: x + LAST_SYLLABLE_ROOM, text: n.syllable.text + (n.syllable.continues ? "-" : "") });
      this.lyrics.set(n.trackId, own);
    }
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
    return (this.lyrics.get(trackId) ?? []).filter((m) => m.x < x1 && m.limitX >= x0);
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
      marks = notes.map((n, i) => {
        const x = n.startSec * this.options.pixelsPerSecond;
        const next = notes[i + 1];
        return {
          trackId: n.trackId,
          x,
          limitX: next ? next.startSec * this.options.pixelsPerSecond : x + LAST_SYLLABLE_ROOM,
          text: n.syllable!.text + (n.syllable!.continues ? "-" : ""),
        };
      });
      this.melodyLyrics.set(trackId, marks);
    }
    return marks.filter((m) => m.x < x1 && m.limitX >= x0);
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
