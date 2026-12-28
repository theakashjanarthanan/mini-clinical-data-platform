"""Deterministic mutations of the challenge vocabulary, isolated from the live store."""

import csv
import os
import sqlite3
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

from pydantic import ValidationError

from .pipeline import FIELDS, ingest
from .query import CHALLENGE, Query, members, release


def fixtures(root):
    rows = {t: [] for t in FIELDS}
    for i in range(10):
        patient = f"case-{i}"
        rows["patients"].append([patient, "2000-01-02", ""])
        rows["conditions"].append([patient, "2020-01-01", "", "44054006"])
        rows["medications"].append(
            [patient, "2018-01-02T06:00:00Z", "", "860975", "Metformin"]
        )
        rows["observations"].append(
            [patient, "2018-01-03", "4548-4", "5.8", "%", "numeric"]
        )
    rows["observations"].extend(
        [
            [patient, "2019-02-29", "4548-4", "8", "%", "numeric"],
            [patient, "2019-02-28", "4548-4", "8", "mg/dL", "numeric"],
            ["missing", "2019-02-28", "4548-4", "8", "%", "numeric"],
            rows["observations"][0],
        ]
    )
    for table, records in rows.items():
        with (root / (table + ".csv")).open("w", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(FIELDS[table].split())
            writer.writerows(records)


def checks():
    return fixture_evidence()[0]


def fixture_evidence():
    """Compute public diagnostics and the report structure without any source data."""
    results = []

    def check(name, expected, actual):
        results.append(
            {
                "name": name,
                "expected": expected,
                "actual": actual,
                "passed": expected == actual,
            }
        )

    with (
        TemporaryDirectory() as tmp,
        closing(sqlite3.connect(":memory:")) as db,
        closing(sqlite3.connect(":memory:")) as plain,
    ):
        root = Path(tmp)
        fixtures(root)
        secret = os.urandom(32)
        report = ingest(db, root, secret)
        stats = report["observations"]
        ingest(plain, root, secret, False)
        for i, (label, reason) in enumerate(
            [
                ("Impossible calendar day", "invalid_date"),
                ("HbA1c in mg/dL", "wrong_unit"),
                ("Unknown patient", "unknown_patient"),
                ("Repeated observation", "duplicate"),
            ],
            12,
        ):
            row = db.execute(
                "SELECT reason FROM decisions WHERE source=? AND record=?",
                ("observations", i),
            ).fetchone()
            check(label, reason, row[0] if row else "accepted")
            if reason == "wrong_unit":
                results[-1]["trace"] = (
                    f"observations.csv · row {i} · HbA1c 8 mg/dL · expected %"
                    f"  →  {results[-1]['actual']}   |   {stats['input']} rows · "
                    f"{stats['kept']} kept · {stats['rejected']} rejected · "
                    f"{stats['duplicates']} duplicate"
                )
        try:
            Query.model_validate({"patient": "single", "drug": "metformin"})
        except ValidationError:
            check("Identifier filter", "refused", "refused")
        else:
            check("Identifier filter", "refused", "accepted")

        def status():
            return release(db, CHALLENGE)["status"]

        check(
            "Shifted vs original membership",
            "identical",
            "identical"
            if members(db, CHALLENGE) == members(plain, CHALLENGE)
            else "changed",
        )
        released = release(db, CHALLENGE)
        check(
            "18th birthday · later diagnosis · 10 eligible",
            "released",
            released["status"],
        )
        results[-1]["trace"] = "10 eligible · " + str(released)
        # Exclude one case at a time. The release policy is itself part of each test.
        pid, day = db.execute("SELECT pid,start FROM medications LIMIT 1").fetchone()
        for name, sql, params in [
            (
                "Same day · 9 eligible",
                "UPDATE observations SET day=? WHERE pid=?",
                (day, pid),
            ),
            (
                "Exactly 5.7% · 9 eligible",
                "UPDATE observations SET value=5700000 WHERE pid=?",
                (pid,),
            ),
            (
                "Earlier underage prescription",
                "INSERT INTO medications VALUES(?,?,date(?,'-1 day'),NULL,17)",
                (pid, "860975", day),
            ),
            ("Empty cohort", "DELETE FROM observations", ()),
        ]:
            db.execute("SAVEPOINT mutation")
            db.execute(sql, params)
            check(name, "suppressed", status())
            if name.startswith("Same day"):
                results[-1]["trace"] = "9 eligible · " + str(release(db, CHALLENGE))
            db.execute("ROLLBACK TO mutation")
            db.execute("RELEASE mutation")
    return results, report
