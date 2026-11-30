/**
 * Unrolling: apply a piece's sections to its measures to get absolute-time events.
 *
 * A port of `src/tonetool/timeline.py`. This is the one place on the frontend that knows how to turn
 * notated structure into performance time. Differences from the Python version: the sequence is
 * built section by section (so every span knows its section), and notes are sorted by start time.
 */
import { lyricOnLine } from "./lyricLine";
import { beatLength } from "./meter";
import { measureSwings, measureWarp } from "./swing";
import type { Key, Note, Piece, Section } from "../api/types";

/** A chord symbol over the performance: from where it is written to the next chord (or the end). */
export interface ChordEvent {
  symbol: string;
  startSec: number;
  endSec: number;
}

export interface MeasureSpan {
  position: number; // 0-based position in the performed sequence
  sourceMeasure: number; // notated measure index
  number: string; // the measure's printed number
  sectionId: string;
  startSec: number;
  endSec: number;
  beatSecs: number;
  beats: number;
  /** A line of lyrics starts at this bar (stored on the measure). */
  lineStart: boolean;
  /** The key in force in this bar. */
  key: Key | null;
  /** The id of the voice that carries the main lyrics in this bar (null if none is set). */
  melody: string | null;
}

/** The syllable sung on a note, in the lyric line of its section. */
export interface Syllable {
  text: string;
  /** True if the word goes on in the next syllable. */
  continues: boolean;
}

export interface ScheduledNote {
  trackId: string;
  pitch: number;
  startSec: number;
  durationSec: number;
  sourceMeasure: number;
  position: number;
  sectionId: string;
  /** False: enters a note that is already held, so no re-strike is wanted. */
  attack: boolean;
  /** What is sung on this note in its section, or null. */
  syllable: Syllable | null;
}

export interface SectionSpan {
  id: string;
  name: string;
  startSec: number;
  endSec: number;
  /** The key in force at the start of this section (it may change within it). */
  key: Key | null;
}

/** One metronome beat. The first beat of every performed measure is the accented one. */
export interface Beat {
  startSec: number;
  accent: boolean;
}

export class Timeline {
  private beatList: readonly Beat[] | null = null;

  constructor(
    readonly spans: readonly MeasureSpan[],
    readonly notes: readonly ScheduledNote[],
    readonly sections: readonly SectionSpan[],
    readonly chords: readonly ChordEvent[] = [],
  ) {}

  /** Total length in seconds. */
  get duration(): number {
    return this.spans.at(-1)?.endSec ?? 0;
  }

  /** Every beat of the performance, in order (compound meters beat in dotted units, see `beatLength`). */
  get beats(): readonly Beat[] {
    this.beatList ??= this.spans.flatMap((span) =>
      Array.from({ length: span.beats }, (_, i) => ({ startSec: span.startSec + i * span.beatSecs, accent: i === 0 })),
    );
    return this.beatList;
  }

  /** The performed measure sounding at `seconds` (for cursor following). */
  spanAt(seconds: number): MeasureSpan {
    const index = Math.max(0, lastIndexAtOrBefore(this.spans, seconds));
    return this.spans[index]!;
  }

  /** The section sounding at `seconds`. */
  sectionAt(seconds: number): SectionSpan {
    const index = Math.max(0, lastIndexAtOrBefore(this.sections, seconds));
    return this.sections[index]!;
  }

  /** When a section starts, in seconds. */
  sectionStart(sectionId: string): number {
    const found = this.sections.find((s) => s.id === sectionId);
    if (!found) {
      throw new Error(`no section ${JSON.stringify(sectionId)}; have ${this.sections.map((s) => s.id)}`);
    }
    return found.startSec;
  }

  notesFor(trackId: string): ScheduledNote[] {
    return this.notes.filter((n) => n.trackId === trackId);
  }
}

/** Index of the last item whose `startSec` is <= `seconds` (-1 if there is none). */
function lastIndexAtOrBefore(items: readonly { startSec: number }[], seconds: number): number {
  let low = 0;
  let high = items.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (items[mid]!.startSec <= seconds) low = mid + 1;
    else high = mid;
  }
  return low - 1;
}

export { beatLength } from "./meter";

/** The tempo of every measure in quarter-note BPM. A mark carries forward in *notated* order. */
export function measureBpms(piece: Piece): number[] {
  let current = 0;
  return piece.measures.map((measure) => {
    if (measure.tempo != null) current = measure.tempo;
    return current;
  });
}

/** The key of every measure: its own mark, else that of the measure before in notated order (null before the first). */
export function measureKeys(piece: Piece): (Key | null)[] {
  let current: Key | null = null;
  return piece.measures.map((measure) => {
    current = measure.key ?? current;
    return current;
  });
}

/** The id of the track that carries the main lyrics in every measure (marks carried forward; null before the first). */
export function measureMelodies(piece: Piece): (string | null)[] {
  let current: string | null = null;
  return piece.measures.map((measure) => {
    current = measure.melody ?? current;
    return current;
  });
}

const EPSILON = 1e-6;

/** The syllable of `note` on the lyric line that `section` sings (see `Section.lyric_number`, and "any" in `lyricLine.ts`). */
function syllableOf(note: Note, section: Section): Syllable | null {
  const lyric = lyricOnLine(note.lyrics, section.lyric_number);
  if (!lyric) return null;
  return { text: lyric.text, continues: lyric.syllabic === "begin" || lyric.syllabic === "middle" };
}

/**
 * Builds a `Timeline` from a piece. `tempoScale` multiplies the notated tempo (0.8 = 20% slower).
 *
 * Ties are resolved in *performed* order. A note flagged `tied` extends the held note of the same
 * pitch if that note ends exactly where this one starts (any chain length, across barlines, voltas
 * and jumps). If there is nothing to continue (a jump or loop point landed mid-tie), it sounds for
 * its own duration without an attack, as a singer entering a held note.
 */
export class TimelineBuilder {
  constructor(
    private readonly piece: Piece,
    private readonly tempoScale = 1,
  ) {
    if (!(tempoScale > 0)) throw new Error("tempoScale must be positive");
  }

  build(): Timeline {
    const bpms = measureBpms(this.piece);
    const spans: MeasureSpan[] = [];
    const notes: ScheduledNote[] = [];
    const sections: SectionSpan[] = [];
    const chords: ChordEvent[] = [];
    const held = new Map<string, ScheduledNote>(); // `${track}:${pitch}` -> latest note of that pitch
    let clock = 0;
    let position = 0;
    const keys = measureKeys(this.piece);
    const melodies = measureMelodies(this.piece);
    const swings = measureSwings(this.piece);

    for (const section of this.piece.sections) {
      const sectionStart = clock;
      const sequence = this.measureSequence(section);
      for (const index of sequence) {
        const measure = this.piece.measures[index]!;
        const secondsPerQuarter = 60 / (bpms[index]! * this.tempoScale);
        const lengthSec = measure.length * secondsPerQuarter;
        const beat = beatLength(measure);
        const swing = swings[index]!;
        const chordWarp = measureWarp(measure, swing, (measure.chords ?? []).map((c) => c.offset)); // where swung things fall (see `swing.ts`)
        spans.push({
          position,
          sourceMeasure: index,
          number: measure.number,
          sectionId: section.id,
          startSec: clock,
          endSec: clock + lengthSec,
          beatSecs: beat * secondsPerQuarter,
          beats: Math.max(1, Math.round(measure.length / beat)),
          lineStart: measure.line_start,
          key: keys[index] ?? null,
          melody: melodies[index] ?? null,
        });
        for (const chord of measure.chords ?? []) {
          const startSec = clock + chordWarp(chord.offset) * secondsPerQuarter;
          chords.push({ symbol: chord.symbol, startSec, endSec: clock + lengthSec });
        }
        for (const [trackId, voice] of Object.entries(measure.voices ?? {})) {
          // each voice swings by itself: one may play triplets in a beat where another swings its eighths
          const warp = measureWarp(measure, swing, (voice.notes ?? []).flatMap((n) => [n.offset, n.offset + n.duration]));
          for (const note of voice.notes ?? []) {
            const startQuarters = warp(note.offset);
            const startSec = clock + startQuarters * secondsPerQuarter;
            const durationSec = (warp(note.offset + note.duration) - startQuarters) * secondsPerQuarter;
            if (durationSec <= 0) continue;
            const key = `${trackId}:${note.pitch}`;
            const previous = held.get(key);
            if (note.tied && previous && Math.abs(previous.startSec + previous.durationSec - startSec) < EPSILON) {
              previous.durationSec += durationSec;
              continue;
            }
            const scheduled: ScheduledNote = {
              trackId,
              pitch: note.pitch,
              startSec,
              durationSec,
              sourceMeasure: index,
              position,
              sectionId: section.id,
              attack: !note.tied,
              syllable: syllableOf(note, section),
            };
            notes.push(scheduled);
            held.set(key, scheduled);
          }
        }
        clock += lengthSec;
        position += 1;
      }
      sections.push({ id: section.id, name: section.name, startSec: sectionStart, endSec: clock, key: keys[sequence[0]!] ?? null });
    }
    notes.sort((a, b) => a.startSec - b.startSec);
    // a chord sounds until the next one is written (a bar without a chord goes on with the last)
    for (const [i, chord] of chords.entries()) chord.endSec = chords[i + 1]?.startSec ?? clock;
    return new Timeline(spans, notes, sections, chords);
  }

  private measureSequence(section: Section): number[] {
    const count = this.piece.measures.length;
    const sequence: number[] = [];
    for (const { start, end } of section.segments) {
      if (start < 0 || end >= count) {
        throw new Error(`section ${section.id}: segment ${start}-${end} outside 0-${count - 1}`);
      }
      for (let m = start; m <= end; m++) sequence.push(m);
    }
    return sequence;
  }
}
