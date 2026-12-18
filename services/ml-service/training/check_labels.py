"""Etiketleme dosyalarının teslim öncesi biçim denetimi ve öz tutarlılık örneklemi (K3-04).

Kurallar docs/labeling-guide.md §5'tendir: UTF-8 CSV, virgülle ayrılmış, sütunlar
sample_id, text, label; sample_id "tsc-", "fr-", "neg-" ya da "syn-" + 6 hane; label yalnızca normal,
advertisement ya da fraud. Etiketleme dosyaları ham veri içerdiği için git'e girmez;
betik onları yalnızca okur ve hiçbir girdi dosyasını değiştirmez.

Etiketleme dosyalarını services/ml-service/data/ altında tutun: yalnızca o klasör
.gitignore'dadır. Başka yerdeki bir dosya yanlışlıkla commit'e girebilir; betik bu
durumda uyarı basar.

Komutlar depo kökünden (yalnızca standart kütüphane, ek kurulum gerekmez):

  # Teslim öncesi: satır sayısı payla aynı; boş label uyarıdır
  python services/ml-service/training/check_labels.py check services/ml-service/data/part_k3.csv --expected-rows 1218

  # Boş label de hata sayılsın (tam doluluk istendiğinde)
  python services/ml-service/training/check_labels.py check services/ml-service/data/part_k3.csv --strict

  # Öz tutarlılık: ilk partiden 50 mesaj, label sütunu boş yeni dosya
  python services/ml-service/training/check_labels.py sample services/ml-service/data/part_k3.csv --size 50 --out services/ml-service/data/recheck_k3.csv

  # Birkaç gün sonra yeniden etiketlenen dosyayı ilkiyle karşılaştır
  python services/ml-service/training/check_labels.py compare services/ml-service/data/part_k3.csv services/ml-service/data/recheck_k3.csv

Dosya yolları çalışma klasörünün altında ve .csv uzantılı olmalıdır.

Boş label: kılavuz §5'e göre emin olunamayan satırda label boş bırakılır, tahminle
doldurulmaz; boşlar K1-04'te birlikte karara bağlanır. Bu yüzden varsayılan olarak
boş label uyarıdır; --strict verilirse hata sayılır.

Çıkış kodu: 0 sorun yok, 1 dosyada hata var, 2 komut ya da dosya kullanılamıyor.
"""

from __future__ import annotations

import argparse
import csv
import os
import random
import re
import secrets
import sys
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

COLUMNS = ["sample_id", "text", "label"]
LABELS = ("normal", "advertisement", "fraud")
SAMPLE_ID = re.compile(r"^(tsc|fr|neg|syn)-\d{6}$")
MAX_LISTED = 20
# Etiketleme dosyalarının durması gereken, .gitignore'daki klasör.
DATA_DIR = Path(__file__).resolve().parents[1] / "data"
EMPTY_NOTE = "emin değilseniz boş bırakmak doğru, K1-04'te birlikte karar verilir"


class UsageError(Exception):
    """Dosya okunamıyor ya da başlığı beklenen biçimde değil (çıkış kodu 2)."""


@dataclass
class Row:
    line: int
    sample_id: str
    text: str
    label: str


@dataclass
class Report:
    rows: list[Row] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    @property
    def distribution(self) -> Counter:
        return Counter(row.label for row in self.rows if row.label in LABELS)

    @property
    def empty(self) -> list[Row]:
        return [row for row in self.rows if row.label == ""]


def read_rows(path: Path) -> tuple[list[Row], list[str]]:
    """Dosyayı okur; satırları ve satır düzeyindeki biçim hatalarını döner."""
    try:
        data = path.read_bytes()
    except FileNotFoundError as error:
        raise UsageError(f"{path}: dosya bulunamadı") from error
    try:
        # utf-8-sig: Excel'in "CSV UTF-8" kaydındaki BOM'u atar.
        content = data.decode("utf-8-sig")
    except UnicodeDecodeError as error:
        line = data[: error.start].count(b"\n") + 1
        raise UsageError(
            f"{path}: UTF-8 değil (satır {line}). Excel'de 'CSV UTF-8 (virgülle ayrılmış)' olarak kaydedin."
        ) from error

    reader = csv.reader(content.splitlines(keepends=True))
    header = next(reader, None)
    if header is None:
        raise UsageError(f"{path}: dosya boş")
    header = [name.strip() for name in header]
    if header != COLUMNS:
        hint = ""
        if len(header) == 1 and ";" in header[0]:
            hint = " Ayırıcı noktalı virgül görünüyor; dosya virgülle ayrılmış olmalı."
        raise UsageError(f"{path}: başlık {header}, beklenen {COLUMNS}.{hint}")

    rows: list[Row] = []
    errors: list[str] = []
    for fields in reader:
        line = reader.line_num
        if not fields:
            continue
        if len(fields) != len(COLUMNS):
            errors.append(f"satır {line}: {len(fields)} sütun var, 3 olmalı (metindeki virgül tırnak içinde mi?)")
            continue
        sample_id, text, label = fields
        rows.append(Row(line, sample_id.strip(), text, label.strip()))
    return rows, errors


def row_errors(row: Row, seen: dict[str, int]) -> list[str]:
    """Tek satırın hataları; `seen` ilk görülen sample_id'lerin satır numaralarını biriktirir."""
    where = f"satır {row.line} ({row.sample_id or 'sample_id yok'})"
    errors = []
    if not SAMPLE_ID.match(row.sample_id):
        errors.append(f"{where}: sample_id 'tsc-', 'fr-', 'neg-' ya da 'syn-' ve 6 haneli sayı olmalı (tsc-000731)")
    elif row.sample_id in seen:
        errors.append(f"{where}: sample_id {seen[row.sample_id]}. satırda da var")
    else:
        seen[row.sample_id] = row.line
    if not row.text.strip():
        errors.append(f"{where}: text boş")
    if row.label and row.label not in LABELS:
        hint = f"; '{row.label.lower()}' mı demek istediniz?" if row.label.lower() in LABELS else ""
        errors.append(f"{where}: label '{row.label}' geçersiz, yalnızca {', '.join(LABELS)}{hint}")
    return errors


def check(path: Path, *, expected_rows: int | None, strict: bool = False) -> Report:
    rows, errors = read_rows(path)
    report = Report(rows=rows, errors=errors)

    seen: dict[str, int] = {}
    for row in rows:
        report.errors.extend(row_errors(row, seen))

    empty = report.empty
    if empty:
        message = f"{len(empty)} satırda label boş ({EMPTY_NOTE}): " + list_ids(empty)
        (report.errors if strict else report.warnings).append(message)
    if expected_rows is not None and len(rows) != expected_rows:
        report.errors.append(f"{len(rows)} satır var, pay {expected_rows} satır")
    return report


def list_ids(rows: list[Row]) -> str:
    ids = ", ".join(row.sample_id for row in rows[:MAX_LISTED])
    return ids + (f" ve {len(rows) - MAX_LISTED} satır daha" if len(rows) > MAX_LISTED else "")


def print_report(path: Path, report: Report) -> None:
    print(f"{path}: {len(report.rows)} satır")
    for label in LABELS:
        print(f"  {label:<14}{report.distribution[label]}")
    print(f"  {'(boş)':<14}{len(report.empty)}")
    for warning in report.warnings:
        print(f"UYARI: {warning}")
    print_errors(report.errors)
    print("Sonuç: " + ("hata yok" if not report.errors else f"{len(report.errors)} hata"))


def print_errors(errors: list[str]) -> None:
    for error in errors[:MAX_LISTED]:
        print(f"HATA: {error}")
    if len(errors) > MAX_LISTED:
        print(f"HATA: ... ve {len(errors) - MAX_LISTED} hata daha")


def sample(path: Path, *, size: int, seed: int, out: Path) -> list[Row]:
    """Etiketli satırlardan rastgele `size` tanesini label sütunu boş olarak yazar."""
    if out.exists():
        raise UsageError(f"{out}: dosya zaten var; üzerine yazılmaz")
    rows, errors = read_rows(path)
    if errors:
        raise UsageError(f"{path}: önce 'check' ile biçim hatalarını giderin ({len(errors)} hata)")
    labeled = [row for row in rows if row.label in LABELS]
    if len(labeled) < size:
        raise UsageError(f"{path}: {len(labeled)} etiketli satır var, {size} örnek istendi")
    picked = random.Random(seed).sample(labeled, size)
    with out.open("w", encoding="utf-8", newline="") as file:
        writer = csv.writer(file, quoting=csv.QUOTE_ALL, lineterminator="\n")
        writer.writerow(COLUMNS)
        writer.writerows([row.sample_id, row.text, ""] for row in picked)
    return picked


def compare(first_path: Path, second_path: Path) -> tuple[list[tuple[str, str, str]], list[str], int]:
    """İkinci dosyadaki her satırı ilk dosyadaki etiketle karşılaştırır.

    Döner: (uyuşmayanlar [(sample_id, ilk, ikinci)], hatalar, karşılaştırılan satır sayısı).
    """
    first_rows, first_errors = read_rows(first_path)
    second_rows, second_errors = read_rows(second_path)
    errors = [f"{first_path}: {e}" for e in first_errors] + [f"{second_path}: {e}" for e in second_errors]
    first = {row.sample_id: row for row in first_rows}

    mismatches: list[tuple[str, str, str]] = []
    compared = 0
    unlabeled: list[Row] = []
    for row in second_rows:
        original = first.get(row.sample_id)
        if original is None:
            errors.append(f"{second_path} satır {row.line}: {row.sample_id} ilk dosyada yok")
        elif original.text != row.text:
            errors.append(f"{second_path} satır {row.line}: {row.sample_id} metni ilk dosyadakiyle aynı değil")
        elif row.label not in LABELS or original.label not in LABELS:
            unlabeled.append(row)
        else:
            compared += 1
            if original.label != row.label:
                mismatches.append((row.sample_id, original.label, row.label))
    if unlabeled:
        errors.append(
            f"{len(unlabeled)} satır iki dosyada da geçerli bir etiket taşımıyor "
            f"(yeniden etiketleme bitmemiş olabilir): {list_ids(unlabeled)}"
        )
    return mismatches, errors, compared


def csv_path(value: str) -> Path:
    """Komut satırından gelen yol: çalışma klasörünün altında bir .csv dosyası olmalı.

    Betik yalnızca etiketleme dosyalarını okur ve örneklem yazar; ../ ya da mutlak yolla
    çalışma klasörünün dışına çıkılamaz. Dosyalarınız başka yerdeyse betiği o klasörden çalıştırın.
    """
    base = os.path.realpath(os.getcwd())
    resolved = os.path.realpath(value)
    if resolved != base and not resolved.startswith(base + os.sep):
        raise UsageError(f"{value}: çalışma klasörünün ({base}) altında olmalı")
    if not resolved.lower().endswith(".csv"):
        raise UsageError(f"{value}: .csv uzantılı bir dosya olmalı")
    return Path(resolved)


def warn_outside_data_dir(path: Path, data_dir: Path = DATA_DIR) -> bool:
    """Dosya git'in görmezden geldiği data klasöründe değilse stderr'e uyarı basar."""
    base = os.path.realpath(data_dir)
    if os.path.realpath(path).startswith(base + os.sep):
        return False
    print(
        f"UYARI: {path} services/ml-service/data/ altında değil; bu klasör dışındaki CSV'ler "
        "git'te izlenir ve ham mesaj metni yanlışlıkla commit'e girebilir.",
        file=sys.stderr,
    )
    return True


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Etiketleme dosyası denetimi (docs/labeling-guide.md §5)")
    commands = parser.add_subparsers(dest="command", required=True)

    check_cmd = commands.add_parser("check", help="biçim denetimi")
    check_cmd.add_argument("file")
    check_cmd.add_argument("--expected-rows", type=int, help="payın satır sayısı")
    check_cmd.add_argument("--strict", action="store_true", help=f"boş label uyarı değil hata olsun ({EMPTY_NOTE})")

    sample_cmd = commands.add_parser("sample", help="öz tutarlılık için label'sız örneklem")
    sample_cmd.add_argument("file")
    sample_cmd.add_argument("--size", type=int, default=50)
    sample_cmd.add_argument("--seed", type=int, help="verilmezse rastgele seçilir ve ekrana yazılır")
    sample_cmd.add_argument("--out", required=True)

    compare_cmd = commands.add_parser("compare", help="yeniden etiketlenen örneklemi ilk etiketlerle karşılaştır")
    compare_cmd.add_argument("first", help="ilk etiketleme dosyası")
    compare_cmd.add_argument("second", help="yeniden etiketlenen örneklem")

    args = parser.parse_args(argv)
    # Windows'ta çıktı bir boruya (Git Bash, dosya) giderse varsayılan kod sayfası Türkçe
    # karakterleri bozar; çıktıyı her ortamda UTF-8 yaz.
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    try:
        if args.command == "check":
            path = csv_path(args.file)
            warn_outside_data_dir(path)
            report = check(path, expected_rows=args.expected_rows, strict=args.strict)
            print_report(path, report)
            return 1 if report.errors else 0

        if args.command == "sample":
            seed = args.seed if args.seed is not None else secrets.randbelow(2**31)
            out = csv_path(args.out)
            source = csv_path(args.file)
            for path in (source, out):
                warn_outside_data_dir(path)
            picked = sample(source, size=args.size, seed=seed, out=out)
            print(f"{out}: {len(picked)} satır yazıldı (seed {seed}). label sütunu boş; ilk etiketlere bakmadan doldurun.")
            return 0

        first, second = csv_path(args.first), csv_path(args.second)
        for path in (first, second):
            warn_outside_data_dir(path)
        mismatches, errors, compared = compare(first, second)
        print_errors(errors)
        if compared:
            agreed = compared - len(mismatches)
            print(f"Uyum: {agreed}/{compared} (%{100 * agreed / compared:.1f})")
            for sample_id, before, after in mismatches:
                print(f"  {sample_id}: {before} -> {after}")
        return 1 if errors else 0
    except UsageError as error:
        print(f"HATA: {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
