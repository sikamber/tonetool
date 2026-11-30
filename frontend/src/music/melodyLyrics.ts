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
function words(notes: readonly ScheduledNote[]): string {
  return notes
    .map((n) => n.syllable!.text)
    .join("")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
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
    if (words(mine) === words(theirs)) continue;
    found.set(span.position, theirs);
  }
  return found;
}
