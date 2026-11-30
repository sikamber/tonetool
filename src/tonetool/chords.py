"""Chord symbols of a score (MusicXML ``<harmony>``), as the short text a lead sheet would print."""

from __future__ import annotations

import music21 as m21

from .models import ChordMark

# MusicXML ``<kind>`` values (as music21 names them) -> the usual suffix of the symbol
KIND_SUFFIXES = {
    "major": "",
    "minor": "m",
    "augmented": "aug",
    "diminished": "dim",
    "dominant": "7",
    "major-seventh": "maj7",
    "minor-seventh": "m7",
    "diminished-seventh": "dim7",
    "augmented-seventh": "7#5",
    "half-diminished": "m7b5",
    "major-minor": "m(maj7)",
    "major-sixth": "6",
    "minor-sixth": "m6",
    "dominant-ninth": "9",
    "major-ninth": "maj9",
    "minor-ninth": "m9",
    "dominant-11th": "11",
    "major-11th": "maj11",
    "minor-11th": "m11",
    "dominant-13th": "13",
    "major-13th": "maj13",
    "minor-13th": "m13",
    "suspended-second": "sus2",
    "suspended-fourth": "sus4",
    "power": "5",
    # the names music21 reports for some of the kinds above and a few more
    "dominant-seventh": "7",
    "half-diminished-seventh": "m7b5",
    "minor-major-seventh": "m(maj7)",
    "augmented-major-seventh": "maj7#5",
    "seventh-flat-five": "7b5",
    "suspended-fourth-seventh": "7sus4",
    "augmented-dominant-ninth": "9#5",
    "minor-major-ninth": "m(maj9)",
}


class ChordReader:
    """Reads the chord symbols of a score, bar by bar, from the first part that has any."""

    def __init__(self, score: m21.stream.Score) -> None:
        """Remember the score to read."""
        self.score = score

    def read(self, measure_count: int) -> list[list[ChordMark]]:
        """The chords of each notated measure (an empty list where there are none).

        Chords come from the first part that has any; if that part does not have ``measure_count``
        bars (it should: parts are the same length), none are read.
        """
        empty: list[list[ChordMark]] = [[] for _ in range(measure_count)]
        for part in self.score.parts:
            measures = list(part.getElementsByClass(m21.stream.Measure))
            found = [list(m.getElementsByClass(m21.harmony.ChordSymbol)) for m in measures]
            if not any(found):
                continue
            if len(measures) != measure_count:
                return empty
            return [
                [ChordMark(offset=float(symbol.offset), symbol=self.symbol_of(symbol)) for symbol in symbols]
                for symbols in found
            ]
        return empty

    @staticmethod
    def symbol_of(chord: m21.harmony.ChordSymbol) -> str:
        """``Bb/D``, ``Ebmaj9``, ``C#m7``: the root, the kind's suffix and the bass if it is not the root."""
        kind = chord.chordKind
        if kind == "none":
            return "N.C."
        root = chord.root()
        if root is None:
            return str(chord.figure)
        suffix = KIND_SUFFIXES.get(kind, kind if kind != "major" else "")
        text = ChordReader._note_name(root) + suffix
        bass = chord.bass()
        if bass is not None and bass.pitchClass != root.pitchClass:
            text += "/" + ChordReader._note_name(bass)
        return text

    @staticmethod
    def _note_name(pitch: m21.pitch.Pitch) -> str:
        """The note name with ``b`` for flat (music21 writes ``-``)."""
        return pitch.name.replace("-", "b")
