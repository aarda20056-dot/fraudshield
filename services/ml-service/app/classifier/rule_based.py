"""Kural tabanlı geçici sınıflandırıcı: MODEL_BACKEND=stub (K1-03).

Gerçek model (K1-06, K1-08) gelene kadar servisin uçtan uca çalışmasını sağlar.
Olasılıklar sabittir; asıl amaç sözleşmeye uyan, tetikleyicileri pattern_code
taşıyan yanıtlar üretmektir. Risk formülünün kesin hali K1-07'de yazılır.
"""
from __future__ import annotations

import re
from pathlib import Path

from .base import BaseClassifier, Prediction, Trigger
from .normalize import normalize
from .patterns import DEFAULT_PATH, Pattern, load_pattern_file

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
MAX_BONUS = 20  # risk_score'a kalıplardan gelen en büyük ek (K1-07 ile aynı üst sınır)


class RuleBasedClassifier(BaseClassifier):
    model_version = MODEL_VERSION

    def __init__(self, patterns: list[Pattern] | None = None, path: Path = DEFAULT_PATH):
        self.patterns = patterns if patterns is not None else load_pattern_file(path)
        if not self.patterns:
            raise ValueError("etkin kalıp yok")

    def find_triggers(self, text: str) -> list[Trigger]:
        norm = normalize(text)
        triggers = []
        for p in self.patterns:
            m = p.regex.search(norm)
            if m and m.end() > m.start():
                triggers.append(Trigger(text[m.start() : m.end()], p.category_slug, p.weight, p.code))
        return triggers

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
        bonus = round(MAX_BONUS * min(1.0, total))
        risk_score = min(100, round(100 * probabilities["fraud"]) + bonus)
        return Prediction(label, dict(probabilities), risk_score, MODEL_VERSION, triggers)
