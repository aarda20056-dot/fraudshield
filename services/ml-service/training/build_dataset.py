"""Bütün kaynakları birleştirip dataset_v1.csv'yi dondurur (K1-05).

Girdiler (services/ml-service/data/, git'e girmez):

  raw/TurkishSMSCollection.csv       Normal satırları (Group == 2) → normal, source turkish_sms
  labeled/spam_relabeled.csv         K1-04 etiketleri, source turkish_sms
  collected/fraud_real.csv           elle etiketlenmiş gerçek fraud, source collected
  collected/other_real.csv           elle etiketlenmiş normal ve advertisement (zor negatifler dahil)
  collected/synthetic.csv            elemeden geçen sentetik örnekler (training/synth.py)
  labeled/label_overrides.csv        sonradan düzeltilen etiketler (sample_id, label, reason, decided_by);
                                     label boşsa satır çıkarılır

Adımlar:

1. Her satıra aynı biçim uygulanır (uniform_text): bağlantılar hxxp, telefon / IBAN / TC maskeli.
   Kaynağa göre farklı biçim kalırsa model mesajı değil bizim maskeleme biçimimizi öğrenir.
2. Normalize metnin SHA-256 özeti aynı olanlardan ilki tutulur (gerçek, sentetikten önce gelir).
3. Yakın kopyalar ve aynı şablondan türeyenler tek grup olur; grup bölünmez.
4. Gruplar sınıf ve kaynağa göre katmanlı olarak train / val / test'e dağıtılır (%70 / %15 / %15).
   İçinde sentetik olan grup train'e gider: testte sentetik örnek de, onun yakın kopyası da olmaz.
5. Etiket düzeltmeleri bölmeden sonra uygulanır: düzeltilen satır bölmesinde kalır, diğer
   satırların bölmesi değişmez. Böylece düzeltme öncesi ve sonrası model aynı testte karşılaştırılır.
6. Sentetik sayısı train'deki gerçek fraud sayısını geçerse fazlası atılır.

Kullanım (services/ml-service içinden):
  python -m training.build_dataset            # dosya varsa üzerine yazmaz
  python -m training.build_dataset --force
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import random
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

import pandas as pd
from sklearn.feature_extraction.text import CountVectorizer

from app.classifier.normalize import normalize
from training.split_for_labeling import DATA_DIR, EXPECTED_SHA256, inside_data_dir, sample_id

COLUMNS = ["sample_id", "text", "label", "source", "split", "template", "url"]
LABELS = ("normal", "advertisement", "fraud")
SOURCES = ("turkish_sms", "collected", "synthetic")
SPLITS = {"train": 0.70, "val": 0.15, "test": 0.15}
SEED = 42
NEAR_COPY = 0.7  # harf üçlülerinin Jaccard benzerliği
MIN_REAL_FRAUD = 150
NORMAL_GROUP = 2

TLD = r"(?:com|net|org|ly|me|co|app|xyz|info|link|site|vip|bet|live|tr|cc|io|gl|click|shop|online|to|biz|mobi)"
PHONE = re.compile(r"(?<!\d)((?:\+?90 ?)?0?\(?[2358]\d{2}\)?)[ .-]?\d{3}[ .-]?\d{2}[ .-]?\d{2}(?!\d)")
IBAN = re.compile(r"\bTR ?\d{2}(?: ?\d){22}(?!\d)", re.IGNORECASE)
TC_NO = re.compile(r"(?<!\d)[1-9]\d{10}(?!\d)")
BARE_DOMAIN = re.compile(rf"(?<![\w/@.:\-\]])((?:[\w-]+\.)+)({TLD})\b", re.IGNORECASE)
LINK = re.compile(rf"hxxps?://\S+|(?:[\w-]+\[\.\])+{TLD}\b\S*|\[LINK\]", re.IGNORECASE)


def uniform_text(text: str) -> str:
    """Maskeleme ve bağlantı etkisizleştirmeyi bütün kaynaklara aynı biçimde uygular (docs/dataset.md §3)."""
    text = text.replace("[...]", " ")  # kaynak veri setinin gizlediği yer; yalnızca fraud'da var
    text = IBAN.sub("TR" + "X" * 24, text)
    text = PHONE.sub(lambda m: m[1] + "X" * 7, text)
    text = TC_NO.sub("X" * 11, text)
    text = re.sub(r"http(s?)://", r"hxxp\1://", text, flags=re.IGNORECASE)
    text = BARE_DOMAIN.sub(lambda m: m[1].replace(".", "[.]") + m[2], text)
    return re.sub(r"[ \t]+", " ", text).strip()


def text_hash(text: str) -> str:
    """Yinelenen ayıklama anahtarı: normalize edilmiş, boşlukları teke inmiş metnin SHA-256 özeti."""
    return hashlib.sha256(" ".join(normalize(text).split()).encode("utf-8")).hexdigest()


def copy_key(text: str) -> str:
    """Yakın kopya karşılaştırması: bağlantı, rakam ve noktalama dışında kalan harfler."""
    return " ".join(re.sub(r"[^a-z]+", " ", normalize(LINK.sub(" ", text))).split())


def read_csv(path: Path) -> list[dict]:
    with path.open(encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


def load_sources(data: Path, *, check_hash: bool = True) -> list[dict]:
    raw = data / "raw" / "TurkishSMSCollection.csv"
    if check_hash and hashlib.sha256(raw.read_bytes()).hexdigest() != EXPECTED_SHA256:
        raise ValueError(f"{raw}: data/README.md'deki dosya değil")
    frame = pd.read_csv(raw, sep=";", encoding="utf-8").reset_index(drop=True)
    rows = [
        {"sample_id": sample_id(i), "text": text, "label": "normal", "source": "turkish_sms"}
        for i, text in frame.loc[frame["Group"] == NORMAL_GROUP, "Message"].items()
    ]
    rows += [{**r, "source": "turkish_sms"} for r in read_csv(data / "labeled" / "spam_relabeled.csv")]
    rows += read_csv(data / "collected" / "fraud_real.csv")
    for name in ("other_real.csv", "synthetic.csv"):
        path = data / "collected" / name
        if path.exists():
            rows += read_csv(path)
    return [
        {
            "sample_id": r["sample_id"],
            "text": uniform_text(r["text"]),
            "label": r["label"],
            "source": r["source"],
            "split": "",
            "template": r.get("template") or "",
            "url": r.get("url") or "",
        }
        for r in rows
    ]


def apply_overrides(rows: list[dict], data: Path) -> tuple[list[dict], dict]:
    """labeled/label_overrides.csv'deki kararları uygular. Bilinmeyen sample_id ya da geçersiz etiket hatadır."""
    path = data / "labeled" / "label_overrides.csv"
    if not path.exists():
        return rows, {"changed": 0, "removed": 0}
    decisions = {}
    for r in read_csv(path):
        if r["sample_id"] in decisions:
            raise ValueError(f"{path.name}: {r['sample_id']} iki kez var")
        if r["label"] and r["label"] not in LABELS:
            raise ValueError(f"{path.name}: {r['sample_id']} için label '{r['label']}' geçersiz")
        decisions[r["sample_id"]] = r["label"]
    unknown = sorted(set(decisions) - {r["sample_id"] for r in rows})
    if unknown:
        raise ValueError(f"{path.name}: veri setinde olmayan sample_id: {unknown[:5]}")
    kept = [{**r, "label": decisions.get(r["sample_id"], r["label"])} for r in rows if decisions.get(r["sample_id"], r["label"])]
    return kept, {"changed": sum(1 for v in decisions.values() if v), "removed": len(rows) - len(kept)}


def validate(rows: list[dict]) -> None:
    ids = Counter(r["sample_id"] for r in rows)
    problems = [f"{i}: sample_id {n} kez var" for i, n in ids.items() if n > 1]
    for r in rows:
        if r["label"] not in LABELS:
            problems.append(f"{r['sample_id']}: label '{r['label']}' geçersiz")
        if r["source"] not in SOURCES:
            problems.append(f"{r['sample_id']}: source '{r['source']}' geçersiz")
        if not r["text"]:
            problems.append(f"{r['sample_id']}: text boş")
        if r["source"] == "synthetic" and not r["template"]:
            problems.append(f"{r['sample_id']}: sentetik örnekte template boş")
    if problems:
        raise ValueError(f"{len(problems)} sorun: " + "; ".join(problems[:10]))


def deduplicate(rows: list[dict]) -> tuple[list[dict], list[tuple[dict, dict]]]:
    """Aynı özetten ilk satırı tutar. Atılanları tutulan karşılığıyla döner."""
    kept: dict[str, dict] = {}
    dropped = []
    for row in sorted(rows, key=lambda r: r["source"] == "synthetic"):  # sıralama kararlı: gerçekler önce
        first = kept.setdefault(text_hash(row["text"]), row)
        if first is not row:
            dropped.append((row, first))
    return list(kept.values()), dropped


def group_rows(rows: list[dict], threshold: float = NEAR_COPY) -> list[list[dict]]:
    """Yakın kopyaları ve aynı şablondan gelenleri birleştirir (bağlantı zincirleme işler)."""
    parent = list(range(len(rows)))

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    by_template: dict[str, int] = {}
    for i, row in enumerate(rows):
        if row["template"]:
            parent[find(i)] = find(by_template.setdefault(row["template"], i))

    keys = [copy_key(r["text"]) for r in rows]
    used = [i for i, key in enumerate(keys) if key]
    if used:
        vectorizer = CountVectorizer(analyzer="char", ngram_range=(3, 3), binary=True, lowercase=False)
        matrix = vectorizer.fit_transform(f" {keys[i]} " for i in used)
        sizes = matrix.sum(axis=1).A1
        common = (matrix @ matrix.T).tocoo()
        for a, b, n in zip(common.row, common.col, common.data):
            if a < b and n / (sizes[a] + sizes[b] - n) >= threshold:
                parent[find(used[a])] = find(used[b])

    groups: dict[int, list[dict]] = defaultdict(list)
    for i, row in enumerate(rows):
        groups[find(i)].append(row)
    return list(groups.values())


def assign_splits(groups: list[list[dict]], seed: int = SEED) -> None:
    """Her grubu, sınıf x kaynak hedefinde en çok yeri kalan bölmeye koyar (büyük gruplar önce)."""
    def stratum(row: dict) -> tuple[str, str]:
        return row["label"], row["source"]

    real = [g for g in groups if all(r["source"] != "synthetic" for r in g)]
    for group in groups:
        if any(r["source"] == "synthetic" for r in group):
            for row in group:
                row["split"] = "train"

    totals = Counter(stratum(r) for g in groups for r in g if r["source"] != "synthetic")
    left = {(s, key): share * n for s, share in SPLITS.items() for key, n in totals.items()}
    for group in groups:
        for row in group:
            if row["split"] == "train" and row["source"] != "synthetic":
                left["train", stratum(row)] -= 1

    random.Random(seed).shuffle(real)
    for group in sorted(real, key=len, reverse=True):
        counts = Counter(stratum(r) for r in group)
        # Oran olarak en boş bölme: küçük katmanlar (fraud) büyük katmanların gölgesinde kalmaz.
        best = max(SPLITS, key=lambda s: sum(n * left[s, k] / (SPLITS[s] * totals[k]) for k, n in counts.items()))
        for row in group:
            row["split"] = best
            left[best, stratum(row)] -= 1


def cap_synthetic(rows: list[dict], seed: int = SEED) -> list[dict]:
    """Sentetik, train'deki fraud'un en fazla yarısı olabilir: gerçek fraud sayısını geçemez."""
    limit = sum(r["split"] == "train" and r["label"] == "fraud" and r["source"] != "synthetic" for r in rows)
    synthetic = [r["sample_id"] for r in rows if r["source"] == "synthetic"]
    extra = len(synthetic) - limit
    if extra <= 0:
        return rows
    drop = set(random.Random(seed).sample(sorted(synthetic), extra))
    return [r for r in rows if r["sample_id"] not in drop]


def check_result(rows: list[dict], *, min_real_fraud: int = MIN_REAL_FRAUD) -> None:
    """Teslim ölçütleri; biri tutmazsa dosya yazılmaz."""
    real_fraud = sum(r["label"] == "fraud" and r["source"] != "synthetic" for r in rows)
    if real_fraud < min_real_fraud:
        raise ValueError(f"gerçek fraud {real_fraud}, en az {min_real_fraud} olmalı")
    outside = sum(r["source"] == "synthetic" and r["split"] != "train" for r in rows)
    if outside:
        raise ValueError(f"{outside} sentetik örnek train dışında")


def build(data: Path, *, check_hash: bool = True, min_real_fraud: int = MIN_REAL_FRAUD) -> tuple[list[dict], dict]:
    rows = load_sources(data, check_hash=check_hash)
    validate(rows)
    loaded = len(rows)
    rows, dropped = deduplicate(rows)
    groups = group_rows(rows)
    assign_splits(groups)
    rows, overrides = apply_overrides(rows, data)
    before_cap = len(rows)
    rows = sorted(cap_synthetic(rows), key=lambda r: r["sample_id"])
    check_result(rows, min_real_fraud=min_real_fraud)
    return rows, {
        "loaded": loaded,
        "duplicates": len(dropped),
        "label_conflicts": [(a["sample_id"], a["label"], b["sample_id"], b["label"]) for a, b in dropped if a["label"] != b["label"]],
        "groups": len(groups),
        "largest_group": max(map(len, groups)),
        "synthetic_dropped": before_cap - len(rows),
        "overrides": overrides,
    }


def write_dataset(rows: list[dict], out: Path) -> str:
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("w", encoding="utf-8", newline="") as file:
        writer = csv.DictWriter(file, COLUMNS, quoting=csv.QUOTE_ALL, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    return hashlib.sha256(out.read_bytes()).hexdigest()


def tables(rows: list[dict]) -> str:
    """docs/dataset.md'ye yapıştırılacak sınıf x kaynak ve bölme tabloları."""
    by_source = Counter((r["label"], r["source"]) for r in rows)
    by_split = Counter((r["split"], r["label"]) for r in rows)
    synthetic = Counter(r["split"] for r in rows if r["source"] == "synthetic")
    lines = ["| Sınıf | " + " | ".join(f"`{s}`" for s in SOURCES) + " | Toplam |", "|---" * 5 + "|"]
    for label in LABELS:
        counts = [by_source[label, s] for s in SOURCES]
        lines.append(f"| `{label}` | " + " | ".join(map(str, counts)) + f" | {sum(counts)} |")
    lines += ["", "| Bölme | " + " | ".join(f"`{x}`" for x in LABELS) + " | Toplam | Sentetik |", "|---" * 6 + "|"]
    for split in SPLITS:
        counts = [by_split[split, label] for label in LABELS]
        lines.append(f"| `{split}` | " + " | ".join(map(str, counts)) + f" | {sum(counts)} | {synthetic[split]} |")
    return "\n".join(lines)


def main(argv: list[str] | None = None, data: Path = DATA_DIR) -> int:
    parser = argparse.ArgumentParser(description="dataset_v1.csv'yi oluştur (K1-05)")
    parser.add_argument("--out", type=Path, default=data / "processed" / "dataset_v1.csv")
    parser.add_argument("--force", action="store_true", help="var olan dosyanın üzerine yaz")
    args = parser.parse_args(argv)
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    try:
        out = inside_data_dir(args.out, data)
        if out.exists() and not args.force:
            raise FileExistsError(f"{out}: dondurulmuş dosya zaten var. Yeniden üretmek için --force")
        rows, info = build(data)
        digest = write_dataset(rows, out)
    except (FileExistsError, FileNotFoundError, ValueError) as error:
        print(f"HATA: {error}", file=sys.stderr)
        return 2
    print(f"{info['loaded']} satır okundu, {info['duplicates']} yinelenen atıldı, "
          f"{info['synthetic_dropped']} fazla sentetik atıldı → {len(rows)} satır")
    print(f"{info['groups']} grup, en büyüğü {info['largest_group']} mesaj")
    print(f"Etiket düzeltmesi: {info['overrides']['changed']} değişti, {info['overrides']['removed']} çıkarıldı")
    for conflict in info["label_conflicts"]:
        print("UYARI: aynı metin farklı etiketli: {} ({}) / {} ({})".format(*conflict))
    print(tables(rows))
    print(f"SHA-256 {digest}  {out.name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
