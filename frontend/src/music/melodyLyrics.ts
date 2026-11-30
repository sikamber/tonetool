import type { ScheduledNote, Timeline } from "./timeline";

/** The sung notes of every voice in every performed bar: position -> track id -> notes. */
type SungNotes = Map<number, Map<string, ScheduledNote[]>>;

const cache = new WeakMap<Timeline, SungNotes>();

function sungNotes(timeline: Timeline): SungNotes {
  let found = cache.get(timeline);
  if (!found) {
    found = new Map();
    for (const note of timeline.notes) {
      if (!note.syllable) continue;
      const at = found.get(note.position) ?? new Map<string, ScheduledNote[]>();
      at.set(note.trackId, [...(at.get(note.trackId) ?? []), note]);
      found.set(note.position, at);
    }
    cache.set(timeline, found);
  }
  return found;
}

/** The words of some sung notes, to compare: lower case, letters and digits only, syllables joined. */
export function lyricText(notes: readonly ScheduledNote[]): string {
  return notes
    .map((n) => n.syllable!.text)
    .join("")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

/**
 * What the melody voice sings in every performed bar (by position) in which it is another voice than
 * `trackId`, whether or not it is the same words (and `[]` where it sings nothing). The lyrics box
 * compares these over a whole line, so that it shows all of the melody's line or none of it.
 */
export function melodyNotesByPosition(timeline: Timeline, trackId: string): Map<number, ScheduledNote[]> {
  const sung = sungNotes(timeline);
  const found = new Map<number, ScheduledNote[]>();
  for (const span of timeline.spans) {
    if (!span.melody || span.melody === trackId) continue;
    found.set(span.position, sung.get(span.position)?.get(span.melody) ?? []);
  }
  return found;
}

/**
 * What the melody voice sings, for a voice that sings something else: for each performed bar (by
 * position) in which the melody voice (see `Measure.melody`) is another voice with words of its own,
 * those notes. Bars where the voice sings the same words, is itself the melody voice, or where the
 * melody voice sings nothing are left out. This is what a voice humming "du" needs to see: the words
 * that go with its notes.
 */
export function melodyNotesFor(timeline: Timeline, trackId: string): Map<number, ScheduledNote[]> {
  const sung = sungNotes(timeline);
  const found = new Map<number, ScheduledNote[]>();
  for (const span of timeline.spans) {
    if (!span.melody || span.melody === trackId) continue;
    const theirs = sung.get(span.position)?.get(span.melody) ?? [];
    if (theirs.length === 0) continue;
    const mine = sung.get(span.position)?.get(trackId) ?? [];
    if (lyricText(mine) === lyricText(theirs)) continue;
    found.set(span.position, theirs);
  }
  return found;
}
