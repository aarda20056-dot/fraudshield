"""Kalıp eşleştirme için metin normalleştirme (K1-03).

Türkçe kurallarıyla küçük harfe çevirir ve Türkçe karakterleri sadeleştirir
(ş → s, ı → i, İ → i ...). Veri setindeki spam mesajlarının çoğu zaten Türkçe
karakter kullanmıyor (notebooks/01-exploration.ipynb), kalıplar da bu biçimde
yazılır (docs/labeling-guide.md, decisions §13.3).

Her karakter tam olarak bir karaktere dönüşür. Böylece normalize metindeki bir
eşleşmenin konumu orijinal metinde de aynıdır ve tetikleyicinin `term` değeri
orijinal metinden kesilebilir.
"""
from __future__ import annotations

_MAP = str.maketrans(
    {
        "I": "i",  # Türkçede I'nın küçüğü ı, o da i'ye sadeleşir
        "İ": "i",
        "ı": "i",
        "Ş": "s",
        "ş": "s",
        "Ğ": "g",
        "ğ": "g",
        "Ü": "u",
        "ü": "u",
        "Ö": "o",
        "ö": "o",
        "Ç": "c",
        "ç": "c",
        "Â": "a",
        "â": "a",
        "Î": "i",
        "î": "i",
        "Û": "u",
        "û": "u",
    }
)


def normalize(text: str) -> str:
    """Uzunluğu değiştirmeden küçük harfe çevirir ve Türkçe karakterleri sadeleştirir."""
    out = []
    for ch in text.translate(_MAP):
        low = ch.lower()
        out.append(low if len(low) == 1 else ch)
    result = "".join(out)
    assert len(result) == len(text)
    return result
