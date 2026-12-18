"""K1-07: risk_score formülü, tetikleyici sıralaması, PatternMatcher ve TfidfLrClassifier."""
import numpy as np
import pytest

from app.classifier.base import LABELS, Trigger
from app.classifier.explain import MAX_TRIGGERS, pattern_candidates, top_triggers
from app.classifier.patterns import PatternMatcher, load_patterns
from app.classifier.risk import MAX_BONUS, pattern_bonus, risk_score
from app.classifier.tfidf_lr import TfidfLrClassifier


def trig(weight, code="URG-001", category="urgency"):
    return Trigger("x", category, weight, code)


@pytest.mark.parametrize(
    ("p", "weights", "expected"),
    [
        (0.0, [], 0),
        (0.5, [], 50),
        (0.5, [0.8], 66),  # +16
        (0.5, [0.8, 0.9], 70),  # toplam 1'de kesilir: +20
        (0.95, [0.9, 0.9], 100),  # 100'de kesilir
        (0.004, [], 0),
        (0.005, [0.02], 1),  # 0,5 + 0,4 = 0,9 → 1
    ],
)
def test_risk_score_formula(p, weights, expected):
    assert risk_score(p, [trig(w) for w in weights]) == expected


def test_bonus_is_capped():
    assert pattern_bonus([trig(0.9)] * 5) == MAX_BONUS
    assert pattern_bonus([]) == 0


@pytest.mark.parametrize("p", [-0.1, 1.01])
def test_risk_score_rejects_bad_probability(p):
    with pytest.raises(ValueError, match="0-1"):
        risk_score(p, [])


def test_top_triggers_sorts_by_weight_then_code_and_limits():
    triggers = [trig(0.3, "URG-001"), trig(0.9, "CRED-009"), trig(0.9, "CRED-001")] + [trig(0.1, f"LINK-{i:03d}") for i in range(10)]
    top = top_triggers(triggers)
    assert len(top) == MAX_TRIGGERS
    assert [t.pattern_code for t in top[:3]] == ["CRED-001", "CRED-009", "URG-001"]


RECORDS = [
    {"code": "URG-002", "categorySlug": "urgency", "type": "regex", "pattern": r"hesabiniz\s+bloke", "weight": 0.8, "isActive": True},
    {"code": "CRED-001", "categorySlug": "credential-request", "type": "keyword", "pattern": "şifre", "weight": 0.9, "isActive": True},
    {"code": "LINK-001", "categorySlug": "suspicious-link", "type": "regex", "pattern": r"https?://\S+", "weight": 0.2, "isActive": False},
]


def test_matcher_returns_original_text_and_skips_inactive():
    matcher = PatternMatcher(load_patterns(RECORDS))
    found = matcher.find("HESABINIZ BLOKE oldu, ŞİFRE gönderin http://ornek.com")
    assert [(t.pattern_code, t.term, t.category) for t in found] == [
        ("URG-002", "HESABINIZ BLOKE", "urgency"),
        ("CRED-001", "ŞİFRE", "credential-request"),
    ]


def test_pattern_candidates_skip_tokens_and_covered_words():
    patterns = load_patterns(RECORDS)
    features = [("sifre", 2.0), ("<URL>", 1.5), ("00", 1.2), ("bonusu", 1.0)]
    assert pattern_candidates(features, patterns) == [("bonusu", 1.0)]


class FakeModel:
    """predict_proba'yı sabit döndüren model: sınıf sırası bilerek alfabetik (sklearn gibi)."""

    classes_ = np.array(["advertisement", "fraud", "normal"])

    def __init__(self, probabilities):
        self.row = [probabilities[c] for c in self.classes_]

    def predict_proba(self, texts):
        return np.array([self.row for _ in texts])


def test_classifier_combines_probabilities_and_patterns():
    model = FakeModel({"normal": 0.2, "advertisement": 0.1, "fraud": 0.7})
    classifier = TfidfLrClassifier(model, load_patterns(RECORDS), "v1.0")
    prediction = classifier.predict("Hesabiniz bloke, sifre gonderin")
    assert prediction.label == "fraud"
    assert prediction.probabilities == pytest.approx({"normal": 0.2, "advertisement": 0.1, "fraud": 0.7})
    assert set(prediction.probabilities) == set(LABELS)
    assert prediction.risk_score == 90  # 70 + 20 (0,8 + 0,9 > 1)
    assert [t.pattern_code for t in prediction.triggers] == ["CRED-001", "URG-002"]
    assert prediction.model_version == "v1.0"


def test_classifier_without_triggers_uses_model_only():
    classifier = TfidfLrClassifier(FakeModel({"normal": 0.9, "advertisement": 0.08, "fraud": 0.02}), load_patterns(RECORDS), "v1.0")
    prediction = classifier.predict("Aksam yemege geliyorum")
    assert (prediction.label, prediction.risk_score, prediction.triggers) == ("normal", 2, [])


def test_classifier_rejects_wrong_classes_and_empty_version():
    model = FakeModel({"normal": 0.5, "advertisement": 0.5, "fraud": 0.0})
    model.classes_ = np.array(["ham", "spam", "normal"])
    with pytest.raises(ValueError, match="sınıf"):
        TfidfLrClassifier(model, [], "v1.0")
    with pytest.raises(ValueError, match="model_version"):
        TfidfLrClassifier(FakeModel({"normal": 1.0, "advertisement": 0.0, "fraud": 0.0}), [], "")
