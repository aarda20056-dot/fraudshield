"""K1-09: training_samples ve model_versions koleksiyonlarına aktarım.

Bu iki koleksiyonun tek yazanı Kişi 1'dir; Kişi 4'ün seed'i yalnız şema ve indeksleri kurar
(db/init/01-collections.js, 02-indexes.js) ve bu koleksiyonlara belge yazmaz. Alan adları
camelCase, docs/nosql/data-model.md §2.18 ve §2.19 ile aynıdır.

Bağlantı yalnız MONGO_URI ortam değişkeninden (ml_service kullanıcısı, veritabanı fraudshield).
Dosya yolları servis klasörüyle sınırlıdır: örnekler data/, model kaydı models/ altından.

    python -m training.export_to_mongo --samples data/processed/dataset_v1.csv
    python -m training.export_to_mongo --model models/v1.0/metadata.json
    python -m training.export_to_mongo --activate v1.0
    python -m training.export_to_mongo --verify data/processed/dataset_v1.csv
    python -m training.export_to_mongo --fix-label tsc-000731 advertisement
    python -m training.export_to_mongo --delete tsc-000731

Aktarım yinelenebilir: örneklerde anahtar textHash (normalize edilmiş metnin SHA-256 özeti),
model kaydında version; ikisi de bulk_write içinde UpdateOne(..., upsert=True). Aynı veri sürümüne
ait olup CSV'de artık bulunmayan örnekler silinir. Çıktıya mesaj metni yazılmaz.
"""
from __future__ import annotations

import argparse
import csv
import datetime
import hashlib
import json
import os
import re
import sys
from collections import Counter
from pathlib import Path

from pymongo import MongoClient, UpdateOne
from pymongo.errors import DuplicateKeyError, PyMongoError

from app.classifier.base import LABELS
from app.classifier.normalize import normalize

SERVICE_DIR = Path(__file__).resolve().parents[1]
DB_NAME = "fraudshield"
SAMPLES = "training_samples"
MODELS = "model_versions"
SOURCES = ("turkish_sms", "collected", "synthetic", "feedback")
SPLITS = ("train", "val", "test")
VERSION = re.compile(r"v(\d+)\.(\d+)")
BATCH = 1000


class ExportError(RuntimeError):
    """Girdi ya da veritabanı durumu aktarıma uygun değil."""


def inside(path: Path, base: Path) -> Path:
    resolved = Path(os.path.realpath(path))
    root = Path(os.path.realpath(base))
    if resolved != root and root not in resolved.parents:
        raise ExportError(f"{path}: {base.name}/ klasörünün dışında")
    return resolved


def text_hash(text: str) -> str:
    return hashlib.sha256(normalize(text).encode("utf-8")).hexdigest()


def dataset_version(path: Path) -> str:
    return path.stem  # data/processed/dataset_v1.csv → dataset_v1 (train.py DATASET_VERSION ile aynı)


def sample_doc(row: dict, version: str) -> dict:
    """CSV satırı → training_samples belgesi (createdAt yalnız ilk eklemede yazılır)."""
    if row["label"] not in LABELS:
        raise ExportError(f"{row['sample_id']}: bilinmeyen etiket {row['label']!r}")
    if row["source"] not in SOURCES:
        raise ExportError(f"{row['sample_id']}: bilinmeyen kaynak {row['source']!r}")
    if row["split"] not in SPLITS:
        raise ExportError(f"{row['sample_id']}: bilinmeyen bölme {row['split']!r}")
    if not row["text"].strip():
        raise ExportError(f"{row['sample_id']}: metin boş")
    return {
        "sampleId": row["sample_id"],
        "text": row["text"],
        "label": row["label"],
        "source": row["source"],
        "sourceUrl": row.get("url") or None,
        "templateId": row.get("template") or None,
        "split": row["split"],
        "datasetVersion": version,
        "textHash": text_hash(row["text"]),
    }


def read_samples(path: Path) -> tuple[str, list[dict]]:
    with open(path, encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    version = dataset_version(path)
    docs = [sample_doc(row, version) for row in rows]
    hashes = Counter(d["textHash"] for d in docs)
    duplicates = sorted(d["sampleId"] for d in docs if hashes[d["textHash"]] > 1)
    if duplicates:
        raise ExportError(f"aynı textHash'e düşen satırlar: {duplicates[:10]}")
    return version, docs


def sample_ops(docs: list[dict], now: datetime.datetime) -> list[UpdateOne]:
    return [UpdateOne({"textHash": d["textHash"]}, {"$set": d, "$setOnInsert": {"createdAt": now}}, upsert=True) for d in docs]


def export_samples(db, path: Path) -> dict:
    version, docs = read_samples(path)
    now = datetime.datetime.now(datetime.timezone.utc)
    upserted = modified = 0
    for start in range(0, len(docs), BATCH):
        result = db[SAMPLES].bulk_write(sample_ops(docs[start:start + BATCH], now), ordered=False)
        upserted += result.upserted_count
        modified += result.modified_count
    stale = db[SAMPLES].delete_many({"datasetVersion": version, "textHash": {"$nin": [d["textHash"] for d in docs]}})
    return {"datasetVersion": version, "rows": len(docs), "upserted": upserted, "modified": modified,
            "removed": stale.deleted_count}


def per_class(report: dict) -> list[dict]:
    return [
        {"label": label, "precision": report[label]["precision"], "recall": report[label]["recall"],
         "f1": report[label]["f1-score"], "support": report[label]["support"]}
        for label in LABELS
    ]


def model_doc(metadata: dict, metrics: dict) -> dict:
    """metadata.json (train.py) + reports/metrics-<v>.json → model_versions belgesi.

    metrics test bölmesinin sonuçlarıdır (macroF1, perClass[], confusionMatrix); doğrulama özeti
    metrics.val altında. classCounts modelin öğrendiği eğitim bölmesinin sınıf sayılarıdır.
    isActive burada yazılmaz: etkinleştirme yalnız --activate ile.
    """
    version = metadata["version"]
    if not VERSION.fullmatch(version):
        raise ExportError(f"version {version!r}: v<sayı>.<sayı> olmalı")
    if metrics.get("version") != version or metrics.get("datasetVersion") != metadata["datasetVersion"]:
        raise ExportError("metrics dosyası bu model sürümüne ya da veri sürümüne ait değil")
    test = metrics["test"]
    if test["confusionMatrix"]["labels"] != list(LABELS):
        raise ExportError("karışıklık matrisi sırası normal, advertisement, fraud olmalı")
    return {
        "version": version,
        "algorithm": metadata["algorithm"],
        "hyperparams": metadata["hyperparams"],
        "datasetVersion": metadata["datasetVersion"],
        "datasetHash": metadata["datasetHash"],
        "classCounts": {label: int(metadata["classCounts"]["train"].get(label, 0)) for label in LABELS},
        "metrics": {
            "split": "test",
            "macroF1": test["macroF1"],
            "fraudRecall": test["fraudRecall"],
            "perClass": per_class(test["perClass"]),
            "confusionMatrix": test["confusionMatrix"]["rows"],
            "val": {"macroF1": metrics["val"]["macroF1"], "fraudRecall": metrics["val"]["fraudRecall"]},
        },
        "sklearnVersion": metadata["sklearnVersion"],
        "trainedAt": datetime.datetime.fromisoformat(metadata["trainedAt"]),
    }


def export_model(db, metadata_path: Path) -> dict:
    metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    match = VERSION.fullmatch(str(metadata.get("version", "")))
    if not match:
        raise ExportError(f"{metadata_path}: version v<sayı>.<sayı> olmalı")
    metrics_path = SERVICE_DIR / "reports" / f"metrics-v{int(match.group(1))}.json"
    doc = model_doc(metadata, json.loads(metrics_path.read_text(encoding="utf-8")))
    result = db[MODELS].bulk_write([UpdateOne({"version": doc["version"]}, {"$set": doc, "$setOnInsert": {"isActive": False}}, upsert=True)])
    return {"version": doc["version"], "upserted": result.upserted_count, "modified": result.modified_count}


def activate(db, version: str) -> dict:
    """Eski aktif sürümü pasif, yenisini aktif yapar (kısmi benzersiz indeks: en çok bir aktif)."""
    if db[MODELS].count_documents({"version": version}) != 1:
        raise ExportError(f"{version} model_versions'ta yok: önce --model ile aktarın")
    previous = [d["version"] for d in db[MODELS].find({"isActive": True, "version": {"$ne": version}}, {"version": 1})]
    db[MODELS].update_many({"isActive": True, "version": {"$ne": version}}, {"$set": {"isActive": False}})
    try:
        db[MODELS].update_one({"version": version}, {"$set": {"isActive": True}})
    except DuplicateKeyError as exc:
        raise ExportError("başka bir sürüm hâlâ aktif (isActive_1_single_active indeksi); aynı anda iki etkinleştirme mi çalıştı?") from exc
    return {"active": version, "deactivated": previous}


def fix_label(db, sample_id: str, label: str) -> dict:
    if label not in LABELS:
        raise ExportError(f"etiket {label!r}: {', '.join(LABELS)}")
    result = db[SAMPLES].update_one({"sampleId": sample_id}, {"$set": {"label": label}})
    if result.matched_count != 1:
        raise ExportError(f"{sample_id} training_samples'ta yok")
    return {"sampleId": sample_id, "label": label, "modified": result.modified_count}


def delete_sample(db, sample_id: str) -> dict:
    result = db[SAMPLES].delete_one({"sampleId": sample_id})
    if result.deleted_count != 1:
        raise ExportError(f"{sample_id} training_samples'ta yok")
    return {"sampleId": sample_id, "deleted": 1}


def verify(db, path: Path) -> dict:
    """CSV satır sayısı = belge sayısı; sınıf × kaynak dağılımı CSV ile aynı ($group)."""
    version, docs = read_samples(path)
    expected = Counter((d["label"], d["source"]) for d in docs)
    pipeline = [{"$match": {"datasetVersion": version}},
                {"$group": {"_id": {"label": "$label", "source": "$source"}, "n": {"$sum": 1}}}]
    actual = Counter({(g["_id"]["label"], g["_id"]["source"]): g["n"] for g in db[SAMPLES].aggregate(pipeline)})
    return {"datasetVersion": version, "csvRows": len(docs), "documents": sum(actual.values()),
            "classBySource": {f"{label}/{source}": actual[(label, source)] for label, source in sorted(expected)},
            "match": expected == actual}


def connect():
    uri = os.environ.get("MONGO_URI", "")
    if not uri:
        raise ExportError("MONGO_URI tanımlı değil (ml_service kullanıcısı, veritabanı fraudshield)")
    return MongoClient(uri, serverSelectionTimeoutMS=5000, appname="export_to_mongo")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="training_samples ve model_versions aktarımı (K1-09)")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--samples", type=Path, help="data/ altındaki veri seti CSV'si")
    group.add_argument("--model", type=Path, help="models/<sürüm>/metadata.json")
    group.add_argument("--activate", metavar="VERSION")
    group.add_argument("--verify", type=Path, help="CSV ile koleksiyonu karşılaştır")
    group.add_argument("--fix-label", nargs=2, metavar=("SAMPLE_ID", "LABEL"))
    group.add_argument("--delete", metavar="SAMPLE_ID")
    args = parser.parse_args(argv)
    try:
        samples = inside(args.samples, SERVICE_DIR / "data") if args.samples else None
        checked = inside(args.verify, SERVICE_DIR / "data") if args.verify else None
        model = inside(args.model, SERVICE_DIR / "models") if args.model else None
        if args.activate is not None and not VERSION.fullmatch(args.activate):
            raise ExportError(f"sürüm {args.activate!r}: v<sayı>.<sayı> olmalı")
        with connect() as client:
            db = client[DB_NAME]
            if samples:
                result = export_samples(db, samples)
            elif model:
                result = export_model(db, model)
            elif args.activate:
                result = activate(db, args.activate)
            elif checked:
                result = verify(db, checked)
            elif args.fix_label:
                result = fix_label(db, *args.fix_label)
            else:
                result = delete_sample(db, args.delete)
    except (ExportError, OSError) as exc:
        print(f"hata: {exc}", file=sys.stderr)
        return 2
    except PyMongoError as exc:
        print(f"veritabanı hatası: {type(exc).__name__}: {str(exc)[:200]}", file=sys.stderr)
        return 2
    print(json.dumps(result, ensure_ascii=False, default=str))
    return 0 if result.get("match", True) else 1


if __name__ == "__main__":
    sys.exit(main())
