"""Domain model for a piece.

``Piece`` is the serialized form (``piece.json``). The MusicXML file is the immutable source
for notes; everything about *how the piece is performed* (the sections, whose order is the
playback order) lives here and is the final authority. The importer only produces initial suggestions
(``Provenance.AUTO``); a user edit flips them to ``Provenance.USER``.

Measures are always referenced by 0-based document-order index, never by printed number.
"""

from __future__ import annotations

import json
import re
from enum import StrEnum
from pathlib import Path
from typing import Any, Self

from pydantic import BaseModel, Field, model_validator

SCHEMA_VERSION = 13
MAX_AUDIO_GAIN = 4.0  # the most a recording may be turned up (400 %)
MAX_AUDIO_OFFSET = 3600.0  # seconds: a bound on how far a recording may be shifted, to catch typos


class Mode(StrEnum):
    MAJOR = "major"
    MINOR = "minor"


_NATURAL_PITCH_CLASSES = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


class Key(BaseModel):
    """The tonal key of a piece: a tonic and a mode.

    The tonic is spelled as a note name (``"Bb"``, ``"F#"``) because the spelling is what people
    expect to read; the pitch class is what colours and analysis use.
    """

    tonic: str = Field(pattern=r"^[A-G][#b]?$")
    mode: Mode

    @property
    def pitch_class(self) -> int:
        """0-11, with C = 0."""
        shift = {"#": 1, "b": -1}.get(self.tonic[1:], 0)
        return (_NATURAL_PITCH_CLASSES[self.tonic[0]] + shift) % 12

    @property
    def name(self) -> str:
        """For people: ``"Bb major"``."""
        return f"{self.tonic} {self.mode.value}"


class Provenance(StrEnum):
    AUTO = "auto"  # suggested by the importer, unreviewed
    USER = "user"  # confirmed or edited by a person


class Syllabic(StrEnum):
    """Where a syllable sits in its word, as in MusicXML."""

    SINGLE = "single"  # a whole word
    BEGIN = "begin"
    MIDDLE = "middle"
    END = "end"

    @property
    def continues(self) -> bool:
        """Whether the word goes on in the next syllable."""
        return self in (Syllabic.BEGIN, Syllabic.MIDDLE)


class Lyric(BaseModel):
    """One syllable sung on a note, for one lyric line of the score.

    ``number`` is the MusicXML lyric number. It is *not* the verse of the performance: a score may
    use one lyric line for verse 1 and verse 3 (different bars), so ``Section.lyric_number`` says
    which line a section sings. ``syllabic`` is as written in the score and not always reliable
    (some exporters mark a word's first syllable ``middle``); only ``Syllabic.continues`` is used.
    """

    number: str
    text: str
    syllabic: Syllabic = Syllabic.SINGLE


class Note(BaseModel):
    """One sounding pitch inside a measure."""

    pitch: int  # MIDI note number
    offset: float  # quarter notes from the start of the measure it sits in
    duration: float  # quarter notes, as notated: a tied note is not merged with its neighbours
    tied: bool = False  # continues a note held from before; has no attack of its own
    # the syllables sung on this note, one per lyric line; for a chord only its first note has them
    lyrics: list[Lyric] = Field(default_factory=list)


class VoiceMeasure(BaseModel):
    """What one voice sings in one measure (no notes if it rests).

    Deliberately thin: it gives per-voice, per-measure data (lyrics, say) a natural home later.
    """

    notes: list[Note] = Field(default_factory=list)  # in time order; chords are simultaneous notes


class ChordMark(BaseModel):
    """A chord symbol over a measure, as printed in the score ("Bb/D", "Ebmaj9")."""

    offset: float = Field(ge=0)  # quarter notes from the start of the measure
    symbol: str = Field(min_length=1)


DEFAULT_LINE_BARS = 4  # bars per line of lyrics when the score does not say
STRAIGHT = 0.5  # the swing of a pair of notes played as written: each takes half
MAX_SWING = 0.85  # the first of a pair takes at most this share (0.667 is triplet swing)


class SwingUnit(StrEnum):
    """Which pairs of notes swing: eighths within a beat, or sixteenths within an eighth."""

    EIGHTH = "eighth"
    SIXTEENTH = "sixteenth"


class Swing(BaseModel):
    """A swing feel: the first of each pair of notes (see ``unit``) is held longer, the second shorter.

    ``amount`` is the share of the pair that the first note takes: 0.5 plays them as written, 0.667 is
    triplet swing (long-short as 2:1), 0.75 is 3:1.
    """

    amount: float = Field(ge=STRAIGHT, le=MAX_SWING)
    unit: SwingUnit = SwingUnit.EIGHTH


class Measure(BaseModel):
    """One notated measure (position in the score, not in the performance)."""

    index: int
    number: str  # printed number; may be "0" (pickup), "12a", or repeat across endings
    start: float  # notated offset from the start of the piece, in quarter notes
    length: float  # actual length in quarter notes (pickups are shorter)
    # quarter-note BPM of a tempo mark on this measure, or None to keep the previous tempo (in
    # notated order); see Piece.measure_bpms. The first measure must have one.
    tempo: float | None = Field(default=None, gt=0)
    # swing, as a mark like the tempo: the swing feel from this measure on, or None to keep that of the
    # measure before in notated order (see ``Piece.measure_swings``; straight before the first mark)
    swing: Swing | None = None
    beats_per_bar: int = 4
    beat_unit: int = 4  # denominator of the time signature
    # a line of lyrics begins at this bar (the score's own system breaks, or every few bars)
    line_start: bool = False
    # a key mark, like a tempo mark: the key from this measure on, or None to keep the one before in
    # notated order (see ``Piece.measure_keys``). A song that modulates sets it where the new key begins.
    key: Key | None = None
    # the id of the track that carries the main lyrics from this measure on, or None to keep the one
    # before (see ``Piece.measure_melodies``); the others may be humming
    melody: str | None = None
    # the chord symbols written over this measure, in time order
    chords: list[ChordMark] = Field(default_factory=list)
    # what each voice sings in this measure: exactly one entry per track, keyed by Track.id
    # (empty when that voice rests)
    voices: dict[str, VoiceMeasure] = Field(default_factory=dict)

    @property
    def beat_length(self) -> float:
        """Length of one metronome beat in quarter notes (compound meters beat in dotted units)."""
        if (
            self.beat_unit == 8
            and self.beats_per_bar % 3 == 0
            and self.beats_per_bar > 3
        ):
            return 1.5
        return 4 / self.beat_unit

    @property
    def end(self) -> float:
        """Notated end offset from the start of the piece, in quarter notes."""
        return self.start + self.length


class VoiceKind(StrEnum):
    SOPRANO = "S"
    ALTO = "A"
    TENOR = "T"
    BASS = "B"
    OTHER = "other"

    @classmethod
    def guess(cls, label: str) -> VoiceKind:
        """Guess the voice type from a part name like 'Soprano 1' or 'T'; OTHER if unknown."""
        text = label.lower()
        for kind, pattern in (
            (cls.SOPRANO, r"sopran|^s\b|^s\d|descant"),
            (cls.ALTO, r"alto|\balt\b|\balt\d|^a\b|^a\d|contralto"),
            (cls.TENOR, r"tenor|^t\b|^t\d"),
            (cls.BASS, r"bass|\bbas\b|\bbas\d|baryton|baritone|^b\b|^b\d"),
        ):
            if re.search(pattern, text):
                return kind
        return cls.OTHER


class Track(BaseModel):
    """One independently mixable line: a single voice.

    Choral scores often put two voices on one staff (e.g. S/A), so the unit that a singer wants
    to mute or solo is a voice, not a staff. A track holds no notes itself: they live in the
    measures (``Measure.voices``, keyed by ``Track.id``); see ``Piece.voice_measures``.
    """

    id: str  # "T0", "T1", ... in score order
    label: str
    voice: VoiceKind = VoiceKind.OTHER


class PlaybackSegment(BaseModel):
    """A contiguous run of notated measures, played in order. Inclusive on both ends."""

    start: int
    end: int

    @model_validator(mode="after")
    def _check_range(self) -> Self:
        """Reject segments whose start is after their end."""
        if self.start > self.end:
            raise ValueError(f"segment start {self.start} > end {self.end}")
        return self

    def measures(self) -> range:
        """Measure indices covered by the segment, inclusive."""
        return range(self.start, self.end + 1)

    def describe(self, measures: list[Measure]) -> str:
        """Printed bar numbers: '1-4', or '5' for a single bar."""
        first, last = measures[self.start].number, measures[self.end].number
        return first if self.start == self.end else f"{first}-{last}"


class PlaybackOrder(BaseModel):
    """The performed order of measures, as a flat list of ranges.

    Not stored: ``Piece.playback_order`` generates it by playing the sections in order. Flat
    ranges are deliberately dumb: they can express any form (voltas, D.S. al Coda, skipped
    endings) and are trivial to validate.
    """

    segments: list[PlaybackSegment]

    @classmethod
    def from_measure_sequence(cls, sequence: list[int]) -> Self:
        """Compress e.g. [0,1,2,3,1,2,4] into segments [0-3], [1-2], [4-4]."""
        segments: list[PlaybackSegment] = []
        for index in sequence:
            if segments and segments[-1].end + 1 == index:
                segments[-1].end = index
            else:
                segments.append(PlaybackSegment(start=index, end=index))
        return cls(segments=segments)

    @classmethod
    def straight_through(cls, measure_count: int) -> Self:
        """Order that plays every measure once, front to back."""
        return cls.from_measure_sequence(list(range(measure_count)))

    def measure_sequence(self) -> list[int]:
        """Flatten the segments into the performed list of measure indices."""
        return [m for segment in self.segments for m in segment.measures()]

    def validate_against(self, measure_count: int) -> None:
        """Raise ValueError if the order is empty or points outside ``measure_count`` measures."""
        if not self.segments:
            raise ValueError("playback order is empty")
        for segment in self.segments:
            if segment.start < 0 or segment.end >= measure_count:
                raise ValueError(
                    f"segment {segment.start}-{segment.end} outside 0-{measure_count - 1}"
                )

    def describe(self, measures: list[Measure]) -> str:
        """Human-readable form using printed measure numbers, e.g. '1-4 | 2-3 | 5-6'."""
        return " | ".join(segment.describe(measures) for segment in self.segments)


ANY_LYRIC_LINE = "any"  # as ``Section.lyric_number``: the first lyric of each note, whichever line it is on


class Section(BaseModel):
    """A named stretch of the performance: one or more notated ranges, played in order.

    ``Piece.sections`` is in performance order, and the playback order is generated by playing
    every section's segments in turn. Sections hold the bars *as performed*, so the same notated
    bars can appear in several sections (verses 1 and 2), and a section can end in either of two
    voltas. Section-specific data (lyrics, say) has a natural home here later.
    """

    id: str
    name: str
    segments: list[PlaybackSegment] = Field(min_length=1)
    source: Provenance = Provenance.AUTO
    # which lyric line (``Lyric.number``) is sung in this section; None if it has no lyrics; ANY_LYRIC_LINE
    # ("any") for the first lyric of each note, whatever its line (for voices whose lyrics change line
    # from note to note, one at a time)
    lyric_number: str | None = None

    def measure_sequence(self) -> list[int]:
        """The measure indices of this section in the order they are played."""
        return [m for segment in self.segments for m in segment.measures()]

    def describe(self, measures: list[Measure]) -> str:
        """Printed bar numbers of its ranges, e.g. '1-2, 4'."""
        return ", ".join(segment.describe(measures) for segment in self.segments)


class PieceAudio(BaseModel):
    """A recording that plays with the piece, kept as a file next to ``piece.json``.

    The recording is assumed to follow the piece as performed (repeats taken) and its tempo marks, so it
    is placed on the piece's timeline by one ``offset_sec`` only.
    """

    filename: str  # a plain file name in the piece's folder
    # How far into the recording the first bar of the piece begins: a count-in or a silence before it
    # makes this positive; a recording that starts after the piece would (rare) makes it negative.
    offset_sec: float = Field(default=0.0, ge=-MAX_AUDIO_OFFSET, le=MAX_AUDIO_OFFSET)
    # The level the recording is played at when its slider in the mixer is at 100 %: 1 leaves it as
    # recorded, 0.5 halves it. For a recording that is much louder or quieter than the synthesized voices.
    gain: float = Field(default=1.0, ge=0, le=MAX_AUDIO_GAIN)
    # The speed the recording runs at relative to the piece's tempo marks: None (or 1) means that it
    # matches them, 0.9 that it is 10 % slower. Playback stretches the recording by it (and by the tempo
    # the person plays the piece at), keeping the pitch.
    tempo_scale: float | None = Field(default=None, gt=0)

    @model_validator(mode="after")
    def _plain_filename(self) -> Self:
        """The file lives in the piece's folder: no folders in the name."""
        if not self.filename or self.filename != Path(self.filename).name or self.filename.startswith("."):
            raise ValueError(f"audio file name {self.filename!r} must be a plain file name")
        return self


class Piece(BaseModel):
    schema_version: int = SCHEMA_VERSION
    title: str
    source_file: str
    xml_sha256: (
        str  # detects drift if the MusicXML is replaced after structure was confirmed
    )
    measures: list[Measure]
    tracks: list[Track]
    sections: list[Section]  # in performance order; they define the playback order
    warnings: list[str] = Field(default_factory=list)
    audio: PieceAudio | None = None  # a recording to play with it (see ``PieceAudio``)

    @model_validator(mode="after")
    def _check_consistency(self) -> Self:
        """Check that sections, track ids, and voices agree with the measures."""
        count = len(self.measures)
        if not self.sections:
            raise ValueError("a piece needs at least one section: they define the playback order")
        section_ids = [section.id for section in self.sections]
        if len(set(section_ids)) != len(section_ids):
            raise ValueError("duplicate section ids")
        for section in self.sections:
            for segment in section.segments:
                if segment.start < 0 or segment.end >= count:
                    raise ValueError(
                        f"section {section.id!r}: segment {segment.start}-{segment.end} "
                        f"outside 0-{count - 1}"
                    )
        if self.measures[0].tempo is None:
            raise ValueError("the first measure needs a tempo: later measures inherit it")
        ids = [t.id for t in self.tracks]
        if len(set(ids)) != len(ids):
            raise ValueError("duplicate track ids")
        for measure in self.measures:
            if measure.melody is not None and measure.melody not in ids:
                raise ValueError(f"measure {measure.index}: the melody voice {measure.melody!r} is not one of the tracks {ids}")
        for measure in self.measures:
            if set(measure.voices) != set(ids):
                raise ValueError(
                    f"measure {measure.index} must have exactly one VoiceMeasure per track "
                    f"{sorted(ids)}, has {sorted(measure.voices)}"
                )
        return self

    @property
    def playback_order(self) -> PlaybackOrder:
        """The performed order of measures: every section played in turn, contiguous bars merged."""
        return PlaybackOrder.from_measure_sequence(
            [m for section in self.sections for m in section.measure_sequence()]
        )

    def measure_keys(self) -> list[Key | None]:
        """The key of every measure: its own mark, else that of the measure before in notated order
        (None before the first mark), like ``measure_bpms``."""
        keys: list[Key | None] = []
        current: Key | None = None
        for measure in self.measures:
            current = measure.key or current
            keys.append(current)
        return keys

    def measure_melodies(self) -> list[str | None]:
        """The track id carrying the main lyrics in every measure (marks carried forward; None before the first)."""
        voices: list[str | None] = []
        current: str | None = None
        for measure in self.measures:
            current = measure.melody or current
            voices.append(current)
        return voices

    def measure_swings(self) -> list[Swing]:
        """The swing of every measure: its own mark, else that of the measure before in notated order
        (straight before the first mark), like ``measure_bpms``."""
        swings: list[Swing] = []
        current = Swing(amount=STRAIGHT)
        for measure in self.measures:
            if measure.swing is not None:
                current = measure.swing
            swings.append(current)
        return swings

    def measure_bpms(self) -> list[float]:
        """The tempo of every measure in quarter-note BPM.

        A tempo mark applies to its own measure and to the measures after it in *notated* order,
        until the next mark. So a measure keeps its own tempo wherever the performance jumps to it.
        """
        bpms: list[float] = []
        current = 0.0  # replaced at measure 0, which validation guarantees has a tempo
        for measure in self.measures:
            if measure.tempo is not None:
                current = measure.tempo
            bpms.append(current)
        return bpms

    def track(self, track_id: str) -> Track:
        """Look up a track by id; KeyError listing the known ids if there is none."""
        for track in self.tracks:
            if track.id == track_id:
                return track
        raise KeyError(f"no track {track_id!r}; have {[t.id for t in self.tracks]}")

    def voice_measures(self, track_id: str) -> list[VoiceMeasure]:
        """One voice across every measure, in notated order (the "horizontal" view).

        Always ``len(self.measures)`` entries; a measure where the voice rests has an empty
        ``VoiceMeasure``. KeyError if there is no such track.
        """
        self.track(track_id)  # for the error message listing the known ids
        return [m.voices[track_id] for m in self.measures]

    def section(self, section_id: str) -> Section:
        """Look up a section by id; KeyError listing the known ids if there is none."""
        for section in self.sections:
            if section.id == section_id:
                return section
        raise KeyError(
            f"no section {section_id!r}; have {[s.id for s in self.sections]}"
        )

    def to_json(self) -> str:
        """The piece as indented JSON, the form ``save`` writes."""
        return self.model_dump_json(indent=2) + "\n"

    def save(self, path: Path) -> None:
        """Write the piece to ``path`` as indented JSON."""
        path.write_text(self.to_json(), encoding="utf-8")

    @classmethod
    def load(cls, path: Path) -> Self:
        """Read and validate a piece from a JSON file written by ``save``."""
        try:
            return cls.from_json(path.read_text(encoding="utf-8"))
        except ValueError as error:
            raise ValueError(f"{path}: {error}") from error

    @classmethod
    def from_json(cls, text: str) -> Self:
        """Validate a piece from JSON text, converting an older schema version if need be.

        Raises ``ValueError`` (which includes pydantic's ``ValidationError``) if it is not a piece.
        """
        data = json.loads(text)
        version = data.get("schema_version") if isinstance(data, dict) else None
        if version == 2:
            data = cls._upgrade_v2(data)
            version = data["schema_version"]
        while version in (3, 4):  # 4 added optional lyrics, 5 an optional key: nothing to convert
            version += 1
            data["schema_version"] = version
        if version == 5:
            data = cls._upgrade_v5(data)
            version = data["schema_version"]
        if version == 6:  # 7 added an optional tempo to sections, which 8 took out again
            version = data["schema_version"] = 7
        if version == 7:
            data = cls._upgrade_v7(data)
            version = data["schema_version"]
        if version == 8:
            data = cls._upgrade_v8(data)
            version = data["schema_version"]
        if version == 9:  # 10 added optional chord symbols: nothing to convert
            version = data["schema_version"] = 10
        if version == 10:
            data = cls._upgrade_v10(data)
            version = data["schema_version"]
        if version == 11:  # 12 added an optional swing: nothing to convert
            version = data["schema_version"] = 12
        if version == 12:  # 13 added an optional audio recording: nothing to convert
            version = data["schema_version"] = 13
        if version != SCHEMA_VERSION:
            raise ValueError(
                f"piece has schema version {version}, this version reads "
                f"{SCHEMA_VERSION}; re-import the score"
            )
        return cls.model_validate(data)

    @staticmethod
    def _upgrade_v10(data: dict[str, Any]) -> dict[str, Any]:
        """Schema 10 kept the key on sections; 11 has key marks on the measures, like the tempo.

        A section's key becomes the mark of its first bar. (A key used to carry on through the
        sections in performed order, and now carries on through the bars in notated order.) Two
        sections that start on the same bar with different keys cannot both be kept.
        """
        measures = data.get("measures") or []
        for section in data.get("sections") or []:
            key = section.pop("key", None)
            if key is None or not section.get("segments"):
                continue
            first = section["segments"][0]["start"]
            if not 0 <= first < len(measures):
                continue
            existing = measures[first].get("key")
            if existing is not None and existing != key:
                data.setdefault("warnings", []).append(
                    f"sections starting at bar {measures[first].get('number')} had different keys: "
                    f"kept {key['tonic']} {key['mode']}"
                )
            measures[first]["key"] = key
        data["schema_version"] = 11
        return data

    @staticmethod
    def _upgrade_v8(data: dict[str, Any]) -> dict[str, Any]:
        """Schema 9 stores where each line of lyrics starts; the score's own breaks are not known here,
        so it is every ``DEFAULT_LINE_BARS`` bars (re-importing finds the score's)."""
        for index, measure in enumerate(data.get("measures") or []):
            measure["line_start"] = index % DEFAULT_LINE_BARS == 0
        data.setdefault("warnings", []).append(
            f"lyric lines were set to {DEFAULT_LINE_BARS} bars each; re-import the score to use its own line breaks, "
            "or edit them per bar"
        )
        data["schema_version"] = 9
        return data

    @staticmethod
    def _upgrade_v7(data: dict[str, Any]) -> dict[str, Any]:
        """Schema 7 let a section carry a tempo; 8 has the tempo marks of the measures only.

        A section tempo that was set becomes the mark of the section's first bar (which is not quite
        the same: it is only in force until the next mark), and the piece says so.
        """
        measures = data.get("measures") or []
        for section in data.get("sections") or []:
            tempo = section.pop("tempo", None)
            if tempo is None or not section.get("segments"):
                continue
            first = section["segments"][0]["start"]
            if 0 <= first < len(measures):
                measures[first]["tempo"] = tempo
                data.setdefault("warnings", []).append(
                    f"section {section.get('name')!r} had a tempo of its own: it is now the tempo mark "
                    f"of bar {measures[first].get('number')}"
                )
        data["schema_version"] = 8
        return data

    @staticmethod
    def _upgrade_v5(data: dict[str, Any]) -> dict[str, Any]:
        """Schema 5 had one key for the piece; 6 has a key per section, so it moves to the first one."""
        key = data.pop("key", None)
        sections = data.get("sections") or []
        if key is not None and sections and sections[0].get("key") is None:
            sections[0]["key"] = key
        data["schema_version"] = 6
        return data

    @staticmethod
    def _upgrade_v2(data: dict[str, Any]) -> dict[str, Any]:
        """Schema 2 stored a resolved ``bpm`` on every measure; 3 stores ``tempo`` only on changes (returns v3)."""
        previous: float | None = None
        for measure in data["measures"]:
            bpm = measure.pop("bpm")
            measure["tempo"] = bpm if bpm != previous else None
            previous = bpm
        data["schema_version"] = 3
        return data
