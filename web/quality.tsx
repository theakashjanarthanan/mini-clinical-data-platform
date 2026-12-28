import { useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  FlaskConical,
  ListChecks,
  ScanLine,
  UsersRound,
  WandSparkles,
} from "lucide-react";
import "./quality.css";

type Links = Record<"checked" | "matched" | "blank" | "orphan", number>;
type Conversion = {
  code: string;
  name: string;
  source: string;
  target: string;
  factor: number;
  rows: number;
};
export type Metrics = {
  input: number;
  kept: number;
  duplicates: number;
  rejected: number;
  rules: Record<string, number>;
  reasons: Record<string, number>;
  links?: Links;
  conversions?: Conversion[];
  numericTests?: number;
};
type Report = Record<string, Metrics>;
const fmt = (n: number) => n.toLocaleString("en-US");
const explanations: Record<string, string> = {
  "Open end or unknown death": "Keep a missing death or stop date empty.",
  "Whitespace trimmed":
    "Strip surrounding whitespace from selected fields before validation.",
  "Ingredient description fallback":
    "For unfamiliar codes, match explicit generic names from the catalog. Count combination products once per row.",
  "Units converted or aliased":
    "Apply the reviewed conversions above. Count each numeric observation once.",
  "Numeric result standardized":
    "Store the value in millionths of the catalog unit for its test code, including values already in that unit.",
  "Categorical result tokenized":
    "Replace qualitative results with private tokens and exclude them from numeric queries.",
  "Timestamp to calendar date":
    "Keep the written calendar day as YYYY-MM-DD without time-zone conversion. Count a row once even if both timestamps change.",
  "Malformed stop cleared":
    "Keep the valid prescription start when the optional stop is unreadable or impossible. Record the stop as unknown.",
  "Contradictory stop cleared":
    "Keep the medication start and clear an earlier stop.",
  "Unknown death date": "Leave a blank death date unknown.",
  "Open condition end": "Keep a blank condition stop date empty.",
  "Open medication end": "Keep a blank prescription stop date empty.",
  "Dates shifted":
    "Apply the same private offset to all dates for each patient after calendar conversion.",
  "Identity replaced":
    "Replace the source identifier with a stable private patient key.",
  "Generic ingredient mapping":
    "Map each prescription to its generic ingredients. Count a combination prescription once.",
  "Blank qualitative unit allowed": "Allow a blank unit on a text result.",
  duplicate:
    "Remove subsequent rows that match every parsed source field before trimming or normalization.",
  row_width: "The field count differs from the CSV header.",
  blank_patient: "The patient identifier is empty after trimming.",
  unknown_patient: "The reference has no match among accepted patients.",
  blank_date: "A required birth, start or observation date is empty.",
  invalid_date: "A date fails calendar validation. Malformed medication stops are cleared separately.",
  date_range:
    "The privacy offset would move a date outside the supported calendar.",
  reversed_dates: "Death precedes birth or a condition ends before it starts.",
  unknown_diagnosis:
    "The condition code is missing or absent from the local catalog.",
  unknown_drug:
    "The code is unfamiliar and the label has no usable generic ingredient match.",
  unknown_lab:
    "The observation code is missing or absent from the local catalog.",
  invalid_type: "The result type differs from the catalog type for this test.",
  blank_result: "The observation has no result.",
  wrong_unit:
    "No approved conversion exists. For example, absolute mL/min cannot substitute for mL/min/{1.73_m2}.",
  missing_unit: "A numeric observation has no unit.",
  invalid_number:
    "The result is not a supported decimal or exceeds 24 characters.",
  number_range:
    "The converted value cannot be stored exactly in six decimal places within the integer range.",
};

export function Normalization({ data }: { data: Report }) {
  const obs = data.observations;
  if (!obs.conversions)
    return (
      <p className="card p-4">
        This snapshot predates detailed normalization counts. Reimport the
        source files to see patient checks and unit conversions.
      </p>
    );
  const totals = (rule: string) =>
    Object.values(data).reduce((n, r) => n + (r.rules[rule] ?? 0), 0);
  const links = (key: keyof Links) =>
    Object.values(data).reduce((n, r) => n + (r.links?.[key] ?? 0), 0);
  const skipped = Object.values(data)
    .filter((r) => r.links)
    .reduce((n, r) => n + r.reasons.row_width, 0);
  const issues = links("orphan") + links("blank") + skipped;
  const summary = [
    [
      "Timestamps converted",
      "YYYY-MM-DD",
      totals("Timestamp to calendar date"),
    ],
    [
      "Prescriptions mapped",
      "Generic ingredients",
      totals("Generic ingredient mapping"),
    ],
    [
      "Numeric results",
      fmt(obs.numericTests!) + " tests · One unit per test",
      totals("Numeric result standardized"),
    ],
    [
      "Units changed",
      "Conversions and aliases",
      totals("Units converted or aliased"),
    ],
  ] as const;
  return (
    <div className="quality-pair">
      <div className="card">
        <div className="cardhead">
          <ScanLine />
          Normalization summary
        </div>
        <section>
          {summary.map(([label, detail, n]) => (
            <div className="line" key={label}>
              <div>
                {label}
                <small>{detail}</small>
              </div>
              <b>{fmt(n)}</b>
            </div>
          ))}
        </section>
      </div>
      <div className="card">
        <div className="cardhead">
          <UsersRound />
          Patient integrity
          <span className={issues ? "q-warning tag ml-auto" : "tag ml-auto"}>
            {issues
              ? "Review"
              : links("checked")
                ? "All matched"
                : "No records"}
          </span>
        </div>
        <section>
          <div className="q-counts">
            {(
              [
                ["Checked", "checked"],
                ["Matched", "matched"],
                ["Orphans", "orphan"],
                ["Blank IDs", "blank"],
              ] as const
            ).map(([label, key]) => (
              <div key={key}>
                <small>{label}</small>
                <b>{fmt(links(key))}</b>
              </div>
            ))}
          </div>
          <p>
            Checked against {fmt(data.patients.kept)} known patients before
            removing duplicates and validating other fields. {fmt(skipped)}{" "}
            malformed event rows skipped.
          </p>
        </section>
      </div>
    </div>
  );
}

const examples = [
  ["Calendar date", "2024-06-08T23:45:00-07:00", "2024-06-08"],
  ["Generic ingredient", "RxNorm 860975", "metformin"],
  ["Globulin", "3.5 g/dL", "35 g/L"],
  ["Enzyme unit", "24 [iU]/L", "24 U/L"],
  ["Blank stop date", "Empty field", "Unknown (NULL)"],
  ["Exact duplicate", "Two identical rows", "One kept, one logged"],
  ["Unknown patient", "Unmatched ID", "Rejected and logged"],
];
export function RuleReport({ data }: { data: Report }) {
  const [source, setSource] = useState("all");
  const [filter, setFilter] = useState("all");
  const rows = Object.entries(data).filter(
    ([name]) => source === "all" || source === name,
  );
  const rules: Record<string, number>[] = rows.map(([, r]) => ({
    ...r.rules,
    duplicate: r.duplicates,
    ...r.reasons,
  }));
  const keys = [...new Set(rules.flatMap((r) => Object.keys(r)))];
  const entries = keys
    .map((key) => {
      const counts = rules.map((r) => r[key]);
      const total = counts.reduce((n, c) => n + (c ?? 0), 0);
      const group =
        key === "duplicate"
          ? "Removed"
          : rows.some(([, r]) => key in r.reasons)
            ? "Rejected"
            : "Retained";
      return { key, counts, total, group };
    })
    .sort((a, b) => Number(!a.total) - Number(!b.total))
    .filter(
      (r) =>
        filter === "all" ||
        (filter === "zero"
          ? r.total === 0
          : filter === "affected"
            ? r.total > 0
            : r.group === filter),
    );
  return (
    <>
      <div className="card mt-5 quality-units">
        <div className="cardhead">
          <FlaskConical />
          Lab unit conversions
        </div>
        {data.observations.conversions && (
          <div className="scroll">
            <table aria-label="Lab unit conversions">
              <thead>
                <tr>
                  {[
                    "Test",
                    "Source unit",
                    "Rule",
                    "Standard unit",
                    "Rows affected",
                  ].map((label) => (
                    <th key={label}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.observations.conversions.map((c) => (
                  <tr key={c.code}>
                    <td>
                      {c.name}
                      <small>{c.code}</small>
                    </td>
                    <td>{c.source}</td>
                    <td>
                      <span className="tag">
                        {c.factor === 1 ? "Alias · × 1" : "Value × " + c.factor}
                      </span>
                    </td>
                    <td>{c.target}</td>
                    <td>{fmt(c.rows)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p>
          {fmt(data.observations.reasons.wrong_unit ?? 0)} incompatible units
          rejected. Only reviewed unit changes are allowed.
        </p>
      </div>
      <details className="card mt-4 q-examples">
        <summary className="cardhead">
          <WandSparkles />
          Before &amp; after <span className="tag">Synthetic examples</span>
          <ChevronDown className="ml-auto" />
        </summary>
        <section>
          <small>
            Illustrative values before privacy date shifting. No patient records
            are shown.
          </small>
          {examples.map(([label, before, after]) => (
            <div className="q-example" key={label}>
              <strong>{label}</strong>
              <span>{before}</span>
              <ArrowRight size={15} aria-label="becomes" />
              <span>{after}</span>
            </div>
          ))}
        </section>
      </details>
      <h2>Normalization &amp; exclusions</h2>
      <p>
        Each retained row counts once per applicable rule. Rules may overlap.
        Removed and rejected rows count only under the first reason.
      </p>
      <div className="card mt-4 q-ledger">
        <div className="cardhead">
          <ListChecks />
          Rows affected per rule
          <div className="q-filters">
            <select
              aria-label="Filter by source"
              value={source}
              onChange={(e) => setSource(e.target.value)}
            >
              <option value="all">All sources</option>
              {Object.keys(data).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter rules"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">All rules</option>
              <option value="affected">Affected rows</option>
              <option value="zero">Zero rows</option>
              {["Retained", "Removed", "Rejected"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="scroll">
          <table aria-label="Rows affected per rule">
            <thead>
              <tr>
                <th>Rule</th>
                {rows.length > 1 &&
                  rows.map(([name]) => (
                    <th key={name} className="capitalize">
                      {name}
                    </th>
                  ))}
                <th>Rows affected</th>
              </tr>
            </thead>
            <tbody>
              {entries.map(({ key, counts, total, group }) => (
                <tr key={key}>
                  <td>
                    <span
                      className={group === "Rejected" ? "q-warning tag" : "tag"}
                    >
                      {group}
                    </span>
                    <strong>{key.replaceAll("_", " ")}</strong>
                    <small>{explanations[key]}</small>
                  </td>
                  {rows.length > 1 &&
                    counts.map((count, i) => (
                      <td key={rows[i][0]} data-label={rows[i][0]}>
                        {count === undefined ? (
                          <span aria-label="Not applicable">—</span>
                        ) : (
                          fmt(count)
                        )}
                      </td>
                    ))}
                  <td data-label="Rows affected">{fmt(total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p aria-live="polite">
          {entries.length} of {keys.length} rules shown. Zero means no rows
          affected. A dash means the rule does not apply.
        </p>
      </div>
    </>
  );
}

