from tonetool.models import Piece

from . import scorebuilder as sb


def chords(piece: Piece) -> list[list[tuple[float, str]]]:
    return [[(c.offset, c.symbol) for c in m.chords] for m in piece.measures]


def test_chord_symbols_are_read_with_their_place_in_the_bar(import_score):
    piece = import_score(sb.chords_score())
    assert chords(piece) == [
        [(0, "C")],
        [(0, "Am7"), (2, "Bbmaj9/D")],
        [(0, "F#m7b5")],
        [(0, "G7/B"), (3, "N.C.")],
    ]


def test_a_score_without_chords_has_none(import_score):
    assert chords(import_score(sb.simple_score())) == [[], [], [], []]


def test_chords_survive_saving_and_loading(import_score):
    piece = import_score(sb.chords_score())
    assert chords(Piece.from_json(piece.to_json())) == chords(piece)


def test_a_schema_9_piece_loads_without_chords(import_score):
    import json

    data = json.loads(import_score(sb.simple_score()).model_dump_json())
    data["schema_version"] = 9
    for measure in data["measures"]:
        del measure["chords"]
    loaded = Piece.from_json(json.dumps(data))
    assert loaded.schema_version == 13 and chords(loaded) == [[], [], [], []]


def test_chord_symbols_are_not_notes(import_score):
    piece = import_score(sb.chords_score())
    played = [n for m in piece.measures for n in m.voices["T0"].notes]
    assert len(played) == 4 + 2 + 4 + 1  # the notes simple_score writes for the first part, and no stacks of zero-length pitches
    assert all(n.duration > 0 for m in piece.measures for v in m.voices.values() for n in v.notes)
