"""TF-IDF + Logistic Regression modelini eğitir ve ölçer (K1-06).

1. dataset_v1.csv okunur; bölmeler dosyadadır (K1-05), burada yeniden bölünmez.
2. Küçük bir ızgara (C ve n-gram aralıkları) train'de eğitilip val'de ölçülür; seçim val
   macro-F1'e göre yapılır. Test bölmesi seçimde kullanılmaz: select() onu hiç görmez.
3. Seçilen model yalnızca train ile eğitilmiş hâliyle kaydedilir. val, K1-07'de risk eşikleri
   için kullanıldığından modele katılmaz.
4. Test bölmesinde sınıf bazlı tablo, karışıklık matrisi, kaynak kırılımı ve aynı testte
   RuleBasedClassifier (K1-03) karşılaştırması üretilir.

Çıktılar:
  models/<version>/model.joblib, metadata.json      (git dışı)
  reports/metrics-<v>.json, confusion-matrix-<v>.png
  data/processed/test_predictions_<v>.csv           (mesaj metni içerir, git dışı; hata analizi için)

Kullanım (services/ml-service içinden):
  python -m training.train
  python -m training.train --seed 7 --out models/v1.1 --version v1.1
"""

from __future__ import annotations

import argparse
import csv
import datetime
import hashlib
import itertools
import json
import os
import re
import sys
from collections import Counter
from pathlib import Path

import joblib
import sklearn
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, confusion_matrix, f1_score, recall_score
from sklearn.pipeline import FeatureUnion, Pipeline
from sklearn.preprocessing import FunctionTransformer

from app.classifier.base import LABELS
from app.classifier.preprocess import normalize_many

SERVICE_DIR = Path(__file__).resolve().parents[1]
DEFAULT_DATA = SERVICE_DIR / "data" / "processed" / "dataset_v1.csv"
DEFAULT_VERSION = "v1.0"
DATASET_VERSION = "dataset_v1"
SEED = 42
GRID = {"C": (0.1, 1.0, 10.0), "word_ngram": ((1, 1), (1, 2)), "char_ngram": ((3, 5), (2, 4))}
TOKEN_PATTERN = r"<\w+>|\b\w\w+\b"  # <URL> gibi belirteçler tek kelime sayılır
TARGETS = {"macroF1": 0.85, "fraudRecall": 0.85}
VERSION = re.compile(r"v(\d+)\.(\d+)")  # model_versions.version, ör. v1.0


def read_dataset(path: Path) -> list[dict]:
    with path.open(encoding="utf-8", newline="") as file:
        rows = list(csv.DictReader(file))
    bad = [r["sample_id"] for r in rows if r["label"] not in LABELS or r["split"] not in ("train", "val", "test")]
    if bad:
        raise ValueError(f"{len(bad)} satırda geçersiz label ya da split: {bad[:5]}")
    return rows


def split(rows: list[dict], name: str) -> tuple[list[str], list[str]]:
    part = [r for r in rows if r["split"] == name]
    return [r["text"] for r in part], [r["label"] for r in part]


def version_tag(version: str) -> str:
    """Dosya adlarındaki kısa sürüm (v1.0 → v1). Yalnızca v<sayı>.<sayı> kabul edilir."""
    match = VERSION.fullmatch(version)
    if not match:
        raise ValueError(f"sürüm {version!r}: v<sayı>.<sayı> biçiminde olmalı (ör. v1.0)")
    return f"v{int(match.group(1))}"


def inside(path: Path, base: Path) -> Path:
    """Komut satırından gelen yolu base altıyla sınırlar; dışarıdaki bir dosya okunmaz, yazılmaz."""
    root = os.path.realpath(base)
    full = os.path.realpath(path)
    if full != root and not full.startswith(root + os.sep):
        raise ValueError(f"{path}: {root} altında olmalı")
    return Path(full)


def from_params(params: dict, seed: int = SEED) -> Pipeline:
    """Izgara kaydındaki {C, word_ngram, char_ngram} değerlerinden Pipeline kurar."""
    return build_pipeline(c=params["C"], word_ngram=params["word_ngram"], char_ngram=params["char_ngram"], seed=seed)


def build_pipeline(*, c: float, word_ngram: tuple, char_ngram: tuple, seed: int = SEED) -> Pipeline:
    features = FeatureUnion([
        ("word", TfidfVectorizer(analyzer="word", ngram_range=tuple(word_ngram), token_pattern=TOKEN_PATTERN,
                                 lowercase=False, sublinear_tf=True)),
        ("char", TfidfVectorizer(analyzer="char_wb", ngram_range=tuple(char_ngram), lowercase=False,
                                 sublinear_tf=True, min_df=2)),
    ])
    return Pipeline([
        ("normalize", FunctionTransformer(normalize_many)),
        ("features", features),
        ("clf", LogisticRegression(C=c, class_weight="balanced", max_iter=1000, random_state=seed)),
    ], memory=None)  # önbellek yok: ızgara küçük, her aday baştan eğitilir


def scores(y_true: list[str], y_pred: list[str]) -> dict:
    return {
        "macroF1": round(f1_score(y_true, y_pred, labels=list(LABELS), average="macro", zero_division=0), 4),
        "fraudRecall": round(recall_score(y_true, y_pred, labels=["fraud"], average="macro", zero_division=0), 4),
    }


def select(train: tuple, val: tuple, grid: dict = GRID, seed: int = SEED) -> tuple[dict, list[dict]]:
    """Izgarayı val macro-F1'e göre tarar. Eşitlikte fraud recall, sonra küçük C. Test verisi buraya girmez."""
    tried = []
    for C, word, char in itertools.product(grid["C"], grid["word_ngram"], grid["char_ngram"]):
        params = {"C": C, "word_ngram": list(word), "char_ngram": list(char)}
        model = from_params(params, seed).fit(*train)
        tried.append({"params": params, "val": scores(val[1], list(model.predict(val[0])))})
    best = max(tried, key=lambda t: (t["val"]["macroF1"], t["val"]["fraudRecall"], -t["params"]["C"]))
    return best["params"], tried


def evaluate(y_true: list[str], y_pred: list[str]) -> dict:
    report = classification_report(y_true, y_pred, labels=list(LABELS), output_dict=True, zero_division=0)
    return {
        **scores(y_true, y_pred),
        "perClass": {
            label: {k: round(report[label][k], 4) for k in ("precision", "recall", "f1-score")} | {"support": int(report[label]["support"])}
            for label in LABELS
        },
        "confusionMatrix": {"labels": list(LABELS), "rows": confusion_matrix(y_true, y_pred, labels=list(LABELS)).tolist()},
    }


def breakdown(rows: list[dict], y_pred: list[str]) -> dict:
    """Test bölmesinde kaynağa göre fraud recall (testte sentetik yok, hepsi gerçek)."""
    result = {}
    for source in sorted({r["source"] for r in rows}):
        pairs = [(r["label"], p) for r, p in zip(rows, y_pred) if r["source"] == source and r["label"] == "fraud"]
        if pairs:
            result[source] = {"fraud": len(pairs), "caught": sum(p == "fraud" for _, p in pairs),
                              "recall": round(sum(p == "fraud" for _, p in pairs) / len(pairs), 4)}
    return result


def rule_based_baseline(texts: list[str], y_true: list[str]) -> dict:
    from app.classifier.rule_based import RuleBasedClassifier

    classifier = RuleBasedClassifier()
    return {"modelVersion": classifier.model_version, **evaluate(y_true, [classifier.predict(t).label for t in texts])}


def plot_confusion(matrix: list[list[int]], path: Path, title: str) -> bool:
    try:
        import matplotlib

        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
    except ImportError:  # CI kilidinde matplotlib yok; görsel geliştirme ortamında üretilir
        return False
    fig, ax = plt.subplots(figsize=(5.2, 4.4), dpi=150)
    ax.imshow(matrix, cmap="Blues")
    ax.set_xticks(range(len(LABELS)), LABELS)
    ax.set_yticks(range(len(LABELS)), LABELS)
    ax.set_xlabel("Tahmin")
    ax.set_ylabel("Gerçek etiket")
    ax.set_title(title)
    top = max(max(row) for row in matrix)
    for i, row in enumerate(matrix):
        for j, value in enumerate(row):
            ax.text(j, i, str(value), ha="center", va="center", color="white" if value > top / 2 else "black")
    fig.tight_layout()
    fig.savefig(path)
    plt.close(fig)
    return True


def run(data: Path, out: Path, reports: Path, *, version: str = DEFAULT_VERSION, seed: int = SEED,
        grid: dict = GRID, predictions: Path | None = None) -> dict:
    rows = read_dataset(data)
    train, val, test = (split(rows, name) for name in ("train", "val", "test"))
    params, tried = select(train, val, grid, seed)
    model = from_params(params, seed).fit(*train)

    test_rows = [r for r in rows if r["split"] == "test"]
    test_pred = list(model.predict(test[0]))
    short = version_tag(version)
    metrics = {
        "version": version,
        "datasetVersion": DATASET_VERSION,
        "selection": {"by": "val macroF1", "chosen": params, "tried": tried},
        "val": evaluate(val[1], list(model.predict(val[0]))),
        "test": evaluate(test[1], test_pred),
        "testFraudBySource": breakdown(test_rows, test_pred),
        "ruleBasedTest": rule_based_baseline(*test),
        "targets": TARGETS,
    }
    metrics["targetsMet"] = {k: metrics["test"][k] >= v for k, v in TARGETS.items()}

    out.mkdir(parents=True, exist_ok=True)
    reports.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, out / "model.joblib")
    metadata = {
        "version": version,
        "algorithm": "TF-IDF (word + char_wb) + LogisticRegression",
        "hyperparams": {**params, "classWeight": "balanced", "maxIter": 1000, "seed": seed},
        "datasetVersion": DATASET_VERSION,
        "datasetHash": hashlib.sha256(data.read_bytes()).hexdigest(),
        "classCounts": {name: dict(Counter(r["label"] for r in rows if r["split"] == name)) for name in ("train", "val", "test")},
        "metrics": {"val": scores(val[1], list(model.predict(val[0]))), "test": scores(test[1], test_pred)},
        "sklearnVersion": sklearn.__version__,
        "trainedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
    }
    (out / "metadata.json").write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (reports / f"metrics-{short}.json").write_text(json.dumps(metrics, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    metrics["plotted"] = plot_confusion(metrics["test"]["confusionMatrix"]["rows"], reports / f"confusion-matrix-{short}.png",
                                        f"Test, {version} (n={len(test_pred)})")

    if predictions:
        probabilities = model.predict_proba(test[0])
        classes = list(model.classes_)
        predictions.parent.mkdir(parents=True, exist_ok=True)
        with predictions.open("w", encoding="utf-8", newline="") as file:
            writer = csv.writer(file, quoting=csv.QUOTE_ALL, lineterminator="\n")
            writer.writerow(["sample_id", "source", "label", "predicted", *[f"p_{c}" for c in classes], "text"])
            for r, p, probs in zip(test_rows, test_pred, probabilities):
                writer.writerow([r["sample_id"], r["source"], r["label"], p, *[round(x, 4) for x in probs], r["text"]])
    return {"metrics": metrics, "metadata": metadata}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="TF-IDF + LR modelini eğit ve ölç (K1-06)")
    parser.add_argument("--data", type=Path, default=DEFAULT_DATA)
    parser.add_argument("--version", default=DEFAULT_VERSION)
    parser.add_argument("--out", type=Path, help="varsayılan models/<version>/")
    parser.add_argument("--reports", type=Path, default=SERVICE_DIR / "reports")
    parser.add_argument("--seed", type=int, default=SEED)
    args = parser.parse_args(argv)
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    try:
        short = version_tag(args.version)
        data = inside(args.data, SERVICE_DIR / "data")
        out = inside(args.out or SERVICE_DIR / "models" / args.version, SERVICE_DIR / "models")
        reports = inside(args.reports, SERVICE_DIR / "reports")
        result = run(data, out, reports, version=args.version, seed=args.seed,
                     predictions=SERVICE_DIR / "data" / "processed" / f"test_predictions_{short}.csv")
    except (FileNotFoundError, ValueError) as error:
        print(f"HATA: {error}", file=sys.stderr)
        return 2
    m = result["metrics"]
    print(f"Seçilen: {m['selection']['chosen']} (val macro-F1 {m['val']['macroF1']}, fraud recall {m['val']['fraudRecall']})")
    print(f"{'':<15}{'precision':>10}{'recall':>9}{'f1':>8}{'n':>6}")
    for label, row in m["test"]["perClass"].items():
        print(f"{label:<15}{row['precision']:>10.3f}{row['recall']:>9.3f}{row['f1-score']:>8.3f}{row['support']:>6}")
    print(f"Test macro-F1 {m['test']['macroF1']}, fraud recall {m['test']['fraudRecall']}; "
          f"kural tabanlı: macro-F1 {m['ruleBasedTest']['macroF1']}, fraud recall {m['ruleBasedTest']['fraudRecall']}")
    print("Karışıklık matrisi (satır gerçek, sütun tahmin):", m["test"]["confusionMatrix"]["rows"])
    print("Kaynağa göre test fraud:", m["testFraudBySource"])
    print("Hedefler:", m["targetsMet"], "| görsel:", "var" if m["plotted"] else "yok (matplotlib kurulu değil)")
    print(f"Model: {out / 'model.joblib'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
