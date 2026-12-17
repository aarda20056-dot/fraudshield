"""training/check_labels.py testleri. Örnek metinler uydurmadır, veri setinden alınmamıştır."""

import csv
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "training"))
import check_labels  # noqa: E402

HEADER = "sample_id,text,label\n"


def write(tmp_path: Path, body: str, name: str = "part.csv", *, header: str = HEADER, encoding: str = "utf-8") -> Path:
    path = tmp_path / name
    path.write_text(header + body, encoding=encoding, newline="")
    return path


def labeled(n: int, start: int = 1) -> str:
    labels = check_labels.LABELS
    return "".join(f'tsc-{i:06d},"Deneme mesajı {i}, kısa",{labels[i % 3]}\n' for i in range(start, start + n))


def test_clean_file_passes_with_distribution(tmp_path, capsys, monkeypatch):
    monkeypatch.chdir(tmp_path)
    path = write(tmp_path, labeled(6))
    assert check_labels.main(["check", str(path), "--expected-rows", "6"]) == 0
    out = capsys.readouterr().out
    assert "normal        2" in out
    assert "Sonuç: hata yok" in out


def test_bom_from_excel_is_accepted(tmp_path):
    path = write(tmp_path, labeled(3), encoding="utf-8-sig")
    assert check_labels.check(path, expected_rows=None).errors == []


def test_empty_label_is_warning_by_default_and_error_with_strict(tmp_path, capsys, monkeypatch):
    monkeypatch.chdir(tmp_path)
    path = write(tmp_path, labeled(2) + 'tsc-000009,"Emin değilim",\n')
    message = f"1 satırda label boş ({check_labels.EMPTY_NOTE}): tsc-000009"
    report = check_labels.check(path, expected_rows=None)
    assert report.errors == []
    assert report.warnings == [message]
    report = check_labels.check(path, expected_rows=None, strict=True)
    assert report.errors == [message]
    assert "K1-04'te birlikte karar verilir" in message
    assert check_labels.main(["check", str(path)]) == 0
    assert check_labels.main(["check", str(path), "--strict"]) == 1


def test_invalid_label_duplicate_id_bad_id_empty_text_and_row_count(tmp_path):
    body = (
        'tsc-000001,"Bir",Fraud\n'
        'tsc-000002,"İki",spam\n'
        'tsc-000002,"Üç",normal\n'
        'tsc-12,"Dört",normal\n'
        'tsc-000005,"  ",normal\n'
    )
    errors = check_labels.check(write(tmp_path, body), expected_rows=1218).errors
    assert any("label 'Fraud' geçersiz" in e and "'fraud' mı" in e for e in errors)
    assert any("label 'spam' geçersiz" in e for e in errors)
    assert any("sample_id 3. satırda da var" in e for e in errors)
    assert any("satır 5 (tsc-12): sample_id" in e for e in errors)
    assert any("text boş" in e for e in errors)
    assert "5 satır var, pay 1218 satır" in errors


def test_unquoted_comma_in_text_is_reported(tmp_path):
    errors = check_labels.check(write(tmp_path, "tsc-000001,Merhaba, nasılsın,normal\n"), expected_rows=None).errors
    assert errors == ["satır 2: 4 sütun var, 3 olmalı (metindeki virgül tırnak içinde mi?)"]


def test_semicolon_file_and_wrong_encoding_exit_2(tmp_path, capsys, monkeypatch):
    monkeypatch.chdir(tmp_path)
    semicolon = write(tmp_path, 'tsc-000001;"Bir";normal\n', header="sample_id;text;label\n")
    assert check_labels.main(["check", str(semicolon)]) == 2
    assert "noktalı virgül" in capsys.readouterr().err
    cp1254 = write(tmp_path, 'tsc-000001,"Şifre",normal\n', name="cp.csv", encoding="cp1254")
    assert check_labels.main(["check", str(cp1254)]) == 2
    assert "UTF-8 değil" in capsys.readouterr().err


def test_sample_writes_blank_labels_reproducibly(tmp_path):
    source = write(tmp_path, labeled(80) + 'tsc-000999,"Boş",\n')
    first = check_labels.sample(source, size=50, seed=7, out=tmp_path / "a.csv")
    second = check_labels.sample(source, size=50, seed=7, out=tmp_path / "b.csv")
    assert [r.sample_id for r in first] == [r.sample_id for r in second]
    with (tmp_path / "a.csv").open(encoding="utf-8", newline="") as file:
        rows = list(csv.DictReader(file))
    assert len(rows) == 50
    assert {r["label"] for r in rows} == {""}
    assert "tsc-000999" not in {r["sample_id"] for r in rows}
    with pytest.raises(check_labels.UsageError, match="üzerine yazılmaz"):
        check_labels.sample(source, size=50, seed=7, out=tmp_path / "a.csv")


def test_compare_reports_agreement_and_mismatches(tmp_path, capsys, monkeypatch):
    monkeypatch.chdir(tmp_path)
    source = write(tmp_path, labeled(4))
    redo = write(
        tmp_path,
        'tsc-000001,"Deneme mesajı 1, kısa",advertisement\n'
        'tsc-000002,"Deneme mesajı 2, kısa",normal\n',
        name="redo.csv",
    )
    assert check_labels.main(["compare", str(source), str(redo)]) == 0
    out = capsys.readouterr().out
    assert "Uyum: 1/2 (%50.0)" in out
    assert "tsc-000002: fraud -> normal" in out


def test_compare_rejects_unknown_id_changed_text_and_blank(tmp_path):
    source = write(tmp_path, labeled(2))
    redo = write(
        tmp_path,
        'tsc-000001,"Başka metin",advertisement\n'
        'tsc-000002,"Deneme mesajı 2, kısa",\n'
        'tsc-000077,"Yok",normal\n',
        name="redo.csv",
    )
    mismatches, errors, compared = check_labels.compare(source, redo)
    assert compared == 0
    assert mismatches == []
    assert len(errors) == 3
    assert "1 satır iki dosyada da geçerli bir etiket taşımıyor" in errors[-1]
    assert "tsc-000002" in errors[-1]


def test_paths_must_be_csv_files_under_working_directory(tmp_path, capsys, monkeypatch):
    work = tmp_path / "work"
    work.mkdir()
    write(work, labeled(2))
    outside = write(tmp_path, labeled(2), name="outside.csv")
    write(work, labeled(2), name="notes.txt")
    monkeypatch.chdir(work)
    assert check_labels.main(["check", "part.csv"]) == 0
    capsys.readouterr()
    assert check_labels.main(["check", str(outside)]) == 2
    assert "çalışma klasörünün" in capsys.readouterr().err
    assert check_labels.main(["check", "../outside.csv"]) == 2
    assert check_labels.main(["check", "notes.txt"]) == 2
    assert ".csv uzantılı" in capsys.readouterr().err
    assert check_labels.main(["sample", "part.csv", "--size", "1", "--out", "../out.csv"]) == 2
    assert not (tmp_path / "out.csv").exists()


def test_warns_when_file_is_outside_gitignored_data_dir(tmp_path, capsys, monkeypatch):
    data = tmp_path / "data"
    data.mkdir()
    inside = write(data, labeled(2))
    outside = write(tmp_path, labeled(2), name="root.csv")
    assert check_labels.warn_outside_data_dir(inside, data) is False
    assert capsys.readouterr().err == ""
    assert check_labels.warn_outside_data_dir(outside, data) is True
    assert "services/ml-service/data/ altında değil" in capsys.readouterr().err


def test_main_warns_for_csv_outside_data_dir_but_still_checks(tmp_path, capsys, monkeypatch):
    monkeypatch.chdir(tmp_path)
    path = write(tmp_path, labeled(3))
    assert check_labels.main(["check", str(path)]) == 0
    captured = capsys.readouterr()
    assert "UYARI" in captured.err and "commit" in captured.err
    assert "Sonuç: hata yok" in captured.out


def test_sample_id_accepts_collected_fraud_prefix():
    """K1-05: dışarıdan toplanan fraud örneklerinin numarası 'fr-' ile başlar."""
    for sample_id in ("tsc-000731", "fr-000001", "neg-000001", "syn-000001"):
        assert not check_labels.row_errors(check_labels.Row(2, sample_id, "metin", "fraud"), {})
    for sample_id in ("fr-0001", "xx-000001", "tsc-fr-000001"):
        assert check_labels.row_errors(check_labels.Row(2, sample_id, "metin", "fraud"), {})
