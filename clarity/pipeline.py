"""Stream the four source tables into a minimized local snapshot."""

import csv
import hashlib
import hmac
import io
import json
import re
from collections import Counter
from contextlib import contextmanager
from datetime import datetime, timedelta
from decimal import Decimal
from functools import lru_cache
from pathlib import Path
from zipfile import ZipFile

from .privacy import Audit

CATALOG = json.loads(
    Path(__file__).with_name("catalog.json").read_text(encoding="utf8")
)
# Longest match first so insulin human isophane stays one ingredient.
GENERIC_NAMES = {d for group in CATALOG["drugs"].values() for d in group}
INGREDIENT = re.compile(
    r"\b(?:"
    + "|".join(map(re.escape, sorted(GENERIC_NAMES, key=len, reverse=True)))
    + r")\b"
)


def infer_ingredients(label):
    normalized = " ".join(label.casefold().split())
    if re.search(r"\b(no|without|avoid|allergy|not|free)\b", normalized):
        raise Invalid("unknown_drug")
    names = sorted(set(INGREDIENT.findall(normalized)))
    if not names:
        raise Invalid("unknown_drug")
    return names


FIELDS = {
    "patients": "Id BIRTHDATE DEATHDATE",
    "conditions": "PATIENT START STOP CODE",
    "medications": "PATIENT START STOP CODE DESCRIPTION",
    "observations": "PATIENT DATE CODE VALUE UNITS TYPE",
}
# Only reviewed conversions are permitted. The operator report uses the
# same definitions as the parser, including conversions with no hits.
CONVERSIONS = {
    ("10834-0", "g/dL"): 10,
    ("6768-6", "[iU]/L"): 1,
    ("1742-6", "[iU]/L"): 1,
    ("1920-8", "[iU]/L"): 1,
}
EXCLUSIONS = {
    "patients": "reversed_dates",
    "conditions": "unknown_patient reversed_dates unknown_diagnosis",
    "medications": "unknown_patient unknown_drug",
    "observations": (
        "unknown_patient unknown_lab invalid_type blank_result wrong_unit "
        "missing_unit invalid_number number_range"
    ),
}
TRANSFORMS = {
    "patients": ["Identity replaced", "Unknown death date"],
    "conditions": ["Open condition end"],
    "medications": [
        "Open medication end",
        "Contradictory stop cleared",
        "Malformed stop cleared",
        "Generic ingredient mapping",
        "Ingredient description fallback",
    ],
    "observations": [
        "Categorical result tokenized",
        "Blank qualitative unit allowed",
        "Units converted or aliased",
        "Numeric result standardized",
    ],
}
SCHEMA = """
PRAGMA foreign_keys=ON;
CREATE TABLE patients(pid BLOB PRIMARY KEY,birth TEXT,death TEXT);
CREATE TABLE conditions(pid BLOB REFERENCES patients,code TEXT,start TEXT,stop TEXT);
CREATE TABLE medications(pid BLOB REFERENCES patients,code TEXT,start TEXT,stop TEXT,age INTEGER);
CREATE TABLE ingredients(code TEXT,drug TEXT,PRIMARY KEY(code,drug));
CREATE TABLE observations(pid BLOB REFERENCES patients,code TEXT,day TEXT,value INTEGER,unit TEXT,category BLOB);
CREATE TABLE decisions(source TEXT,record INTEGER,reason TEXT,PRIMARY KEY(source,record));
CREATE TABLE corrections(source TEXT,record INTEGER,reason TEXT,PRIMARY KEY(source,record));
CREATE TABLE summary(data TEXT);
"""
INDEXES = """
CREATE INDEX diagnoses ON conditions(code,pid);
CREATE INDEX prescriptions ON medications(code,pid,start,age);
CREATE INDEX results ON observations(code,pid,day,value);
"""


class Invalid(ValueError):
    """Only constant, safe reason codes may leave the parser."""


@contextmanager
def source(root, table):
    name = table + ".csv"
    if root.is_dir():
        with (root / name).open(encoding="utf-8-sig", newline="") as stream:
            yield stream
    else:
        with ZipFile(root) as z:
            matches = [n for n in z.namelist() if n.split("/")[-1] == name]
            if len(matches) != 1:
                raise Invalid("ambiguous_file")
            with io.TextIOWrapper(
                z.open(matches[0]), encoding="utf-8-sig", newline=""
            ) as stream:
                yield stream


@lru_cache(32768)
def calendar(raw):
    try:
        if not re.fullmatch(r"\d{4}-\d\d-\d\d(?:[T ]\d\d:\d\d.*)?", raw):
            raise Invalid()
        return datetime.fromisoformat(raw).date()
    except ValueError:
        raise Invalid("invalid_date") from None


def shifted(day, offset):
    try:
        return (day + offset).isoformat() if day else None
    except OverflowError:
        raise Invalid("date_range") from None


def scaled(raw, factor=1):
    if len(raw) > 24 or not re.fullmatch(r"[+-]?(?:\d+(?:\.\d*)?|\.\d+)", raw):
        raise Invalid("invalid_number")
    x = Decimal(raw) * factor * 1000000
    if abs(x) >= 2**63 or x != int(x):
        raise Invalid("number_range")
    return int(x)


def lab_value(code, raw, unit, kind, key):
    info = CATALOG["labs"].get(code)
    if not info:
        raise Invalid("unknown_lab")
    if kind != info[2]:
        raise Invalid("invalid_type")
    if not raw:
        raise Invalid("blank_result")
    if kind == "text":
        return None, "", hmac.digest(key, b"class:" + raw.encode(), "sha256")[:16]
    factor = CONVERSIONS.get((code, unit))
    if factor is None and unit != info[1]:
        raise Invalid("wrong_unit" if unit else "missing_unit")
    return scaled(raw, factor or 1), info[1], None


def ingest(db, root, key, shift=True, audit=None):
    audit = audit or Audit(key)
    db.executescript(SCHEMA)
    db.executemany(
        "INSERT INTO ingredients VALUES (?,?)",
        [(k, d) for k, v in CATALOG["drugs"].items() for d in v],
    )
    people = {}
    report = {}
    for table, fields in FIELDS.items():
        seen = set()
        stats = Counter(input=0, kept=0, duplicates=0, rejected=0)
        rejected = Counter(
            dict.fromkeys(
                (
                    "row_width blank_patient blank_date invalid_date date_range "
                    + EXCLUSIONS[table]
                ).split(),
                0,
            )
        )
        rules = Counter(
            dict.fromkeys(
                [
                    "Timestamp to calendar date",
                    "Dates shifted",
                    "Whitespace trimmed",
                    *TRANSFORMS[table],
                ],
                0,
            )
        )
        links = Counter(checked=0, matched=0, blank=0, orphan=0)
        converted = Counter()
        numeric_codes = set()
        with source(root, table) as f:
            reader = csv.reader(f, strict=True)
            header = next(reader, [])
            if len(set(header)) != len(header) or not set(fields.split()) <= set(
                header
            ):
                raise Invalid("invalid_header")
            audit.columns(header)
            positions = [header.index(k) for k in fields.split()]
            for ordinal, row in enumerate(reader, 2):
                stats["input"] += 1
                try:
                    if len(row) != len(header):
                        raise Invalid("row_width")
                    token = audit.protect(row)
                    patient = token[:16] if token else None
                    if table != "patients":
                        # Audit all well-shaped rows, even repeats and later exclusions.
                        links["checked"] += 1
                        if not patient:
                            links["blank"] += 1
                        elif patient in people:
                            links["matched"] += 1
                        else:
                            links["orphan"] += 1
                    digest = hashlib.blake2b(
                        repr(row).encode(), digest_size=16
                    ).digest()
                    if digest in seen:
                        raise Invalid("duplicate")
                    seen.add(digest)
                    selected = [row[i] for i in positions]
                    clean = [s.strip() for s in selected]
                    _, start, *rest = clean
                    if not patient:
                        raise Invalid("blank_patient")
                    if table != "patients" and patient not in people:
                        raise Invalid("unknown_patient")
                    if not start:
                        raise Invalid("blank_date")
                    first = calendar(start)
                    if table == "patients":
                        if patient in people:
                            raise Invalid("conflicting_identity")
                        pid = patient
                        days = 1 + int.from_bytes(token[16:18], "big") % 365
                        offset = timedelta(
                            days=(days if token[18] % 2 else -days) if shift else 0
                        )
                        birth = first
                    else:
                        pid, birth, offset = people[patient]
                    day = shifted(first, offset)
                    if table == "observations":
                        code, raw, unit, kind = rest
                        value, canonical, category = lab_value(
                            code, raw, unit, kind, key
                        )
                        db.execute(
                            "INSERT INTO observations VALUES(?,?,?,?,?,?)",
                            (pid, code, day, value, canonical, category),
                        )
                        if category:
                            rules["Categorical result tokenized"] += 1
                        else:
                            numeric_codes.add(code)
                            rules["Numeric result standardized"] += 1
                            if canonical != unit:
                                rules["Units converted or aliased"] += 1
                                converted[code, unit] += 1
                        if not unit:
                            rules["Blank qualitative unit allowed"] += 1
                    else:
                        # START controls first exposure. An unusable optional
                        # prescription STOP must not promote a later refill.
                        malformed_stop = False
                        try:
                            end = calendar(rest[0]) if rest[0] else None
                        except Invalid as exc:
                            if table != "medications" or str(exc) != "invalid_date":
                                raise
                            malformed_stop = True
                            end = None
                        reversed_stop = end and end < first
                        if reversed_stop:
                            if table != "medications":
                                raise Invalid("reversed_dates")
                            end = None
                        stop = shifted(end, offset)
                        if table == "patients":
                            db.execute(
                                "INSERT INTO patients VALUES(?,?,?)", (pid, day, stop)
                            )
                            people[patient] = pid, birth, offset
                            rules["Identity replaced"] += 1
                        else:
                            code = rest[1]
                            if table == "conditions":
                                if code not in CATALOG["diagnoses"]:
                                    raise Invalid("unknown_diagnosis")
                                db.execute(
                                    "INSERT INTO conditions VALUES(?,?,?,?)",
                                    (pid, code, day, stop),
                                )
                            else:
                                if code not in CATALOG["drugs"]:
                                    names = infer_ingredients(rest[2])
                                    code = "ingredient:" + "+".join(names)
                                    db.executemany(
                                        "INSERT OR IGNORE INTO ingredients VALUES (?,?)",
                                        [(code, name) for name in names],
                                    )
                                    rules["Ingredient description fallback"] += 1
                                # Compare original calendar dates, so a shift across leap day cannot alter age.
                                age = (
                                    first.year
                                    - birth.year
                                    - (
                                        (first.month, first.day)
                                        < (birth.month, birth.day)
                                    )
                                )
                                db.execute(
                                    "INSERT INTO medications VALUES(?,?,?,?,?)",
                                    (pid, code, day, stop, age),
                                )
                                rules["Generic ingredient mapping"] += 1
                        if malformed_stop or reversed_stop:
                            reason = (
                                "Malformed stop cleared"
                                if malformed_stop
                                else "Contradictory stop cleared"
                            )
                            db.execute(
                                "INSERT INTO corrections VALUES(?,?,?)",
                                (table, ordinal, reason),
                            )
                            rules[reason] += 1
                        if not rest[0]:
                            rules[
                                {
                                    "patients": "Unknown death date",
                                    "conditions": "Open condition end",
                                    "medications": "Open medication end",
                                }[table]
                            ] += 1
                    if selected != clean:
                        rules["Whitespace trimmed"] += 1
                    if len(start) > 10 or (
                        table != "observations"
                        and not malformed_stop
                        and len(rest[0]) > 10
                    ):
                        rules["Timestamp to calendar date"] += 1
                    if shift:
                        rules["Dates shifted"] += 1
                    stats["kept"] += 1
                except Invalid as e:
                    reason = str(e)
                    if reason == "conflicting_identity":
                        raise
                    stats["duplicates" if reason == "duplicate" else "rejected"] += 1
                    if reason != "duplicate":
                        rejected[reason] += 1
                    db.execute(
                        "INSERT INTO decisions VALUES(?,?,?)", (table, ordinal, reason)
                    )
        actual = db.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
        removed = db.execute(
            "SELECT count(*) FROM decisions WHERE source=?", (table,)
        ).fetchone()[0]
        if (
            actual != stats["kept"]
            or actual + removed != stats["input"]
            or removed != stats["duplicates"] + stats["rejected"]
            or sum(rejected.values()) != stats["rejected"]
        ):
            raise Invalid("unbalanced")
        report[table] = {**stats, "rules": rules, "reasons": rejected}
        if table != "patients":
            if (
                links["checked"] + rejected["row_width"] != stats["input"]
                or links["checked"]
                != links["matched"] + links["blank"] + links["orphan"]
            ):
                raise Invalid("unbalanced_links")
            report[table]["links"] = links
        if table == "observations":
            report[table]["numericTests"] = len(numeric_codes)
            report[table]["conversions"] = [
                {
                    "code": code,
                    "name": CATALOG["labs"][code][0].split(" [")[0],
                    "source": unit,
                    "target": CATALOG["labs"][code][1],
                    "factor": factor,
                    "rows": converted[code, unit],
                }
                for (code, unit), factor in CONVERSIONS.items()
            ]
            if (
                sum(c["rows"] for c in report[table]["conversions"])
                != rules["Units converted or aliased"]
            ):
                raise Invalid("unbalanced_units")
    db.executescript(INDEXES)
    db.execute(
        "INSERT INTO summary VALUES(?)",
        (
            json.dumps(
                {"shifted": shift, "tables": report, "privacy": audit.report(db)}
            ),
        ),
    )
    db.commit()
    return report
