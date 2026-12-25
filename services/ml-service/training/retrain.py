"""K1-10: admin onaylı kullanıcı geri bildirimiyle yeniden eğitim.

Akış (MONGO_URI, ml_service kullanıcısı, veritabanı fraudshield):

1. user_feedback'ten yalnız status: approved, isCorrect: false, suggestedLabel dolu ve
   usedInModelVersion boş kayıtlar okunur. Onayı admin verir (PATCH /admin/feedback/:id, Kişi 4);
   pending ve rejected kayıtlar eğitime girmez. Metin kaydın messageText kopyasından alınır
   (ml_service messages koleksiyonunu okuyamaz).
2. normalize + textHash ile tekilleştirilir. Aynı metne çelişkili etiket gelenler ve metni zaten
   training_samples'ta olanlar (test bölmesine sızmasın diye) eğitime alınmaz, ayrı raporlanır.
3. Eğitim kümesi training_samples'tan (split: train; veri seti + önceki geri bildirimler) ve yeni
   geri bildirimlerden kurulur; ana sürümün hiperparametreleriyle eğitilir (train.py). Doğrulama
   ve dondurulmuş test bölmesi değişmez; geri bildirim örnekleri yalnız train'e girer.
4. Ana sürüm ve yeni sürüm aynı test bölmesinde karşılaştırılır. Terfi kuralı: fraud recall ve
   macro-F1 en çok 0,01 düşebilir.
5. --dry-run değilse: örnekler training_samples'a (source: feedback, split: train, feedbackId)
   upsert edilir, kullanılan user_feedback kayıtlarına usedInModelVersion yazılır, model
   models/<yeni>/ altına kaydedilir, model_versions'a kayıt eklenir (parentVersion, feedbackCount);
   terfi ettiyse yeni sürüm aktif olur, eski kayıt silinmez.

    python -m training.retrain --dry-run
    python -m training.retrain

Servis yeni sürümü kendiliğinden yüklemez: MODEL_VERSION değiştirilip ml-service yeniden başlatılır.
"""
from __future__ import annotations

import argparse
import datetime
import hashlib
import json
import os
import sys
from collections import Counter, defaultdict
from pathlib import Path

import joblib
import sklearn
from pymongo import UpdateOne
from pymongo.errors import PyMongoError

from app.classifier.base import LABELS
from training import export_to_mongo as ex
from training.train import evaluate, from_params

SERVICE_DIR = Path(__file__).resolve().parents[1]
MODELS_DIR = SERVICE_DIR / "models"
FEEDBACK = "user_feedback"
MAX_DROP = 0.01
FEEDBACK_QUERY = {
    "status": "approved",
    "isCorrect": False,
    "suggestedLabel": {"$in": list(LABELS)},
    "usedInModelVersion": None,  # alan yok ya da null
}


class RetrainError(RuntimeError):
    """Yeniden eğitim yapılamıyor (ana sürüm yok, veri eksik ...)."""


def pending_feedback(db) -> list[dict]:
    projection = {"_id": 1, "messageText": 1, "suggestedLabel": 1}
    return list(db[FEEDBACK].find(FEEDBACK_QUERY, projection).sort("_id", 1))


def plan_samples(feedback: list[dict], known_hashes: set[str]) -> dict:
    """Geri bildirimleri textHash ile tekilleştirir; çelişkili ve zaten bilinen metinleri ayırır."""
    groups: dict[str, list[dict]] = defaultdict(list)
    for record in feedback:
        text = (record.get("messageText") or "").strip()
        if text:
            groups[ex.text_hash(text)].append(record)
    accepted, conflicts, known = [], [], []
    for text_hash, records in groups.items():
        labels = {r["suggestedLabel"] for r in records}
        ids = [str(r["_id"]) for r in records]
        if len(labels) > 1:
            conflicts.append({"textHash": text_hash, "feedbackIds": ids, "labels": sorted(labels)})
        elif text_hash in known_hashes:
            known.append({"textHash": text_hash, "feedbackIds": ids})
        else:
            first = records[0]
            accepted.append({"textHash": text_hash, "text": first["messageText"], "label": first["suggestedLabel"],
                             "feedbackIds": [r["_id"] for r in records]})
    empty = [str(r["_id"]) for r in feedback if not (r.get("messageText") or "").strip()]
    return {"accepted": accepted, "conflicts": conflicts, "alreadyInSamples": known, "emptyText": empty}


def sample_doc(item: dict, version: str) -> dict:
    return {
        "sampleId": f"fb-{item['feedbackIds'][0]}",
        "text": item["text"],
        "label": item["label"],
        "source": "feedback",
        "sourceUrl": None,
        "templateId": None,
        "split": "train",
        "datasetVersion": f"feedback_{version}",
        "textHash": item["textHash"],
        "feedbackId": item["feedbackIds"][0],
    }


def next_version(parent: str, existing: set[str]) -> str:
    major, minor = (int(x) for x in ex.VERSION.fullmatch(parent).groups())
    while f"v{major}.{minor}" in existing or f"v{major}.{minor}" == parent:
        minor += 1
    return f"v{major}.{minor}"


def promote(old: dict, new: dict, max_drop: float = MAX_DROP) -> tuple[bool, list[str]]:
    reasons = [
        f"{name} {old[name]:.4f} → {new[name]:.4f} (en çok {max_drop} düşebilir)"
        for name in ("macroF1", "fraudRecall")
        if new[name] < old[name] - max_drop
    ]
    return not reasons, reasons


def comparison_table(parent: str, old: dict, version: str, new: dict) -> str:
    rows = [f"| Ölçüt (test bölmesi) | {parent} | {version} | Fark |", "|---|---|---|---|"]
    for name in ("macroF1", "fraudRecall"):
        rows.append(f"| {name} | {old[name]:.4f} | {new[name]:.4f} | {new[name] - old[name]:+.4f} |")
    for label in LABELS:
        before, after = old["perClass"][label]["f1-score"], new["perClass"][label]["f1-score"]
        rows.append(f"| {label} F1 | {before:.4f} | {after:.4f} | {after - before:+.4f} |")
    return "\n".join(rows)


def load_split(db, name: str) -> tuple[list[str], list[str], list[dict]]:
    docs = list(db[ex.SAMPLES].find({"split": name}, {"_id": 0, "text": 1, "label": 1, "textHash": 1}).sort("textHash", 1))
    return [d["text"] for d in docs], [d["label"] for d in docs], docs


def run(db, *, dry_run: bool) -> dict:
    parent_doc = db[ex.MODELS].find_one({"isActive": True})
    if not parent_doc:
        raise RetrainError("model_versions'ta aktif sürüm yok: önce export_to_mongo --model ve --activate")
    parent = parent_doc["version"]
    parent_path = MODELS_DIR / parent / "model.joblib"
    if not parent_path.is_file():
        raise RetrainError(f"{parent_path} yok: ana sürümün model dosyası gerekli")

    feedback = pending_feedback(db)
    known = {d["textHash"] for d in db[ex.SAMPLES].find({}, {"_id": 0, "textHash": 1})}
    plan = plan_samples(feedback, known)
    summary = {"parentVersion": parent, "feedbackRead": len(feedback), "accepted": len(plan["accepted"]),
               "conflicts": plan["conflicts"], "alreadyInSamples": plan["alreadyInSamples"],
               "emptyText": plan["emptyText"], "dryRun": dry_run}
    if not plan["accepted"]:
        summary["result"] = "yeni geri bildirim yok, eğitim yapılmadı"
        return summary

    version = next_version(parent, {d["version"] for d in db[ex.MODELS].find({}, {"version": 1})})
    folder = MODELS_DIR / version
    if folder.exists():
        raise RetrainError(f"{folder} zaten var ama model_versions'ta {version} yok (yarım kalmış bir koşu?): "
                           "klasörü inceleyip kaldırın; veritabanına dokunulmadı")
    train_x, train_y, train_docs = load_split(db, "train")
    train_x += [item["text"] for item in plan["accepted"]]
    train_y += [item["label"] for item in plan["accepted"]]
    test_x, test_y, _ = load_split(db, "test")
    val_x, val_y, _ = load_split(db, "val")
    if not test_x or not val_x:
        raise RetrainError("training_samples'ta val ya da test bölmesi yok: önce export_to_mongo --samples")

    hyperparams = parent_doc["hyperparams"]
    params = {"C": hyperparams["C"], "word_ngram": tuple(hyperparams["word_ngram"]), "char_ngram": tuple(hyperparams["char_ngram"])}
    seed = hyperparams.get("seed", 42)
    model = from_params(params, seed).fit(train_x, train_y)
    parent_model = joblib.load(parent_path)
    old = evaluate(test_y, list(parent_model.predict(test_x)))
    new = evaluate(test_y, list(model.predict(test_x)))
    val = evaluate(val_y, list(model.predict(val_x)))
    promoted, reasons = promote(old, new)
    summary.update(version=version, trainSize=len(train_x), testSize=len(test_x), promoted=promoted,
                   blockedBy=reasons, table=comparison_table(parent, old, version, new))
    if dry_run:
        summary["result"] = "dry-run: veritabanına ve models/ altına yazılmadı"
        return summary

    # Yazma sırası (Kişi 4, #204): önce dosyalar, sonra model_versions, en son örnekler ve geri bildirim
    # işaretleri; aktif sürüm en son değişir. Arada bir adım hata verirse geri bildirimler işaretsiz kalır
    # ve bir sonraki koşu onları yeniden okur.
    trained_at = datetime.datetime.now(datetime.timezone.utc)
    feedback_ids = [fid for item in plan["accepted"] for fid in item["feedbackIds"]]
    docs = [sample_doc(item, version) for item in plan["accepted"]]
    train_hash = hashlib.sha256("".join(sorted(ex.text_hash(t) + y for t, y in zip(train_x, train_y))).encode()).hexdigest()
    class_counts = {label: Counter(train_y)[label] for label in LABELS}

    folder.mkdir(parents=True, exist_ok=False)
    joblib.dump(model, folder / "model.joblib")
    metadata = {
        "version": version, "parentVersion": parent, "algorithm": parent_doc["algorithm"], "hyperparams": hyperparams,
        "datasetVersion": parent_doc["datasetVersion"], "datasetHash": train_hash, "feedbackCount": len(feedback_ids),
        "classCounts": {"train": class_counts}, "metrics": {"val": {k: val[k] for k in ("macroF1", "fraudRecall")},
                                                           "test": {k: new[k] for k in ("macroF1", "fraudRecall")}},
        "sklearnVersion": sklearn.__version__, "trainedAt": trained_at.isoformat(timespec="seconds"),
    }
    (folder / "metadata.json").write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    db[ex.MODELS].insert_one({
        "version": version, "parentVersion": parent, "feedbackCount": len(feedback_ids),
        "algorithm": parent_doc["algorithm"], "hyperparams": hyperparams,
        "datasetVersion": parent_doc["datasetVersion"], "datasetHash": train_hash, "classCounts": class_counts,
        "metrics": {"split": "test", "macroF1": new["macroF1"], "fraudRecall": new["fraudRecall"],
                    "perClass": ex.per_class(new["perClass"]), "confusionMatrix": new["confusionMatrix"]["rows"],
                    "val": {k: val[k] for k in ("macroF1", "fraudRecall")}},
        "sklearnVersion": sklearn.__version__, "isActive": False, "trainedAt": trained_at,
    })
    db[ex.SAMPLES].bulk_write(
        [UpdateOne({"textHash": d["textHash"]}, {"$set": d, "$setOnInsert": {"createdAt": trained_at}}, upsert=True) for d in docs],
        ordered=False,
    )
    db[FEEDBACK].update_many({"_id": {"$in": feedback_ids}, "usedInModelVersion": None},
                             {"$set": {"usedInModelVersion": version}})
    if promoted:
        ex.activate(db, version)
    summary["result"] = f"{version} kaydedildi" + (" ve aktif yapıldı" if promoted else ", terfi etmedi (aktif sürüm değişmedi)")
    summary["samplesWritten"] = len(docs)
    return summary


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Onaylı geri bildirimle yeniden eğitim (K1-10)")
    parser.add_argument("--dry-run", action="store_true", help="eğit ve karşılaştır, hiçbir şey yazma")
    args = parser.parse_args(argv)
    try:
        with ex.connect() as client:
            summary = run(client[ex.DB_NAME], dry_run=args.dry_run)
    except (RetrainError, ex.ExportError, OSError) as exc:
        print(f"hata: {exc}", file=sys.stderr)
        return 2
    except PyMongoError as exc:
        print(f"veritabanı hatası: {type(exc).__name__}: {str(exc)[:200]}", file=sys.stderr)
        return 2
    table = summary.pop("table", None)
    print(json.dumps(summary, ensure_ascii=False, default=str, indent=1))
    if table:
        print(table)
    return 0


if __name__ == "__main__":
    sys.exit(main())
