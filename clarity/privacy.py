"""Private import checks. Only counts and fixed status flags leave this module."""

import hmac
import json
import re
import sqlite3
from collections import Counter
from contextlib import closing, redirect_stdout

FIELDS = {
    "Id": "patient",
    "PATIENT": "patient",
    "FIRST": "first",
    "LAST": "last",
    "MAIDEN": "maiden",
    "ADDRESS": "address",
    "SSN": "ssn",
    "DRIVERS": "license",
    "PASSPORT": "passport",
    "ENCOUNTER": "encounter",
    "PAYER": "payer",
}


def pseudonym(key, domain, value):
    return hmac.digest(key, domain.encode() + b":" + value.encode(), "sha256")


class Audit:
    def __init__(self, key):
        self.key = key
        self.tokens = {d: {} for d in set(FIELDS.values())}
        self.present = Counter()
        self.blank = Counter()
        self.fields = []

    def columns(self, header):
        self.fields = [(i, FIELDS[k]) for i, k in enumerate(header) if k in FIELDS]
        for _, domain in self.fields:
            self.present[domain] += 0

    def protect(self, row):
        # Count all well-shaped rows, including later removals. Only the patient
        # key goes into the clinical store. Drop other tokens after verification.
        patient = None
        for i, domain in self.fields:
            value = row[i].strip()
            if not value:
                self.blank[domain] += 1
                continue
            self.present[domain] += 1
            cache = self.tokens[domain]
            if value not in cache:
                cache[value] = pseudonym(self.key, domain, value)
            if domain == "patient":
                patient = cache[value]
        return patient

    def report(self, db):
        seen = set()
        for domain, tokens in self.tokens.items():
            for raw, token in tokens.items():
                replay = hmac.new(self.key, digestmod="sha256")
                replay.update((domain + ":" + raw).encode())
                if (
                    not hmac.compare_digest(replay.digest(), token)
                    or token[:16] in seen
                ):
                    raise ValueError("inconsistent_replacement")
                seen.add(token[:16])
        expected = {t[:16] for t in self.tokens["patient"].values()}
        stored = {pid for (pid,) in db.execute("select pid from patients")}
        if not stored <= expected or db.execute("pragma foreign_key_check").fetchone():
            raise ValueError("invalid_private_link")
        return {
            "fields": [
                {
                    "field": k,
                    "protected": n,
                    "blank": self.blank[k],
                    "distinct": len(self.tokens[k]),
                }
                for k, n in self.present.items()
            ],
            "verified": len(seen),
            "patients": len(stored),
            "links": True,
            "scan": None,
        }

    def scan(self, outputs):
        # Match entire strings and identifiers embedded in longer text.
        text = "\n".join(outputs).casefold()
        # Index short prefixes once to find identifiers embedded in longer
        # strings without searching the entire report for every encounter.
        prefixes = {text[i : i + 6] for i in range(len(text) - 5)}
        words = set(re.findall(r"[\w-]+", text))
        # A count of 1 is not evidence of a leak of a source ID "1".
        # Check short numeric identifiers as quoted strings instead.
        quoted = set(re.findall(r'"(\d+)"', text))
        if unsafe_text(text):
            return False
        for tokens in self.tokens.values():
            for raw, token in tokens.items():
                value = raw.casefold()
                match = (
                    value in quoted
                    if value.isdecimal() and len(value) < 6
                    else value in words
                )
                if (
                    len(value) >= 6
                    and value[:6] in prefixes
                    and not value.isalpha()
                    and value in text
                ):
                    return False
                if token[:16].hex() in words or match:
                    return False
                if (
                    not re.fullmatch(r"[\w-]+", value)
                    and len(value) >= 4
                    and value in text
                ):
                    return False
        return True


MARKERS = re.compile(
    r"(?i)(?<![a-z0-9])(?:[0-9a-f]{32,64}|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}|"
    r"\d{3}-\d{2}-\d{4}|[\w.+-]+@[\w.-]+\.\w+)(?![a-z0-9])"
)
PRIVATE_KEYS = {
    "id",
    "pid",
    "patient",
    "patient_id",
    "ssn",
    "drivers",
    "passport",
    "first",
    "last",
    "maiden",
    "address",
    "encounter",
    "payer",
    "birthdate",
    "deathdate",
    "zip",
    "phone",
}


def unsafe_text(text):
    return MARKERS.search(text) is not None


def unsafe_json(obj):
    if isinstance(obj, dict):
        return any(
            k.casefold() in PRIVATE_KEYS or unsafe_text(k) or unsafe_json(v)
            for k, v in obj.items()
        )
    if isinstance(obj, list):
        return any(unsafe_json(v) for v in obj)
    return isinstance(obj, str) and unsafe_text(obj)


def valid_count(payload):
    return payload == {"status": "suppressed"} or (
        isinstance(payload, dict)
        and set(payload) == {"status", "count"}
        and payload["status"] == "released"
        and type(payload["count"]) is int
        and payload["count"] >= 10
    )


def matches_report(value, template):
    """Only nonnegative integer metrics may vary from the isolated report."""
    if isinstance(template, dict):
        return (
            isinstance(value, dict)
            and value.keys() == template.keys()
            and all(matches_report(value[k], v) for k, v in template.items())
        )
    if isinstance(template, list):
        return (
            isinstance(value, list)
            and len(value) == len(template)
            and all(matches_report(x, y) for x, y in zip(value, template, strict=True))
        )
    if type(template) is int:
        return type(value) is int and value >= 0
    return type(value) is type(template) and value == template


def validate_outputs(stage, audit, log):
    """Exercise the staged app before publishing. Never print matching values."""
    from fastapi.testclient import TestClient

    from .api import create_app
    from .query import CHALLENGE

    log.seek(0, 2)
    log.write("\n")
    with redirect_stdout(log), TestClient(create_app(stage, True)) as client:
        responses = [
            client.get("/api/" + name) for name in ("config", "quality", "privacy")
        ]
        responses.extend(
            [
                client.post("/api/checks", json={}),
                client.post("/api/count", json=CHALLENGE.model_dump()),
                client.post("/api/count", json={"patient": "private-input-probe"}),
            ]
        )
        if (
            any(r.status_code != 200 for r in responses[:-1])
            or responses[-1].status_code != 422
        ):
            raise ValueError("invalid_output")
        if responses[-1].json() != {"error": "invalid_filters"}:
            raise ValueError("filter_echo")
        if not valid_count(responses[4].json()):
            raise ValueError("invalid_release")
        from .checks import fixture_evidence
        from .query import CATALOG, DRUGS, LABS

        # Compare by path, never by exempting a surname throughout a response.
        # The fixture has no access to the private input or the staged store.
        expected_checks, quality_template = fixture_evidence()
        if responses[3].json() != expected_checks:
            raise ValueError("unsafe_output")
        if not all(c["passed"] for c in expected_checks):
            raise ValueError("validation_failed")
        config = responses[0].json()
        shifted = config.get("shifted")
        if type(shifted) is not bool or config != {
            "diagnoses": CATALOG["diagnoses"],
            "labs": LABS,
            "drugs": DRUGS,
            "preset": CHALLENGE.model_dump(),
            "operator": True,
            "shifted": shifted,
        }:
            raise ValueError("unsafe_output")
        privacy = responses[2].json()
        # Build the expected domains from the input header, never raw values.
        privacy_template = {
            "fields": [
                {"field": domain, "protected": 0, "blank": 0, "distinct": 0}
                for domain in audit.present
            ],
            "verified": 0,
            "patients": 0,
            "links": True,
            "scan": None,
        }
        if not matches_report(privacy, privacy_template) or not matches_report(
            responses[1].json(), quality_template
        ):
            raise ValueError("unsafe_output")
        # No free-form response fields are allowed. Logs remain untrusted.
        if not audit.scan([log.getvalue()]):
            raise ValueError("unsafe_output")
    with closing(sqlite3.connect(stage)) as db:
        info = json.loads(db.execute("select data from summary").fetchone()[0])
        info["privacy"]["scan"] = {
            "responses": len(responses),
            "matches": 0,
            "filter": True,
            "suppression": True,
        }
        db.execute("update summary set data=?", (json.dumps(info),))
        db.commit()
