"""K1-07: 10 örnek mesaj için beklenen tetikleyiciler ve risk_score aralığı. Mesajlar uydurmadır.

Tetikleyici beklentileri yalnızca depodaki kalıp dosyasını kullanır, CI'da da çalışır. risk_score
aralıkları eğitilmiş modele (models/v1.0/model.joblib, git dışı) bağlıdır; model yoksa atlanır.
"""
from pathlib import Path

import pytest

from app.classifier.patterns import PatternMatcher, load_pattern_file

MODEL = Path(__file__).resolve().parents[1] / "models" / "v1.0" / "model.joblib"

# (metin, beklenen pattern_code'lardan en az biri ya da hiç tetikleyici yok, risk_score aralığı)
EXAMPLES = [
    ("Kargonuz adres yetersizligi nedeniyle teslim edilemedi. Lutfen adresinizi guncelleyiniz: https://kargo-teslimat.xyz/a",
     {"CRED-011", "LINK-001"}, (40, 100)),
    ("Sayin musterimiz, 1.850 TL kart aidat iadeniz onaylanmistir. Hesabiniza aktarmak icin: https://iade-onay.com",
     {"PRZ-008", "LINK-011"}, (40, 100)),
    ("HGS borcunuz bulunmaktadir. Aksi takdirde icra takibi baslatilacaktir: http://hgs-odeme.net",
     {"INST-006", "URG-004", "LINK-005"}, (40, 100)),
    ("Kanka yanlislikla senin numarana 6 haneli kod geldi, kodu bana atabilir misin?",
     {"CRED-008"}, (20, 100)),
    ("500 TL deneme bonusu hesabinda! Sinirsiz cekim, 300 freespin: https://cutt.ly/bonus500",
     {"PRZ-005", "PRZ-006", "MNY-009"}, (70, 100)),
    ("Uzlasma dosyanizin son onay gunudur. Magdur olmamak icin arayiniz.",
     {"INST-005", "URG-005", "URG-006"}, (40, 100)),
    ("Merhaba, cumartesi kahvaltıya bekliyoruz. Sevgiler.", set(), (0, 39)),
    ("Dogrulama kodunuz 482913. Bu kodu kimseyle paylasmayiniz.", set(), (0, 39)),
    ("Kartinizdan 450,00 TL harcama yapilmistir. Size ait degilse 444 0 333'u arayin.", set(), (0, 69)),
    ("Sezon sonu indirimi basladi! Tum urunlerde %50 indirim, magazalarimizda sizi bekliyoruz.", set(), (0, 39)),
]


@pytest.fixture(scope="module")
def matcher():
    return PatternMatcher.from_file()


@pytest.mark.parametrize(("text", "codes", "_range"), EXAMPLES)
def test_expected_triggers(matcher, text, codes, _range):
    found = {t.pattern_code for t in matcher.find(text)}
    if codes:
        assert found & codes, f"beklenen {sorted(codes)}, bulunan {sorted(found)}"
    else:
        assert not found, f"tetikleyici olmamalı, bulunan {sorted(found)}"


@pytest.mark.skipif(not MODEL.exists(), reason="models/v1.0/model.joblib yok (git dışı; python -m training.train)")
@pytest.mark.parametrize(("text", "_codes", "bounds"), EXAMPLES)
def test_risk_score_range_with_trained_model(text, _codes, bounds):
    import joblib

    from app.classifier.tfidf_lr import TfidfLrClassifier

    classifier = TfidfLrClassifier(joblib.load(MODEL), load_pattern_file(), "v1.0")
    prediction = classifier.predict(text)
    assert bounds[0] <= prediction.risk_score <= bounds[1], (prediction.risk_score, prediction.label, prediction.triggers)
    assert all(t.pattern_code for t in prediction.triggers)


def test_kisi4_seed_sentence_still_gives_the_same_three_codes(matcher):
    # db/seed/test/reference.test.js ile aynı beklenti: yeni kalıplar bu cümlede tetiklenmemeli.
    found = matcher.find("Hesabınız askıya alındı, şifrenizi giriniz. Acil!")
    assert sorted(t.pattern_code for t in found) == ["CRED-001", "URG-001", "URG-002"]
    assert matcher.find("acilen değil, aciliyet yok") == []
