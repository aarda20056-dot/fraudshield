"""Kalıpları MongoDB'deki scam_patterns koleksiyonundan okur (K1-08).

Servis açılırken bir kez çağrılır; tahmin yolu MongoDB'ye gitmez, kalıplar bellekte tutulur.
Bağlantı ml_service kullanıcısıyla, MONGO_URI'den (veritabanı fraudshield). Kayıt biçimi
patterns.py ile aynıdır: {code, categorySlug, type, pattern, weight, isActive}.
"""
from __future__ import annotations

from pymongo import MongoClient
from pymongo.errors import PyMongoError

from app.classifier.patterns import FIELDS, Pattern, PatternError, load_patterns

DB_NAME = "fraudshield"
COLLECTION = "scam_patterns"
TIMEOUT_MS = 5000


class PatternStoreError(RuntimeError):
    """Kalıplar MongoDB'den yüklenemedi; servis açılmaz."""


def fetch_active(collection) -> list[dict]:
    """isActive: true kayıtların yalnızca altı alanı, code sırasıyla."""
    projection = {"_id": 0, **{name: 1 for name in FIELDS}}
    return list(collection.find({"isActive": True}, projection).sort("code", 1))


def load_active_patterns(uri: str, *, client_factory=MongoClient, timeout_ms: int = TIMEOUT_MS) -> list[Pattern]:
    if not uri:
        raise PatternStoreError("MONGO_URI tanımlı değil")
    try:
        client = client_factory(uri, serverSelectionTimeoutMS=timeout_ms, connectTimeoutMS=timeout_ms, appname="ml-service")
        try:
            records = fetch_active(client[DB_NAME][COLLECTION])
        finally:
            client.close()
    except PyMongoError as exc:
        # Hata metni bağlantı dizesini (parola) içermez; yalnızca türü ve kısa açıklama loga gider.
        raise PatternStoreError(f"{COLLECTION} okunamadı: {type(exc).__name__}: {str(exc)[:200]}") from exc
    if not records:
        raise PatternStoreError(f"{COLLECTION} koleksiyonunda etkin kalıp yok (seed çalıştı mı?)")
    try:
        return load_patterns(records)
    except PatternError as exc:
        raise PatternStoreError(f"{COLLECTION} kaydı geçersiz: {exc}") from exc
