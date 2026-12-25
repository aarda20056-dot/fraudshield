"""Şablon + boşluk doldurma ile sentetik fraud adayları üretir (K1-05).

Yalnızca eğitim içindir: gerçek örneklerde az bulunan türleri (kargo, banka, IBAN, iş ilanı ...)
tamamlar. Testte ve 150 gerçek örnek ölçütünde kullanılmaz (docs/dataset.md).

  generate  Adayları üretir:
              data/collected/synthetic_candidates.csv  template ve tür bilgisiyle bütün adaylar
              data/labeling/sentetik_eleme.csv         etiketleme ekranı için, label boş
  collect   Elemeden sonra: label'ı fraud olanlar data/collected/synthetic.csv'ye geçer, boşlar atılır.

Eleme elle yapılır: gerçekçi mesaja fraud verilir, gerçekçi olmayan boş bırakılır.

Kullanım (services/ml-service içinden):
  python -m training.synth generate
  python -m training.synth collect
"""

from __future__ import annotations

import argparse
import csv
import random
import re
import sys
from collections import Counter
from pathlib import Path

from training.split_for_labeling import DATA_DIR

SEED = 42
PER_TEMPLATE = 3
COLUMNS = ["sample_id", "text", "label", "source", "template", "url"]

# Bağlantılar bilerek uydurmadır (.example kimseye ait olamaz) ve hxxp ile etkisizdir.
SLOTS = {
    "link": ["hxxps://bit.ly/xxxx", "hxxps://tinyurl.com/xxxx", "hxxps://t.ly/xxxx", "hxxps://islem-onay.example/giris",
             "hxxps://bilgi-guncelle.example", "hxxp://online-islem.example/tr", "hxxps://basvuru-sonuc.example/s"],
    "kargo": ["PTT Kargo", "Yurtiçi Kargo", "Aras Kargo", "MNG Kargo", "Sürat Kargo", "Kargo"],
    "banka": ["Ziraat Bankası", "Garanti BBVA", "İş Bankası", "Akbank", "Yapı Kredi", "Halkbank", "VakıfBank"],
    "market": ["A101", "BİM", "ŞOK", "Migros", "Trendyol", "Hepsiburada"],
    "platform": ["Netflix", "Spotify", "YouTube Premium", "Disney+"],
    "borsa": ["Binance", "BtcTurk", "Paribu"],
    "kucuk": ["29,90", "34,50", "49,90", "84,50", "112,00", "14,90"],
    "orta": ["486", "640", "875", "1.506", "1.850", "2.450", "3.120"],
    "buyuk": ["4.500", "5.000", "7.500", "12.400", "14.500", "25.000", "50.000"],
    "gunluk": ["800", "1.200", "1.500", "2.000", "3.500"],
    "acele": ["24 saat içinde", "bugün saat 23:59'a kadar", "12 saat içinde", "gün sonuna kadar", "2 saat içinde"],
    "tel": ["0850XXXXXXX", "0212XXXXXXX", "05XXXXXXXXX"],
    "yakin": ["Anne", "Baba", "Abi", "Abla", "Kanka", "Hocam"],
    "dosya": ["2024/XXXX", "2025/XXXXX", "2026/XXXXX"],
}

# (tür, metin). Şablon kodu tür + sıra numarasıdır: sona eklenir, araya eklenmez.
TEMPLATES = [
    ("kargo", "{kargo}: Gönderiniz adres eksikliği nedeniyle teslim edilemedi. {acele} adresinizi güncelleyin: {link}"),
    ("kargo", "Yurt dışı gönderiniz gümrükte bekliyor. {kucuk} TL gümrük ücreti ödenmezse paketiniz iade edilecektir: {link}"),
    ("kargo", "{kargo} şubemizde bekleyen paketiniz var. Teslimat ücreti {kucuk} TL'yi ödeyip yeni teslim günü seçin {link}"),
    ("kargo", "Kuryemiz sizi adreste bulamadı. Yeniden dağıtım için {link} adresinden kart ile {kucuk} TL ödeyiniz."),
    ("banka", "{banka}: Hesabınızdan {buyuk} TL tutarında şüpheli işlem yapıldı. İşlem size ait değilse iptal edin: {link}"),
    ("banka", "Sayın müşterimiz, güvenlik nedeniyle mobil bankacılık erişiminiz kısıtlandı. Hesabınızı doğrulamak için {link}"),
    ("banka", "Son 5 yıla ait {orta} TL kart aidatı iadeniz onaylandı. {acele} kartınıza aktarmak için {link}"),
    ("banka", "{banka} kartınızda biriken {orta} TL değerindeki puan {acele} silinecek. Nakde çevirmek için tıklayın {link}"),
    ("banka", "{banka} güvenlik birimi: Kartınız kopyalandı. Kartınızı korumak için gelen 6 haneli şifreyi {tel} numaramıza iletin."),
    ("kamu", "e-Devlet hesabınıza farklı bir cihazdan giriş yapıldı. Siz değilseniz şifrenizi hemen yenileyin: {link}"),
    ("kamu", "GİB: Adınıza {orta} TL vergi iadesi bulunmaktadır. IBAN bilgilerinizi girmek için {link}"),
    ("kamu", "Plakanıza {orta} TL trafik cezası kesildi. %25 indirimli ödeme için son gün. Ödeme: {link}"),
    ("kamu", "SGK: Adınıza {buyuk} TL birikmiş prim iadesi tespit edildi. {acele} başvurmazsanız hakkınız yanar {link}"),
    ("gecis", "HGS: Aracınıza ait {kucuk} TL ödenmemiş geçiş ihlali var. İcra takibi başlamadan ödeyin: {link}"),
    ("gecis", "Köprü geçiş borcunuz {acele} ödenmezse 4 katı ceza uygulanacaktır. Borç sorgulama ve ödeme: {link}"),
    ("gecis", "HGS bakiyeniz yetersiz, etiketiniz kapatılacaktır. Bakiye yüklemek için {link}"),
    ("icra", "Sn. [AD], {dosya} nolu icra dosyanız için bugün son gün. Haciz işlemi başlamadan arayın: {tel} Hukuk Bürosu"),
    ("icra", "Hakkınızda suç duyurusunda bulunulmuştur. Uzlaşma sağlamak için {acele} {tel} numaralı avukatlık bürosunu arayınız."),
    ("icra", "{dosya} esas nolu dosyanızdan maaş haczi uygulanacaktır. Dosyayı kapatmak için {orta} TL ödeyiniz: {link}"),
    ("cekilis", "Tebrikler! {market} çekilişinden {buyuk} TL alışveriş çeki kazandınız. Kodunuzu almak için {link}"),
    ("cekilis", "Numaranız çekilişte telefon kazandı. Hediyenizin gönderilmesi için {kucuk} TL kargo ücretini ödeyin: {link}"),
    ("iban", "{yakin} telefonum bozuldu, bu yeni numaram. Acil {buyuk} TL lazım, şu IBAN'a atar mısın TRXXXXXXXXXXXXXXXXXXXXXXXX"),
    ("iban", "{yakin} müsait misin? Bankam hata veriyor, şu IBAN'a {orta} TL atabilir misin, akşam geri gönderirim"),
    ("iban", "Merhaba, hesabınıza yanlışlıkla {buyuk} TL gönderdim. Dekont ektedir, lütfen şu IBAN'a iade edin: TRXXXXXXXXXXXXXXXXXXXXXXXX"),
    ("hesap", "Selam, yanlışlıkla senin numarana 6 haneli bir kod gönderdim. Çok acil, kodu bana yazar mısın?"),
    ("hesap", "Instagram: Hesabınızda telif hakkı ihlali tespit edildi. {acele} itiraz etmezseniz hesabınız silinecektir: {link}"),
    ("is", "Evden çalışarak günde {gunluk} TL kazanmak ister misiniz? Video beğenmeniz yeterli. WhatsApp: {tel}"),
    ("is", "Merhaba, ben {market} insan kaynaklarından yazıyorum. Günde 1 saat, {gunluk} TL ödeme aynı gün. Başvuru için {link}"),
    ("yatirim", "{buyuk} TL yatırımla ayda iki katı garantili kazanç! Uzman ekibimizin VIP grubuna katılın: {link}"),
    ("yatirim", "{borsa} hesabınız kısıtlandı. Varlıklarınızı kaybetmemek için {acele} kimliğinizi doğrulayın: {link}"),
    ("yardim", "Aile destek programı kapsamında {buyuk} TL yardım ödemeniz onaylandı. Başvurunuzu tamamlamak için {link}"),
    ("yardim", "Öğrencilere {buyuk} TL karşılıksız burs! Başvuru ücreti {kucuk} TL, kontenjan dolmadan başvurun: {link}"),
    ("fatura", "{platform} üyeliğiniz ödeme hatası nedeniyle askıya alındı. Kart bilgilerinizi güncelleyin: {link}"),
    ("fatura", "Ödenmemiş {orta} TL faturanız nedeniyle elektriğiniz {acele} kesilecektir. Hemen ödeyin: {link}"),
]
KINDS = {"kargo", "banka", "kamu", "gecis", "icra", "cekilis", "iban", "is", "yatirim", "yardim", "hesap", "fatura"}

ASCII = str.maketrans("çğıöşüÇĞİÖŞÜâîû", "cgiosuCGIOSUaiu")
PROTECTED = re.compile(r"(hxxps?://\S+|\[AD\]|TRX+|\d\S*X+)")  # bağlantı ve maskeler çeşitlemeden etkilenmez


def template_codes() -> list[tuple[str, str, str]]:
    """(kod, tür, metin) listesi; kod 'kargo-01' biçimindedir."""
    seen: Counter = Counter()
    result = []
    for kind, text in TEMPLATES:
        seen[kind] += 1
        result.append((f"{kind}-{seen[kind]:02d}", kind, text))
    return result


def on_words(text: str, change) -> str:
    """Değişikliği bağlantı ve maskeler dışındaki parçalara uygular."""
    return "".join(part if PROTECTED.fullmatch(part) else change(part) for part in PROTECTED.split(text))


def to_ascii(text: str) -> str:
    return on_words(text, lambda part: part.translate(ASCII))


def to_upper(text: str) -> str:
    return on_words(text, lambda part: part.replace("i", "İ").replace("ı", "I").upper())


def typo(text: str, rng: random.Random) -> str:
    """Bir kelimede harf düşürür ya da komşu iki harfin yerini değiştirir."""
    words = [m for m in re.finditer(r"[^\W\d_]{6,}", text) if not any(p.start() <= m.start() < p.end() for p in PROTECTED.finditer(text))]
    if not words:
        return text
    word = rng.choice(words)
    i = word.start() + rng.randrange(1, len(word.group()) - 2)
    if rng.random() < 0.5 or text[i] == text[i + 1]:
        return text[:i] + text[i + 1:]
    return text[:i] + text[i + 1] + text[i] + text[i + 2:]


def vary(text: str, rng: random.Random) -> str:
    style = rng.choices(["plain", "ascii", "ascii_typo", "ascii_upper"], weights=[35, 40, 15, 10])[0]
    if style == "plain":
        return text
    text = to_ascii(text)
    if style == "ascii_typo":
        return typo(text, rng)
    return to_ascii(to_upper(text)) if style == "ascii_upper" else text


def fill(text: str, rng: random.Random) -> str:
    """Boşlukları doldurur; cümle başına gelen değeri büyük harfle başlatır."""
    filled = re.sub(r"\{(\w+)\}", lambda m: rng.choice(SLOTS[m[1]]), text)
    return re.sub(r"(?<=[a-zçğıöşü]\. )[a-zçğıöşü]", lambda m: m[0].replace("i", "İ").upper(), filled)


def generate(per_template: int = PER_TEMPLATE, seed: int = SEED) -> list[dict]:
    rng = random.Random(seed)
    rows = []
    for code, _, text in template_codes():
        texts: list[str] = []
        for _ in range(per_template * 20):  # boşluğu az şablonda farklı metin bulunana kadar dene
            candidate = vary(fill(text, rng), rng)
            if candidate not in texts:
                texts.append(candidate)
            if len(texts) == per_template:
                break
        rows += [{"text": t, "label": "fraud", "source": "synthetic", "template": code, "url": ""} for t in texts]
    for i, row in enumerate(rows, 1):
        row["sample_id"] = f"syn-{i:06d}"
    return rows


def write(path: Path, columns: list[str], rows: list[dict], *, force: bool = False) -> None:
    if path.exists() and not force:
        raise FileExistsError(f"{path}: zaten var; içinde eleme kararları olabilir. Üzerine yazmak için --force")
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, columns, quoting=csv.QUOTE_ALL, lineterminator="\r\n", extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)


def read(path: Path) -> list[dict]:
    with path.open(encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


def collect(candidates: list[dict], review: list[dict]) -> list[dict]:
    """Elemeden geçenleri adayların kendi metniyle döner; eleme dosyasındaki metin değişmişse durur."""
    by_id = {r["sample_id"]: r for r in candidates}
    if {r["sample_id"] for r in review} != set(by_id):
        raise ValueError("eleme dosyasındaki sample_id'ler adaylarla aynı değil")
    kept = []
    for row in review:
        if row["text"].replace("\r\n", "\n") != by_id[row["sample_id"]]["text"]:
            raise ValueError(f"{row['sample_id']}: metin adaydakinden farklı")
        if row["label"] not in ("", "fraud"):
            raise ValueError(f"{row['sample_id']}: label yalnızca fraud ya da boş olabilir, '{row['label']}' değil")
        if row["label"] == "fraud":
            kept.append(by_id[row["sample_id"]])
    return kept


def main(argv: list[str] | None = None, data: Path = DATA_DIR) -> int:
    parser = argparse.ArgumentParser(description="Sentetik fraud örnekleri (K1-05)")
    parser.add_argument("command", choices=["generate", "collect"])
    parser.add_argument("--force", action="store_true", help="var olan çıktıların üzerine yaz")
    args = parser.parse_args(argv)
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    candidates = data / "collected" / "synthetic_candidates.csv"
    review = data / "labeling" / "sentetik_eleme.csv"
    try:
        if args.command == "generate":
            rows = generate()
            # Önce eleme dosyası: içinde karar varsa adaylar da değişmeden durur.
            write(review, ["sample_id", "text", "label"], [{**r, "label": ""} for r in rows], force=args.force)
            write(candidates, COLUMNS, rows, force=True)
            print(f"{len(rows)} aday ({len(TEMPLATES)} şablon) → {review}")
        else:
            kept = collect(read(candidates), read(review))
            write(data / "collected" / "synthetic.csv", COLUMNS, kept, force=True)
            print(f"{len(kept)} sentetik örnek elemeden geçti")
            print(", ".join(f"{k}: {n}" for k, n in sorted(Counter(r["template"].split("-")[0] for r in kept).items())))
    except (FileExistsError, FileNotFoundError, ValueError) as error:
        print(f"HATA: {error}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
