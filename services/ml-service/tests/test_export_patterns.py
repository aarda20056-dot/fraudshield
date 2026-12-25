"""K1-07: kalıp kataloğu, dışa aktarım ve yayımlanmış kalıp kuralları."""
import copy
import json
import sys
from pathlib import Path

import pytest

SERVICE_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVICE_DIR / "scripts"))
import export_patterns as ep  # noqa: E402

CATALOG = ep.load(ep.CATALOG)
PUBLISHED = ep.load(ep.OUTPUT)


def test_catalog_is_valid():
    assert ep.validate(CATALOG, PUBLISHED) == []


def test_exported_file_matches_catalog():
    assert ep.main(["--check"]) == 0


def test_export_has_only_seed_fields_and_at_least_50_records():
    assert len(PUBLISHED) >= 50
    assert all(list(r) == list(ep.FIELDS) for r in PUBLISHED)
    assert len({r["code"] for r in PUBLISHED}) == len(PUBLISHED)


def test_render_keeps_one_record_per_line_with_category_gaps():
    text = ep.render(CATALOG)
    lines = text.splitlines()
    assert lines[0] == "[" and lines[-1] == "]"
    assert sum(1 for line in lines if line.startswith("  {")) == len(CATALOG)
    assert lines.count("") == len(ep.PREFIX) - 1
    assert json.loads(text) == [{f: r[f] for f in ep.FIELDS} for r in CATALOG]


def edited(target, **changes):
    catalog = copy.deepcopy(CATALOG)
    record = next(r for r in catalog if r["code"] == target)
    record.update(changes)
    return catalog


@pytest.mark.parametrize(
    ("catalog", "message"),
    [
        ([r for r in CATALOG if r["code"] != "URG-001"], "silinmiş"),
        (edited("URG-002", pattern=r"hesabiniz\s+kapandi"), "değişmiş"),
        (edited("URG-005", pattern=r"(?P<g>son)\s+gun"), "JavaScript"),
        (edited("URG-005", examples=["hic eslesmeyen metin"]), "örnekte eşleşmiyor"),
        (edited("URG-005", counterExamples=["son gunudur"]), "karşı örnekte"),
        (edited("URG-005", code="CRED-099"), "öneki"),
        (edited("URG-005", categorySlug="other"), "categorySlug"),
    ],
)
def test_validate_reports_rule_breaks(catalog, message):
    problems = ep.validate(catalog, PUBLISHED)
    assert any(message in p for p in problems), problems


def test_deactivating_a_published_pattern_is_allowed():
    assert ep.validate(edited("URG-001", isActive=False, examples=[]), PUBLISHED) == []


def test_category_limits():
    extra = copy.deepcopy(CATALOG) + [
        {**copy.deepcopy(next(r for r in CATALOG if r["code"] == "PRZ-005")), "code": f"PRZ-{900 + i}"} for i in range(5)
    ]
    assert any("prize-reward" in p and "beklenen 8-15" in p for p in ep.validate(extra, PUBLISHED))
