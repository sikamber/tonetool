"""Which voice carries the main lyrics, bar by bar.

A choral arrangement often has one voice (the solo, or the top voice) singing the words while the
others hum or sing "doo" and "dum". Knowing which is which lets the others be shown the real words.
The guess is statistical, not a list of vocables (what is a word in one language is a vocable in
another): in a bar, the voice with the most *different* syllables sings the words, because a hummed
line repeats one syllable.
"""

from __future__ import annotations

import re

from .models import Piece, VoiceMeasure


WINDOW = 2  # bars on each side of a bar that count towards a voice's score there
KEEP = 0.75  # the voice that has the melody keeps it unless another scores this much better


class MelodyGuesser:
    """Suggests ``Measure.melody`` marks for a piece."""

    def __init__(self, piece: Piece) -> None:
        """Remember the piece to look at."""
        self.piece = piece
        self.track_ids = [track.id for track in piece.tracks]

    def suggest(self) -> list[str | None]:
        """A mark for each measure: the voice that carries the words from there on, or None where it
        stays as before. Empty (all None) if the piece has no lyrics."""
        per_measure = [self._syllables_by_track(i) for i in range(len(self.piece.measures))]
        counts = [{track: len(found) for track, found in syllables.items()} for syllables in per_measure]
        variety = {
            track: len({s for syllables in per_measure for s in syllables.get(track, set())})
            for track in self.track_ids
        }
        winners: list[str | None] = []
        current: str | None = None
        for index in range(len(counts)):
            # a voice's score is how many different syllables it sings in the bars around this one: a
            # choir echoing the words for one bar does not take the melody from the voice that has them
            window = counts[max(0, index - WINDOW) : index + WINDOW + 1]
            scores = {track: sum(c.get(track, 0) for c in window) for track in self.track_ids}
            best = max(scores.values())
            if best == 0:
                winners.append(None)
                continue
            if current is None or scores[current] < KEEP * best:
                tied = [track for track, score in scores.items() if score == best]
                # between equals (a homophonic stretch) the voice that is the most varied overall, then the first in the score
                current = max(tied, key=lambda track: (variety[track], -self.track_ids.index(track)))
            winners.append(current)
        first = next((w for w in winners if w is not None), None)
        marks: list[str | None] = []
        before: str | None = None
        for winner in winners:
            winner = winner or before or first  # no words around this bar: the voice before it (or the first)
            marks.append(winner if winner != before else None)
            before = winner
        return marks

    def _syllables_by_track(self, index: int) -> dict[str, set[str]]:
        """The different syllables (lower case, no punctuation) each voice sings in a bar, on its first lyric line there."""
        found: dict[str, set[str]] = {}
        for track, voice in self.piece.measures[index].voices.items():
            line = self._first_line(voice)
            if line:
                found[track] = {s for s in (re.sub(r"\W", "", text.lower()) for text in line) if s}
        return found

    @staticmethod
    def _first_line(voice: VoiceMeasure) -> list[str]:
        """The texts of the lowest-numbered lyric line a voice has in this bar."""
        lines: dict[str, list[str]] = {}
        for note in voice.notes:
            for lyric in note.lyrics:
                lines.setdefault(lyric.number, []).append(lyric.text)
        if not lines:
            return []
        number = min(lines, key=lambda n: (not n.isdigit(), int(n) if n.isdigit() else 0, n))
        return lines[number]
