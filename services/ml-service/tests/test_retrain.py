"""K1-10: retrain.py kuralları ve uçtan uca akış (sahte MongoDB, küçük model; gerçek veri gerekmez)."""
import copy
import json

import joblib
import pytest

from training import export_to_mongo as ex
from training import retrain as rt
from training.train import build_pipeline


def matches(doc: dict, query: dict) -> bool:
    for key, cond in query.items():
        value = doc.get(key)
        if isinstance(cond, dict):
            if "$in" in cond and value not in cond["$in"]:
                return False
            if "$ne" in cond and value == cond["$ne"]:
                return False
        elif cond is None:
            if value is not None:
                return False
        elif value != cond:
            return False
    return True


class Cursor(list):
    def sort(self, key, direction=1):
        return Cursor(sorted(self, key=lambda d: str(d.get(key)), reverse=direction == -1))


class FakeCollection:
    def __init__(self, docs=()):
        self.docs = [dict(d) for d in docs]

    def find(self, query=None, projection=None):
        return Cursor(copy.deepcopy(d) for d in self.docs if matches(d, query or {}))

    def find_one(self, query):
        found = self.find(query)
        return found[0] if found else None

    def count_documents(self, query):
        return len(self.find(query))

    def update_many(self, query, update):
        for d in self.docs:
            if matches(d, query):
                d.update(update["$set"])

    def update_one(self, query, update):
        for d in self.docs:
            if matches(d, query):
                d.update(update["$set"])
                return

    def insert_one(self, doc):
        self.docs.append(dict(doc))

    def bulk_write(self, ops, ordered=False):
        for op in ops:
            existing = next((d for d in self.docs if matches(d, op._filter)), None)
            if existing is None:
                self.docs.append({**op._filter, **op._doc["$set"], **op._doc.get("$setOnInsert", {})})
            else:
                existing.update(op._doc["$set"])


TEXTS = {
    "normal": ["Aksam yemege geliyor musun", "Toplanti saat ucte basliyor", "Annen aradi seni sordu", "Yarin okula birlikte gidelim"],
    "advertisement": ["Tum urunlerde yuzde elli indirim firsati", "Yeni sezon kampanyasi magazalarda basladi", "Hafta sonuna ozel kargo bedava", "Uyelere ozel puan kampanyasi"],
    "fraud": ["Kargonuz teslim edilemedi linke tiklayin", "Hesabiniz bloke oldu sifrenizi girin", "Odulunuzu almak icin kart bilgilerinizi girin", "Vergi iadeniz icin iban bilgisi gonderin"],
}


def sample(text, label, split):
    return {"text": text, "label": label, "split": split, "source": "synthetic", "textHash": ex.text_hash(text)}


@pytest.fixture()
def world(tmp_path, monkeypatch):
    samples = []
    for label, texts in TEXTS.items():
        for i, text in enumerate(texts):
            samples.append(sample(text, label, "train"))
            samples.append(sample(f"{text} lutfen", label, "val" if i % 2 else "test"))
    monkeypatch.setattr(rt, "MODELS_DIR", tmp_path)
    hyper = {"C": 10.0, "word_ngram": [1, 1], "char_ngram": [3, 5], "seed": 42}
    model = build_pipeline(c=10.0, word_ngram=(1, 1), char_ngram=(3, 5)).fit(
        [s["text"] for s in samples if s["split"] == "train"], [s["label"] for s in samples if s["split"] == "train"])
    (tmp_path / "v1.0").mkdir()
    joblib.dump(model, tmp_path / "v1.0" / "model.joblib")
    feedback = [
        {"_id": f"a{i:02d}", "status": "approved", "isCorrect": False, "suggestedLabel": "fraud",
         "messageText": f"Paketiniz gumrukte bekliyor odeme yapin {i}", "usedInModelVersion": None}
        for i in range(10)
    ]
    feedback += [{"_id": f"p{i}", "status": "pending", "isCorrect": False, "suggestedLabel": "fraud", "messageText": f"bekleyen {i}"} for i in range(3)]
    feedback += [{"_id": f"r{i}", "status": "rejected", "isCorrect": False, "suggestedLabel": "normal", "messageText": f"reddedilen {i}"} for i in range(2)]
    feedback.append({"_id": "c0", "status": "approved", "isCorrect": True, "suggestedLabel": None, "messageText": "dogru bulunmus"})
    return {
        ex.SAMPLES: FakeCollection(samples),
        ex.MODELS: FakeCollection([{"version": "v1.0", "isActive": True, "algorithm": "TF-IDF + LR", "hyperparams": hyper,
                                    "datasetVersion": "dataset_v1"}]),
        rt.FEEDBACK: FakeCollection(feedback),
    }


def count_feedback_samples(db):
    return db[ex.SAMPLES].count_documents({"source": "feedback"})


def test_dry_run_trains_and_compares_but_writes_nothing(world, tmp_path):
    before = copy.deepcopy([c.docs for c in world.values()])
    summary = rt.run(world, dry_run=True)
    assert summary["feedbackRead"] == 10 and summary["accepted"] == 10 and summary["version"] == "v1.1"
    assert "| macroF1 |" in summary["table"]
    assert [c.docs for c in world.values()] == before
    assert not (tmp_path / "v1.1").exists()


def test_run_takes_only_the_10_approved_and_is_idempotent(world, tmp_path):
    summary = rt.run(world, dry_run=False)
    assert summary["samplesWritten"] == 10 and count_feedback_samples(world) == 10
    used = {d["_id"]: d.get("usedInModelVersion") for d in world[rt.FEEDBACK].docs}
    assert {k for k, v in used.items() if v == "v1.1"} == {f"a{i:02d}" for i in range(10)}
    assert all(v is None for k, v in used.items() if not k.startswith("a"))
    doc = world[ex.SAMPLES].find_one({"source": "feedback"})
    assert doc["split"] == "train" and doc["feedbackId"].startswith("a") and doc["sampleId"].startswith("fb-")
    model = world[ex.MODELS].find_one({"version": "v1.1"})
    assert model["parentVersion"] == "v1.0" and model["feedbackCount"] == 10 and "trainedAt" in model
    assert world[ex.MODELS].count_documents({"isActive": True}) == 1
    assert json.loads((tmp_path / "v1.1" / "metadata.json").read_text(encoding="utf-8"))["parentVersion"] == "v1.0"

    again = rt.run(world, dry_run=False)
    assert again["feedbackRead"] == 0 and count_feedback_samples(world) == 10
    assert world[ex.MODELS].count_documents({}) == 2  # eski sürüm silinmez


def test_plan_separates_conflicts_and_known_texts():
    feedback = [
        {"_id": 1, "messageText": "Ayni metin", "suggestedLabel": "fraud"},
        {"_id": 2, "messageText": "AYNI metin", "suggestedLabel": "normal"},
        {"_id": 3, "messageText": "Bilinen metin", "suggestedLabel": "fraud"},
        {"_id": 4, "messageText": "Yeni metin", "suggestedLabel": "fraud"},
        {"_id": 5, "messageText": "yeni METIN", "suggestedLabel": "fraud"},
        {"_id": 6, "messageText": "  ", "suggestedLabel": "fraud"},
    ]
    plan = rt.plan_samples(feedback, {ex.text_hash("Bilinen metin")})
    assert plan["conflicts"][0]["labels"] == ["fraud", "normal"]
    assert plan["alreadyInSamples"][0]["feedbackIds"] == ["3"]
    assert [a["feedbackIds"] for a in plan["accepted"]] == [[4, 5]]
    assert plan["emptyText"] == ["6"]


@pytest.mark.parametrize(("old", "new", "ok"), [
    ({"macroF1": 0.90, "fraudRecall": 0.70}, {"macroF1": 0.891, "fraudRecall": 0.70}, True),
    ({"macroF1": 0.90, "fraudRecall": 0.70}, {"macroF1": 0.95, "fraudRecall": 0.68}, False),
    ({"macroF1": 0.90, "fraudRecall": 0.70}, {"macroF1": 0.88, "fraudRecall": 0.80}, False),
])
def test_promotion_rule_allows_at_most_one_point_drop(old, new, ok):
    assert rt.promote(old, new)[0] is ok


def test_next_version_skips_existing():
    assert rt.next_version("v1.0", {"v1.0"}) == "v1.1"
    assert rt.next_version("v1.0", {"v1.0", "v1.1", "v1.2"}) == "v1.3"


def snapshot(db):
    return copy.deepcopy([c.docs for c in db.values()])


def test_existing_model_folder_stops_before_any_database_write(world, tmp_path):
    (tmp_path / "v1.1").mkdir()  # yarım kalmış bir koşudan kalan klasör
    before = snapshot(world)
    with pytest.raises(rt.RetrainError, match="zaten var"):
        rt.run(world, dry_run=False)
    assert snapshot(world) == before


def test_failed_model_insert_leaves_feedback_unmarked(world, monkeypatch):
    def boom(doc):
        raise RuntimeError("insert_one başarısız")
    monkeypatch.setattr(world[ex.MODELS], "insert_one", boom)
    with pytest.raises(RuntimeError):
        rt.run(world, dry_run=False)
    assert all(d.get("usedInModelVersion") is None for d in world[rt.FEEDBACK].docs)
    assert count_feedback_samples(world) == 0


def test_run_needs_an_active_version(world):
    world[ex.MODELS].docs[0]["isActive"] = False
    with pytest.raises(rt.RetrainError, match="aktif sürüm yok"):
        rt.run(world, dry_run=True)
