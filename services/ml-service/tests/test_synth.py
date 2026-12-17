"""K1-05: sentetik örnek üretimi ve eleme."""
import csv
import re

import pytest

from training import synth


def test_generate_is_deterministic_and_fills_every_slot():
    rows = synth.generate()
    assert rows == synth.generate()
    assert len(rows) == len(synth.TEMPLATES) * synth.PER_TEMPLATE
    assert len({r["sample_id"] for r in rows}) == len({r["text"] for r in rows}) == len(rows)
    for row in rows:
        assert row["template"] and row["source"] == "synthetic" and row["label"] == "fraud"
        assert not re.search(r"[{}]", row["text"])
        assert "http" not in row["text"].lower()


def test_templates_cover_every_kind_with_unique_codes():
    codes = synth.template_codes()
    assert {kind for _, kind, _ in codes} == synth.KINDS
    assert len({code for code, _, _ in codes}) == len(codes)
    assert codes[0][0] == "kargo-01"


def test_variations_keep_links_and_masks():
    text = "Ödeme için hxxps://bit.ly/xxxx ya da 0850XXXXXXX, Sn. [AD] TRXXXX"
    assert synth.to_ascii(text) == "Odeme icin hxxps://bit.ly/xxxx ya da 0850XXXXXXX, Sn. [AD] TRXXXX"
    assert synth.to_upper("iş için hxxps://bit.ly/xxxx") == "İŞ İÇİN hxxps://bit.ly/xxxx"
    rng = synth.random.Random(1)
    for _ in range(50):
        changed = synth.typo(text + " güncelleyin", rng)
        assert "hxxps://bit.ly/xxxx" in changed and "0850XXXXXXX" in changed and "TRXXXX" in changed
        assert changed != text + " güncelleyin"


def test_collect_keeps_only_approved_rows(tmp_path):
    (tmp_path / "labeling").mkdir()
    assert synth.main(["generate"], data=tmp_path) == 0
    assert synth.main(["generate"], data=tmp_path) == 2  # eleme dosyasının üzerine yazmaz
    review = tmp_path / "labeling" / "sentetik_eleme.csv"
    rows = synth.read(review)
    assert all(r["label"] == "" for r in rows)
    rows[0]["label"] = rows[4]["label"] = "fraud"
    synth.write(review, ["sample_id", "text", "label"], rows, force=True)
    assert synth.main(["collect"], data=tmp_path) == 0
    with open(tmp_path / "collected" / "synthetic.csv", encoding="utf-8-sig", newline="") as file:
        kept = list(csv.DictReader(file))
    assert [r["sample_id"] for r in kept] == [rows[0]["sample_id"], rows[4]["sample_id"]]
    assert kept[0]["template"] == "kargo-01"


def test_collect_rejects_changed_text_and_other_labels():
    candidates = synth.generate()
    review = [{"sample_id": r["sample_id"], "text": r["text"], "label": ""} for r in candidates]
    with pytest.raises(ValueError, match="metin"):
        synth.collect(candidates, [{**review[0], "text": "başka"}, *review[1:]])
    with pytest.raises(ValueError, match="yalnızca fraud"):
        synth.collect(candidates, [{**review[0], "label": "normal"}, *review[1:]])
    with pytest.raises(ValueError, match="sample_id"):
        synth.collect(candidates, review[1:])


def test_fill_capitalizes_sentence_start():
    text = synth.fill("İade onaylandı. {acele} tıklayın: {link}", synth.random.Random(3))
    assert re.match(r"İade onaylandı\. [A-ZÇĞİÖŞÜ0-9]", text)
    assert "hxxp" in text
