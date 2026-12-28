"""Generate a standalone, entirely fictional SQLite snapshot for public demos."""

import csv
import os
import sqlite3
from contextlib import closing
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory

from .checks import fixtures
from .hosted import DEMO
from .pipeline import ingest
from .privacy import Audit, validate_outputs


def build():
    DEMO.parent.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=DEMO.parent) as tmp:
        root = Path(tmp)
        fixtures(root)
        for table in ("patients", "conditions", "medications", "observations"):
            with (root / f"{table}.csv").open("a", newline="") as stream:
                writer = csv.writer(stream)
                for i in range(10, 120):
                    person = f"case-{i}"
                    if table == "patients":
                        writer.writerow([person, f"{1950 + i % 55}-06-01", ""])
                    elif table == "conditions":
                        writer.writerow(
                            [
                                person,
                                "2016-04-01",
                                "",
                                "44054006" if i % 4 else "444814009",
                            ]
                        )
                    elif table == "medications":
                        drug = (
                            ["860975", "Metformin"] if i % 3 else ["243670", "Aspirin"]
                        )
                        writer.writerow([person, "2018-01-02", "", *drug])
                    else:
                        writer.writerow(
                            [
                                person,
                                "2018-01-02" if i % 5 == 0 else "2019-02-02",
                                "4548-4",
                                f"{(50 + i % 32) / 10:.1f}",
                                "%",
                                "numeric",
                            ]
                        )
                        writer.writerow(
                            [
                                person,
                                "2019-02-02",
                                "2345-7",
                                80 + i % 70,
                                "mg/dL",
                                "numeric",
                            ]
                        )
        stage = root / "generated.sqlite"
        key = os.urandom(32)
        audit = Audit(key)
        with closing(sqlite3.connect(stage)) as db:
            ingest(db, root, key, audit=audit)
            db.execute("PRAGMA application_id=0x44454D4F")
        validate_outputs(stage, audit, StringIO())
        stage.replace(DEMO)


if __name__ == "__main__":
    build()
