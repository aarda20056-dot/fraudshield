"""K1-09: export_to_mongo.py dönüşümleri ve kuralları (MongoDB gerekmez; sahte koleksiyon)."""
import datetime
import json

import pytest

from training import export_to_mongo as ex

ROW = {"sample_id": "syn-000001", "text": "Kargonuz teslim edilemedi", "label": "fraud", "source": "synthetic",
       "split": "train", "template": "kargo-01", "url": ""}


def test_sample_doc_maps_columns_to_camel_case():
    doc = ex.sample_doc(ROW, "dataset_v1")
    assert doc == {
        "sampleId": "syn-000001", "text": ROW["text"], "label": "fraud", "source": "synthetic", "sourceUrl": None,
        "templateId": "kargo-01", "split": "train", "datasetVersion": "dataset_v1", "textHash": doc["textHash"],
    }
    assert len(doc["textHash"]) == 64 and doc["textHash"] == ex.text_hash("KARGONUZ teslim edilemedi")


@pytest.mark.parametrize(("field", "value", "message"), [
    ("label", "spam", "etiket"), ("source", "web", "kaynak"), ("split", "dev", "bölme"), ("text", "  ", "boş"),
])
def test_sample_doc_rejects_bad_values(field, value, message):
    with pytest.raises(ex.ExportError, match=message):
        ex.sample_doc({**ROW, field: value}, "dataset_v1")


def write_csv(path, rows):
    import csv

    with open(path, "w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(ROW))
        writer.writeheader()
        writer.writerows(rows)


def test_read_samples_uses_file_name_as_version_and_refuses_hash_collisions(tmp_path):
    path = tmp_path / "dataset_v9.csv"
    write_csv(path, [ROW, {**ROW, "sample_id": "syn-000002", "text": "Baska bir mesaj"}])
    version, docs = ex.read_samples(path)
    assert version == "dataset_v9" and [d["sampleId"] for d in docs] == ["syn-000001", "syn-000002"]
    write_csv(path, [ROW, {**ROW, "sample_id": "syn-000002", "text": "kargonuz TESLIM edilemedi"}])
    with pytest.raises(ex.ExportError, match="aynı textHash"):
        ex.read_samples(path)


def test_sample_ops_upsert_on_text_hash_and_keep_created_at():
    now = datetime.datetime(2026, 12, 18, tzinfo=datetime.timezone.utc)
    op = ex.sample_ops([ex.sample_doc(ROW, "dataset_v1")], now)[0]
    assert op._filter == {"textHash": ex.text_hash(ROW["text"])}
    assert op._doc["$setOnInsert"] == {"createdAt": now} and "createdAt" not in op._doc["$set"]
    assert op._upsert is True


METADATA = {
    "version": "v1.0", "algorithm": "TF-IDF + LR", "hyperparams": {"C": 10.0}, "datasetVersion": "dataset_v1",
    "datasetHash": "ab" * 32, "classCounts": {"train": {"normal": 3, "advertisement": 2, "fraud": 1}, "val": {}, "test": {}},
    "sklearnVersion": "1.9.1", "trainedAt": "2026-12-18T15:00:00+00:00",
}
REPORT = {"precision": 0.9, "recall": 0.8, "f1-score": 0.85, "support": 10}
METRICS = {
    "version": "v1.0", "datasetVersion": "dataset_v1", "val": {"macroF1": 0.93, "fraudRecall": 0.79},
    "test": {"macroF1": 0.9, "fraudRecall": 0.7, "perClass": {k: REPORT for k in ("normal", "advertisement", "fraud")},
             "confusionMatrix": {"labels": ["normal", "advertisement", "fraud"], "rows": [[1, 0, 0], [0, 1, 0], [0, 0, 1]]}},
}


def test_model_doc_matches_data_model_fields():
    doc = ex.model_doc(METADATA, METRICS)
    assert doc["classCounts"] == {"normal": 3, "advertisement": 2, "fraud": 1}
    assert doc["metrics"]["macroF1"] == 0.9 and doc["metrics"]["confusionMatrix"] == [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
    assert doc["metrics"]["perClass"][2] == {"label": "fraud", "precision": 0.9, "recall": 0.8, "f1": 0.85, "support": 10}
    assert isinstance(doc["trainedAt"], datetime.datetime) and "isActive" not in doc


def test_model_doc_refuses_metrics_of_another_version():
    with pytest.raises(ex.ExportError, match="ait değil"):
        ex.model_doc(METADATA, {**METRICS, "version": "v1.1"})


def test_real_metrics_file_maps_without_error():
    metrics = json.loads((ex.SERVICE_DIR / "reports" / "metrics-v1.json").read_text(encoding="utf-8"))
    doc = ex.model_doc({**METADATA, "datasetVersion": metrics["datasetVersion"]}, metrics)
    assert doc["metrics"]["macroF1"] == metrics["test"]["macroF1"]


class Result:
    def __init__(self, matched=0, modified=0, deleted=0):
        self.matched_count, self.modified_count, self.deleted_count = matched, modified, deleted


class FakeModels:
    def __init__(self, docs):
        self.docs = docs

    def count_documents(self, query):
        return sum(d["version"] == query["version"] for d in self.docs)

    def find(self, query, projection):
        return [d for d in self.docs if d["isActive"] and d["version"] != query["version"]["$ne"]]

    def update_many(self, query, update):
        for d in self.find(query, None):
            d["isActive"] = False

    def update_one(self, query, update):
        if any(d["isActive"] for d in self.docs):
            raise AssertionError("eski aktif sürüm önce pasif olmalı")
        next(d for d in self.docs if d["version"] == query["version"])["isActive"] = True


def test_activate_deactivates_previous_first():
    db = {ex.MODELS: FakeModels([{"version": "v1.0", "isActive": True}, {"version": "v1.1", "isActive": False}])}
    assert ex.activate(db, "v1.1") == {"active": "v1.1", "deactivated": ["v1.0"]}
    assert [d["isActive"] for d in db[ex.MODELS].docs] == [False, True]
    with pytest.raises(ex.ExportError, match="yok"):
        ex.activate(db, "v2.0")


class FakeSamples:
    def update_one(self, query, update):
        return Result(matched=int(query["sampleId"] == "syn-000001"), modified=1)

    def delete_one(self, query):
        return Result(deleted=int(query["sampleId"] == "syn-000001"))


def test_fix_label_and_delete_need_an_existing_sample():
    db = {ex.SAMPLES: FakeSamples()}
    assert ex.fix_label(db, "syn-000001", "normal")["label"] == "normal"
    with pytest.raises(ex.ExportError, match="etiket"):
        ex.fix_label(db, "syn-000001", "spam")
    with pytest.raises(ex.ExportError, match="yok"):
        ex.delete_sample(db, "syn-999999")


@pytest.mark.parametrize("argv", [
    ["--samples", "../../.env"], ["--model", "data/processed/dataset_v1.csv"], ["--verify", "/etc/passwd"],
    ["--activate", "v1.0/../x"],
])
def test_main_refuses_paths_outside_and_bad_versions(argv, capsys, monkeypatch):
    monkeypatch.setenv("MONGO_URI", "mongodb://unused")
    assert ex.main(argv) == 2
    assert "hata:" in capsys.readouterr().err


def test_main_needs_mongo_uri(capsys, monkeypatch):
    monkeypatch.delenv("MONGO_URI", raising=False)
    assert ex.main(["--activate", "v1.0"]) == 2
    assert "MONGO_URI" in capsys.readouterr().err
