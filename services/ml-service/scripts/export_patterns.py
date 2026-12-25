"""Kalıp kataloğunu doğrular ve scam_patterns.json olarak dışa aktarır (K1-07).

Kaynak: patterns/catalog.json. Her kayıtta seed'e giden altı alan (code, categorySlug, type,
pattern, weight, isActive) ve yalnızca katalogda kalan üç alan vardır: examples (eşleşmesi
gereken uydurma metinler), counterExamples (eşleşmemesi gerekenler), note.

Çıktı: patterns/scam_patterns.json. Kişi 4'ün seed betiği (db/seed/lib/patterns.js) bu dosyayı
alanları değiştirmeden yükler ve aynı kalıpları JavaScript'te de derler.

Kurallar:
- code benzersiz, biçimi <ÖNEK>-<3 hane>, önek kategoriye uygun (URG urgency, CRED credential-request ...).
- Yayımlanmış bir code silinmez, kategorisi, türü ve kalıbı değişmez; kaldırılacak kalıp isActive: false olur.
- Regex Python'da derlenir ve JavaScript'te de geçerli bir sözdizimi kullanır (aşağıdaki JS_UNSAFE).
- Her etkin kalıp kendi examples metinlerinde eşleşir, counterExamples metinlerinde eşleşmez.
- Kategori başına 8-15 etkin kalıp, toplam en az 50 kayıt.

Kullanım (services/ml-service içinden):
  python scripts/export_patterns.py           # doğrula ve scam_patterns.json'u yaz
  python scripts/export_patterns.py --check   # yalnızca dosyanın katalogla aynı olduğunu denetle
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

SERVICE_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVICE_DIR))

from app.classifier.normalize import normalize  # noqa: E402
from app.classifier.patterns import CATEGORY_SLUGS, FIELDS, PatternError, compile_pattern  # noqa: E402

CATALOG = SERVICE_DIR / "patterns" / "catalog.json"
OUTPUT = SERVICE_DIR / "patterns" / "scam_patterns.json"
EXTRA_FIELDS = ("examples", "counterExamples", "note")
PREFIX = {
    "urgency": "URG",
    "credential-request": "CRED",
    "prize-reward": "PRZ",
    "institution-impersonation": "INST",
    "suspicious-link": "LINK",
    "money-transfer": "MNY",
}
CODE = re.compile(r"^([A-Z]+)-\d{3}$")
# Python'da olup JavaScript RegExp'te olmayan ya da başka anlama gelen yapılar.
JS_UNSAFE = re.compile(r"\(\?P|\(\?[aiLmsux]|\(\?#|\(\?>|\\[AZz]|[*+?}][+]")
PER_CATEGORY = (8, 15)
MIN_TOTAL = 50


def load(path: Path) -> list[dict]:
    with path.open(encoding="utf-8") as file:
        return json.load(file)


def validate(catalog: list[dict], published: list[dict]) -> list[str]:
    """Bütün sorunları döner; boş liste geçerli demektir."""
    problems = []
    codes = [r.get("code") for r in catalog]
    problems += [f"{c}: code iki kez var" for c in sorted({c for c in codes if codes.count(c) > 1})]
    for record in catalog:
        code = record.get("code", "?")
        missing = [f for f in FIELDS + EXTRA_FIELDS if f not in record]
        unknown = [f for f in record if f not in FIELDS + EXTRA_FIELDS]
        if missing or unknown:
            problems.append(f"{code}: eksik alan {missing}, bilinmeyen alan {unknown}")
            continue
        match = CODE.match(code)
        if not match or PREFIX.get(record["categorySlug"]) != match.group(1):
            problems.append(f"{code}: code biçimi ya da öneki kategoriyle ({record['categorySlug']}) uyuşmuyor")
        if record["type"] == "regex" and JS_UNSAFE.search(record["pattern"]):
            problems.append(f"{code}: kalıp JavaScript'te desteklenmeyen bir yapı içeriyor")
        try:
            compiled = compile_pattern({f: record[f] for f in FIELDS})
        except PatternError as error:
            problems.append(str(error))
            continue
        if record["isActive"]:
            if not record["examples"]:
                problems.append(f"{code}: etkin kalıbın örneği yok")
            problems += [f"{code}: örnekte eşleşmiyor: {t!r}" for t in record["examples"] if not compiled.regex.search(normalize(t))]
            problems += [f"{code}: karşı örnekte eşleşiyor: {t!r}" for t in record["counterExamples"] if compiled.regex.search(normalize(t))]
    by_code = {r.get("code"): r for r in catalog}
    for old in published:
        new = by_code.get(old["code"])
        if new is None:
            problems.append(f"{old['code']}: yayımlanmış kalıp silinmiş (silmek yerine isActive: false)")
        elif any(new[f] != old[f] for f in ("categorySlug", "type", "pattern")):
            problems.append(f"{old['code']}: yayımlanmış kalıbın kategorisi, türü ya da kalıbı değişmiş (yeni code verin)")
    for slug in CATEGORY_SLUGS:
        active = sum(1 for r in catalog if r.get("categorySlug") == slug and r.get("isActive"))
        if not PER_CATEGORY[0] <= active <= PER_CATEGORY[1]:
            problems.append(f"{slug}: {active} etkin kalıp (beklenen {PER_CATEGORY[0]}-{PER_CATEGORY[1]})")
    if len(catalog) < MIN_TOTAL:
        problems.append(f"toplam {len(catalog)} kayıt (en az {MIN_TOTAL})")
    return problems


def render(catalog: list[dict]) -> str:
    """scam_patterns.json metni: kayıt başına bir satır, kategoriler arasında boş satır."""
    lines = []
    previous = None
    for record in catalog:
        if previous is not None and record["categorySlug"] != previous:
            lines.append("")
        fields = ", ".join(f"{json.dumps(f)}: {json.dumps(record[f], ensure_ascii=False)}" for f in FIELDS)
        lines.append(f"  {{ {fields} }},")
        previous = record["categorySlug"]
    lines[-1] = lines[-1].rstrip(",")
    return "[\n" + "\n".join(lines) + "\n]\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Kalıp kataloğunu doğrula ve scam_patterns.json'a aktar (K1-07)")
    parser.add_argument("--check", action="store_true", help="dosyayı yazma, katalogla aynı mı denetle")
    args = parser.parse_args(argv)
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    catalog = load(CATALOG)
    published = load(OUTPUT) if OUTPUT.exists() else []
    problems = validate(catalog, published)
    if problems:
        print(f"HATA: {len(problems)} sorun", file=sys.stderr)
        for problem in problems:
            print(f"  - {problem}", file=sys.stderr)
        return 2
    text = render(catalog)
    current = OUTPUT.read_text(encoding="utf-8").replace("\r\n", "\n") if OUTPUT.exists() else ""
    active = sum(1 for r in catalog if r["isActive"])
    if args.check:
        if current != text:
            print("HATA: scam_patterns.json katalogla aynı değil; python scripts/export_patterns.py çalıştırın", file=sys.stderr)
            return 1
        print(f"Tamam: {len(catalog)} kayıt ({active} etkin), scam_patterns.json güncel")
        return 0
    OUTPUT.write_text(text, encoding="utf-8", newline="\n")
    print(f"{len(catalog)} kayıt ({active} etkin) yazıldı: {OUTPUT.relative_to(SERVICE_DIR)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
