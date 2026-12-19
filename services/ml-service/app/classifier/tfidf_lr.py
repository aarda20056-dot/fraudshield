"""TF-IDF + Logistic Regression sınıflandırıcısı (K1-07 tahmin yolu, K1-08 dosyadan yükleme).

Model (training/train.py, model.joblib) olasılıkları, kalıplar tetikleyicileri verir; risk_score
ikisinden hesaplanır (risk.py). Model servis açılırken bir kez yüklenir (load_model), her istekte
yeniden yüklenmez. joblib dosyası pickle'dır: yalnızca kendi eğittiğimiz, MODEL_DIR altındaki
dosya yüklenir; sürüm adı v<sayı>.<sayı> olmak zorundadır (yol dışına çıkılamaz).
"""

from __future__ import annotations

import json
import re
from pathlib import Path

from .base import LABELS, BaseClassifier, Prediction
from .explain import top_triggers
from .patterns import Pattern, PatternMatcher
from .risk import risk_score


VERSION = re.compile(r"v\d+\.\d+")  # model_versions.version, ör. v1.0


class ModelLoadError(RuntimeError):
    """Model dosyası yüklenemedi; servis açılmaz."""


def load_model(model_dir: Path, version: str):
    """models/<version>/model.joblib dosyasını ve metadata.json'u denetleyip modeli döndürür."""
    import joblib
    import sklearn

    if not VERSION.fullmatch(version or ""):
        raise ModelLoadError(f"MODEL_VERSION {version!r}: v<sayı>.<sayı> biçiminde olmalı (ör. v1.0)")
    folder = Path(model_dir) / version
    model_path, metadata_path = folder / "model.joblib", folder / "metadata.json"
    for path in (model_path, metadata_path):
        if not path.is_file():
            raise ModelLoadError(f"{path} yok (model git'e girmez: python -m training.train ya da paylaşılan dosya)")
    metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    if metadata.get("version") != version:
        raise ModelLoadError(f"{metadata_path}: version {metadata.get('version')!r}, beklenen {version!r}")
    if metadata.get("sklearnVersion") != sklearn.__version__:
        raise ModelLoadError(
            f"model scikit-learn {metadata.get('sklearnVersion')} ile eğitildi, serviste {sklearn.__version__} var"
        )
    try:
        return joblib.load(model_path)
    except Exception as exc:  # bozuk ya da uyumsuz dosya
        raise ModelLoadError(f"{model_path} açılamadı: {type(exc).__name__}") from exc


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
        return {str(label): float(p) for label, p in zip(self.model.classes_, row)}  # numpy str değil, düz str

    def predict(self, text: str) -> Prediction:
        probabilities = self.probabilities(text)
        label = max(LABELS, key=lambda name: probabilities[name])
        triggers = top_triggers(self.matcher.find(text))
        return Prediction(label, probabilities, risk_score(probabilities["fraud"], triggers), self.model_version, triggers)
