"""K1-08: patterns/scam_patterns.json ile MongoDB'deki scam_patterns koleksiyonunu karşılaştırır.

Kişi 4'ün seed'i dosyayı olduğu gibi yükler; bu betik ikisinin aynı olduğunu denetler. Fark varsa
listeler ve 1 ile çıkar: seed yenilenmeli (npm run seed) ya da Kişi 4'e haber verilmeli.

    MONGO_URI=mongodb://ml_service:...@localhost:27017/fraudshield?authSource=fraudshield \\
        python scripts/check_patterns.py

Bağlantı dizesi yalnız ortam değişkeninden okunur; çıktıya yazılmaz.
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

from pymongo import MongoClient
from pymongo.errors import PyMongoError

FILE = Path(__file__).resolve().parents[1] / "patterns" / "scam_patterns.json"
FIELDS = ("code", "categorySlug", "type", "pattern", "weight", "isActive")


def compare(file_records: list[dict], db_records: list[dict]) -> list[str]:
    in_file = {r["code"]: r for r in file_records}
    in_db = {r["code"]: r for r in db_records}
    problems = [f"yalnız dosyada: {code}" for code in sorted(in_file.keys() - in_db.keys())]
    problems += [f"yalnız koleksiyonda: {code}" for code in sorted(in_db.keys() - in_file.keys())]
    for code in sorted(in_file.keys() & in_db.keys()):
        for name in FIELDS[1:]:
            if in_file[code][name] != in_db[code].get(name):
                problems.append(f"{code}.{name}: dosyada {in_file[code][name]!r}, koleksiyonda {in_db[code].get(name)!r}")
    return problems


def main() -> int:
    uri = os.environ.get("MONGO_URI", "")
    if not uri:
        print("MONGO_URI tanımlı değil", file=sys.stderr)
        return 2
    file_records = json.loads(FILE.read_text(encoding="utf-8"))
    try:
        with MongoClient(uri, serverSelectionTimeoutMS=5000, appname="check_patterns") as client:
            db_records = list(client["fraudshield"]["scam_patterns"].find({}, {"_id": 0, **{f: 1 for f in FIELDS}}))
    except PyMongoError as exc:
        print(f"scam_patterns okunamadı: {type(exc).__name__}", file=sys.stderr)
        return 2
    problems = compare(file_records, db_records)
    active = sum(bool(r.get("isActive")) for r in db_records)
    print(f"dosya {len(file_records)} kayıt, koleksiyon {len(db_records)} kayıt ({active} etkin)")
    for line in problems:
        print("FARK", line)
    print("aynı" if not problems else f"{len(problems)} fark: seed yenilenmeli (npm run seed), Kişi 4'e bildir")
    return 0 if not problems else 1


if __name__ == "__main__":
    sys.exit(main())
