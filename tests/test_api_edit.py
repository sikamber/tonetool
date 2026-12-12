import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from tonetool.api.app import create_app
from tonetool.api.config import PieceEntry, ServerConfig
from tonetool.models import Piece

from . import scorebuilder as sb


def score(bars=None, title="Test", parts=None) -> bytes:
    """MusicXML bytes for a small score (the endings score by default)."""
    default_parts, default_bars = sb.endings_score()
    return sb.build_musicxml(parts or default_parts, bars or default_bars, title=title).encode("utf-8")


def upload(client: TestClient, data: bytes, name: str = "song.musicxml", **form):
    return client.post("/api/pieces", files={"file": (name, data, "application/xml")}, data=form)


@pytest.fixture
def library(tmp_path: Path) -> Path:
    return tmp_path / "library"


@pytest.fixture
def client(library: Path) -> TestClient:
    return TestClient(create_app(ServerConfig(library=library)))


def edits_of(piece: dict) -> dict:
    """The PUT body that changes nothing."""
    return {
        "title": piece["title"],
        "measures": [{"index": m["index"], "tempo": m["tempo"], "line_start": m["line_start"], "key": m["key"], "melody": m["melody"], "swing": m["swing"]} for m in piece["measures"]],
        "tracks": [{"id": t["id"], "label": t["label"], "voice": t["voice"]} for t in piece["tracks"]],
        "sections": piece["sections"],
    }


def folders(library: Path) -> list[str]:
    return sorted(p.name for p in library.iterdir()) if library.exists() else []


# -- import -------------------------------------------------------------------------------------


def test_import_creates_a_library_piece_from_the_title(client: TestClient, library: Path):
    response = upload(client, score(title="Julesang"))
    assert response.status_code == 201
    summary = response.json()
    assert (summary["id"], summary["title"], summary["origin"]) == ("Julesang", "Julesang", "library")
    assert sorted(p.name for p in (library / "Julesang").iterdir()) == ["piece.json", "song.musicxml"]
    assert client.get("/api/pieces/Julesang").json()["source_file"] == "song.musicxml"


def test_importing_the_same_title_again_gets_a_new_id(client: TestClient):
    assert upload(client, score()).json()["id"] == "Test"
    assert upload(client, score()).json()["id"] == "Test-2"
    assert [p["id"] for p in client.get("/api/pieces").json()] == ["Test", "Test-2"]


def test_danish_titles_and_file_names_survive(client: TestClient, library: Path):
    response = upload(client, score(title="Blåbærrene på Ærø"), name="Blåbær på Ærø.musicxml")
    assert response.json()["id"] == "Blåbærrene-på-Ærø"
    assert (library / "Blåbærrene-på-Ærø" / "Blåbær på Ærø.musicxml").is_file()


def test_an_id_can_be_chosen(client: TestClient):
    assert upload(client, score(), id="mitid").json()["id"] == "mitid"
    assert upload(client, score(), id="mitid").status_code == 422  # taken
    assert upload(client, score(), id="a b").status_code == 422  # not a valid id


def test_file_names_cannot_escape_the_folder(client: TestClient, library: Path):
    upload(client, score(), name="../../evil.musicxml")
    assert (library / "Test" / "evil.musicxml").is_file()


def test_a_wrong_extension_is_refused(client: TestClient, library: Path):
    response = upload(client, b"hello", name="notes.txt")
    assert response.status_code == 422 and "MusicXML" in response.json()["detail"]
    assert folders(library) == []


def test_an_unreadable_score_is_refused_and_leaves_nothing_behind(client: TestClient, library: Path):
    response = upload(client, b"<this is not xml", name="broken.musicxml")
    assert response.status_code == 422 and "not valid XML" in response.json()["detail"]
    assert folders(library) == []


def test_oversized_uploads_are_refused(library: Path):
    client = TestClient(create_app(ServerConfig(library=library, max_upload_mb=1)))
    assert upload(client, b"x" * (1024 * 1024 + 1)).status_code == 413
    assert folders(library) == []


def test_importing_needs_a_library(tmp_path: Path):
    client = TestClient(create_app(ServerConfig()))
    assert upload(client, score()).status_code == 409


# -- editing ------------------------------------------------------------------------------------


@pytest.fixture
def imported(client: TestClient) -> dict:
    upload(client, score(title="Song"))
    return client.get("/api/pieces/Song").json()


def test_edits_are_saved_and_only_changed_sections_become_the_users(
    client: TestClient, library: Path, imported: dict
):
    assert {s["source"] for s in imported["sections"]} == {"auto"}
    edits = edits_of(imported)
    edits["title"] = "  Min sang  "
    edits["tracks"][1].update(label="Alt 1", voice="T")
    edits["sections"][1]["name"] = "Vers 2"
    response = client.put("/api/pieces/Song", json=edits)
    assert response.status_code == 200
    saved = Piece.model_validate(response.json())
    assert saved.title == "Min sang"
    assert [(t.label, t.voice.value) for t in saved.tracks] == [("Soprano", "S"), ("Alt 1", "T")]
    assert [(s.name, s.source.value) for s in saved.sections] == [
        ("A", "auto"), ("Vers 2", "user"), ("B", "auto"),
    ]
    assert Piece.load(library / "Song" / "piece.json") == saved
    assert client.get("/api/pieces/Song").json()["title"] == "Min sang"
    assert (library / "Song" / "piece.json.bak").is_file()


def test_sections_can_be_added_removed_and_reordered(client: TestClient, imported: dict):
    edits = edits_of(imported)
    new = {"id": "s9", "name": "Coda", "segments": [{"start": 4, "end": 5}], "lyric_number": None}
    edits["sections"] = [new, *edits["sections"][:2]]
    saved = client.put("/api/pieces/Song", json=edits).json()
    assert [s["id"] for s in saved["sections"]] == ["s9", "s1", "s2"]
    assert saved["sections"][0]["source"] == "user"


@pytest.mark.parametrize(
    "change, message",
    [
        (lambda e: e["sections"][0]["segments"].__setitem__(0, {"start": 0, "end": 99}), "outside"),
        (lambda e: e["sections"][1].__setitem__("id", "s1"), "duplicate section ids"),
        (lambda e: e["sections"].clear(), "at least one section"),
        (lambda e: e["tracks"].pop(), "exactly the piece's tracks"),
        (lambda e: e["tracks"][0].__setitem__("id", "T9"), "exactly the piece's tracks"),
        (lambda e: e["sections"][0]["segments"].__setitem__(0, {"start": 3, "end": 1}), "start 3 > end 1"),
    ],
)
def test_invalid_edits_are_refused_and_change_nothing(
    client: TestClient, library: Path, imported: dict, change, message: str
):
    before = (library / "Song" / "piece.json").read_bytes()
    edits = edits_of(imported)
    change(edits)
    response = client.put("/api/pieces/Song", json=edits)
    assert response.status_code == 422
    assert message in str(response.json()["detail"])
    assert (library / "Song" / "piece.json").read_bytes() == before


def test_empty_titles_and_labels_are_refused(client: TestClient, imported: dict):
    for field in ("title", "label"):
        edits = edits_of(imported)
        if field == "title":
            edits["title"] = "   "
        else:
            edits["tracks"][0]["label"] = ""
        assert client.put("/api/pieces/Song", json=edits).status_code == 422


def test_editing_an_unknown_piece_is_404(client: TestClient, imported: dict):
    assert client.put("/api/pieces/nope", json=edits_of(imported)).status_code == 404


def test_linked_pieces_are_edited_in_place(tmp_path: Path, import_score):
    path = tmp_path / "linked.piece.json"
    import_score(sb.endings_score()).save(path)
    client = TestClient(create_app(ServerConfig(pieces=[PieceEntry(id="linked", path=path)])))
    edits = edits_of(client.get("/api/pieces/linked").json())
    edits["title"] = "Changed"
    assert client.put("/api/pieces/linked", json=edits).status_code == 200
    assert Piece.load(path).title == "Changed"
    assert path.with_name("linked.piece.json.bak").is_file()


# -- delete -------------------------------------------------------------------------------------


def test_delete_moves_the_piece_to_the_trash(client: TestClient, library: Path, imported: dict):
    assert client.delete("/api/pieces/Song").status_code == 204
    assert client.get("/api/pieces/Song").status_code == 404
    assert not (library / "Song").exists()
    trashed = list((library / ".trash").iterdir())
    assert len(trashed) == 1 and (trashed[0] / "piece.json").is_file()
    assert client.delete("/api/pieces/Song").status_code == 404


def test_linked_pieces_cannot_be_deleted(tmp_path: Path, import_score):
    path = tmp_path / "linked.piece.json"
    import_score(sb.endings_score()).save(path)
    client = TestClient(create_app(ServerConfig(library=tmp_path / "lib", pieces=[PieceEntry(id="linked", path=path)])))
    assert client.delete("/api/pieces/linked").status_code == 409
    assert path.exists()


# -- replace score ------------------------------------------------------------------------------


def replace(client: TestClient, data: bytes, name: str = "song.musicxml"):
    return client.post("/api/pieces/Song/score", files={"file": (name, data, "application/xml")})


def test_replacing_the_score_keeps_sections_title_and_labels(client: TestClient, library: Path, imported: dict):
    edits = edits_of(imported)
    edits["title"] = "Min sang"
    edits["tracks"][0]["label"] = "Sopran 1"
    edits["sections"][0]["name"] = "Vers 1"
    client.put("/api/pieces/Song", json=edits)

    parts, bars = sb.endings_score()
    bars[0] = sb.Bar(notes={"Soprano": "G5/w", "Alto": "E4/w"}, rehearsal="A", forward_repeat=True)  # new note
    response = replace(client, score(bars, title="A different title in the file"))
    assert response.status_code == 200
    new = Piece.model_validate(response.json())
    assert new.title == "Min sang"
    assert new.tracks[0].label == "Sopran 1"
    assert [(s.name, s.source.value) for s in new.sections][0] == ("Vers 1", "user")
    assert new.measures[0].voices["T0"].notes[0].pitch == 79  # the new score's note
    assert Piece.load(library / "Song" / "piece.json") == new


def test_a_score_with_another_file_name_replaces_the_old_file(client: TestClient, library: Path, imported: dict):
    assert replace(client, score(), name="new name.musicxml").status_code == 200
    assert sorted(p.name for p in (library / "Song").iterdir()) == ["new name.musicxml", "piece.json", "piece.json.bak"]
    assert client.get("/api/pieces/Song").json()["source_file"] == "new name.musicxml"
    assert any("song.musicxml" in p.name for p in (library / ".trash").iterdir())


def test_a_score_with_a_different_number_of_bars_is_refused(client: TestClient, library: Path, imported: dict):
    before = (library / "Song" / "piece.json").read_bytes()
    parts, bars = sb.simple_score()  # 4 bars; the piece has 6
    response = replace(client, score(bars, parts=parts))
    assert response.status_code == 422
    assert "import it as a new piece" in response.json()["detail"] or "reach past" in response.json()["detail"]
    assert (library / "Song" / "piece.json").read_bytes() == before


def test_a_score_with_another_number_of_parts_is_refused(client: TestClient, library: Path, imported: dict):
    before = (library / "Song" / "piece.json").read_bytes()
    parts, bars = sb.endings_score()
    one_part = [sb.Bar(notes={"Soprano": b.notes["Soprano"]}, **{k: v for k, v in vars(b).items() if k != "notes"}) for b in bars]
    response = replace(client, score(one_part, parts=["Soprano"]))
    assert response.status_code == 422 and "parts" in response.json()["detail"]
    assert (library / "Song" / "piece.json").read_bytes() == before


def test_replacing_with_a_broken_file_changes_nothing(client: TestClient, library: Path, imported: dict):
    before = (library / "Song" / "piece.json").read_bytes()
    assert replace(client, b"<nope").status_code == 422
    assert (library / "Song" / "piece.json").read_bytes() == before


# -- key and melody marks --------------------------------------------------------------------


def marks(piece: dict, field: str) -> list:
    return [m[field] for m in piece["measures"]]


def test_the_suggested_key_is_a_mark_on_the_first_bar(imported: dict):
    assert marks(imported, "key") == [{"tonic": "C", "mode": "major"}, None, None, None, None, None]  # no signature: fifths 0
    assert "key" not in imported and all("key" not in s for s in imported["sections"])


def test_key_marks_can_be_changed_cleared_and_modulate(client: TestClient, imported: dict):
    edits = edits_of(imported)
    edits["measures"][0]["key"] = {"tonic": "Bb", "mode": "minor"}
    edits["measures"][3]["key"] = {"tonic": "D", "mode": "major"}
    saved = client.put("/api/pieces/Song", json=edits).json()
    assert marks(saved, "key") == [{"tonic": "Bb", "mode": "minor"}, None, None, {"tonic": "D", "mode": "major"}, None, None]
    assert marks(client.get("/api/pieces/Song").json(), "key") == marks(saved, "key")
    edits["measures"][3]["key"] = None
    edits["measures"][0]["key"] = None
    assert marks(client.put("/api/pieces/Song", json=edits).json(), "key") == [None] * 6  # a piece may have no key


@pytest.mark.parametrize("key", [{"tonic": "H", "mode": "major"}, {"tonic": "C", "mode": "dorian"}, {"tonic": "C"}])
def test_an_invalid_key_is_refused(client: TestClient, imported: dict, key):
    edits = edits_of(imported)
    edits["measures"][2]["key"] = key
    assert client.put("/api/pieces/Song", json=edits).status_code == 422


def test_the_melody_voice_can_be_set_per_bar(client: TestClient, imported: dict):
    assert marks(imported, "melody") == [None] * 6  # the endings score has no lyrics
    edits = edits_of(imported)
    edits["measures"][0]["melody"] = imported["tracks"][1]["id"]
    edits["measures"][4]["melody"] = imported["tracks"][0]["id"]
    saved = client.put("/api/pieces/Song", json=edits).json()
    assert marks(saved, "melody") == ["T1", None, None, None, "T0", None]


def test_the_melody_must_be_one_of_the_voices(client: TestClient, imported: dict):
    edits = edits_of(imported)
    edits["measures"][1]["melody"] = "T9"
    response = client.put("/api/pieces/Song", json=edits)
    assert response.status_code == 422 and "T9" in response.json()["detail"]


def test_replacing_the_score_keeps_the_key_and_melody_marks_that_were_set(client: TestClient, imported: dict):
    edits = edits_of(imported)
    edits["measures"][0]["key"] = {"tonic": "F", "mode": "minor"}
    edits["measures"][2]["key"] = {"tonic": "G", "mode": "minor"}
    edits["measures"][0]["melody"] = "T1"
    client.put("/api/pieces/Song", json=edits)
    replaced = replace(client, score()).json()
    assert marks(replaced, "key") == [{"tonic": "F", "mode": "minor"}, None, {"tonic": "G", "mode": "minor"}, None, None, None]
    assert marks(replaced, "melody") == ["T1", None, None, None, None, None]


def test_replacing_the_score_fills_in_a_missing_key(client: TestClient, imported: dict):
    edits = edits_of(imported)
    edits["measures"][0]["key"] = None
    client.put("/api/pieces/Song", json=edits)
    replaced = replace(client, score()).json()
    assert marks(replaced, "key")[0] == {"tonic": "C", "mode": "major"}


# -- measures: the tempo marks ----------------------------------------------------------------


def tempos(piece: dict) -> list:
    return [m["tempo"] for m in piece["measures"]]


def test_the_tempo_marks_can_be_changed_and_cleared(client: TestClient, imported: dict):
    assert tempos(imported) == [120, None, None, None, None, None]
    edits = edits_of(imported)
    edits["measures"][0]["tempo"] = 90
    edits["measures"][3]["tempo"] = 60.5  # a new mark partway through
    saved = client.put("/api/pieces/Song", json=edits).json()
    assert tempos(saved) == [90, None, None, 60.5, None, None]
    assert tempos(client.get("/api/pieces/Song").json()) == tempos(saved)
    edits["measures"][3]["tempo"] = None
    assert tempos(client.put("/api/pieces/Song", json=edits).json()) == [90, None, None, None, None, None]


def test_editing_the_tempo_leaves_the_rest_of_the_measures_alone(client: TestClient, imported: dict):
    edits = edits_of(imported)
    edits["measures"][2]["tempo"] = 70
    saved = client.put("/api/pieces/Song", json=edits).json()
    for before, after in zip(imported["measures"], saved["measures"]):
        assert {**before, "tempo": None} == {**after, "tempo": None}


def test_the_first_bar_must_keep_a_tempo(client: TestClient, imported: dict):
    edits = edits_of(imported)
    edits["measures"][0]["tempo"] = None
    response = client.put("/api/pieces/Song", json=edits)
    assert response.status_code == 422 and "first measure needs a tempo" in response.json()["detail"]
    assert tempos(client.get("/api/pieces/Song").json())[0] == 120


@pytest.mark.parametrize("tempo", [0, -60, "fast"])
def test_an_invalid_tempo_is_refused(client: TestClient, imported: dict, tempo):
    edits = edits_of(imported)
    edits["measures"][2]["tempo"] = tempo
    assert client.put("/api/pieces/Song", json=edits).status_code == 422


def test_every_bar_must_be_listed_once(client: TestClient, imported: dict):
    edits = edits_of(imported)
    for broken in (
        edits["measures"][:-1],  # one missing
        [*edits["measures"], edits["measures"][0]],  # one twice
        [{**m, "index": m["index"] + 1} for m in edits["measures"]],  # off by one
    ):
        response = client.put("/api/pieces/Song", json={**edits, "measures": broken})
        assert response.status_code == 422 and "each of the piece's 6 bars" in response.json()["detail"]
    del edits["measures"]
    assert client.put("/api/pieces/Song", json=edits).status_code == 422


def test_replacing_the_score_takes_the_tempo_from_the_new_score(client: TestClient, imported: dict):
    edits = edits_of(imported)
    edits["measures"][0]["tempo"] = 60
    client.put("/api/pieces/Song", json=edits)
    assert tempos(replace(client, score()).json())[0] == 120  # the tempo marks are part of the score


# -- piece files (JSON) ---------------------------------------------------------------------------


def piece_file(piece: dict) -> bytes:
    import json

    return json.dumps(piece).encode("utf-8")


def put_file(client: TestClient, piece_id: str, data: bytes):
    return client.post("/api/pieces/json", files={"file": ("x.piece.json", data, "application/json")}, data={"id": piece_id})


def test_a_piece_file_makes_a_new_library_piece(client: TestClient, library: Path, imported: dict):
    response = put_file(client, "Copy", piece_file(imported))
    assert response.status_code == 200
    assert response.json() == {"id": "Copy", "created": True}
    assert sorted(p.name for p in (library / "Copy").iterdir()) == ["piece.json"]
    copy = client.get("/api/pieces/Copy").json()
    assert copy == imported  # the same piece under another id
    assert {s["id"]: s["origin"] for s in client.get("/api/pieces").json()}["Copy"] == "library"


def test_a_piece_file_replaces_the_piece_with_that_id_and_keeps_a_backup(client: TestClient, library: Path, imported: dict):
    changed = {**imported, "title": "Ny titel"}
    response = put_file(client, "Song", piece_file(changed))
    assert response.json() == {"id": "Song", "created": False}
    assert client.get("/api/pieces/Song").json()["title"] == "Ny titel"
    assert Piece.model_validate_json((library / "Song" / "piece.json.bak").read_text(encoding="utf-8")).title == imported["title"]


def test_a_linked_piece_can_be_replaced_from_a_file(tmp_path: Path, import_score):
    path = tmp_path / "linked.piece.json"
    import_score(sb.simple_score()).save(path)
    client = TestClient(create_app(ServerConfig(pieces=[PieceEntry(id="linked", path=path)])))  # no library at all
    piece = client.get("/api/pieces/linked").json()
    assert put_file(client, "linked", piece_file({**piece, "title": "Changed"})).json()["created"] is False
    assert Piece.load(path).title == "Changed"


def test_an_older_schema_version_is_converted(client: TestClient, imported: dict):
    old = {k: v for k, v in imported.items() if k != "sections"}
    old["schema_version"] = 5
    old["key"] = {"tonic": "G", "mode": "major"}
    old["sections"] = [{**s, "key": None} for s in imported["sections"]]
    old["measures"] = [{k: v for k, v in m.items() if k not in ("key", "melody")} for m in imported["measures"]]
    assert put_file(client, "Old", piece_file(old)).status_code == 200
    saved = client.get("/api/pieces/Old").json()
    assert saved["schema_version"] == 13
    assert marks(saved, "key")[0] == {"tonic": "G", "mode": "major"}  # the piece's key went to its first section, then its first bar


@pytest.mark.parametrize(
    "data, message",
    [
        (b"not json", "not a valid piece file"),
        (b"\xff\xfe", "not a valid piece file"),
        (b"[]", "not a valid piece"),
        (b'{"schema_version": 1}', "schema version 1"),
    ],
)
def test_a_file_that_is_not_a_piece_is_refused(client: TestClient, library: Path, data: bytes, message: str):
    response = put_file(client, "Bad", data)
    assert response.status_code == 422 and message in response.json()["detail"]
    assert folders(library) == []


def test_an_invalid_piece_is_refused_with_what_is_wrong_and_changes_nothing(client: TestClient, library: Path, imported: dict):
    before = (library / "Song" / "piece.json").read_bytes()
    broken = {**imported, "measures": [{**imported["measures"][0], "key": {"tonic": "H", "mode": "major"}}, *imported["measures"][1:]]}
    response = put_file(client, "Song", piece_file(broken))
    assert response.status_code == 422
    assert "measures.0.key.tonic" in response.json()["detail"]
    assert (library / "Song" / "piece.json").read_bytes() == before


@pytest.mark.parametrize("piece_id", ["../evil", "a/b", "", "with space"])
def test_a_piece_file_needs_a_plain_id(client: TestClient, library: Path, imported: dict, piece_id: str):
    assert put_file(client, piece_id, piece_file(imported)).status_code == 422
    assert folders(library) == ["Song"]


def test_a_piece_file_needs_a_library_to_make_a_new_piece(tmp_path: Path, imported: dict):
    client = TestClient(create_app(ServerConfig()))
    assert put_file(client, "New", piece_file(imported)).status_code == 409


def test_the_library_size_limit_applies_to_piece_files(library: Path, imported: dict):
    full = TestClient(create_app(ServerConfig(library=library, max_pieces=1)))  # "Song" is already there
    assert put_file(full, "Another", piece_file(imported)).status_code == 409
    assert put_file(full, "Song", piece_file(imported)).status_code == 200  # replacing one is not adding


def test_the_start_of_a_lyric_line_can_be_edited_per_bar(client: TestClient, imported: dict):
    assert [m["line_start"] for m in imported["measures"]] == [True, False, False, False, True, False]
    edits = edits_of(imported)
    edits["measures"][2]["line_start"] = True
    edits["measures"][4]["line_start"] = False
    saved = client.put("/api/pieces/Song", json=edits).json()
    assert [m["line_start"] for m in saved["measures"]] == [True, False, True, False, False, False]


def test_an_old_piece_gets_lines_of_four_bars_and_a_note_about_it(imported: dict):
    import json

    old = {**imported, "schema_version": 8, "measures": [{k: v for k, v in m.items() if k != "line_start"} for m in imported["measures"]]}
    piece = Piece.from_json(json.dumps(old))
    assert [m.line_start for m in piece.measures] == [True, False, False, False, True, False]
    assert any("lyric lines" in w for w in piece.warnings)


# -- swing marks --------------------------------------------------------------------------------


def test_swing_marks_can_be_set_and_cleared_per_bar(client: TestClient, imported: dict):
    assert [m["swing"] for m in imported["measures"]] == [None] * 6  # the score says nothing: straight
    edits = edits_of(imported)
    edits["measures"][0]["swing"] = {"amount": 0.5, "unit": "eighth"}  # an explicit "straight"
    edits["measures"][2]["swing"] = {"amount": 0.667, "unit": "sixteenth"}
    saved = client.put("/api/pieces/Song", json=edits).json()
    assert [m["swing"] for m in saved["measures"]] == [
        {"amount": 0.5, "unit": "eighth"}, None, {"amount": 0.667, "unit": "sixteenth"}, None, None, None,
    ]
    edits["measures"][2]["swing"] = None
    assert client.put("/api/pieces/Song", json=edits).json()["measures"][2]["swing"] is None


@pytest.mark.parametrize(
    "swing",
    [{"amount": 0.3, "unit": "eighth"}, {"amount": 0.95, "unit": "eighth"}, {"amount": 0.6, "unit": "thirty-second"}, {"unit": "eighth"}, 0.6],
)
def test_a_swing_that_cannot_be_played_is_refused(client: TestClient, imported: dict, swing):
    edits = edits_of(imported)
    edits["measures"][1]["swing"] = swing
    assert client.put("/api/pieces/Song", json=edits).status_code == 422


def test_a_piece_from_schema_11_loads_as_straight(imported: dict):
    import json

    old = {**imported, "schema_version": 11, "measures": [{k: v for k, v in m.items() if k != "swing"} for m in imported["measures"]]}
    piece = Piece.from_json(json.dumps(old))
    assert piece.schema_version == 13 and [s.amount for s in piece.measure_swings()] == [0.5] * 6


# -- the recording ------------------------------------------------------------------------------

MP3 = b"ID3\x04\x00\x00\x00\x00\x00\x00" + b"\x00" * 64


def add_audio(client: TestClient, piece_id: str = "Test", data: bytes = MP3, name: str = "take.mp3"):
    return client.post(f"/api/pieces/{piece_id}/audio", files={"file": (name, data, "audio/mpeg")})


def test_a_recording_is_stored_beside_the_piece_and_served_back(client: TestClient, library: Path):
    upload(client, score())
    piece = add_audio(client).json()
    assert piece["audio"]["offset_sec"] == 0 and piece["audio"]["tempo_scale"] is None
    stored = library / "Test" / piece["audio"]["filename"]
    assert stored.read_bytes() == MP3 and piece["audio"]["filename"].endswith(".mp3")
    response = client.get("/api/pieces/Test/audio")
    assert (response.status_code, response.content, response.headers["content-type"]) == (200, MP3, "audio/mpeg")
    assert "no-cache" in response.headers["cache-control"]
    assert client.get("/api/pieces/Test").json()["audio"] == piece["audio"]


def test_a_new_recording_replaces_the_old_one_and_moves_it_to_the_trash(client: TestClient, library: Path):
    upload(client, score())
    first = add_audio(client).json()["audio"]["filename"]
    client.put("/api/pieces/Test/audio", json={"offset_sec": 1.5, "tempo_scale": None})
    second = add_audio(client, data=MP3 + b"more").json()["audio"]
    assert second["filename"] != first and second["offset_sec"] == 0
    assert not (library / "Test" / first).exists() and len(list((library / ".trash").iterdir())) == 1


def test_the_offset_and_recording_tempo_can_be_set(client: TestClient):
    upload(client, score())
    add_audio(client)
    audio = client.put("/api/pieces/Test/audio", json={"offset_sec": -0.25, "tempo_scale": 0.9}).json()["audio"]
    assert (audio["offset_sec"], audio["tempo_scale"]) == (-0.25, 0.9)
    assert client.put("/api/pieces/Test/audio", json={"offset_sec": 99999}).status_code == 422
    assert client.put("/api/pieces/Test/audio", json={"offset_sec": 0, "tempo_scale": 0}).status_code == 422


def test_the_level_is_set_with_the_upload_and_can_be_changed(client: TestClient):
    upload(client, score())
    sent = client.post("/api/pieces/Test/audio", files={"file": ("t.mp3", MP3, "audio/mpeg")}, data={"gain": "0.6"})
    assert sent.json()["audio"]["gain"] == 0.6
    changed = client.put("/api/pieces/Test/audio", json={"offset_sec": 1, "gain": 2.5}).json()["audio"]
    assert (changed["gain"], changed["offset_sec"]) == (2.5, 1)
    assert add_audio(client).json()["audio"]["gain"] == 1  # a recording sent without one is at 100 %
    for bad in (-0.1, 4.5):
        assert client.put("/api/pieces/Test/audio", json={"offset_sec": 0, "gain": bad}).status_code == 422
    refused = client.post("/api/pieces/Test/audio", files={"file": ("t.mp3", MP3, "audio/mpeg")}, data={"gain": "9"})
    assert refused.status_code == 422


def test_settings_need_a_recording(client: TestClient):
    upload(client, score())
    assert client.put("/api/pieces/Test/audio", json={"offset_sec": 1}).status_code == 409
    assert client.get("/api/pieces/Test/audio").status_code == 404


def test_removing_a_recording(client: TestClient, library: Path):
    upload(client, score())
    name = add_audio(client).json()["audio"]["filename"]
    assert client.delete("/api/pieces/Test/audio").json()["audio"] is None
    assert not (library / "Test" / name).exists()
    assert client.get("/api/pieces/Test/audio").status_code == 404


@pytest.mark.parametrize("name, data", [("take.txt", MP3), ("take.mp3", b"just some text"), ("take.wav", MP3)])
def test_a_file_that_is_not_audio_is_refused(client: TestClient, name: str, data: bytes):
    upload(client, score())
    assert add_audio(client, name=name, data=data).status_code == 422


def test_editing_the_piece_keeps_its_recording(client: TestClient):
    upload(client, score())
    audio = add_audio(client).json()["audio"]
    piece = client.get("/api/pieces/Test").json()
    saved = client.put("/api/pieces/Test", json={**edits_of(piece), "title": "Renamed"}).json()
    assert saved["audio"] == audio
    replaced = client.post("/api/pieces/Test/score", files={"file": ("new.musicxml", score(), "application/xml")}).json()
    assert replaced["audio"] == audio


def test_a_piece_file_keeps_the_recording_only_if_it_is_there(client: TestClient):
    upload(client, score())
    audio = add_audio(client).json()["audio"]
    piece = client.get("/api/pieces/Test").json()
    send = lambda id, body: client.post("/api/pieces/json", files={"file": ("p.json", json.dumps(body).encode())}, data={"id": id})
    assert send("Test", piece).status_code == 200
    assert client.get("/api/pieces/Test").json()["audio"] == audio
    assert send("Other", piece).status_code == 200  # a new piece: the file is not in the file
    assert client.get("/api/pieces/Other").json()["audio"] is None
    stray = {**piece, "audio": {"filename": "gone.mp3"}}
    send("Test", stray)
    assert client.get("/api/pieces/Test").json()["audio"] is None


def test_a_recording_cannot_name_a_file_outside_the_folder():
    from pydantic import ValidationError
    from tonetool.models import PieceAudio

    for name in ("../x.mp3", "a/b.mp3", ".hidden", ""):
        with pytest.raises(ValidationError):
            PieceAudio(filename=name)
