"""A constrained query language. Only release() may produce researcher counts."""

import sqlite3
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from .pipeline import CATALOG, scaled

OPERATORS = {"gt": ">", "gte": ">=", "lt": "<", "lte": "<=", "eq": "="}
DRUGS = sorted({d for group in CATALOG["drugs"].values() for d in group})
LABS = {k: v[:2] for k, v in CATALOG["labs"].items() if v[2] == "numeric"}


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Lab(Strict):
    code: str
    unit: str
    op: Literal["gt", "gte", "lt", "lte", "eq"]
    value: str
    timing: Literal["any", "after", "on_or_after"] = "any"


class Query(Strict):
    diagnosis: str | None = None
    drug: str | None = None
    min_age: int | None = Field(default=None, ge=0, le=120)
    lab: Lab | None = None

    @model_validator(mode="after")
    def validate_filters(self):
        if not (self.drug or self.lab or self.diagnosis):
            raise ValueError()
        if self.drug is not None and self.drug not in DRUGS:
            raise ValueError()
        if self.diagnosis is not None and self.diagnosis not in CATALOG["diagnoses"]:
            raise ValueError()
        if self.min_age is not None and not self.drug:
            raise ValueError()
        if self.lab:
            lab = self.lab
            if lab.code not in LABS or lab.unit != LABS[lab.code][1]:
                raise ValueError()
            if lab.timing != "any" and not self.drug:
                raise ValueError()
            scaled(lab.value)
        return self


CHALLENGE = Query(
    diagnosis="44054006",
    drug="metformin",
    min_age=18,
    lab=Lab(code="4548-4", unit="%", value="5.7", op="gt", timing="after"),
)


def members(db: sqlite3.Connection, q: Query):
    # MIN(age) and MIN(start) coincide because age is monotone per patient.
    source = "patients p"
    terms = []
    params = []
    if q.drug:
        source = "(SELECT pid,min(start) AS first_day,min(age) AS first_age FROM medications JOIN ingredients USING(code) WHERE drug=? GROUP BY pid) p"
        params.append(q.drug)
        if q.min_age is not None:
            terms.append("p.first_age>=?")
            params.append(q.min_age)
    if q.diagnosis:
        terms.append(
            "EXISTS(SELECT 1 FROM conditions c WHERE c.code=? AND c.pid=p.pid)"
        )
        params.append(q.diagnosis)
    if q.lab:
        lab = q.lab
        timing = {
            "any": "",
            "after": " AND o.day>p.first_day",
            "on_or_after": " AND o.day>=p.first_day",
        }[lab.timing]
        terms.append(
            f"EXISTS(SELECT 1 FROM observations o WHERE o.code=? AND o.pid=p.pid AND o.value {OPERATORS[lab.op]} ?{timing})"
        )
        params.extend([lab.code, scaled(lab.value)])
    sql = "SELECT p.pid FROM " + source
    if terms:
        sql += " WHERE " + " AND ".join(terms)
    return {r[0] for r in db.execute(sql, params)}


def release(db, q):
    n = len(members(db, q))
    return {"status": "released", "count": n} if n >= 10 else {"status": "suppressed"}
