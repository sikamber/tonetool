import type { PitchTrace } from "../pitch/pitchTrace";
import type { LyricMark, MeasureLyric, NoteRect, PianoRollLayout } from "../music/pianoRoll";

/** Width of the pitch-label column, in pixels. */
export const LABEL_WIDTH = 48;
/** Heights of the strips of the header over the roll: bar numbers, then section names, then chords. */
export const BARS_HEIGHT = 12;
export const SECTIONS_HEIGHT = 22;
export const CHORDS_HEIGHT = 20;
/** Heights of the strip along the bottom where the focused voice's syllables are printed, and of the row over it for the melody voice's words. */
const lyricsHeight = (size: number): number => size + 7;
const melodyHeight = (size: number): number => size + 3;
/** The fonts of the two, for lyrics of `size` pixels: the melody voice's words are set a little smaller. */
const lyricFont = (size: number): string => `${size}px ui-sans-serif, system-ui, sans-serif`;
const melodyFont = (size: number): string => lyricFont(size - 2);

/** Measures lyrics in the fonts they are painted in, for the layout; undefined where there is no canvas. */
export function lyricMeasure(size: number): MeasureLyric | undefined {
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return undefined;
  return (text, melody) => {
    ctx.font = melody ? melodyFont(size) : lyricFont(size);
    return ctx.measureText(text).width;
  };
}

/** What the roll shows: a person chooses these (see the settings of the piano roll panel). */
export interface RollOptions {
  /** Draw the notes of the voices that are not in focus (in grey). */
  showOtherVoices: boolean;
  /** Colour the notes of the voice in focus by their place in the key; else they are one plain colour. */
  coloredNotes: boolean;
  /** Print the syllables of the voice in focus under its notes. */
  showLyrics: boolean;
  /** Print the melody voice's words over them where this voice sings something else. */
  showMelodyLyrics: boolean;
  /** Show the chord symbols over the roll. */
  showChords: boolean;
  /** Size of the lyrics under the notes, in pixels. */
  lyricSize: number;
}

export const DEFAULT_ROLL_OPTIONS: RollOptions = {
  showOtherVoices: true,
  coloredNotes: true,
  showLyrics: true,
  showMelodyLyrics: true,
  showChords: true,
  lyricSize: 13,
};

/** The header over the roll: bar numbers and section names, and the chords if they are shown. */
export const headerHeight = (options: RollOptions): number => BARS_HEIGHT + SECTIONS_HEIGHT + (options.showChords ? CHORDS_HEIGHT : 0);

/** The strip under the notes: the voice's own words, and over them a row for the melody voice's words if the piece has one. */
export const footerHeight = (layout: PianoRollLayout, options: RollOptions): number =>
  (options.showLyrics ? lyricsHeight(options.lyricSize) : 0) + (options.showMelodyLyrics && layout.hasMelody ? melodyHeight(options.lyricSize) : 0);

export interface PaintView {
  /** Size of the visible area in CSS pixels. */
  width: number;
  height: number;
  scrollLeft: number;
  scrollTop: number;
  /** Where the playhead is, in seconds; null to draw none. */
  playheadSec: number | null;
  /** The voice in focus is drawn in colour, over the others, which are grey. */
  focusTrack: string;
  /** Voices drawn dimmed. */
  mutedTracks: ReadonlySet<string>;
  options: RollOptions;
  /** What the person has sung, drawn as a line over the notes; null to draw none. */
  pitchTrace: PitchTrace | null;
}

const COLORS = {
  background: "#09090b",
  panel: "#18181b",
  // Rows are shaded like the keys of a piano: white keys light, black keys dark.
  whiteKeyRow: "#1f1f23",
  blackKeyRow: "#0d0d10",
  // The tonic row is tinted with the colour of do.
  tonicRow: "rgba(59, 130, 246, 0.2)",
  octaveLine: "rgba(255, 255, 255, 0.12)",
  sectionLine: "rgba(255, 255, 255, 0.2)",
  label: "#a1a1aa",
  sectionName: "#d4d4d8",
  chord: "#fde68a",
  lyric: "#e4e4e7",
  melodyLyric: "#71717a",
  barNumber: "#52525b",
  plainNote: "#d4d4d8",
  outline: "rgba(255, 255, 255, 0.75)",
  otherVoice: "rgb(113, 113, 122)",
  playhead: "#fbbf24",
  voice: "#22d3ee",
};

/**
 * Draws the visible part of a piano roll on a canvas. All the geometry is in the layout; this only
 * turns it into pixels for the current scroll position: rows, section lines, notes, the playhead,
 * and on top of them the pitch labels (with a swatch of each row's colour) and the section header.
 */
export class PianoRollPainter {
  private options: RollOptions = DEFAULT_ROLL_OPTIONS; // those of the paint in progress

  constructor(private readonly layout: PianoRollLayout) {}

  paint(ctx: CanvasRenderingContext2D, view: PaintView): void {
    this.options = view.options;
    const { width, height } = view;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = COLORS.background;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.beginPath();
    ctx.rect(LABEL_WIDTH, this.header, width - LABEL_WIDTH, height - this.header - this.footer);
    ctx.clip();
    this.paintRows(ctx, view);
    this.paintSectionLines(ctx, view);
    this.paintNotes(ctx, view);
    this.paintPitchTrace(ctx, view);
    this.paintPlayhead(ctx, view);
    ctx.restore();

    this.paintLabels(ctx, view);
    this.paintHeader(ctx, view);
    this.paintLyrics(ctx, view);
  }

  private paintRows(ctx: CanvasRenderingContext2D, { width, height, scrollLeft, scrollTop }: PaintView): void {
    const rowHeight = this.rowHeight;
    for (const row of this.layout.rows) {
      const y = this.header + row.y - scrollTop;
      if (y + rowHeight < this.header || y > height) continue;
      ctx.fillStyle = row.isBlackKey ? COLORS.blackKeyRow : COLORS.whiteKeyRow;
      ctx.fillRect(LABEL_WIDTH, y, width - LABEL_WIDTH, rowHeight);
      // the tonic differs from one stretch to the next when the piece modulates
      ctx.fillStyle = COLORS.tonicRow;
      for (const region of this.layout.keyRegions) {
        if (!region.colors.hasKey || region.colors.offsetOf(row.pitch) !== 0) continue;
        const x0 = Math.max(LABEL_WIDTH, LABEL_WIDTH + region.x - scrollLeft);
        const x1 = Math.min(width, LABEL_WIDTH + region.endX - scrollLeft);
        if (x1 > x0) ctx.fillRect(x0, y, x1 - x0, rowHeight);
      }
      if (row.label) {
        ctx.fillStyle = COLORS.octaveLine;
        ctx.fillRect(LABEL_WIDTH, y + rowHeight - 1, width - LABEL_WIDTH, 1);
      }
    }
  }

  private paintSectionLines(ctx: CanvasRenderingContext2D, { height, scrollLeft }: PaintView): void {
    ctx.fillStyle = COLORS.sectionLine;
    for (const mark of this.layout.sections) {
      ctx.fillRect(Math.round(LABEL_WIDTH + mark.x - scrollLeft), this.header, 1, height - this.header - this.footer);
    }
  }

  private paintNotes(ctx: CanvasRenderingContext2D, view: PaintView): void {
    const { width, scrollLeft, focusTrack } = view;
    const notes = this.layout.rectsBetween(scrollLeft, scrollLeft + width - LABEL_WIDTH);
    // the other voices first, so that the notes in focus are never hidden behind them
    if (this.options.showOtherVoices) for (const note of notes) if (note.trackId !== focusTrack) this.paintNote(ctx, view, note, false);
    for (const note of notes) if (note.trackId === focusTrack) this.paintNote(ctx, view, note, true);
    ctx.globalAlpha = 1;
  }

  private paintNote(ctx: CanvasRenderingContext2D, view: PaintView, note: NoteRect, focused: boolean): void {
    const x = LABEL_WIDTH + note.x - view.scrollLeft;
    const y = this.header + note.y - view.scrollTop;
    // a muted voice is dimmed, except the one in focus: muting that one (to sing along) must not make the roll hard to read
    ctx.globalAlpha = focused ? 1 : view.mutedTracks.has(note.trackId) ? 0.22 : 0.6;
    const colored = this.options.coloredNotes;
    ctx.fillStyle = !focused ? COLORS.otherVoice : colored ? note.color.css : COLORS.plainNote;
    ctx.fillRect(x, y, note.width, note.height);
    if (focused && colored && !note.color.inKey) {
      ctx.strokeStyle = COLORS.outline;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, note.width - 1, note.height - 1);
    }
  }

  /** The sung pitch as a line, one stroke for each stretch of continuous singing, centred on the row of the nearest pitch it passes. */
  private paintPitchTrace(ctx: CanvasRenderingContext2D, { width, scrollLeft, scrollTop, pitchTrace }: PaintView): void {
    if (!pitchTrace) return;
    const first = this.layout.xToTime(scrollLeft);
    const last = this.layout.xToTime(scrollLeft + width - LABEL_WIDTH);
    ctx.strokeStyle = COLORS.voice;
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    for (const line of pitchTrace.lines) {
      if (line.at(-1)!.sec < first || line[0]!.sec > last) continue;
      ctx.beginPath();
      line.forEach((point, i) => {
        const x = LABEL_WIDTH + this.layout.timeToX(point.sec) - scrollLeft;
        const y = this.header + this.layout.yOfPitch(point.midi) + this.rowHeight / 2 - scrollTop;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
  }

  private paintPlayhead(ctx: CanvasRenderingContext2D, { height, scrollLeft, playheadSec }: PaintView): void {
    if (playheadSec === null) return;
    ctx.fillStyle = COLORS.playhead;
    ctx.fillRect(Math.round(LABEL_WIDTH + this.layout.timeToX(playheadSec) - scrollLeft) - 1, this.header, 2, height - this.header - this.footer);
  }

  private paintLabels(ctx: CanvasRenderingContext2D, { height, scrollLeft, scrollTop }: PaintView): void {
    const colors = this.layout.colorsAt(scrollLeft); // the key at the left edge of the view
    ctx.fillStyle = COLORS.panel;
    ctx.fillRect(0, this.header, LABEL_WIDTH, height - this.header - this.footer);
    ctx.font = "9px ui-monospace, monospace";
    ctx.textBaseline = "middle";
    const rowHeight = this.rowHeight;
    for (const row of this.layout.rows) {
      const y = this.header + row.y - scrollTop;
      if (y + rowHeight < this.header || y > height - this.footer) continue;
      if (this.options.coloredNotes) {
        ctx.fillStyle = colors.colorOf(row.pitch).css; // a swatch of the colour of this row's notes
        ctx.fillRect(0, y, 5, rowHeight - 1);
      }
      if (row.label) {
        ctx.fillStyle = COLORS.label;
        ctx.fillText(row.label, 9, y + rowHeight / 2);
      }
    }
  }

  private paintHeader(ctx: CanvasRenderingContext2D, { width, scrollLeft }: PaintView): void {
    ctx.fillStyle = COLORS.panel;
    ctx.fillRect(0, 0, width, this.header);
    ctx.save();
    ctx.beginPath();
    ctx.rect(LABEL_WIDTH, 0, width - LABEL_WIDTH, this.header);
    ctx.clip();
    this.paintBarNumbers(ctx, scrollLeft, width);
    ctx.font = "11px ui-sans-serif, system-ui, sans-serif";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.sectionName;
    for (const mark of this.layout.sections) {
      ctx.fillText(mark.name, LABEL_WIDTH + mark.x - scrollLeft + 5, BARS_HEIGHT + SECTIONS_HEIGHT / 2);
    }
    // the chords, each cut off where the next begins; they stand over the notes they go with
    ctx.font = "bold 12px ui-sans-serif, system-ui, sans-serif";
    ctx.fillStyle = COLORS.chord;
    const chords = this.options.showChords ? this.layout.chordsBetween(scrollLeft, scrollLeft + width - LABEL_WIDTH) : [];
    for (const chord of chords) {
      const x = LABEL_WIDTH + chord.x - scrollLeft;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, BARS_HEIGHT + SECTIONS_HEIGHT, Math.max(0, chord.limitX - chord.x - 3), CHORDS_HEIGHT);
      ctx.clip();
      ctx.fillText(chord.symbol, x + 1, BARS_HEIGHT + SECTIONS_HEIGHT + CHORDS_HEIGHT / 2);
      ctx.restore();
    }
    ctx.restore();
  }

  /**
   * The printed number of each bar in a thin strip at the top, faint, with a small tick at the bar's
   * start. A number that would run into the one before it is left out, so zooming out thins them.
   */
  private paintBarNumbers(ctx: CanvasRenderingContext2D, scrollLeft: number, width: number): void {
    ctx.font = "9px ui-monospace, monospace";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.barNumber;
    let freeFrom = -Infinity; // the screen position where the last number ended
    for (const bar of this.layout.bars) {
      const x = LABEL_WIDTH + bar.x - scrollLeft;
      if (x > width) break;
      const end = x + 3 + ctx.measureText(bar.number).width;
      if (end < LABEL_WIDTH || x < freeFrom) continue;
      ctx.fillRect(Math.round(x), 0, 1, 4);
      ctx.fillText(bar.number, x + 3, BARS_HEIGHT / 2);
      freeFrom = end + 6;
    }
  }

  /** The strip under the notes: the focused voice's syllables, each under its note and cut off where the next begins. */
  private paintLyrics(ctx: CanvasRenderingContext2D, { width, height, scrollLeft, playheadSec, focusTrack }: PaintView): void {
    const footer = this.footer;
    if (footer === 0) return;
    const top = height - footer;
    ctx.fillStyle = COLORS.panel;
    ctx.fillRect(0, top, width, footer);
    const x0 = scrollLeft;
    const x1 = scrollLeft + width - LABEL_WIDTH;
    if (this.options.showMelodyLyrics && this.layout.hasMelody) {
      // over the voice's own words, fainter: the words of the melody voice where this voice sings other ones
      this.paintSyllables(ctx, this.layout.melodyLyricsBetween(focusTrack, x0, x1), scrollLeft, width, top, melodyHeight(this.options.lyricSize), melodyFont(this.options.lyricSize), COLORS.melodyLyric);
    }
    if (this.options.showLyrics) this.paintSyllables(ctx, this.layout.lyricsBetween(focusTrack, x0, x1), scrollLeft, width, height - lyricsHeight(this.options.lyricSize), lyricsHeight(this.options.lyricSize), lyricFont(this.options.lyricSize), COLORS.lyric);
    if (playheadSec !== null) {
      ctx.fillStyle = COLORS.playhead;
      ctx.fillRect(Math.round(LABEL_WIDTH + this.layout.timeToX(playheadSec) - scrollLeft) - 1, top, 2, footer);
    }
  }

  /** One row of syllables, each under its note or, if the neighbours are in the way, moved aside. */
  private paintSyllables(
    ctx: CanvasRenderingContext2D,
    marks: readonly LyricMark[],
    scrollLeft: number,
    width: number,
    top: number,
    rowHeight: number,
    font: string,
    color: string,
  ): void {
    ctx.save();
    ctx.beginPath();
    ctx.rect(LABEL_WIDTH, top, width - LABEL_WIDTH, rowHeight);
    ctx.clip();
    ctx.font = font;
    ctx.textBaseline = "middle";
    ctx.fillStyle = color;
    for (const mark of marks) {
      ctx.fillText(mark.text, LABEL_WIDTH + mark.textX - scrollLeft + 1, top + rowHeight / 2);
    }
    ctx.restore();
  }

  /** Height of the strip under the notes: the voice's own words and, if the piece has a melody voice, a row over them for its words. */
  private get footer(): number {
    return footerHeight(this.layout, this.options);
  }

  private get header(): number {
    return headerHeight(this.options);
  }

  private get rowHeight(): number {
    return this.layout.rowHeight;
  }
}
