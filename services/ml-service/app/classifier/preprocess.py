"""Model girdisi için metin ön işleme (K1-06).

Eğitim (training/train.py) ve servis aynı normalize() fonksiyonunu kullanır; model.joblib
bu fonksiyona adıyla bağlıdır. Fonksiyon değişirse model yeniden eğitilir.

Adımlar:
1. Unicode NFKC.
2. Bağlantı, IBAN, telefon, tutar ve kod değerleri belirteçle değiştirilir:
   <SHORT_URL>, <URL>, <IBAN>, <PHONE>, <AMOUNT>, <CODE>. Kalan rakamlar 0 olur ki model
   tek tek tarih ve sayıları ezberlemesin.
3. Türkçe küçük harf (İ → i, I → ı), sonra Türkçe karakterler ASCII'ye katlanır.
4. Emoji <EMOJI> olur; boşluklar teke iner.

Veri setinde bağlantılar etkisizleştirilmiş (hxxp, [.]) ve numaralar X ile maskelidir
(docs/dataset.md §3). Servise gelen metinde ise gerçek http bağlantısı ve numara vardır.
İki yazım da aynı belirtece dönüşür; model bu farkı göremez.

kalıp eşleştirmedeki normalize.normalize'dan farkı: o uzunluğu korur (tetikleyicinin
orijinal metindeki yeri için), bu ise metni kısaltır ve belirteç ekler.
"""

from __future__ import annotations

import re
import unicodedata

URL_TOKEN = "<URL>"
SHORT_URL_TOKEN = "<SHORT_URL>"
TOKENS = (SHORT_URL_TOKEN, URL_TOKEN, "<IBAN>", "<PHONE>", "<AMOUNT>", "<CODE>", "<EMOJI>")

# Genel amaçlı kısaltma servisleri. Kurumların kendi kısa alan adları (turkcell.li gibi) burada yok.
SHORTENERS = (
    "bit.ly", "bitly.com", "tinyurl.com", "t.co", "t.ly", "cutt.ly", "goo.gl", "is.gd", "ow.ly",
    "rebrand.ly", "t2m.io", "shorturl.at", "tiny.cc", "rb.gy", "s.id", "v.gd", "shorte.st",
    "clck.ru", "tny.im", "kisa.link", "kisalt.com", "u.to", "lnk.to", "bl.ink", "short.io",
)
TLD = (
    r"(?:com|net|org|info|biz|xyz|site|online|top|live|vip|bet|club|shop|link|click|app|io|co|me|ly|gl|to|cc|tk|ml"
    r"|ru|us|uk|de|in|im|li|la|mn|at|gd|gy|id|ws|tr|gov|edu|example)"
)
DOT = r"(?:\.|\[\.\])"
SCHEME_URL = re.compile(r"\b(?:h[tx]{2}ps?|ftp)://\S+", re.IGNORECASE)
WWW_URL = re.compile(rf"\bwww{DOT}\S+", re.IGNORECASE)
BARE_URL = re.compile(rf"(?<![@\w.-])(?:[a-z0-9-]+{DOT})+{TLD}\b(?:/\S*)?", re.IGNORECASE)
MASKED_URL = re.compile(r"\[(?:LINK|URL)\]", re.IGNORECASE)

DIGIT_OR_X = r"[\dX]"
IBAN = re.compile(rf"\bTR ?{DIGIT_OR_X}{{2}}(?: ?{DIGIT_OR_X}){{22}}(?![\dX])", re.IGNORECASE)
PHONE = re.compile(
    r"(?<![\dX])(?:\+?90[ ]?)?\(?0?[2-58][\dX]{2}\)?(?:[ .-]?[\dX]){7}(?![\dX])"  # gruplama ne olursa olsun 10 hane
    r"|(?<!\d)444[ ]?\d[ ]?\d{3}(?!\d)"
    r"|\[TELEFON\]",
    re.IGNORECASE,
)
NUMBER = r"\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?"
CURRENCY = r"(?:tl|try|lira|₺|\$|€|usd|eur|euro|dolar|dollar)"
AMOUNT = re.compile(rf"(?:[₺$€] ?(?:{NUMBER})|(?<![\w.,])(?:{NUMBER}) ?{CURRENCY}(?![a-zçğıöşü]))", re.IGNORECASE)
YEAR = r"(?:19|20)\d{2}(?![\w])"
# Tarihteki yıl (25.08.2026) ve tek başına yıl (2026 yılında) kod değildir; 0000 olur.
CODE = re.compile(rf"(?<![\w./])(?!{YEAR})(?:\d{{4,}}|X{{4,}}|\[KOD\])(?![\w])", re.IGNORECASE)
EXISTING = re.compile("|".join(re.escape(t) for t in TOKENS), re.IGNORECASE)
MASKS = re.compile(r"\[(?:AD|\.\.\.|TARIH/SAYI)\]", re.IGNORECASE)

ASCII = str.maketrans("çğıöşüâîû", "cgiosuaiu")
EMOJI = re.compile("[\U0001F000-\U0001FAFF☀-➿️‍]+")
PLACEHOLDER = re.compile(r"\x00(\d+)\x00")


def turkish_lower(text: str) -> str:
    return text.replace("İ", "i").replace("I", "ı").lower()


def normalize(text: str) -> str:
    """Modele giden metin: belirteçler büyük harfli, geri kalanı küçük harfli ASCII."""
    text = unicodedata.normalize("NFKC", text)
    found: list[str] = []

    def keep(token: str):
        def put(_match: re.Match) -> str:
            found.append(token)
            return f" \x00{len(found) - 1}\x00 "
        return put

    # Belirteçler önce yer tutucuya çevrilir ki küçük harf ve katlama onları bozmasın.
    text = EXISTING.sub(lambda m: keep(m.group().upper())(m), text)  # ikinci kez çağrılırsa aynı sonuç
    for pattern in (SCHEME_URL, WWW_URL, BARE_URL):
        text = pattern.sub(lambda m: keep(url_token(m.group()))(m), text)
    text = MASKED_URL.sub(keep(URL_TOKEN), text)
    text = MASKS.sub(" ", text)
    text = IBAN.sub(keep("<IBAN>"), text)
    text = PHONE.sub(keep("<PHONE>"), text)
    text = AMOUNT.sub(keep("<AMOUNT>"), text)
    text = CODE.sub(keep("<CODE>"), text)
    text = EMOJI.sub(keep("<EMOJI>"), text)

    text = turkish_lower(text).translate(ASCII)
    text = unicodedata.normalize("NFKD", text)
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = PLACEHOLDER.sub(lambda m: found[int(m.group(1))], text)
    text = re.sub(r"\d", "0", text)  # belirteçlerde rakam yok
    return " ".join(text.split())


def url_token(url: str) -> str:
    host = re.sub(r"^(?:h[tx]{2}ps?|ftp)://", "", url, flags=re.IGNORECASE).replace("[.]", ".").lower()
    host = host.split("/")[0].removeprefix("www.")
    return SHORT_URL_TOKEN if host in SHORTENERS else URL_TOKEN


def normalize_many(texts) -> list[str]:
    """Pipeline'daki FunctionTransformer için: metin listesini normalize eder."""
    return [normalize(text) for text in texts]
