"""İki etiketleyici arasındaki uyumu ölçer (K1-04 kalibrasyon turu).

calibration_k1.csv ile calibration_k3.csv aynı 100 mesajı taşır; bu betik
sample_id'ye göre eşleştirip şunları yazar:

- Cohen kappa (sklearn.metrics.cohen_kappa_score), hedef ≥ 0,70
- yüzde uyum ve 3x3 uyuşmazlık matrisi (satır: Kişi 1, sütun: Kişi 3)
- uyuşmayan mesajlar: --disagreements verilirse sample_id, text, label_k1, label_k3,
  final_label (boş) sütunlu bir CSV; 30 dakikalık karar oturumunda doldurulur

Boş label (emin olunamayan satır, docs/labeling-guide.md §5) kappa hesabına girmez,
sayısı ayrıca yazılır ve uyuşmazlık dosyasına eklenir. Kartın ölçütü 100 mesajın tamamının
kappasıdır: boş satır varken sonuç "kesin değil" sayılır ve hedef tutmuş görünse bile
çıkış kodu 1 olur. Boşlar karar oturumunda doldurulup betik yeniden çalıştırılır.

Kullanım (depo kökünden):
  python services/ml-service/training/agreement.py \
      services/ml-service/data/labeling/calibration_k1.csv \
      services/ml-service/data/labeling/calibration_k3.csv \
      --disagreements services/ml-service/data/labeling/disagreements.csv

Dosya yolları services/ml-service/data/ altında olmalıdır (git dışı klasör); başka yer reddedilir.

Çıkış kodu: 0 boş satır yok ve kappa ≥ hedef; 1 kappa hedefin altında, hesaplanamadı ya da
boş satır var (sonuç kesin değil); 2 dosya hatası.
"""

from __future__ import annotations

import argparse
import csv
import math
import os
import sys
from dataclasses import dataclass
from pathlib import Path

from sklearn.metrics import cohen_kappa_score, confusion_matrix

LABELS = ["normal", "advertisement", "fraud"]
COLUMNS = ["sample_id", "text", "label"]
TARGET = 0.70


class InputError(Exception):
    """Dosya okunamıyor ya da iki dosya aynı mesajları taşımıyor (çıkış kodu 2)."""


@dataclass
class Result:
    compared: list[str]          # iki tarafta da geçerli etiketi olan sample_id'ler
    empty: list[str]             # en az bir tarafta boş label
    kappa: float
    agreement: float
    matrix: list[list[int]]      # satır k1, sütun k3, LABELS sırasıyla
    disagreements: list[str]     # etiketleri farklı olan sample_id'ler


# Etiketleme dosyaları ham mesaj metni taşır ve yalnızca services/ml-service/data/ .gitignore'dadır.
DATA_DIR = Path(__file__).resolve().parents[1] / "data"


def inside_data_dir(path: Path, base: Path = DATA_DIR) -> Path:
    """Komut satırından gelen yolu base (data/) altıyla sınırlar; dışarıdaki bir dosya okunmaz, yazılmaz."""
    root = os.path.realpath(base)
    full = os.path.realpath(path)
    if not full.startswith(root + os.sep):
        raise InputError(f"{path}: {root} altında olmalı (etiketleme dosyaları yalnızca data/ klasöründe tutulur)")
    return Path(full)


def read_labels(path: Path) -> dict[str, tuple[str, str]]:
    """sample_id → (text, label). Biçim hatası InputError olur."""
    try:
        content = path.read_text(encoding="utf-8-sig")
    except FileNotFoundError as error:
        raise InputError(f"{path}: dosya bulunamadı") from error
    except UnicodeDecodeError as error:
        raise InputError(f"{path}: UTF-8 değil") from error
    reader = csv.reader(content.splitlines(keepends=True))
    header = [name.strip() for name in next(reader, [])]
    if header != COLUMNS:
        raise InputError(f"{path}: başlık {header}, beklenen {COLUMNS}")
    rows: dict[str, tuple[str, str]] = {}
    for fields in reader:
        if not fields:
            continue
        if len(fields) != len(COLUMNS):
            raise InputError(f"{path} satır {reader.line_num}: {len(fields)} sütun, 3 olmalı")
        sid, text, label = fields[0].strip(), fields[1], fields[2].strip()
        if sid in rows:
            raise InputError(f"{path}: {sid} iki kez geçiyor")
        if label and label not in LABELS:
            raise InputError(f"{path}: {sid} için label '{label}' geçersiz ({', '.join(LABELS)} ya da boş)")
        rows[sid] = (text, label)
    return rows


def measure(first: dict[str, tuple[str, str]], second: dict[str, tuple[str, str]]) -> Result:
    if set(first) != set(second):
        only_first = sorted(set(first) - set(second))[:5]
        only_second = sorted(set(second) - set(first))[:5]
        raise InputError(f"iki dosya aynı mesajları taşımıyor (yalnız ilkinde: {only_first}, yalnız ikincide: {only_second})")
    changed = [sid for sid in first if first[sid][0] != second[sid][0]]
    if changed:
        raise InputError(f"metni değişmiş satırlar var: {changed[:5]}")

    ids = sorted(first)
    compared = [sid for sid in ids if first[sid][1] and second[sid][1]]
    empty = [sid for sid in ids if not (first[sid][1] and second[sid][1])]
    a = [first[sid][1] for sid in compared]
    b = [second[sid][1] for sid in compared]
    if compared:
        kappa = float(cohen_kappa_score(a, b, labels=LABELS))
        agreement = sum(x == y for x, y in zip(a, b)) / len(compared)
        matrix = confusion_matrix(a, b, labels=LABELS).tolist()
    else:
        kappa, agreement, matrix = math.nan, math.nan, [[0] * len(LABELS) for _ in LABELS]
    disagreements = [sid for sid in compared if first[sid][1] != second[sid][1]]
    return Result(compared, empty, kappa, agreement, matrix, disagreements)


def write_disagreements(path: Path, result: Result, first: dict, second: dict) -> int:
    if path.exists():
        raise InputError(f"{path}: dosya zaten var; üzerine yazılmaz (oturum kararları içinde olabilir)")
    ids = result.disagreements + result.empty
    with path.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.writer(file, quoting=csv.QUOTE_ALL, lineterminator="\r\n")
        writer.writerow(["sample_id", "text", "label_k1", "label_k3", "final_label"])
        writer.writerows([sid, first[sid][0], first[sid][1], second[sid][1], ""] for sid in ids)
    return len(ids)


def passed(result: Result, target: float = TARGET) -> bool:
    """Hedef ancak boş satır yokken ve kappa hesaplanıp hedefe ulaştığında tutar."""
    return not result.empty and not math.isnan(result.kappa) and result.kappa >= target


def format_report(result: Result, target: float = TARGET) -> str:
    """Markdown olarak (reports/labeling-summary.md'ye doğrudan kopyalanabilir)."""
    total = len(result.compared) + len(result.empty)
    kappa = "hesaplanamadı" if math.isnan(result.kappa) else f"{result.kappa:.3f}"
    if result.empty:
        verdict = f"kesin değil: {len(result.empty)} boş satır karar oturumunda doldurulup yeniden ölçülmeli"
    elif passed(result, target):
        verdict = "hedef tuttu"
    else:
        verdict = "hedefin altında"
    lines = [
        f"- Karşılaştırılan: {len(result.compared)} / {total} mesaj (boş label: {len(result.empty)})",
        f"- Cohen kappa: **{kappa}** (hedef ≥ {target:.2f}, {verdict})",
    ]
    if result.compared:
        lines.append(f"- Yüzde uyum: %{100 * result.agreement:.1f} ({len(result.disagreements)} uyuşmayan mesaj)")
    lines += ["", "| Kişi 1 \\ Kişi 3 | " + " | ".join(LABELS) + " |", "|---|" + "---|" * len(LABELS)]
    lines += [f"| {label} | " + " | ".join(str(n) for n in row) + " |" for label, row in zip(LABELS, result.matrix)]
    return "\n".join(lines)


def main(argv: list[str] | None = None, base: Path = DATA_DIR) -> int:
    parser = argparse.ArgumentParser(description="Kalibrasyon kümesinde Cohen kappa (K1-04)")
    parser.add_argument("first", type=Path, help="Kişi 1'in dosyası (calibration_k1.csv)")
    parser.add_argument("second", type=Path, help="Kişi 3'ün dosyası (calibration_k3.csv)")
    parser.add_argument("--disagreements", type=Path, help="uyuşmayan ve boş satırları bu CSV'ye yaz")
    parser.add_argument("--target", type=float, default=TARGET)
    args = parser.parse_args(argv)
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    try:
        first_path, second_path = inside_data_dir(args.first, base), inside_data_dir(args.second, base)
        out_path = inside_data_dir(args.disagreements, base) if args.disagreements else None
        first, second = read_labels(first_path), read_labels(second_path)
        result = measure(first, second)
        print(format_report(result, args.target))
        if out_path:
            count = write_disagreements(out_path, result, first, second)
            print(f"\n{out_path}: {count} satır (final_label oturumda doldurulacak)")
    except InputError as error:
        print(f"HATA: {error}", file=sys.stderr)
        return 2
    return 0 if passed(result, args.target) else 1


if __name__ == "__main__":
    sys.exit(main())
