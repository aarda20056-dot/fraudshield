"""Kural tabanlı geçici sınıflandırıcı: MODEL_BACKEND=stub (K1-03).

Gerçek model (K1-06, K1-08) gelene kadar servisin uçtan uca çalışmasını sağlar.
Olasılıklar sabittir; asıl amaç sözleşmeye uyan, tetikleyicileri pattern_code
taşıyan yanıtlar üretmektir. risk_score, gerçek modelle aynı formülle hesaplanır (risk.py).
"""
from __future__ import annotations

import re
from pathlib import Path

from .base import BaseClassifier, Prediction, Trigger
from .normalize import normalize
from .explain import top_triggers
from .patterns import DEFAULT_PATH, Pattern, PatternMatcher, load_pattern_file
from .risk import risk_score

MODEL_VERSION = "stub-0.1"

# Etiket başına sabit olasılıklar.
PROBABILITIES = {
    "normal": {"normal": 0.85, "advertisement": 0.10, "fraud": 0.05},
    "advertisement": {"normal": 0.10, "advertisement": 0.80, "fraud": 0.10},
    "fraud": {"normal": 0.05, "advertisement": 0.10, "fraud": 0.85},
}

# Ticari tanıtım işaretleri (normalize metinde). Bunlar dolandırıcılık kalıbı değildir,
# scam_patterns'a girmez; yalnızca stub'ın advertisement ile normal'i ayırması içindir.
AD_MARKERS = re.compile(
    r"\bindirim|\bkampanya|\btaksit|\bfirsat|\bkupon|\bkargo bedava|\bmersis"
    r"|\bret\s+yaz|\bsms\s+iptal|\biptal\s+icin|\bcikmak\s+icin|\bcikis\s*:"
    r"|%\s?\d+|\d+\s?%"
)

FRAUD_MAX_WEIGHT = 0.8  # tek bir güçlü kalıp yeter
FRAUD_TOTAL_WEIGHT = 1.0  # ya da zayıf kalıpların toplamı


class RuleBasedClassifier(BaseClassifier):
    model_version = MODEL_VERSION

    def __init__(self, patterns: list[Pattern] | None = None, path: Path = DEFAULT_PATH):
        self.patterns = patterns if patterns is not None else load_pattern_file(path)
        if not self.patterns:
            raise ValueError("etkin kalıp yok")
        self.matcher = PatternMatcher(self.patterns)

    def find_triggers(self, text: str) -> list[Trigger]:
        return self.matcher.find(text)

    def predict(self, text: str) -> Prediction:
        triggers = self.find_triggers(text)
        total = sum(t.weight for t in triggers)
        strongest = max((t.weight for t in triggers), default=0.0)
        if strongest >= FRAUD_MAX_WEIGHT or total >= FRAUD_TOTAL_WEIGHT:
            label = "fraud"
        elif AD_MARKERS.search(normalize(text)):
            label = "advertisement"
        else:
            label = "normal"
        probabilities = PROBABILITIES[label]
        triggers = top_triggers(triggers)
        return Prediction(label, dict(probabilities), risk_score(probabilities["fraud"], triggers), MODEL_VERSION, triggers)
