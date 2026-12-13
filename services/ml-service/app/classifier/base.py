"""Sınıflandırıcı arayüzü (K1-03).

Sunucu yalnızca bu arayüzü bilir. MODEL_BACKEND=stub iken RuleBasedClassifier,
K1-08'den sonra MODEL_BACKEND=real iken gerçek model bu arayüzün arkasında durur.
riskLevel burada yoktur: bantları gateway hesaplar (docs/grpc-contract.md).
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field

LABELS = ("normal", "advertisement", "fraud")


@dataclass(frozen=True)
class Trigger:
    term: str  # orijinal metinde eşleşen parça
    category: str  # kalıbın categorySlug değeri
    weight: float  # 0-1
    pattern_code: str  # kalıbın code değeri, ör. URG-001


@dataclass(frozen=True)
class Prediction:
    label: str  # normal | advertisement | fraud
    probabilities: dict[str, float]  # anahtarlar LABELS, toplamı 1
    risk_score: int  # 0-100
    model_version: str
    triggers: list[Trigger] = field(default_factory=list)

    def __post_init__(self) -> None:
        if self.label not in LABELS:
            raise ValueError(f"bilinmeyen etiket: {self.label}")
        if set(self.probabilities) != set(LABELS):
            raise ValueError("probabilities anahtarları normal, advertisement, fraud olmalı")
        if not 0 <= self.risk_score <= 100:
            raise ValueError(f"risk_score 0-100 dışında: {self.risk_score}")


class BaseClassifier(ABC):
    model_version: str

    @abstractmethod
    def predict(self, text: str) -> Prediction:
        """Boş olmayan, en çok 2.000 karakterlik metni sınıflandırır."""
