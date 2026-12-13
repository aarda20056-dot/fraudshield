import json
import re

import pytest

from app.classifier.normalize import normalize
from app.classifier.patterns import CATEGORY_SLUGS, DEFAULT_PATH, PatternError, load_patterns
from app.classifier.rule_based import MODEL_VERSION, RuleBasedClassifier

FRAUD = "Değerli müşterimiz, hesabınız bloke edilmiştir. Açmak için şifrenizi giriniz."
AD = "Boyner'de tüm spor markalarında %15 indirim! Son gün 21.03. Çıkmak için RET yaz 4933'e gönder."
NORMAL = "Akşam 7 gibi geliyorum, ekmek alayım mı?"


@pytest.fixture(scope="module")
def clf():
    return RuleBasedClassifier()


def test_normalize_keeps_length_and_folds_turkish():
    text = "İSTANBUL Şifrenizi ĞÜÇÖ ıI"
    assert normalize(text) == "istanbul sifrenizi guco ii"
    assert len(normalize(text)) == len(text)


def test_pattern_file_first_version():
    records = json.loads(DEFAULT_PATH.read_text(encoding="utf-8"))
    assert len(records) >= 20
    assert {r["categorySlug"] for r in records} == set(CATEGORY_SLUGS)
    for r in records:
        assert set(r) == {"code", "categorySlug", "type", "pattern", "weight", "isActive"}
        literal = re.sub(r"\\.", "", r["pattern"])  # \S, \d gibi regex kaçışları hariç
        assert literal == normalize(literal), f"{r['code']} normalize biçimde değil"
    assert len(load_patterns(records)) == sum(r["isActive"] for r in records)


def test_pattern_validation_rejects_bad_records():
    good = {"code": "X-1", "categorySlug": "urgency", "type": "keyword", "pattern": "acil", "weight": 0.5, "isActive": True}
    with pytest.raises(PatternError):
        load_patterns([good, dict(good)])  # yinelenen code
    with pytest.raises(PatternError):
        load_patterns([{**good, "categorySlug": "other"}])
    with pytest.raises(PatternError):
        load_patterns([{**good, "type": "regex", "pattern": "("}])
    with pytest.raises(PatternError):
        load_patterns([{**good, "weight": 2}])


@pytest.mark.parametrize("text,label", [(FRAUD, "fraud"), (AD, "advertisement"), (NORMAL, "normal")])
def test_three_examples(clf, text, label):
    p = clf.predict(text)
    assert p.label == label
    assert p.model_version == MODEL_VERSION == "stub-0.1"
    assert set(p.probabilities) == {"normal", "advertisement", "fraud"}
    assert abs(sum(p.probabilities.values()) - 1) < 1e-9
    assert 0 <= p.risk_score <= 100


def test_fraud_triggers_carry_pattern_code_and_original_term(clf):
    p = clf.predict(FRAUD)
    assert p.risk_score >= 70
    codes = {t.pattern_code for t in p.triggers}
    assert {"URG-002", "CRED-001"} <= codes
    for t in p.triggers:
        assert t.term in FRAUD  # term orijinal metinden kesilir (Türkçe karakterli)
        assert t.category in CATEGORY_SLUGS
    assert any(t.term == "şifrenizi giriniz" for t in p.triggers)


def test_keyword_matches_whole_word_only(clf):
    assert not [t for t in clf.predict("Acilen değil, yavaş gel").triggers if t.pattern_code == "URG-001"]
    assert [t for t in clf.predict("ACİL dönüş yap").triggers if t.pattern_code == "URG-001"]
