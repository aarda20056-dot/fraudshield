"""K1-04 etiketleme ekranı: CSP 'unsafe-inline' yerine satır içi betik ve stilin hash'lerine izin verir.

Betik ya da stil bloğu değişip hash güncellenmezse tarayıcı sayfayı çalıştırmaz; bu test onu yakalar
ve yazılması gereken hash'leri hata mesajında verir. Depo Windows'ta CRLF, Linux'ta LF ile
açılabildiği için her bloğun iki hâlinin hash'i de politikada bulunur.
"""
import base64
import hashlib
import re
from pathlib import Path

TOOL = Path(__file__).resolve().parents[1] / "training" / "labeling_tool.html"


def digest(text: str) -> str:
    return "'sha256-" + base64.b64encode(hashlib.sha256(text.encode("utf-8")).digest()).decode() + "'"


def expected_sources(html: str, tag: str) -> list[str]:
    blocks = re.findall(rf"^<{tag}>(.*?)^</{tag}>", html.replace("\r\n", "\n"), flags=re.S | re.M)
    assert len(blocks) == 1, f"tek bir <{tag}> bloğu bekleniyor"
    return [digest(blocks[0]), digest(blocks[0].replace("\n", "\r\n"))]


def policy(html: str) -> dict[str, list[str]]:
    content = re.search(r'http-equiv="Content-Security-Policy" content="([^"]+)"', html).group(1)
    return {d.split()[0]: d.split()[1:] for d in (part.strip() for part in content.split(";")) if d}


def test_csp_has_no_unsafe_inline_and_hashes_match():
    html = TOOL.read_text(encoding="utf-8")
    csp = policy(html)
    assert "'unsafe-inline'" not in " ".join(sum(csp.values(), []))
    assert csp["default-src"] == ["'none'"]
    for directive, tag in (("script-src", "script"), ("style-src", "style")):
        want = expected_sources(html, tag)
        assert sorted(csp[directive]) == sorted(want), f"{directive} şu olmalı: {' '.join(want)}"


def test_no_inline_style_or_handler_attributes():
    """Hash'li CSP satır içi style="" ve onclick="" gibi öznitelikleri engeller."""
    html = TOOL.read_text(encoding="utf-8")
    assert not re.search(r'\sstyle="', html)
    assert not re.search(r'\son[a-z]+="', html)
