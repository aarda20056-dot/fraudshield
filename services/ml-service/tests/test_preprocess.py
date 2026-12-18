"""K1-06: normalize() birim testleri. Örnek metinler uydurmadır."""
import pytest

from app.classifier.preprocess import TOKENS, normalize, normalize_many


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("İSTANBUL", "istanbul"),
        ("IŞIK", "isik"),  # Türkçede I'nın küçüğü ı, o da i'ye katlanır
        ("Işık ışık", "isik isik"),
        ("ŞİFRENİZİ GÜNCELLEYİN", "sifrenizi guncelleyin"),
        ("çğıöşü ÇĞÖŞÜ", "cgiosu cgosu"),
        ("Âlim kâr", "alim kar"),
    ],
)
def test_turkish_lowercase_and_ascii_folding(text, expected):
    assert normalize(text) == expected


def test_nfkc_turns_compatibility_characters_into_plain_ones():
    assert normalize("ＴＬ ﬁyat") == "tl fiyat"


@pytest.mark.parametrize(
    "text",
    [
        "http://ornek.com/a",
        "https://www.ornek.com.tr/giris?x=1",
        "hxxps://ornek.com/a",
        "hxxp://ornek.com",
        "www.ornek.com",
        "www[.]ornek[.]com[.]tr",
        "ornek.com.tr/kampanya",
        "ornek[.]com/a",
        "[LINK]",
    ],
)
def test_links_in_every_spelling_become_url(text):
    assert normalize(f"Giris icin {text} tiklayin") == "giris icin <URL> tiklayin"


@pytest.mark.parametrize("text", ["http://bit.ly/abc", "hxxps://tinyurl.com/xxxx", "t.ly/x", "cutt.ly/a", "https://t.co/x1", "goo.gl/abc"])
def test_shorteners_get_their_own_token(text):
    assert normalize(text) == "<SHORT_URL>"


def test_company_short_domains_are_plain_urls():
    assert normalize("turkcell.li/abc") == "<URL>"


@pytest.mark.parametrize(
    "text",
    ["0532 123 45 67", "05321234567", "+90 532 123 45 67", "0850 222 0 638", "0850XXXXXXX", "05XXXXXXXXX", "444 0 333", "[TELEFON]"],
)
def test_phone_numbers_real_or_masked(text):
    assert normalize(f"Ara {text} hemen") == "ara <PHONE> hemen"


@pytest.mark.parametrize("text", ["TR12 0001 0002 0003 0004 0005 06", "TR120001000200030004000506", "TRXXXXXXXXXXXXXXXXXXXXXXXX"])
def test_iban(text):
    assert normalize(f"IBAN {text} gonder") == "iban <IBAN> gonder"


@pytest.mark.parametrize("text", ["1.250,00 TL", "500TL", "₺75", "14,90 TL", "25.000 TL", "100 lira", "50 $", "€20"])
def test_amounts(text):
    assert normalize(f"Odeme {text} yapin") == "odeme <AMOUNT> yapin"


@pytest.mark.parametrize("text", ["123456", "6918", "XXXXXX", "[KOD]"])
def test_codes(text):
    assert normalize(f"Kodunuz {text} paylasmayin") == "kodunuz <CODE> paylasmayin"


def test_dates_and_small_numbers_become_zeros_not_codes():
    assert normalize("25.08.2026 tarihinde 3 adet") == "00.00.0000 tarihinde 0 adet"


@pytest.mark.parametrize(("text", "expected"), [
    ("2026 yilinda", "0000 yilinda"),
    ("1999 dan beri", "0000 dan beri"),
    ("kod 2150", "kod <CODE>"),  # 19xx / 20xx dışındaki dört hane kod
    ("kod 202612", "kod <CODE>"),  # altı hane yıl değil
])
def test_standalone_years_are_not_codes(text, expected):
    assert normalize(text) == expected


def test_mask_markers_are_removed():
    assert normalize("Sayin [AD], [...] borcunuz [TARIH/SAYI]") == "sayin , borcunuz"


def test_emoji_and_whitespace():
    assert normalize("  Tebrikler 🎉🎉\t kazandin!!\n\n ") == "tebrikler <EMOJI> kazandin!!"


def test_many_tokens_keep_their_order():
    text = " ".join(["http://bit.ly/a", "http://a.com"] * 8)
    assert normalize(text).split() == ["<SHORT_URL>", "<URL>"] * 8


def test_tokens_survive_and_nothing_else_is_uppercase():
    out = normalize("ŞOK! http://bit.ly/x 0532 123 45 67 TR120001000200030004000506 1.000 TL kod 1234 🎁")
    words = out.split()
    assert [w for w in words if w.startswith("<")] == ["<SHORT_URL>", "<PHONE>", "<IBAN>", "<AMOUNT>", "<CODE>", "<EMOJI>"]
    assert all(w in TOKENS or w == w.lower() for w in words)


def test_is_idempotent_and_handles_lists():
    once = normalize("Kargonuz bekliyor: http://ornek.com 0532 123 45 67")
    assert normalize(once) == once
    assert normalize_many(["A", "İ"]) == ["a", "i"]
