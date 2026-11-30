from tonetool.models import Piece, Swing

from . import scorebuilder as sb


def marks(piece: Piece) -> list[tuple[float, str] | None]:
    return [(round(m.swing.amount, 3), m.swing.unit.value) if m.swing else None for m in piece.measures]


def test_swing_is_read_from_the_score(import_score):
    parts, bars = sb.simple_score()
    bars[1].swing = "2:1"  # triplet swing of eighths from bar 2
    bars[2].swing = "3:1/16"  # then swung sixteenths
    bars[3].swing = "straight"
    piece = import_score((parts, bars))
    assert marks(piece) == [None, (0.667, "eighth"), (0.75, "sixteenth"), (0.5, "eighth")]


def test_a_mark_goes_on_until_the_next_one(import_score):
    parts, bars = sb.simple_score()
    bars[1].swing = "2:1/16"
    swings = import_score((parts, bars)).measure_swings()
    assert swings[0] == Swing(amount=0.5)  # straight before the first mark
    assert [s.unit.value for s in swings[1:]] == ["sixteenth"] * 3 and {round(s.amount, 3) for s in swings[1:]} == {0.667}


def test_swing_ratios_are_turned_into_the_share_of_the_pair(import_score):
    parts, bars = sb.simple_score()
    bars[0].swing, bars[1].swing, bars[2].swing, bars[3].swing = "3:1", "1:1", "1:2", "9:1"
    assert [m[0] for m in marks(import_score((parts, bars))) if m] == [0.75, 0.5, 0.5, 0.85]  # reversed ratios are not played


def test_a_score_without_swing_has_none(import_score):
    piece = import_score(sb.simple_score())
    assert marks(piece) == [None] * 4 and {s.amount for s in piece.measure_swings()} == {0.5}
