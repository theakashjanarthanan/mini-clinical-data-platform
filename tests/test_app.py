import os
import sqlite3
from contextlib import closing

import pytest
from fastapi.testclient import TestClient

from clarity.api import create_app
from clarity.checks import checks, fixtures
from clarity.pipeline import Invalid, calendar, ingest, lab_value
from clarity.query import CHALLENGE


@pytest.fixture
def store(tmp_path):
    fixtures(tmp_path)
    path = tmp_path / "test.sqlite"
    with closing(sqlite3.connect(path)) as db:
        stats = ingest(db, tmp_path, os.urandom(32))
        for t in stats.values():
            assert t["input"] == t["kept"] + t["duplicates"] + t["rejected"]
        assert db.execute("select count(*) from decisions").fetchone()[0] == 4
    assert b"case-0" not in path.read_bytes()
    return path


def test_mutations():
    assert all(c["passed"] for c in checks())


@pytest.mark.parametrize(
    "payload",
    [
        {"diagnosis": "44054006"},
        {"drug": "metformin"},
        {"lab": {"code": "4548-4", "unit": "%", "op": "gt", "value": "5.7"}},
        CHALLENGE.model_dump(),
    ],
)
def test_counts(store, payload):
    client = TestClient(create_app(store))
    assert client.post("/api/count", json=payload).json() == {
        "status": "released",
        "count": 10,
    }
    with closing(sqlite3.connect(store)) as db:
        for rowid in range(10, 0, -1):
            for table in ("medications", "observations", "conditions", "patients"):
                db.execute(f"DELETE FROM {table} WHERE rowid=?", (rowid,))
            db.commit()
            response = client.post("/api/count", json=payload)
            assert response.status_code == 200
            assert response.json() == {"status": "suppressed"}
    assert client.get("/api/quality").status_code == 404
    assert client.get("/api/config").json()["operator"] is False


@pytest.mark.parametrize(
    "bad",
    [
        {},
        {"patient": "secret"},
        {"drug": "secret' OR 1=1"},
        {"min_age": 18},
        {"drug": "metformin", "min_age": True},
        {"lab": {"code": "4548-4", "unit": "mg", "op": "gt", "value": "5"}},
    ],
)
def test_no_echo(store, bad):
    r = TestClient(create_app(store)).post("/api/count", json=bad)
    assert r.status_code == 422 and r.json() == {"error": "invalid_filters"}


def test_calendar_and_units():
    assert str(calendar("2024-12-31T23:59:59-07:00")) == "2024-12-31"
    assert lab_value("10834-0", "3.5", "g/dL", "numeric", b"")[:2] == (35000000, "g/L")
    with pytest.raises(Invalid):
        lab_value("4548-4", "NaN", "%", "numeric", b"")


def test_alternate_folder(tmp_path):
    fixtures(tmp_path)
    source = tmp_path / "medications.csv"
    source.write_text(source.read_text().replace("2018-01-02", "2018-01-01"))
    with closing(sqlite3.connect(":memory:")) as db:
        ingest(db, tmp_path, os.urandom(32))
        assert db.execute("SELECT DISTINCT age FROM medications").fetchall() == [(17,)]


def test_quality_rule_counts(tmp_path):
    fixtures(tmp_path)
    with (tmp_path / "medications.csv").open("a") as f:
        f.write("case-0,2020-02-01,2019-02-01,unmapped,other\n")
        f.write("case-1,2020-02-01,2019-02-01,860975,Metformin\n")
    with (tmp_path / "observations.csv").open("a") as f:
        f.write("case-0,2020-01-01,10834-0,3.5,g/dL,numeric\n")
        f.write("case-0,2020-01-02,6768-6,24,[iU]/L,numeric\n")
        f.write("case-0,2020-01-03,4548-4,7,,numeric\n")
        f.write("case-0,,4548-4,8,%,numeric\n")
        f.write(",2020-01-01,4548-4,8,%,numeric\n")
        f.write("missing,2019-02-28,4548-4,8,%,numeric\n")
        f.write("bad,width\n")
    path = tmp_path / "quality.sqlite"
    with closing(sqlite3.connect(path)) as db:
        ingest(db, tmp_path, os.urandom(32), shift=False)
    report = TestClient(create_app(path, True)).get("/api/quality").json()
    for r in report.values():
        assert sum(r["reasons"].values()) == r["rejected"]
        assert r["input"] == r["kept"] + r["rejected"] + r["duplicates"]
        assert r["rules"]["Dates shifted"] == 0
    meds = report["medications"]
    assert meds["rules"]["Contradictory stop cleared"] == 1
    assert meds["rules"]["Open medication end"] == 10
    assert meds["rules"]["Generic ingredient mapping"] == 11
    assert meds["reasons"]["unknown_drug"] == 1
    assert meds["reasons"]["unknown_patient"] == 0
    obs = report["observations"]
    assert obs["links"] == {"checked": 20, "matched": 17, "blank": 1, "orphan": 2}
    assert obs["duplicates"] == 2
    for reason in (
        "row_width",
        "blank_date",
        "unknown_patient",
        "blank_patient",
        "invalid_date",
        "missing_unit",
        "wrong_unit",
    ):
        assert obs["reasons"][reason] == 1
    assert obs["rules"]["Units converted or aliased"] == 2
    assert obs["numericTests"] == 3
    assert {c["code"]: c["rows"] for c in obs["conversions"]} == {
        "10834-0": 1,
        "6768-6": 1,
        "1742-6": 0,
        "1920-8": 0,
    }
