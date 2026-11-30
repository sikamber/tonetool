import pytest

from tonetool.models import VoiceKind


@pytest.mark.parametrize(
    ("label", "kind"),
    [
        ("Sopran 1", VoiceKind.SOPRANO),
        ("Alt 1", VoiceKind.ALTO),
        ("Alt", VoiceKind.ALTO),
        ("Alto 2", VoiceKind.ALTO),
        ("Tenor", VoiceKind.TENOR),
        ("Bas", VoiceKind.BASS),
        ("Bas 2", VoiceKind.BASS),
        ("Bass", VoiceKind.BASS),
        ("Baryton", VoiceKind.BASS),
        ("Solist", VoiceKind.OTHER),
        ("Alternate", VoiceKind.OTHER),
    ],
)
def test_guess_voice_kind_from_english_and_danish_names(label, kind):
    assert VoiceKind.guess(label) is kind
