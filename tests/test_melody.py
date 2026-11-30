from tonetool.melody import MelodyGuesser

from . import scorebuilder as sb

PARTS = ["Solo", "Choir"]


def bar(solo: str, choir: str) -> sb.Bar:
    return sb.Bar(notes={"Solo": solo, "Choir": choir})


SINGS = "C5/q{one} D5/q{two} E5/q{three} F5/q{four}"  # four different syllables
HUMS = "C4/q{du} D4/q{du} E4/q{du} F4/q{du}"  # one syllable over and over
REST = "R/w"


def test_the_voice_with_the_words_has_the_melody_over_a_humming_one(import_score):
    piece = import_score((PARTS, [bar(SINGS, HUMS)] * 3))
    assert [m.melody for m in piece.measures] == ["T0", None, None]


def test_it_follows_the_words_to_another_voice_and_keeps_to_a_voice_through_a_short_reply(import_score):
    sings_then_hums = [bar(SINGS, HUMS)] * 4
    reply = [bar(REST, SINGS)]  # the other voice answers for one bar
    piece = import_score((PARTS, [*sings_then_hums, *reply, *sings_then_hums]))
    assert [m.melody for m in piece.measures] == ["T0"] + [None] * 8
    switched = import_score((PARTS, [*[bar(SINGS, HUMS)] * 3, *[bar(HUMS, SINGS)] * 8]))
    assert [(m.index, m.melody) for m in switched.measures if m.melody] == [(0, "T0"), (4, "T1")]


def test_bars_without_words_keep_the_voice_before_and_leading_ones_take_the_first(import_score):
    piece = import_score((PARTS, [bar(REST, REST), bar(SINGS, HUMS), bar(REST, REST)]))
    assert [m.melody for m in piece.measures] == ["T0", None, None]


def test_a_piece_without_lyrics_has_no_melody(import_score):
    assert [m.melody for m in import_score(sb.simple_score()).measures] == [None] * 4


def test_in_unison_the_voice_with_more_different_syllables_around_the_bar_has_it(import_score):
    both = [bar(SINGS, SINGS)] * 2
    then_only_choir = [bar(HUMS, SINGS)]  # the soloist hums here, so the choir has more different syllables around bar 1
    piece = import_score((PARTS, [*both, *then_only_choir]))
    assert piece.measures[0].melody == "T1" and MelodyGuesser(piece).track_ids == ["T0", "T1"]
