"""MusicXML -> Piece.

Notes and tempo come from music21 (chords expanded, ties flagged, voices separated). Structure
suggestions come from lxml (see structure.py). Measures are matched between the two by
document-order index; the importer refuses to continue if the counts disagree.
"""

from __future__ import annotations

import hashlib
import re
from pathlib import Path

import music21 as m21

from .chords import ChordReader
from .keys import KeySuggester
from .lyrics import LyricVerses
from .melody import MelodyGuesser
from .models import Key, Lyric, Measure, Note, Piece, Section, Syllabic, Track, VoiceKind, VoiceMeasure
from .structure import SuggestedStructure, read_musicxml_root

DEFAULT_BPM = 100.0
# music21 picks its parser from the extension (e.g. ".zip" is treated as MuseData and crashes on
# MusicXML), and the structure reader only knows these, so anything else is refused up front.
MUSICXML_SUFFIXES = (".musicxml", ".xml", ".mxl")
# Scores often type the verse into the first syllable ("1.Ju", "3) Ju"); that is a label, not text.
VERSE_LABEL = re.compile(r"^\s*\d+\s*[.)]\s*")


class ScoreImporter:
    """Turns one MusicXML file into a ``Piece`` with *suggested* (``auto``) structure."""

    def __init__(self, path: Path) -> None:
        """Remember the score path; call ``run`` to do the import."""
        self.path = path
        self.warnings: list[str] = []

    def run(self, keep_sections: list[Section] | None = None) -> Piece:
        """Parse the score and return a ``Piece`` with suggested sections and playback order.

        ``keep_sections`` (say, from an earlier import of the same score) replaces the suggestions,
        so that re-importing to pick up new data does not undo a person's work on the structure.
        """
        if self.path.is_dir():
            raise ValueError(
                f"{self.path} is a directory, not a file; point at the MusicXML file inside it"
            )
        if not self.path.exists():
            raise FileNotFoundError(f"{self.path}: no such file")
        if self.path.suffix.lower() not in MUSICXML_SUFFIXES:
            raise ValueError(
                f"{self.path}: expected a MusicXML file ({', '.join(MUSICXML_SUFFIXES)}), "
                f"got {self.path.suffix or 'no extension'!r}; if it is an archive, extract the "
                "MusicXML file from it first"
            )
        score = m21.converter.parse(str(self.path))
        if not isinstance(score, m21.stream.Score):
            raise TypeError(
                f"{self.path}: expected a single score, got {type(score).__name__}"
            )
        if not score.parts:
            raise ValueError(f"{self.path}: no parts found")
        measures = self._read_measures(score)
        tracks = self._read_tracks(score, measures)

        structure = SuggestedStructure(read_musicxml_root(self.path))
        if len(structure.measure_mark_collections) != len(measures):
            raise ValueError(
                f"measure count mismatch: music21 saw {len(measures)}, "
                f"XML has {len(structure.measure_mark_collections)}; structure cannot be aligned"
            )
        # printed numbers come from the XML (music21 renumbers some cases)
        for measure, collection in zip(measures, structure.measure_mark_collections):
            measure.number = collection.number
        for measure, starts_line in zip(measures, structure.line_starts()):
            measure.line_start = starts_line
        for measure, collection in zip(measures, structure.measure_mark_collections):
            measure.swing = collection.swing
        for measure, chords in zip(measures, ChordReader(score).read(len(measures))):
            measure.chords = chords
        if keep_sections is not None:
            too_far = [s.id for s in keep_sections if any(g.end >= len(measures) for g in s.segments)]
            if too_far:
                raise ValueError(
                    f"the existing sections {too_far} reach past the end of this score "
                    f"({len(measures)} bars)"
                )
        sections = keep_sections if keep_sections is not None else structure.suggest_sections()

        title = (
            score.metadata.title
            if score.metadata and score.metadata.title
            else self.path.stem
        )
        piece = Piece(
            title=title,
            source_file=self.path.name,
            xml_sha256=hashlib.sha256(self.path.read_bytes()).hexdigest(),
            measures=measures,
            tracks=tracks,
            sections=sections,
            warnings=[*self.warnings, *structure.warnings],
        )
        self._suggest_key(piece, KeySuggester(score).suggest())
        LyricVerses(piece).assign()
        for measure, melody in zip(piece.measures, MelodyGuesser(piece).suggest()):
            measure.melody = melody
        return piece

    @staticmethod
    def _suggest_key(piece: Piece, suggestion: Key | None) -> None:
        """Mark the first bar with the key suggested by the score."""
        if suggestion is not None and piece.measures[0].key is None:
            piece.measures[0].key = suggestion

    # -- measures and tempo -------------------------------------------------------------------

    def _read_measures(self, score: m21.stream.Score) -> list[Measure]:
        """Build ``Measure`` objects as notated in the source (without repeats or jumps), based on the first part."""
        part = score.parts[0]
        raw = list(part.getElementsByClass(m21.stream.Measure))
        if not raw:
            raise ValueError(f"{self.path}: first part has no measures")

        tempo_marks = sorted(
            (
                float(m.getOffsetInHierarchy(part)),
                float(m.getQuarterBPM() or DEFAULT_BPM),
            )
            for m in part.recurse().getElementsByClass(m21.tempo.MetronomeMark)
            if m.getQuarterBPM()
        )

        beats, unit = 4, 4
        measures: list[Measure] = []
        for index, m in enumerate(raw):
            start = float(m.offset)
            end = (
                float(raw[index + 1].offset)
                if index + 1 < len(raw)
                else start + float(m.highestTime)
            )
            signature = m.timeSignature or m.getContextByClass(m21.meter.TimeSignature)
            if signature is not None:
                beats, unit = signature.numerator, signature.denominator
            measures.append(
                Measure(
                    index=index,
                    number=str(m.number),
                    start=start,
                    length=end - start,
                    beats_per_bar=beats,
                    beat_unit=unit,
                )
            )

        # a mark sits on the measure that contains it (one mid-measure counts from that bar's
        # start); later measures inherit it, see Piece.measure_bpms
        for offset, bpm in tempo_marks:
            containing = max(i for i, m in enumerate(measures) if m.start <= offset + 1e-9)
            measures[containing].tempo = bpm
        if measures[0].tempo is None:
            measures[0].tempo = DEFAULT_BPM
            self.warnings.append(
                f"no tempo marking at the start; assuming {DEFAULT_BPM:g} BPM"
            )
        return measures

    # -- notes --------------------------------------------------------------------------------

    def _read_tracks(
        self, score: m21.stream.Score, measures: list[Measure]
    ) -> list[Track]:
        """Create one ``Track`` per voice and give every measure a ``VoiceMeasure`` for it.

        A voice that rests in a measure gets an empty ``VoiceMeasure``, so each measure ends up
        with one entry per track in ``measures[i].voices``.

        MusicXML "parts" only exist here, as the input vocabulary: a part is one notated line and
        can carry several voices (e.g. S/A on one staff), and each voice becomes a track. A part's
        voices are found by pre-scanning all of its measures. A measure that writes only one voice
        in a multi-voice part is a unison passage, so every voice of the part gets those notes.

        Raises if the parts do not all have the same number of measures: notes are addressed by
        measure index, so a bar missing in the middle of one part would silently shift everything
        after it. Parts with no notes contribute no tracks (and add a warning).
        """
        tracks: list[Track] = []
        measure_counts: list[tuple[str, int]] = []  # (part name, measures), checked after the loop
        for part_index, part in enumerate(score.parts):
            name = part.partName or f"part {part_index}"
            part_measures = list(part.getElementsByClass(m21.stream.Measure))
            measure_counts.append((name, len(part_measures)))
            voices_by_measure = [self._notes_by_voice(m) for m in part_measures]

            voice_ids = sorted(
                {
                    voice_id
                    for voices in voices_by_measure
                    for voice_id, notes in voices.items()
                    if notes
                }
            )
            if not voice_ids:
                self.warnings.append(f"{name}: no notes found")
                continue
            multi = len(voice_ids) > 1
            part_tracks: dict[str, Track] = {}
            for voice_id in voice_ids:
                track = Track(
                    id=f"T{len(tracks)}",
                    label=f"{name} (voice {voice_id})" if multi else name,
                    voice=VoiceKind.guess(name),
                )
                tracks.append(track)
                part_tracks[voice_id] = track

            for voices, measure in zip(voices_by_measure, measures):
                if multi and len(voices) == 1:
                    (notes,) = voices.values()
                    voices = {
                        voice_id: [n.model_copy() for n in notes] for voice_id in voice_ids
                    }
                for voice_id, track in part_tracks.items():
                    measure.voices[track.id] = VoiceMeasure(notes=voices.get(voice_id, []))

        if len({count for _, count in measure_counts}) > 1:
            detail = ", ".join(f"{name}={count}" for name, count in measure_counts)
            raise ValueError(
                f"{self.path}: parts have different numbers of measures ({detail}); "
                "cannot line them up"
            )
        return tracks

    def _notes_by_voice(self, measure: m21.stream.Measure) -> dict[str, list[Note]]:
        """The notes of one measure keyed by MusicXML voice id: chords expanded, in time order.

        A voice that only rests maps to ``[]``, so ``len`` of the result is the number of voices
        written in the measure, which is how a single-voiced measure is recognised.
        """
        by_voice: dict[str, list[Note]] = {}
        for voice_id, container in self._voices_of(measure):
            notes = by_voice.setdefault(voice_id, [])
            for element in container.notes:
                if isinstance(element, m21.harmony.Harmony):
                    continue  # a chord symbol is not sung or played (see ChordReader), though music21 makes it a Chord
                offset = float(element.getOffsetInHierarchy(measure))
                duration = float(element.duration.quarterLength)
                lyrics = self._lyrics_of(element)  # a chord is sung once: its first note carries them
                for pitch, tied in self._pitches_of(element):
                    notes.append(
                        Note(pitch=pitch, tied=tied, offset=offset, duration=duration, lyrics=lyrics)
                    )
                    lyrics = []
            notes.sort(key=lambda n: (n.offset, n.pitch))
        return by_voice

    @staticmethod
    def _voices_of(measure: m21.stream.Measure) -> list[tuple[str, m21.stream.Stream]]:
        """(voice id, container) pairs; notes sitting directly in the measure count as voice '1'."""
        voices: list[tuple[str, m21.stream.Stream]] = [
            (str(v.id), v) for v in measure.getElementsByClass(m21.stream.Voice)
        ]
        if any(
            isinstance(el, (m21.note.Note, m21.chord.Chord)) and not isinstance(el, m21.harmony.Harmony)
            for el in measure
        ):
            voices.insert(0, ("1", measure))
        return voices

    @staticmethod
    def _lyrics_of(element: m21.note.GeneralNote) -> list[Lyric]:
        """The syllables on a note or chord, with verse labels such as "1." taken off the text."""
        lyrics: list[Lyric] = []
        for lyric in element.lyrics:
            text = VERSE_LABEL.sub("", lyric.text or "").strip()
            if not text:
                continue
            lyrics.append(
                Lyric(number=str(lyric.number), text=text, syllabic=Syllabic(lyric.syllabic or "single"))
            )
        return lyrics

    @staticmethod
    def _pitches_of(element: m21.note.GeneralNote) -> list[tuple[int, bool]]:
        """(MIDI number, continues-a-tie) per sounding pitch; empty for rests and other elements.

        A pitch continues a tie if it is the middle or end of one; ties are per pitch in a chord.
        """
        if isinstance(element, m21.chord.Chord):
            singles = list(element.notes)
        elif isinstance(element, m21.note.Note):
            singles = [element]
        else:
            return []
        return [
            (n.pitch.midi, n.tie is not None and n.tie.type in ("stop", "continue"))
            for n in singles
        ]
