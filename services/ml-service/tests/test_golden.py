"""K1-11: altın küme regresyon testi.

tests/golden_messages.json içindeki mesajlar gerçek modelle (models/v1.0) sınıflandırılır;
beklenen etiket ve risk_score aralığı denetlenir. Model dosyası git'e girmediği için
model yoksa test atlanır. reports/golden-deviations.md'de belgelenen sapmalar xfail'dir:
model düzelirse XPASS olarak görünür ve listeden çıkarılmaları gerektiği anlaşılır.
"""
import json
from pathlib import Path

import pytest

from app.classifier.patterns import load_pattern_file
from app.classifier.tfidf_lr import TfidfLrClassifier, load_model

ROOT = Path(__file__).resolve().parents[1]
GOLDEN = json.loads((ROOT / "tests" / "golden_messages.json").read_text(encoding="utf-8"))
MODEL_DIR = ROOT / "models"
VERSION = GOLDEN["modelVersion"]
HAS_MODEL = (MODEL_DIR / VERSION / "model.joblib").exists()
LABELS = {"normal", "advertisement", "fraud"}


def _params():
    known = set(GOLDEN["knownDeviations"])
    for m in GOLDEN["messages"]:
        marks = [pytest.mark.xfail(reason="golden-deviations.md", strict=False)] if m["id"] in known else []
        yield pytest.param(m, id=m["id"], marks=marks)


@pytest.fixture(scope="module")
def classifier():
    if not HAS_MODEL:
        pytest.skip(f"models/{VERSION} yok")
    return TfidfLrClassifier(load_model(MODEL_DIR, VERSION), load_pattern_file(), VERSION)


def test_golden_file_shape():
    msgs = GOLDEN["messages"]
    assert 20 <= len(msgs) <= 30
    assert len({m["id"] for m in msgs}) == len(msgs)
    assert len({m["text"] for m in msgs}) == len(msgs)
    assert {m["expectedLabel"] for m in msgs} == LABELS
    for m in msgs:
        assert 0 <= m["minRiskScore"] <= m["maxRiskScore"] <= 100
    assert set(GOLDEN["knownDeviations"]) <= {m["id"] for m in msgs}


@pytest.mark.parametrize("msg", list(_params()))
def test_golden_message(classifier, msg):
    p = classifier.predict(msg["text"])
    label = getattr(p.label, "name", p.label)
    assert label == msg["expectedLabel"]
    assert msg["minRiskScore"] <= p.risk_score <= msg["maxRiskScore"]
