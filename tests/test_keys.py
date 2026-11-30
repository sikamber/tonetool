import pytest
from pydantic import ValidationError

from tonetool.models import Key, Mode

from . import scorebuilder as sb


def song(last_bass: str, key: tuple[int, str | None] | None):
    """Two bars; the last one ends with ``last_bass`` as the lowest note. -> (score, kwargs)."""
    bars = [
        sb.Bar(notes={"Soprano": "G5/w", "Bass": "C3/w"}),
        sb.Bar(notes={"Soprano": "E5/w", "Bass": f"{last_bass}/w"}),
    ]
    return (["Soprano", "Bass"], bars), {"key": key}


@pytest.mark.parametrize(
    "fifths, mode, bass, expected",
    [
        (0, None, "C3", "C major"),
        (0, None, "A2", "A minor"),  # the signature fits both; the piece ends on A
        (0, None, "E3", "C major"),  # ends on neither tonic: major
        (2, None, "D3", "D major"),
        (2, None, "B2", "B minor"),
        (-2, None, "Bb2", "Bb major"),  # flats are spelled with b
        (-2, None, "G2", "G minor"),
        (3, None, "F#2", "F# minor"),  # sharps with #
        (-3, "minor", "G2", "C minor"),  # an explicit mode is taken as written, whatever the bass does
        (1, "major", "E3", "G major"),
    ],
)
def test_the_key_is_suggested_from_the_signature_and_the_final_bass_note(
    import_score, fifths, mode, bass, expected
):
    score, kwargs = song(bass, (fifths, mode))
    piece = import_score(score, **kwargs)
    key = piece.measures[0].key
    assert key is not None and key.name == expected


def test_a_score_without_a_key_signature_has_no_key(import_score):
    score, kwargs = song("C3", None)
    assert import_score(score, **kwargs).measures[0].key is None


def test_key_pitch_classes():
    assert [Key(tonic=t, mode=Mode.MAJOR).pitch_class for t in ["C", "C#", "Db", "D", "Eb", "F#", "Gb", "A", "Bb", "B"]] == [
        0, 1, 1, 2, 3, 6, 6, 9, 10, 11,
    ]
    assert Key(tonic="Cb", mode=Mode.MAJOR).pitch_class == 11
    assert Key(tonic="E", mode=Mode.MINOR).name == "E minor"


@pytest.mark.parametrize("tonic", ["H", "c", "C##", "Bbb", "", "C ", "Cb2"])
def test_a_tonic_must_be_a_note_name(tonic):
    with pytest.raises(ValidationError):
        Key(tonic=tonic, mode=Mode.MAJOR)


def test_pieces_from_schema_4_still_load(import_score, tmp_path):
    import json

    from tonetool.models import SCHEMA_VERSION, Piece

    score, kwargs = song("C3", (0, None))
    data = json.loads(import_score(score, **kwargs).model_dump_json())
    data["schema_version"] = 4
    path = tmp_path / "old.piece.json"
    path.write_text(json.dumps(data), encoding="utf-8")
    loaded = Piece.load(path)
    assert loaded.schema_version == SCHEMA_VERSION and loaded.measures[0].key == Key(tonic="C", mode=Mode.MAJOR)


def test_the_key_of_a_schema_5_piece_ends_up_on_its_first_bar(import_score):
    import json

    from tonetool.models import SCHEMA_VERSION, Piece

    score, kwargs = song("C3", (0, None))
    data = json.loads(import_score(score, **kwargs).model_dump_json())
    data["schema_version"] = 5
    data["measures"][0]["key"] = None
    data["key"] = {"tonic": "Eb", "mode": "minor"}
    loaded = Piece.from_json(json.dumps(data))
    assert loaded.schema_version == SCHEMA_VERSION
    assert loaded.measures[0].key == Key(tonic="Eb", mode=Mode.MINOR)
    assert not hasattr(loaded, "key")


def test_a_key_stays_until_a_later_bar_sets_another(import_score):
    piece = import_score(sb.simple_score())  # four bars
    marks = [Key(tonic="C", mode=Mode.MAJOR), None, Key(tonic="A", mode=Mode.MINOR), None]
    for measure, key in zip(piece.measures, marks):
        measure.key = key
    assert [k and k.name for k in piece.measure_keys()] == ["C major", "C major", "A minor", "A minor"]
    piece.measures[0].key = None
    assert [k and k.name for k in piece.measure_keys()] == [None, None, "A minor", "A minor"]


def test_schema_10_section_keys_become_marks_on_their_first_bars(import_score):
    import json

    from tonetool.models import Piece

    piece = import_score(sb.simple_score())
    data = json.loads(piece.model_dump_json())
    for measure in data["measures"]:
        measure["key"] = None
    data["schema_version"] = 10
    section = data["sections"][0]
    data["sections"] = [
        {**section, "id": "a", "segments": [{"start": 0, "end": 1}], "key": {"tonic": "C", "mode": "major"}},
        {**section, "id": "b", "segments": [{"start": 2, "end": 3}], "key": None},
        {**section, "id": "c", "segments": [{"start": 2, "end": 3}], "key": {"tonic": "D", "mode": "major"}},
    ]
    loaded = Piece.from_json(json.dumps(data))
    assert [k and k.name for k in loaded.measure_keys()] == ["C major", "C major", "D major", "D major"]
    assert not hasattr(loaded.sections[0], "key")
    assert loaded.warnings == piece.warnings  # no clash: nothing to say


def test_schema_10_sections_with_different_keys_on_the_same_first_bar_warn(import_score):
    import json

    from tonetool.models import Piece

    piece = import_score(sb.simple_score())
    data = json.loads(piece.model_dump_json())
    for measure in data["measures"]:
        measure["key"] = None
    data["schema_version"] = 10
    section = data["sections"][0]
    data["sections"] = [
        {**section, "id": "a", "key": {"tonic": "C", "mode": "major"}},
        {**section, "id": "b", "key": {"tonic": "D", "mode": "major"}},
    ]
    loaded = Piece.from_json(json.dumps(data))
    assert loaded.measures[0].key == Key(tonic="D", mode=Mode.MAJOR)
    assert any("different keys" in w for w in loaded.warnings)


def test_schema_7_pieces_load_and_a_section_tempo_becomes_a_tempo_mark(import_score):
    import json

    from tonetool.models import SCHEMA_VERSION, Piece

    score, kwargs = song("C3", (0, None))
    data = json.loads(import_score(score, **kwargs).model_dump_json())
    data["schema_version"] = 7
    first = data["sections"][0]
    for section in data["sections"]:
        section["tempo"] = None
    first["tempo"] = 80  # a section that had a tempo of its own
    first["segments"] = [{"start": 1, "end": 1}]
    loaded = Piece.from_json(json.dumps(data))
    assert loaded.schema_version == SCHEMA_VERSION
    assert not hasattr(loaded.sections[0], "tempo")
    assert loaded.measures[1].tempo == 80
    assert any("had a tempo of its own" in w for w in loaded.warnings)


def test_schema_7_pieces_without_section_tempos_load_unchanged(import_score):
    import json

    from tonetool.models import Piece

    score, kwargs = song("C3", (0, None))
    piece = import_score(score, **kwargs)
    data = json.loads(piece.model_dump_json())
    data["schema_version"] = 7
    for section in data["sections"]:
        section["tempo"] = None
    loaded = Piece.from_json(json.dumps(data))
    assert [m.tempo for m in loaded.measures] == [m.tempo for m in piece.measures]
    assert [w for w in loaded.warnings if "tempo" in w] == [w for w in piece.warnings if "tempo" in w]
