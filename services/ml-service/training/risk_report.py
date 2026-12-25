"""risk_score eşik raporu (K1-07).

Doğrulama bölmesinde model + kalıplarla risk_score hesaplar ve şunları yazar:

  reports/risk-thresholds.md          40 ve 70 eşiklerinde yakalanan fraud ve yanlış alarm oranı,
                                      tetikleyici kapsamı, zor negatif denetimi, kalıp adayları
  reports/risk-distribution-<v>.png   sınıf başına risk_score dağılımı

Veri setindeki bağlantılar etkisizleştirilmiş (hxxp, [.]). Servise gelen metinde gerçek bağlantı
olacağı için burada önce eski hâline çevrilir (refang); model iki yazımı aynı belirtece çevirdiği
için olasılıklar değişmez, bağlantı kalıpları ise gerçekte olduğu gibi çalışır.

Kullanım (services/ml-service içinden): python -m training.risk_report
"""

from __future__ import annotations

import csv
import re
import sys
from collections import Counter
from pathlib import Path

import joblib

from app.classifier.base import LABELS
from app.classifier.explain import fraud_features, pattern_candidates
from app.classifier.patterns import load_pattern_file
from app.classifier.risk import pattern_bonus
from app.classifier.tfidf_lr import TfidfLrClassifier

SERVICE_DIR = Path(__file__).resolve().parents[1]
VERSION = "v1.0"
DATASET = SERVICE_DIR / "data" / "processed" / "dataset_v1.csv"
MANIFEST = SERVICE_DIR / "data" / "labeling" / "zor_negatif_manifest.csv"
MODEL = SERVICE_DIR / "models" / VERSION / "model.joblib"
REPORTS = SERVICE_DIR / "reports"
THRESHOLDS = (40, 70)  # settings: risk.mediumThreshold, risk.highThreshold
EXTRA_THRESHOLDS = (30, 50)  # yalnızca bilgi için
HARD_NEGATIVE_TYPES = ("otp_kod", "banka")
MIN_TRIGGER_COVERAGE = 0.90


def refang(text: str) -> str:
    return re.sub(r"hxxp", "http", text, flags=re.IGNORECASE).replace("[.]", ".")


def read_csv(path: Path) -> list[dict]:
    with path.open(encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


def score_rows(classifier: TfidfLrClassifier, rows: list[dict]) -> list[dict]:
    scored = []
    for row in rows:
        prediction = classifier.predict(refang(row["text"]))
        scored.append({
            **row,
            "predicted": prediction.label,
            "p_fraud": prediction.probabilities["fraud"],
            "risk": prediction.risk_score,
            "bonus": pattern_bonus(prediction.triggers),
            "triggers": prediction.triggers,
        })
    return scored


def rate(part: int, whole: int) -> str:
    return f"{part}/{whole} (%{100 * part / whole:.0f})" if whole else "0/0"


def threshold_rows(scored: list[dict], thresholds) -> list[str]:
    lines = ["| Eşik | Yakalanan `fraud` | Yanlış alarm (`fraud` olmayan) | `normal` | `advertisement` | Bonus olmadan yakalanan |",
             "|---|---|---|---|---|---|"]
    by_label = {label: [r for r in scored if r["label"] == label] for label in LABELS}
    not_fraud = by_label["normal"] + by_label["advertisement"]
    for t in thresholds:
        caught = sum(r["risk"] >= t for r in by_label["fraud"])
        plain = sum(round(100 * r["p_fraud"]) >= t for r in by_label["fraud"])
        alarms = sum(r["risk"] >= t for r in not_fraud)
        lines.append(f"| {t} | {rate(caught, len(by_label['fraud']))} | {rate(alarms, len(not_fraud))} | "
                     f"{rate(sum(r['risk'] >= t for r in by_label['normal']), len(by_label['normal']))} | "
                     f"{rate(sum(r['risk'] >= t for r in by_label['advertisement']), len(by_label['advertisement']))} | "
                     f"{rate(plain, len(by_label['fraud']))} |")
    return lines


def plot(scored: list[dict], path: Path) -> bool:
    try:
        import matplotlib

        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
    except ImportError:
        return False
    fig, axes = plt.subplots(3, 1, figsize=(6.4, 6.4), dpi=150, sharex=True)
    bins = list(range(0, 105, 5))
    for ax, label in zip(axes, LABELS):
        values = [r["risk"] for r in scored if r["label"] == label]
        ax.hist(values, bins=bins, color="#4C72B0")
        ax.set_yscale("log")
        ax.set_ylabel(f"{label}\n(n={len(values)})")
        for t in THRESHOLDS:
            ax.axvline(t, color="#C44E52", linestyle="--", linewidth=1)
    axes[-1].set_xlabel("risk_score (kesikli çizgiler: 40 ve 70)")
    axes[0].set_title(f"Doğrulama bölmesi, model {VERSION} + kalıplar")
    fig.tight_layout()
    fig.savefig(path)
    plt.close(fig)
    return True


def build_report() -> tuple[str, dict]:
    rows = read_csv(DATASET)
    model = joblib.load(MODEL)
    patterns = load_pattern_file()
    classifier = TfidfLrClassifier(model, patterns, VERSION)
    val = score_rows(classifier, [r for r in rows if r["split"] == "val"])
    test = score_rows(classifier, [r for r in rows if r["split"] == "test"])

    predicted_fraud = [r for r in val if r["predicted"] == "fraud"]
    covered = [r for r in predicted_fraud if r["triggers"]]
    codes_filled = all(t.pattern_code for r in val for t in r["triggers"])
    coverage = len(covered) / len(predicted_fraud) if predicted_fraud else 0.0
    test_predicted = [r for r in test if r["predicted"] == "fraud"]
    test_covered = sum(bool(r["triggers"]) for r in test_predicted)

    kinds = {r["sample_id"]: r["tur"] for r in read_csv(MANIFEST)}
    hard = [r for r in rows if kinds.get(r["sample_id"]) in HARD_NEGATIVE_TYPES and r["label"] == "normal"]
    hard_scored = score_rows(classifier, hard)
    over = [r for r in hard_scored if r["risk"] >= THRESHOLDS[1]]
    pushed = [r for r in hard_scored if r["bonus"] > 0]

    features = fraud_features(model, 20)
    candidates = pattern_candidates(features, patterns)
    plotted = plot(val, REPORTS / f"risk-distribution-{VERSION.split('.')[0]}.png")

    lines = [
        f"# risk_score eşikleri: model {VERSION} + kalıplar (K1-07)",
        "",
        "`risk_score = min(100, round(100 * P(fraud) + bonus))`, `bonus = 20 * min(1, eşleşen kalıp ağırlıkları toplamı)`. "
        "Bantlar gateway'de: low 0-39, medium 40-69, high 70-100 (`risk.mediumThreshold` 40, `risk.highThreshold` 70).",
        "",
        f"Doğrulama bölmesi: {len(val)} mesaj ({', '.join(f'{k} {v}' for k, v in Counter(r['label'] for r in val).items())}). "
        f"Kalıplar: `patterns/scam_patterns.json`, {len(patterns)} etkin. Üreten: `python -m training.risk_report`.",
        "",
        "## 1. 40 ve 70 eşikleri",
        "",
        *threshold_rows(val, THRESHOLDS),
        "",
        "Yakalanan: risk_score eşiğe eşit ya da üstünde olan `fraud` mesajı (40'ta medium ya da high, 70'te high). "
        "Yanlış alarm: aynı durumda olan `normal` ya da `advertisement` mesajı. Son sütun kalıp bonusu olmadan, yalnız `100 * P(fraud)` ile.",
        "",
        "Bilgi için başka eşikler:",
        "",
        *threshold_rows(val, EXTRA_THRESHOLDS),
        "",
        f"![risk_score dağılımı](risk-distribution-{VERSION.split('.')[0]}.png)" if plotted else "_Görsel üretilmedi (matplotlib kurulu değil)._",
        "",
        "## 2. Tetikleyici kapsamı",
        "",
        f"- Model `fraud` dediği doğrulama mesajlarının {rate(len(covered), len(predicted_fraud))} en az bir tetikleyici taşıyor "
        f"(ölçüt %{100 * MIN_TRIGGER_COVERAGE:.0f}): **{'tuttu' if coverage >= MIN_TRIGGER_COVERAGE else 'tutmadı'}**.",
        f"- Dönen her tetikleyicide `pattern_code` dolu: **{'evet' if codes_filled else 'hayır'}**.",
        f"- Tetikleyicisiz `fraud` tahminleri: {', '.join('`' + r['sample_id'] + ' (' + r['label'] + ')`' for r in predicted_fraud if not r['triggers']) or 'yok'}.",
        f"- Kalıplar eğitim ve doğrulama mesajlarına bakılarak yazıldı; doğrulamadaki oran bu yüzden iyimser. "
        f"Kalıp yazarken bakılmayan test bölmesinde aynı oran: {rate(test_covered, len(test_predicted))}.",
        "- Neden %90'a ulaşmıyor: tetikleyicisiz tahminlerin ikisi zaten yanlış alarm (gerçek etiket `normal`); kalan "
        "kaçaklar cinsel ürün ve tanışma tanıtımları (kılavuz S10, S11). Kart altı `categorySlug` değerini sabit tutuyor ve bu "
        "türler hiçbirine uymuyor; yanlış kategoriyle kalıp yazılmadı. Yeni kategori gerekiyorsa `scam_categories` (Kişi 4) ile "
        "birlikte karar verilir.",
        "",
        "## 3. Gerçek doğrulama kodu ve banka bildirimleri",
        "",
        f"Zor negatiflerden `normal` etiketli doğrulama kodu ve banka mesajları (bütün bölmeler, {len(hard_scored)} mesaj). "
        f"Ölçüt: hepsinde risk_score < {THRESHOLDS[1]}.",
        "",
        "| Bölme | Mesaj | En yüksek risk_score | Kalıp bonusu alan | 70 ve üstü (risk, bonus) |",
        "|---|---|---|---|---|",
    ]
    for split in ("train", "val", "test"):
        part = [r for r in hard_scored if r["split"] == split]
        if part:
            lines.append(f"| {split} | {len(part)} | {max(r['risk'] for r in part)} | {sum(r['bonus'] > 0 for r in part)} | "
                         f"{', '.join('`' + r['sample_id'] + '` (' + str(r['risk']) + ', +' + str(round(r['bonus'])) + ')' for r in part if r['risk'] >= THRESHOLDS[1]) or 'yok'} |")
    lines += [
        "",
        f"- Kalıp bonusu bu mesajlardan {len(pushed)} tanesine puan ekliyor: bonus gerçek bildirimleri yukarı **{'itmiyor' if not pushed else 'itiyor'}**.",
        f"- 70 ve üstü: {len(over)} mesaj" + (". Ölçüt **tuttu**." if not over else
            "; puanın tamamı modelin olasılığından geliyor (bonus 0). Kalıplarla düzeltilecek bir şey değil, model hatası "
            "(`reports/error-analysis.md` §4, gerçek banka bildirimi). Ölçüt bu mesajda **tutmadı**."),
        "",
        "## 4. LR'de `fraud` için en yüksek katkılı 20 kelime ve kalıp adayları",
        "",
        "Katsayılar kullanıcıya gösterilmez; yalnızca kalıp listesindeki boşlukları bulmak için.",
        "",
        "| Kelime | Katsayı | Kalıp var mı |",
        "|---|---|---|",
        *[f"| `{f}` | {w:.2f} | {'belirteç' if '<' in f else ('aday' if (f, w) in candidates else 'var')} |" for f, w in features],
        "",
        "Model belirteçleri (`<SHORT_URL>`, `<AMOUNT>` ...) kalıp olamaz, aday sayılmaz.",
    ]
    summary = {
        "coverage": coverage,
        "codes_filled": codes_filled,
        "hard_over_70": [r["sample_id"] for r in over],
        "plotted": plotted,
    }
    return "\n".join(lines) + "\n", summary


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    try:
        text, summary = build_report()
    except FileNotFoundError as error:
        print(f"HATA: {error} (dataset_v1.csv ve models/{VERSION}/model.joblib gerekli)", file=sys.stderr)
        return 2
    (REPORTS / "risk-thresholds.md").write_text(text, encoding="utf-8", newline="\n")
    print(text)
    print(summary)
    return 0


if __name__ == "__main__":
    sys.exit(main())
