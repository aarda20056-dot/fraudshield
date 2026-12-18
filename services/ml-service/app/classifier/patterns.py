"""scam_patterns kalıp listesini yükler ve doğrular (K1-03).

Kayıt biçimi decisions §13.3 ile birebir: {code, categorySlug, type, pattern, weight, isActive}.
K1-03'te kaynak yerel dosyadır (patterns/scam_patterns.json); K1-08'de aynı kayıtlar
MongoDB'deki scam_patterns koleksiyonundan okunur.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path

from .base import Trigger
from .normalize import normalize

CATEGORY_SLUGS = (
    "urgency",
    "credential-request",
    "prize-reward",
    "institution-impersonation",
    "suspicious-link",
    "money-transfer",
)
FIELDS = ("code", "categorySlug", "type", "pattern", "weight", "isActive")
DEFAULT_PATH = Path(__file__).resolve().parents[2] / "patterns" / "scam_patterns.json"


class PatternError(ValueError):
    """Kalıp listesi geçersiz."""


@dataclass(frozen=True)
class Pattern:
    code: str
    category_slug: str
    type: str
    pattern: str
    weight: float
    regex: re.Pattern[str]


def compile_pattern(record: dict) -> Pattern:
    missing = [f for f in FIELDS if f not in record]
    if missing:
        raise PatternError(f"{record.get('code', '?')}: eksik alan {missing}")
    code = record["code"]
    if record["categorySlug"] not in CATEGORY_SLUGS:
        raise PatternError(f"{code}: bilinmeyen categorySlug {record['categorySlug']!r}")
    weight = record["weight"]
    if isinstance(weight, bool) or not isinstance(weight, (int, float)) or not 0 <= weight <= 1:
        raise PatternError(f"{code}: weight 0-1 arası sayı olmalı")
    if not isinstance(record["isActive"], bool):
        raise PatternError(f"{code}: isActive true ya da false olmalı")
    text = record["pattern"]
    if not isinstance(text, str) or not text.strip():
        raise PatternError(f"{code}: pattern boş")
    if record["type"] == "keyword":
        source = r"(?<!\w)" + re.escape(normalize(text)) + r"(?!\w)"
    elif record["type"] == "regex":
        source = text
    else:
        raise PatternError(f"{code}: type keyword ya da regex olmalı")
    try:
        regex = re.compile(source)
    except re.error as exc:
        raise PatternError(f"{code}: regex derlenmiyor: {exc}") from exc
    return Pattern(code, record["categorySlug"], record["type"], text, float(weight), regex)


def load_patterns(records: list[dict]) -> list[Pattern]:
    """Kayıtları doğrular; yalnızca isActive: true olanları döndürür."""
    if not isinstance(records, list):
        raise PatternError("kalıp listesi bir JSON dizisi olmalı")
    codes = [r.get("code") for r in records]
    duplicates = sorted({c for c in codes if codes.count(c) > 1})
    if duplicates:
        raise PatternError(f"yinelenen code: {duplicates}")
    compiled = [compile_pattern(r) for r in records]
    return [p for p, r in zip(compiled, records) if r["isActive"]]


def load_pattern_file(path: Path = DEFAULT_PATH) -> list[Pattern]:
    with open(path, encoding="utf-8") as f:
        return load_patterns(json.load(f))


class PatternMatcher:
    """Etkin kalıpları bellekte tutar ve metindeki eşleşmeleri tetikleyiciye çevirir (K1-07).

    Eşleşme normalize metinde aranır (normalize uzunluğu korur); `term` orijinal metnin aynı
    konumundan kesilir, böylece ön yüz vurgulamayı bu değeri metinde arayarak yapabilir.
    Her kalıp en çok bir tetikleyici üretir (ilk eşleşme).
    """

    def __init__(self, patterns: list[Pattern]):
        self.patterns = list(patterns)

    @classmethod
    def from_file(cls, path: Path = DEFAULT_PATH) -> "PatternMatcher":
        return cls(load_pattern_file(path))

    def find(self, text: str) -> list[Trigger]:
        norm = normalize(text)
        triggers = []
        for p in self.patterns:
            m = p.regex.search(norm)
            if m and m.end() > m.start():
                triggers.append(Trigger(text[m.start() : m.end()], p.category_slug, p.weight, p.code))
        return triggers
