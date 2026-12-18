"""K1-06: eğitim betiği. Veri uydurmadır; amaç akışı ve kuralları denemek, başarı ölçmek değil."""
import csv
import json
import random

import joblib
import pytest

from training import train

SMALL_GRID = {"C": (1.0, 10.0), "word_ngram": ((1, 1),), "char_ngram": ((3, 4),)}
WORDS = {
    "normal": ["aksam", "yemek", "geliyorum", "anne", "toplanti", "saat", "kac", "evde"],
    "advertisement": ["indirim", "kampanya", "magaza", "firsat", "yuzde", "sezon", "uye", "ret"],
    "fraud": ["hesabiniz", "bloke", "sifre", "acil", "tiklayin", "iade", "borc", "icra"],
}


def make_rows(seed: int = 0, per_class: int = 40) -> list[dict]:
    rng = random.Random(seed)
    rows = []
    for label, words in WORDS.items():
        for i in range(per_class):
            text = " ".join(rng.choice(words) for _ in range(6))
            if label == "fraud":
                text += " http://bit.ly/x"
            split = ("train", "train", "train", "train", "val", "test")[i % 6]
            rows.append({"sample_id": f"x-{label[:3]}{i:04d}", "text": text, "label": label, "source": "collected",
                         "split": split, "template": "", "url": ""})
    return rows


def write(path, rows):
    with path.open("w", encoding="utf-8", newline="") as file:
        writer = csv.DictWriter(file, list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    return path


def test_run_writes_model_metadata_and_reports(tmp_path):
    data = write(tmp_path / "d.csv", make_rows())
    preds = tmp_path / "p.csv"
    result = train.run(data, tmp_path / "m", tmp_path / "r", version="v9.0", grid=SMALL_GRID, predictions=preds)

    model = joblib.load(tmp_path / "m" / "model.joblib")
    assert model.predict(["hesabiniz bloke tiklayin http://ornek.com"])[0] == "fraud"
    meta = json.loads((tmp_path / "m" / "metadata.json").read_text(encoding="utf-8"))
    assert {"version", "algorithm", "hyperparams", "datasetVersion", "datasetHash", "classCounts", "metrics",
            "sklearnVersion", "trainedAt"} <= set(meta)
    assert meta["version"] == "v9.0"
    assert len(meta["datasetHash"]) == 64
    assert meta["classCounts"]["train"]["fraud"] == sum(1 for i in range(40) if i % 6 < 4)

    metrics = json.loads((tmp_path / "r" / "metrics-v9.json").read_text(encoding="utf-8"))
    assert set(metrics["test"]["perClass"]) == {"normal", "advertisement", "fraud"}
    assert len(metrics["test"]["confusionMatrix"]["rows"]) == 3
    assert len(metrics["selection"]["tried"]) == 2
    assert "ruleBasedTest" in metrics
    assert "collected" in metrics["testFraudBySource"]
    assert result["metrics"]["targetsMet"] == {k: metrics["test"][k] >= v for k, v in train.TARGETS.items()}
    with preds.open(encoding="utf-8", newline="") as file:
        assert len(list(csv.DictReader(file))) == sum(r["split"] == "test" for r in make_rows())


def test_selection_never_sees_the_test_split(tmp_path):
    rows = make_rows()
    a = train.run(write(tmp_path / "a.csv", rows), tmp_path / "ma", tmp_path / "ra", grid=SMALL_GRID)
    flipped = [{**r, "label": "normal"} if r["split"] == "test" else r for r in rows]
    b = train.run(write(tmp_path / "b.csv", flipped), tmp_path / "mb", tmp_path / "rb", grid=SMALL_GRID)
    assert a["metrics"]["selection"] == b["metrics"]["selection"]
    assert a["metrics"]["test"] != b["metrics"]["test"]


def test_same_seed_same_model_scores(tmp_path):
    data = write(tmp_path / "d.csv", make_rows())
    a = train.run(data, tmp_path / "a", tmp_path / "ra", grid=SMALL_GRID)["metrics"]
    b = train.run(data, tmp_path / "b", tmp_path / "rb", grid=SMALL_GRID)["metrics"]
    assert a["test"] == b["test"]
    assert a["selection"] == b["selection"]


def test_invalid_label_or_split_is_rejected(tmp_path):
    rows = make_rows()
    rows[0]["label"] = "spam"
    path = write(tmp_path / "d.csv", rows)
    with pytest.raises(ValueError, match="geçersiz"):
        train.read_dataset(path)


def test_tokens_are_single_features():
    pipeline = train.build_pipeline(c=1.0, word_ngram=(1, 1), char_ngram=(3, 3))
    texts = ["tikla http://bit.ly/a", "hemen tikla http://bit.ly/b", "selam nasilsin", "selam ne var", "indirim var", "indirim basladi"]
    pipeline.fit(texts, ["fraud", "fraud", "normal", "normal", "advertisement", "advertisement"])
    words = pipeline.named_steps["features"].transformer_list[0][1].get_feature_names_out()
    assert "<SHORT_URL>" in words
    assert "short_url" not in words


@pytest.mark.parametrize("version", ["v1", "1.0", "v1.0/../../x", "../v1.0", "v1.0.1", "V1.0"])
def test_main_refuses_bad_versions(version, capsys):
    assert train.main(["--version", version]) == 2
    assert "v<sayı>.<sayı>" in capsys.readouterr().err


def test_version_tag():
    assert train.version_tag("v1.0") == "v1"
    assert train.version_tag("v12.3") == "v12"


@pytest.mark.parametrize("flag", ["--data", "--out", "--reports"])
def test_main_refuses_paths_outside_service_folders(tmp_path, flag, capsys):
    assert train.main([flag, str(tmp_path / "x")]) == 2
    assert "altında olmalı" in capsys.readouterr().err
