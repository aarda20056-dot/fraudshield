"""K1-04: bölüştürme ve kappa betikleri. Örnek metinler uydurmadır, veri setinden alınmadı."""
import csv
import json
import math

import pandas as pd
import pytest

from training import agreement, split_for_labeling as split


def make_source(path, n_spam=130, n_normal=20, duplicates=3):
    rows = []
    for i in range(n_spam):
        rows.append((f"Kampanya {i}: indirim fırsatı, RET yaz", 1, "Spam"))
    for i in range(duplicates):
        rows.append((f"Kampanya {i}: indirim fırsatı, RET yaz", 1, "Spam"))  # birebir tekrar
    for i in range(n_normal):
        rows.append((f"Akşam görüşürüz {i}", 2, "Normal"))
    pd.DataFrame(rows, columns=["Message", "Group", "GroupText"]).to_csv(path, sep=";", index=False, encoding="utf-8")
    return path


def read_csv(path):
    with open(path, encoding="utf-8-sig", newline="") as file:
        return list(csv.reader(file))


def test_sample_id_is_pandas_row_index():
    assert split.sample_id(0) == "tsc-000000"
    assert split.sample_id(731) == "tsc-000731"


def test_split_is_deterministic_and_disjoint(tmp_path):
    source = make_source(tmp_path / "src.csv")
    m1 = split.run(source, tmp_path / "a", check_hash=False)
    m2 = split.run(source, tmp_path / "b", check_hash=False)
    for name in ("calibration_k1.csv", "part_k1.csv", "part_k3.csv"):
        assert read_csv(tmp_path / "a" / name) == read_csv(tmp_path / "b" / name)
    assert m1 == m2

    cal = read_csv(tmp_path / "a" / "calibration_k1.csv")
    assert cal[0] == ["sample_id", "text", "label"]
    assert read_csv(tmp_path / "a" / "calibration_k3.csv") == cal
    ids = {name: {r[0] for r in read_csv(tmp_path / "a" / name)[1:]} for name in ("calibration_k1.csv", "part_k1.csv", "part_k3.csv")}
    assert len(ids["calibration_k1.csv"]) == 100
    assert not ids["calibration_k1.csv"] & ids["part_k1.csv"]
    assert not ids["part_k1.csv"] & ids["part_k3.csv"]
    assert (m1["spam_rows"], m1["duplicates_excluded"], m1["pool"]) == (133, 3, 130)
    assert m1["parts"] == {"k1": 15, "k3": 15}
    assert all(r[2] == "" for r in cal[1:])


def test_duplicates_point_to_first_occurrence(tmp_path):
    source = make_source(tmp_path / "src.csv")
    split.run(source, tmp_path / "out", check_hash=False)
    dups = pd.read_csv(tmp_path / "out" / "duplicates.csv")
    assert dups.to_dict("records")[0] == {"sample_id": "tsc-000130", "same_as": "tsc-000000"}
    manifest = json.loads((tmp_path / "out" / "split_manifest.json").read_text(encoding="utf-8"))
    assert manifest["seed"] == 42


def test_refuses_to_overwrite_and_checks_hash(tmp_path):
    source = make_source(tmp_path / "src.csv")
    split.run(source, tmp_path / "out", check_hash=False)
    with pytest.raises(FileExistsError):
        split.run(source, tmp_path / "out", check_hash=False)
    with pytest.raises(ValueError, match="SHA-256"):
        split.run(source, tmp_path / "other")


def write_labels(path, rows):
    with open(path, "w", encoding="utf-8", newline="") as file:
        writer = csv.writer(file, quoting=csv.QUOTE_ALL)
        writer.writerow(["sample_id", "text", "label"])
        writer.writerows(rows)
    return path


def test_kappa_matrix_and_empty_labels(tmp_path):
    a = [("tsc-000001", "x1", "advertisement"), ("tsc-000002", "x2", "fraud"), ("tsc-000003", "x3", "normal"),
         ("tsc-000004", "x4", "advertisement"), ("tsc-000005", "x5", "")]
    b = [("tsc-000001", "x1", "advertisement"), ("tsc-000002", "x2", "advertisement"), ("tsc-000003", "x3", "normal"),
         ("tsc-000004", "x4", "advertisement"), ("tsc-000005", "x5", "fraud")]
    first = agreement.read_labels(write_labels(tmp_path / "k1.csv", a))
    second = agreement.read_labels(write_labels(tmp_path / "k3.csv", b))
    result = agreement.measure(first, second)
    assert result.empty == ["tsc-000005"]
    assert len(result.compared) == 4
    assert result.disagreements == ["tsc-000002"]
    assert result.agreement == pytest.approx(0.75)
    assert result.matrix[2] == [0, 1, 0]  # Kişi 1 fraud dedi, Kişi 3 advertisement
    assert 0 < result.kappa < 1
    assert "Cohen kappa" in agreement.format_report(result)

    out = tmp_path / "dis.csv"
    assert agreement.write_disagreements(out, result, first, second) == 2
    assert read_csv(out)[1] == ["tsc-000002", "x2", "fraud", "advertisement", ""]
    with pytest.raises(agreement.InputError):
        agreement.write_disagreements(out, result, first, second)


def test_perfect_agreement_and_mismatched_files(tmp_path):
    rows = [("tsc-000001", "x1", "advertisement"), ("tsc-000002", "x2", "fraud"), ("tsc-000003", "x3", "normal")]
    first = agreement.read_labels(write_labels(tmp_path / "k1.csv", rows))
    result = agreement.measure(first, dict(first))
    assert result.kappa == pytest.approx(1.0)
    assert agreement.main([str(tmp_path / "k1.csv"), str(tmp_path / "k1.csv")], base=tmp_path) == 0

    other = agreement.read_labels(write_labels(tmp_path / "k3.csv", rows[:2]))
    with pytest.raises(agreement.InputError, match="aynı mesajları"):
        agreement.measure(first, other)
    bad = write_labels(tmp_path / "bad.csv", [("tsc-000001", "x", "Fraud")])
    with pytest.raises(agreement.InputError, match="geçersiz"):
        agreement.read_labels(bad)


def test_all_empty_gives_nan_and_exit_1(tmp_path):
    rows = [("tsc-000001", "x1", ""), ("tsc-000002", "x2", "")]
    path = write_labels(tmp_path / "k1.csv", rows)
    result = agreement.measure(agreement.read_labels(path), agreement.read_labels(path))
    assert math.isnan(result.kappa)
    assert agreement.main([str(path), str(path)], base=tmp_path) == 1


def test_empty_labels_make_result_inconclusive(tmp_path):
    """Kişi 3'ün #135 senaryosu: dolu satırlarda kappa hedefi geçse bile boş satır varken sonuç kesin değil."""
    rows = [("tsc-000001", "x1", "advertisement"), ("tsc-000002", "x2", "fraud"), ("tsc-000003", "x3", "normal")]
    full = write_labels(tmp_path / "k1.csv", rows)
    with_empty = write_labels(tmp_path / "k3.csv", rows[:2] + [("tsc-000003", "x3", "")])
    result = agreement.measure(agreement.read_labels(full), agreement.read_labels(with_empty))
    assert result.kappa == pytest.approx(1.0)
    assert not agreement.passed(result)
    assert "kesin değil" in agreement.format_report(result)
    assert agreement.main([str(full), str(with_empty)], base=tmp_path) == 1


def test_paths_outside_data_dir_are_refused(tmp_path, capsys):
    """Komut satırından gelen yol data/ dışındaysa dosya okunmaz, yazılmaz (çıkış 2)."""
    data = tmp_path / "data"
    data.mkdir()
    inside = write_labels(data / "k1.csv", [("tsc-000001", "x1", "fraud")])
    outside = write_labels(tmp_path / "k3.csv", [("tsc-000001", "x1", "fraud")])
    assert agreement.main([str(inside), str(outside)], base=data) == 2
    assert "altında olmalı" in capsys.readouterr().err
    assert agreement.main([str(inside), str(inside), "--disagreements", str(tmp_path / "d.csv")], base=data) == 2
    assert not (tmp_path / "d.csv").exists()
    assert agreement.main([str(inside), str(data / ".." / "k3.csv")], base=data) == 2
    source = make_source(tmp_path / "src.csv")
    assert split.main(["--source", str(source), "--out", str(data / "out")], base=data) == 2
    assert not (data / "out").exists()
