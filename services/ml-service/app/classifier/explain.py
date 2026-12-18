"""Tetikleyicilerin sıralanması ve kalıp adayları (K1-07).

Kullanıcıya gösterilen açıklama kalıp eşleşmeleridir (tetikleyiciler). Logistic Regression
katsayıları kullanıcıya gösterilmez; yalnızca kalıp listesinde eksik kalan sözcükleri bulmak için
kullanılır (training/risk_report.py).
"""

from __future__ import annotations

from collections.abc import Iterable

from .base import Trigger
from .patterns import Pattern

MAX_TRIGGERS = 8


def top_triggers(triggers: Iterable[Trigger], limit: int = MAX_TRIGGERS) -> list[Trigger]:
    """Ağırlığa göre azalan, eşitlikte pattern_code sırasıyla en çok limit tetikleyici."""
    return sorted(triggers, key=lambda t: (-t.weight, t.pattern_code))[:limit]


def fraud_features(model, n: int = 20) -> list[tuple[str, float]]:
    """Pipeline'daki LR'nin fraud sınıfı için en yüksek katsayılı n kelime / kelime ikilisi."""
    classes = list(model.named_steps["clf"].classes_)
    coef = model.named_steps["clf"].coef_[classes.index("fraud")]
    names = model.named_steps["features"].get_feature_names_out()
    words = [(name.removeprefix("word__"), float(c)) for name, c in zip(names, coef) if name.startswith("word__")]
    return sorted(words, key=lambda item: -item[1])[:n]


def pattern_candidates(features: Iterable[tuple[str, float]], patterns: Iterable[Pattern]) -> list[tuple[str, float]]:
    """Hiçbir etkin kalıbın yakalamadığı özellikler: kalıp listesine eklenmek için aday.

    Model belirteçleri (<URL>, <AMOUNT> ...) ve rakam yerine geçen 0'lar kalıp olamaz, atlanır.
    """
    patterns = list(patterns)
    result = []
    for feature, weight in features:
        if "<" in feature or not any(ch.isalpha() for ch in feature):
            continue
        if not any(p.regex.search(feature) for p in patterns):
            result.append((feature, weight))
    return result
