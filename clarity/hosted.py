"""Render entry point. Only the generated demonstration snapshot can be served."""

import os
import sqlite3
from contextlib import closing
from pathlib import Path

from .api import create_app

ROOT = Path(__file__).resolve().parent.parent
DEMO = ROOT / "dataset" / "demo.sqlite"


def hosted_app():
    if not (ROOT / "web/dist/index.html").is_file():
        raise RuntimeError("Missing compiled interface")
    with closing(sqlite3.connect(DEMO.as_uri() + "?mode=ro", uri=True)) as db:
        if db.execute("PRAGMA application_id").fetchone()[0] != 0x44454D4F:
            raise RuntimeError("Expected a generated demo database")
    return create_app(
        DEMO,
        operator=True,
        demo=True,
        public_host=os.getenv("RENDER_EXTERNAL_HOSTNAME"),
    )
