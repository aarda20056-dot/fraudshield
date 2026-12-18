"""TF-IDF + Logistic Regression sınıflandırıcısı: tahmin yolu (K1-07).

Model (training/train.py, model.joblib) olasılıkları, kalıplar tetikleyicileri verir; risk_score
ikisinden hesaplanır (risk.py). Dosyadan ve MongoDB'den yükleme, sağlık durumu ve
MODEL_BACKEND=real bağlantısı K1-08'dedir; bu sınıf hazır model nesnesi ve kalıp listesi alır.
"""

from __future__ import annotations

from .base import LABELS, BaseClassifier, Prediction
from .explain import top_triggers
from .patterns import Pattern, PatternMatcher
from .risk import risk_score


class TfidfLrClassifier(BaseClassifier):
    def __init__(self, model, patterns: list[Pattern], model_version: str):
        if set(model.classes_) != set(LABELS):
            raise ValueError(f"model sınıfları {list(model.classes_)}; beklenen {list(LABELS)}")
        if not model_version:
            raise ValueError("model_version boş")
        self.model = model
        self.matcher = PatternMatcher(patterns)
        self.model_version = model_version

    def probabilities(self, text: str) -> dict[str, float]:
        row = self.model.predict_proba([text])[0]
        return {label: float(p) for label, p in zip(self.model.classes_, row)}

    def predict(self, text: str) -> Prediction:
        probabilities = self.probabilities(text)
        label = max(LABELS, key=lambda name: probabilities[name])
        triggers = top_triggers(self.matcher.find(text))
        return Prediction(label, probabilities, risk_score(probabilities["fraud"], triggers), self.model_version, triggers)
