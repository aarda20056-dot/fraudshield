"""risk_score hesabı (K1-07).

    risk_score = min(100, round(100 * P(fraud) + bonus))
    bonus      = 20 * min(1, eşleşen kalıpların ağırlık toplamı)

P(fraud) modelin fraud olasılığıdır. bonus kalıp eşleşmelerinden gelir ve en çok +20'dir: tek bir
0,8 ağırlıklı kalıp +16, toplamı 1'i geçen kalıplar +20 ekler.

Bu serviste riskLevel yoktur. Bantlar gateway'de settings eşiklerinden hesaplanır
(risk.mediumThreshold 40, risk.highThreshold 70). Bağlantı sonucu ve ihbar edilmiş numara da
burada değil, gateway'de birleştirilir (docs/grpc-contract.md).
"""

from __future__ import annotations

from collections.abc import Iterable

from .base import Trigger

MAX_BONUS = 20


def pattern_bonus(triggers: Iterable[Trigger]) -> float:
    """0-20 arası ek puan: ağırlık toplamı 1'de kesilir."""
    return MAX_BONUS * min(1.0, sum(t.weight for t in triggers))


def risk_score(p_fraud: float, triggers: Iterable[Trigger]) -> int:
    if not 0.0 <= p_fraud <= 1.0:
        raise ValueError(f"P(fraud) 0-1 dışında: {p_fraud}")
    return min(100, round(100 * p_fraud + pattern_bonus(triggers)))
