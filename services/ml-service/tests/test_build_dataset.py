"""K1-05: birleştirme, yinelenen ayıklama ve bölme. Örnek metinler uydurmadır."""
import csv
from collections import Counter

import pandas as pd
import pytest

from training import build_dataset as build

WORDS = ["elma", "kitap", "deniz", "masa", "bulut", "kalem", "yolcu", "tarla", "gemi", "orman", "saat", "kedi"]


def words(i: int, n: int = 5) -> str:
    """Her i için birbirine benzemeyen bir metin."""
    return " ".join(WORDS[(i // len(WORDS) ** k + k) % len(WORDS)] + "abcdefghij"[(i + k * 3) % 10] for k in range(n))


def row(sample_id, text, label="fraud", source="collected", template=""):
    return {"sample_id": sample_id, "text": text, "label": label, "source": source, "split": "", "template": template, "url": ""}


def write(path, columns, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.writer(file)
        writer.writerow(columns)
        writer.writerows(rows)


@pytest.fixture
def data(tmp_path):
    messages = [(f"selam {words(i)}", 2) for i in range(100)] + [(f"indirim {words(i + 200)}", 1) for i in range(100)]
    (tmp_path / "raw").mkdir()
    pd.DataFrame(messages, columns=["Message", "Group"]).to_csv(tmp_path / "raw" / "TurkishSMSCollection.csv", sep=";", index=False)
    write(tmp_path / "labeled" / "spam_relabeled.csv", ["sample_id", "text", "label"],
          [(f"tsc-{i + 100:06d}", text, "advertisement") for i, (text, _) in enumerate(messages[100:])])
    write(tmp_path / "collected" / "fraud_real.csv", ["sample_id", "text", "label", "source", "url"],
          [(f"fr-{i:06d}", f"borcunuz {words(i + 400)} http://ornek.com/{i}", "fraud", "collected", "https://kaynak") for i in range(40)])
    write(tmp_path / "collected" / "synthetic.csv", ["sample_id", "text", "label", "source", "template", "url"],
          [(f"syn-{i:06d}", f"kargonuz {words(i + 700)}", "fraud", "synthetic", f"kargo-{i % 15:02d}", "") for i in range(45)])
    return tmp_path


def test_uniform_text_masks_and_defangs():
    clean = build.uniform_text
    assert clean("Tikla http://mobiltr.co/BiP") == "Tikla hxxp://mobiltr.co/BiP"
    assert clean("www.ornek.com.tr adresinde") == "www[.]ornek[.]com[.]tr adresinde"
    assert clean("hxxps://a.com ve ornek[.]com/a") == "hxxps://a.com ve ornek[.]com/a"
    assert clean("Ara 0532 123 45 67") == "Ara 0532XXXXXXX"
    assert clean("Ara 08501234567") == "Ara 0850XXXXXXX"
    assert clean("Ara 0412 123 45 67") == "Ara 0412XXXXXXX"  # 04xx alan kodlari (Kisi 3 incelemesi)
    assert clean("TR12 0001 0002 0003 0004 0005 06 hesaba") == "TR" + "X" * 24 + " hesaba"
    assert clean("TC 12345678901 no") == "TC XXXXXXXXXXX no"
    assert clean("Sayin [...] borcunuz 1.250,00 TL, kod 123456, 4440724") == "Sayin borcunuz 1.250,00 TL, kod 123456, 4440724"


def test_uniform_text_is_stable():
    for text in ("http://a.com", "www.a.com 05321234567", "hxxps://x.ly/a [LINK]"):
        once = build.uniform_text(text)
        assert build.uniform_text(once) == once


def test_deduplicate_ignores_case_accents_and_spaces_and_prefers_real():
    rows = [row("syn-000001", "Şifreniz  bloke", source="synthetic", template="x"), row("fr-000001", "SIFRENIZ bloke")]
    kept, dropped = build.deduplicate(rows)
    assert [r["sample_id"] for r in kept] == ["fr-000001"]
    assert dropped[0][0]["sample_id"] == "syn-000001"


def test_group_rows_joins_near_copies_and_templates():
    rows = [
        row("a", "Kargonuz teslim edilemedi adresinizi guncelleyin hxxps://a.com"),
        row("b", "Kargonuz teslim edilemedi, adresinizi guncelleyin! hxxps://b.net/123"),
        row("c", "Aksam yemege geliyor musun"),
        row("d", "bambaska bir cumle", source="synthetic", template="t"),
        row("e", "hic benzemeyen metin", source="synthetic", template="t"),
        row("f", "123"),
        row("g", "456"),
    ]
    groups = {frozenset(r["sample_id"] for r in g) for g in build.group_rows(rows)}
    assert groups == {frozenset("ab"), frozenset("c"), frozenset("de"), frozenset("f"), frozenset("g")}


def test_build_meets_split_rules(data):
    rows, info = build.build(data, check_hash=False, min_real_fraud=40)
    real = [r for r in rows if r["source"] != "synthetic"]
    for label, total in (("normal", 100), ("advertisement", 100), ("fraud", 40)):
        counts = Counter(r["split"] for r in real if r["label"] == label)
        for split, share in build.SPLITS.items():
            assert abs(counts[split] - share * total) <= 2, (label, counts)
    synthetic = [r for r in rows if r["source"] == "synthetic"]
    assert {r["split"] for r in synthetic} == {"train"}
    real_train = sum(r["label"] == "fraud" and r["split"] == "train" for r in real)
    assert len(synthetic) == real_train and info["synthetic_dropped"] == 45 - real_train
    assert not any("http" in r["text"] for r in rows)
    assert rows == build.build(data, check_hash=False, min_real_fraud=40)[0]


def test_real_copy_of_synthetic_never_reaches_test():
    rows = [row(f"fr-{i:06d}", f"gercek {words(i)}") for i in range(30)]
    rows.append(row("syn-000001", f"gercek {words(3)} hxxps://x.com", source="synthetic", template="t"))
    build.assign_splits(build.group_rows(rows))
    assert rows[3]["split"] == rows[-1]["split"] == "train"


def test_overrides_change_labels_and_remove_rows_without_moving_splits(data):
    before = {r["sample_id"]: r for r in build.build(data, check_hash=False, min_real_fraud=38)[0]}
    write(data / "labeled" / "label_overrides.csv", ["sample_id", "label", "reason", "decided_by"],
          [("tsc-000000", "advertisement", "test", "Kisi 1"), ("fr-000001", "", "metin eksik", "Kisi 1")])
    rows, info = build.build(data, check_hash=False, min_real_fraud=38)
    after = {r["sample_id"]: r for r in rows}
    assert info["overrides"] == {"changed": 1, "removed": 1}
    assert after["tsc-000000"]["label"] == "advertisement" and "fr-000001" not in after
    real = [i for i in after if not i.startswith("syn-")]
    assert all(after[i]["split"] == before[i]["split"] for i in real)


@pytest.mark.parametrize(("line", "message"), [(("yok-000001", "fraud", "", ""), "olmayan"), (("tsc-000000", "spam", "", ""), "geçersiz")])
def test_overrides_reject_unknown_ids_and_labels(data, line, message):
    write(data / "labeled" / "label_overrides.csv", ["sample_id", "label", "reason", "decided_by"], [line])
    with pytest.raises(ValueError, match=message):
        build.build(data, check_hash=False, min_real_fraud=38)


def test_build_stops_below_real_fraud_minimum(data):
    with pytest.raises(ValueError, match="en az 41"):
        build.build(data, check_hash=False, min_real_fraud=41)


def test_validate_reports_bad_rows():
    with pytest.raises(ValueError, match="3 sorun"):
        build.validate([row("a", "x", label="spam"), row("b", "y", source="synthetic"), row("c", "")])


def test_main_refuses_to_overwrite_frozen_file(data, capsys, monkeypatch):
    original = build.build
    monkeypatch.setattr(build, "build", lambda d: original(d, check_hash=False, min_real_fraud=40))
    assert build.main([], data=data) == 0
    assert "SHA-256" in capsys.readouterr().out
    frozen = (data / "processed" / "dataset_v1.csv").read_bytes()
    assert build.main([], data=data) == 2
    assert build.main(["--force"], data=data) == 0
    assert (data / "processed" / "dataset_v1.csv").read_bytes() == frozen
    assert build.main(["--out", str(data.parent / "x.csv")], data=data) == 2
