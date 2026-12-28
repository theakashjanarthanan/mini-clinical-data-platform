"""Privacy regression tests use made-up markers, never production values."""

import csv
import json
import sqlite3
from contextlib import closing, redirect_stdout
from io import StringIO

import pytest
from fastapi.testclient import TestClient

from clarity.api import create_app
from clarity.checks import fixtures
from clarity.pipeline import ingest
from clarity.privacy import Audit, validate_outputs
from clarity.query import CHALLENGE


def test_stability_and_output_checks(tmp_path):
    fixtures(tmp_path)
    path = tmp_path / "patients.csv"
    with path.open() as f:
        header, *rows = list(csv.reader(f))
    markers = [
        "DemoFirst987",
        "DemoLast987",
        "DemoMaiden987",
        "55 Canary Avenue",
        "demo-social-987",
        "demo-drivers-987",
        "demo-passport-987",
    ]
    with path.open("w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(
            [
                *header,
                "FIRST",
                "LAST",
                "MAIDEN",
                "ADDRESS",
                "SSN",
                "DRIVERS",
                "PASSPORT",
            ]
        )
        for row in rows:
            writer.writerow([*row, *markers])
    path = tmp_path / "medications.csv"
    with path.open() as f:
        header, *rows = list(csv.reader(f))
    with path.open("w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow([*header, "ENCOUNTER", "PAYER"])
        for row in rows:
            writer.writerow([*row, "shared-marker", "shared-marker"])
    audits = []
    for i, secret in enumerate([b"x" * 32, b"x" * 32, b"y" * 32]):
        stage = tmp_path / f"demo-{i}.sqlite"
        audit = Audit(secret)
        log = StringIO()
        with closing(sqlite3.connect(stage)) as db, redirect_stdout(log):
            ingest(db, tmp_path, secret, audit=audit)
        validate_outputs(stage, audit, log)
        audits.append(audit)
        assert all(
            m.encode() not in stage.read_bytes()
            for m in [*markers, "shared-marker", "case-0"]
        )
        for marker in [*markers, "shared-marker", "case-0"]:
            assert not audit.scan([f"unexpected output {marker} !"])
            assert not audit.scan([f"prefix{marker}suffix"])
        assert audit.tokens["encounter"] != audit.tokens["payer"]
        assert not audit.scan([audit.tokens["patient"]["case-0"][:16].hex()])
        with TestClient(create_app(stage, True)) as client:
            result = client.get("/api/privacy").json()
            assert result["verified"] == sum(f["distinct"] for f in result["fields"])
            assert result["scan"]["matches"] == 0
            assert len(result["fields"]) == 10
            assert audit.scan([json.dumps(result)])
        assert TestClient(create_app(stage)).get("/api/privacy").status_code == 404
    assert audits[0].tokens == audits[1].tokens
    for domain, tokens in audits[0].tokens.items():
        assert all(
            token != audits[2].tokens[domain][value] for value, token in tokens.items()
        )


@pytest.mark.parametrize(
    "result",
    [
        {"status": "released", "count": 9},
        {"status": "released", "count": 55, "extra": "sensitive"},
        {"status": "suppressed", "count": 2},
    ],
)
def test_unsafe_release_blocked(tmp_path, monkeypatch, result):
    store = tmp_path / "example.sqlite"
    store.touch()
    monkeypatch.setattr("clarity.api.release", lambda *_: result)
    with TestClient(create_app(store)) as c:
        response = c.post("/api/count", json=CHALLENGE.model_dump())
        assert response.status_code == 503
        assert response.json() == {"error": "unavailable"}


def test_reject_leaks_and_sanitize_errors(tmp_path, monkeypatch):
    path = tmp_path / "test.sqlite"
    fixtures(tmp_path)
    a = Audit(b"x" * 32)
    with closing(sqlite3.connect(path)) as db:
        ingest(db, tmp_path, a.key, audit=a)
    with pytest.raises(ValueError, match="unsafe_output"):
        validate_outputs(path, a, StringIO("case-0"))
    with TestClient(create_app(path, True)) as c:
        for payload in (
            {"patient_id": "confidential"},
            {"x": "111-22-3333"},
            {"x": "a" * 32},
        ):
            monkeypatch.setattr("clarity.api.checks", lambda payload=payload: payload)
            assert c.post("/api/checks").json() == {"error": "unavailable"}

        def failure():
            raise ValueError("sensitive-input")

        monkeypatch.setattr("clarity.api.checks", failure)
        assert c.post("/api/checks").json() == {"error": "unavailable"}


@pytest.mark.parametrize("location", ["log", "quality", "privacy", "extra"])
def test_day_outside_trusted_fields_is_unsafe(tmp_path, location):
    fixtures(tmp_path)
    path = tmp_path / "test.sqlite"
    audit = Audit(b"x" * 32)
    audit.columns(["LAST"])
    audit.protect(["Day"])
    with closing(sqlite3.connect(path)) as db:
        ingest(db, tmp_path, audit.key, audit=audit)
        summary = json.loads(db.execute("SELECT data FROM summary").fetchone()[0])
        if location == "quality":
            summary["tables"]["observations"]["conversions"][0]["name"] = "Day"
        elif location == "privacy":
            summary["privacy"]["fields"][0]["field"] = "Day"
        elif location == "extra":
            summary["tables"]["patients"]["rules"]["Day"] = 10
        db.execute("UPDATE summary SET data=?", (json.dumps(summary),))
        db.commit()
    with pytest.raises(ValueError, match="unsafe_output"):
        validate_outputs(path, audit, StringIO("Day" if location == "log" else ""))
