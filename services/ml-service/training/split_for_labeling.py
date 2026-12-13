"""Spam havuzunu etiketleme için bölüştürür (K1-04).

TurkishSMSCollection'daki Spam satırlarından (Group == 1):

1. Her satıra kalıcı bir kimlik verir: sample_id = "tsc-" + veri setindeki satır numarası,
   6 haneli. Satır numarası pandas'ın 0'dan başlayan index'idir (başlık hariç); kılavuzdaki
   örneklerin numaralarıyla aynıdır, yani dosyadaki ilk mesaj tsc-000000'dır.
   Aynı kimlik K1-09'da training_samples.sampleId olur.
2. Birebir aynı metinleri bir kez etiketletir: ilk geçen satır havuza girer, sonrakiler
   duplicates.csv'ye (sample_id, same_as) yazılır ve birleştirmede ilk satırın etiketini alır.
3. Havuzu sabit tohumla (random_state=42) karıştırır; ilk 100 satır kalibrasyon kümesi
   olur, kalan ikiye bölünür.

Çıktılar (services/ml-service/data/labeling/, git'e girmez):

  calibration_k1.csv, calibration_k3.csv   aynı 100 mesaj, label boş (her etiketleyiciye ayrı dosya)
  part_k1.csv, part_k3.csv                 kalan havuzun iki yarısı, label boş
  duplicates.csv                           havuza alınmayan yinelenen satırlar
  split_manifest.json                      tohum, sayılar, kaynak dosyanın SHA-256 özeti

Biçim docs/labeling-guide.md §5: UTF-8 (Excel'in Türkçe karakterleri doğru göstermesi için
BOM ile), virgülle ayrılmış, bütün hücreler tırnak içinde, sütunlar sample_id, text, label.

--source ve --out services/ml-service/data/ altında olmalıdır; başka yer reddedilir.

Var olan dosyaların üzerine yazmaz: içlerinde etiket olabilir. Yeniden üretmek için --force.

Kullanım (depo kökünden):
  python services/ml-service/training/split_for_labeling.py
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import sys
from pathlib import Path

import pandas as pd

SERVICE_DIR = Path(__file__).resolve().parents[1]
DEFAULT_SOURCE = SERVICE_DIR / "data" / "raw" / "TurkishSMSCollection.csv"
DEFAULT_OUT = SERVICE_DIR / "data" / "labeling"
EXPECTED_SHA256 = "fe4e9b1e7f4d2a6281a89f864b730e1fc7cd894ed29a816ecbf037b048c7025d"

SEED = 42
CALIBRATION_SIZE = 100
LABELERS = ("k1", "k3")
COLUMNS = ["sample_id", "text", "label"]
SPAM_GROUP = 1


def sample_id(row_number: int) -> str:
    """Veri setindeki satır numarasından (pandas index, 0'dan) kalıcı kimlik."""
    return f"tsc-{row_number:06d}"


def load_spam(source: Path) -> pd.DataFrame:
    """Spam satırlarını sample_id ve text sütunlarıyla, dosyadaki sırayla döner."""
    df = pd.read_csv(source, sep=";", encoding="utf-8")
    missing = {"Message", "Group"} - set(df.columns)
    if missing:
        raise ValueError(f"{source}: beklenen sütunlar yok: {sorted(missing)}")
    df = df.reset_index(drop=True)
    df["sample_id"] = [sample_id(i) for i in range(len(df))]
    spam = df[df["Group"] == SPAM_GROUP]
    return spam[["sample_id", "Message"]].rename(columns={"Message": "text"}).reset_index(drop=True)


def split(spam: pd.DataFrame, *, seed: int = SEED, calibration_size: int = CALIBRATION_SIZE) -> dict:
    """Yinelenenleri ayırır, havuzu karıştırıp kalibrasyon ve iki parçaya böler."""
    duplicated = spam["text"].duplicated(keep="first")
    first_id = spam.drop_duplicates("text").set_index("text")["sample_id"]
    duplicates = spam[duplicated].assign(same_as=lambda d: d["text"].map(first_id))[["sample_id", "same_as"]]
    pool = spam[~duplicated]
    if len(pool) <= calibration_size:
        raise ValueError(f"havuzda {len(pool)} mesaj var, kalibrasyon için {calibration_size} isteniyor")

    shuffled = pool.sample(frac=1, random_state=seed).reset_index(drop=True)
    calibration = shuffled.iloc[:calibration_size]
    rest = shuffled.iloc[calibration_size:]
    half = (len(rest) + 1) // 2
    return {
        "calibration": calibration,
        "parts": {"k1": rest.iloc[:half], "k3": rest.iloc[half:]},
        "duplicates": duplicates.reset_index(drop=True),
    }


def write_labeling_csv(rows: pd.DataFrame, path: Path) -> None:
    with path.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.writer(file, quoting=csv.QUOTE_ALL, lineterminator="\r\n")
        writer.writerow(COLUMNS)
        writer.writerows([sid, text, ""] for sid, text in zip(rows["sample_id"], rows["text"]))


DATA_DIR = SERVICE_DIR / "data"   # yalnızca bu klasör .gitignore'da


def inside_data_dir(path: Path, base: Path = DATA_DIR) -> Path:
    """Komut satırından gelen yolu base (data/) altıyla sınırlar; dışarıdaki bir dosya okunmaz, yazılmaz."""
    root = os.path.realpath(base)
    full = os.path.realpath(path)
    if not full.startswith(root + os.sep):
        raise ValueError(f"{path}: {root} altında olmalı (etiketleme dosyaları yalnızca data/ klasöründe tutulur)")
    return Path(full)


def output_paths(out: Path) -> dict[str, Path]:
    paths = {f"calibration_{who}": out / f"calibration_{who}.csv" for who in LABELERS}
    paths.update({f"part_{who}": out / f"part_{who}.csv" for who in LABELERS})
    paths["duplicates"] = out / "duplicates.csv"
    paths["manifest"] = out / "split_manifest.json"
    return paths


def run(source: Path, out: Path, *, force: bool = False, check_hash: bool = True) -> dict:
    digest = hashlib.sha256(source.read_bytes()).hexdigest()
    if check_hash and digest != EXPECTED_SHA256:
        raise ValueError(
            f"{source}: SHA-256 {digest[:12]}…, beklenen {EXPECTED_SHA256[:12]}… "
            "(data/README.md'deki dosya değil; farklı bir sürümle bölüştürme kimlikleri değiştirir)"
        )
    paths = output_paths(out)
    existing = [p.name for p in paths.values() if p.exists()]
    if existing and not force:
        raise FileExistsError(
            f"{out}: {', '.join(existing)} zaten var; içlerinde etiket olabilir. Yeniden üretmek için --force"
        )

    spam = load_spam(source)
    result = split(spam)
    out.mkdir(parents=True, exist_ok=True)
    for who in LABELERS:
        write_labeling_csv(result["calibration"], paths[f"calibration_{who}"])
        write_labeling_csv(result["parts"][who], paths[f"part_{who}"])
    result["duplicates"].to_csv(paths["duplicates"], index=False, encoding="utf-8", lineterminator="\n")

    manifest = {
        "card": "K1-04",
        "source": source.name,
        "source_sha256": digest,
        "seed": SEED,
        "sample_id": "tsc- + veri setindeki satır numarası (pandas index, 0'dan), 6 hane",
        "spam_rows": len(spam),
        "duplicates_excluded": len(result["duplicates"]),
        "pool": len(spam) - len(result["duplicates"]),
        "calibration": len(result["calibration"]),
        "parts": {who: len(part) for who, part in result["parts"].items()},
    }
    paths["manifest"].write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return manifest


def main(argv: list[str] | None = None, base: Path = DATA_DIR) -> int:
    parser = argparse.ArgumentParser(description="Spam havuzunu etiketleme için bölüştür (K1-04)")
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--force", action="store_true", help="var olan etiketleme dosyalarının üzerine yaz")
    args = parser.parse_args(argv)
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    try:
        source, out = inside_data_dir(args.source, base), inside_data_dir(args.out, base)
        manifest = run(source, out, force=args.force)
    except (FileExistsError, FileNotFoundError, ValueError) as error:
        print(f"HATA: {error}", file=sys.stderr)
        return 2
    print(
        f"Spam {manifest['spam_rows']} satır, {manifest['duplicates_excluded']} yinelenen ayrıldı, "
        f"havuz {manifest['pool']}: kalibrasyon {manifest['calibration']}, "
        f"part_k1 {manifest['parts']['k1']}, part_k3 {manifest['parts']['k3']} → {out}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
