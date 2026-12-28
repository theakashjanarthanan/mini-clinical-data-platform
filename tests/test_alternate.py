"""Alternate synthetic folders derived from the validation vocabulary."""

import csv
import os
import sqlite3
import sys
from contextlib import closing

import pytest

from clarity.__main__ import main
from clarity.checks import fixtures
from clarity.pipeline import ingest
from clarity.query import CHALLENGE, members, release


def test_different_layout_order_and_exposures(tmp_path):
    fixtures(tmp_path)
    # A later diagnosis is valid. Use a new formulation, reordered columns,
    # quoted labels, and offsets whose UTC dates would change eligibility.
    with (tmp_path / "medications.csv").open(
        "w", newline="", encoding="utf-8-sig"
    ) as f:
        w = csv.writer(f)
        w.writerow(["DESCRIPTION", "CODE", "STOP", "START", "PATIENT"])
        for i in range(10):
            w.writerow(
                [
                    "Metformin, extended release",
                    "novel",
                    "",
                    "2018-01-02T23:30:00-07:00",
                    f"case-{i}",
                ]
            )
    with (tmp_path / "observations.csv").open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["PATIENT", "DATE", "CODE", "VALUE", "UNITS", "TYPE"])
        for i in range(10):
            for value in ("5.7", "5.700001", "6"):
                w.writerow(
                    [
                        f"case-{i}",
                        "2018-01-03T00:05:00+10:00",
                        "4548-4",
                        value,
                        "%",
                        "numeric",
                    ]
                )
    key = os.urandom(32)
    with (
        closing(sqlite3.connect(":memory:")) as first,
        closing(sqlite3.connect(":memory:")) as second,
    ):
        stats = ingest(first, tmp_path, key, False)
        ingest(second, tmp_path, key, True)
        assert stats["medications"]["rules"]["Ingredient description fallback"] == 10
        assert stats["observations"]["kept"] == 30
        assert release(first, CHALLENGE) == {"status": "released", "count": 10}
        assert members(first, CHALLENGE) == members(second, CHALLENGE)


def test_leap_day_and_unfamiliar_codes(tmp_path):
    fixtures(tmp_path)
    (tmp_path / "patients.csv").write_text(
        "Id,BIRTHDATE,DEATHDATE\nx,2000-02-29,\ny,2000-02-29,\n"
    )
    (tmp_path / "medications.csv").write_text(
        "PATIENT,START,STOP,CODE,DESCRIPTION\nx,2018-02-28,,860975,Metformin\ny,2018-03-01,,860975,Metformin\ny,2017-06-01,,new,Unmapped\n"
    )
    (tmp_path / "conditions.csv").write_text(
        "PATIENT,START,STOP,CODE\nx,2019-01-01,,unknown\n"
    )
    (tmp_path / "observations.csv").write_text(
        "PATIENT,DATE,CODE,VALUE,UNITS,TYPE\nx,2019-01-01,unknown,3,%,numeric\n"
    )
    with closing(sqlite3.connect(":memory:")) as db:
        stats = ingest(db, tmp_path, os.urandom(32))
        assert db.execute("select age from medications order by age").fetchall() == [
            (17,),
            (18,),
        ]
        for t, reason in [
            ("conditions", "unknown_diagnosis"),
            ("medications", "unknown_drug"),
            ("observations", "unknown_lab"),
        ]:
            assert stats[t]["reasons"][reason] == stats[t]["rejected"] == 1


def test_failed_rebuild_preserves_snapshot(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    source = tmp_path / "changed folder"
    source.mkdir()
    fixtures(source)
    monkeypatch.setattr(sys, "argv", ["clarity", "--data", str(source), "--build-only"])
    main()
    store = tmp_path / ".runtime" / "clinical.sqlite"
    previous = store.read_bytes()
    with (source / "patients.csv").open("a") as f:
        f.write("case-0,2005-01-02,\n")
    with pytest.raises(SystemExit, match="conflicting_identity"):
        main()
    assert store.read_bytes() == previous
    assert not (store.parent / "staging.sqlite").exists()


@pytest.mark.parametrize(
    "surname", ["White", "Day", "Open", "Count", "First", "Blank", "Young"]
)
def test_public_label_collision_and_real_leak(tmp_path, monkeypatch, surname):
    from clarity import api

    monkeypatch.chdir(tmp_path)
    fixtures(tmp_path)
    source = tmp_path / "patients.csv"
    lines = source.read_text().splitlines()
    lines[0] += ",LAST"
    for i in range(1, len(lines)):
        lines[i] += "," + surname if i == 1 else ","
    source.write_text("\n".join(lines) + "\n")
    monkeypatch.setattr(
        sys, "argv", ["clarity", "--data", str(tmp_path), "--build-only"]
    )
    main()
    store = tmp_path / ".runtime" / "clinical.sqlite"
    previous = store.read_bytes()
    original = api.checks

    def leaked():
        result = original()
        result[0]["name"] = surname
        return result

    monkeypatch.setattr(api, "checks", leaked)
    with pytest.raises(SystemExit, match="unsafe_output"):
        main()
    assert store.read_bytes() == previous


def test_new_combination_and_single_ingredient(tmp_path):
    fixtures(tmp_path)
    path = tmp_path / "medications.csv"
    with path.open("a") as f:
        for i in range(10):
            f.write(
                f"case-{i},2020-01-01,,new,Losartan 50 MG / Hydrochlorothiazide 12.5 MG\n"
            )
            f.write(f"case-{i},2020-01-01,,new2,Insulin human isophane\n")
        f.write("case-1,2020-01-02,,new3,without metformin\n")
    from clarity.query import Query

    with closing(sqlite3.connect(":memory:")) as db:
        report = ingest(db, tmp_path, os.urandom(32))["medications"]
        assert report["rules"]["Ingredient description fallback"] == 20
        assert report["reasons"]["unknown_drug"] == 1
        for drug in ("losartan", "hydrochlorothiazide", "insulin human isophane"):
            assert release(db, Query(drug=drug)) == {"status": "released", "count": 10}
        assert not members(db, Query(drug="insulin human"))


@pytest.mark.parametrize("shift", [True, False])
@pytest.mark.parametrize(
    "stop", ["2017-02-29", "not-a-valid-stop", "2017-12-31T25:00:00Z"]
)
def test_malformed_stop_preserves_earliest_start(tmp_path, shift, stop):
    fixtures(tmp_path)
    path = tmp_path / "medications.csv"
    with path.open("a") as f:
        early = f"case-0,2017-01-02,{stop},860975,Metformin\n"
        f.write(early * 2)
        f.write(f"case-1,2017-01-02,{stop},novel,unknown\n")
        f.write(f"case-2,2017-02-29,{stop},860975,Metformin\n")
    with closing(sqlite3.connect(":memory:")) as db:
        stats = ingest(db, tmp_path, b"t" * 32, shift)["medications"]
        assert stats["kept"] == 11
        assert stats["duplicates"] == 1
        assert stats["rejected"] == 2
        assert stats["reasons"]["unknown_drug"] == stats["reasons"]["invalid_date"] == 1
        assert stats["rules"]["Malformed stop cleared"] == 1
        assert stats["rules"]["Open medication end"] == 10
        assert stats["rules"]["Timestamp to calendar date"] == 10
        assert db.execute("SELECT * FROM corrections").fetchall() == [
            ("medications", 12, "Malformed stop cleared")
        ]
        assert db.execute(
            "SELECT age, stop FROM medications WHERE age<18"
        ).fetchall() == [(17, None)]
        assert len(members(db, CHALLENGE)) == 9
        assert release(db, CHALLENGE) == {"status": "suppressed"}


def test_invalid_condition_stop_is_still_rejected(tmp_path):
    fixtures(tmp_path)
    with (tmp_path / "conditions.csv").open("a") as f:
        f.write("case-0,2020-01-01,impossible,44054006\n")
    with closing(sqlite3.connect(":memory:")) as db:
        stats = ingest(db, tmp_path, b"t" * 32)["conditions"]
        assert stats["reasons"]["invalid_date"] == 1
        assert not db.execute("SELECT * FROM corrections").fetchall()


def test_default_dataset_and_snapshot_reuse(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    folder = tmp_path / "dataset"
    folder.mkdir()
    fixtures(folder)
    launched = []
    monkeypatch.setattr("uvicorn.run", lambda app, **_kwargs: launched.append(app))
    monkeypatch.setattr(sys, "argv", ["clarity", "--operator"])
    main()
    store = tmp_path / ".runtime" / "clinical.sqlite"
    assert store.is_file()
    previous = store.read_bytes()
    with (folder / "patients.csv").open("a") as stream:
        stream.write("case-0,2005-01-02,\n")
    main()
    assert len(launched) == 2
    assert store.read_bytes() == previous
    monkeypatch.setattr(sys, "argv", ["clarity", "--build-only"])
    with pytest.raises(SystemExit, match="conflicting_identity"):
        main()
    assert store.read_bytes() == previous


def test_missing_default_dataset(tmp_path, monkeypatch, capsys):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(sys, "argv", ["clarity"])
    with pytest.raises(SystemExit):
        main()
    assert "./dataset" in capsys.readouterr().err
