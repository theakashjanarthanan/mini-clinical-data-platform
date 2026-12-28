import { Link } from "react-router-dom";
import { Reference, Difference } from "./query-api";
import { PrivacyEvidence } from "./privacy";
import { PageSkeleton, Spinner, TableSkeleton } from "./loading";
import { useState, useEffect } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Play,
  CheckCircle2,
  Database,
  LockKeyhole,
  BookOpen,
  Activity,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Tooltip,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import { notify } from "./notifications";
import { Button } from "./button";
import { api, type Config } from "./logic";

import { Normalization, RuleReport, type Metrics } from "./quality";
export type { Metrics } from "./quality";
const fmt = (n: number) => n.toLocaleString("en-US");
export function Quality() {
  const { data, isError } = useQuery({
    queryKey: ["quality"],
    queryFn: () => api<Record<string, Metrics>>("quality"),
  });
  useEffect(() => {
    if (isError)
      notify(
        "error",
        "Report unavailable",
        "Check the local connection and reload the report.",
      );
  }, [isError]);
  if (!data)
    return isError ? (
      <p>Report unavailable</p>
    ) : (
      <PageSkeleton path="/quality" />
    );
  const rows = Object.entries(data).map(([name, v]) => ({ name, ...v }));
  const sum = (k: "input" | "kept" | "duplicates" | "rejected") =>
    rows.reduce((n, r) => n + r[k], 0);
  return (
    <>
      <h1>Data quality</h1>
      <p>Operator report · Each input row has exactly one final disposition.</p>
      <div className="metrics">
        {(["input", "kept", "duplicates", "rejected"] as const).map((k) => (
          <div key={k} className="card">
            <small className="capitalize">{k}</small>
            <b>{fmt(sum(k))}</b>
          </div>
        ))}
      </div>
      <Normalization data={data} />
      <div className="card mt-5">
        <div className="cardhead">
          <Database />
          Source reconciliation
          <span className="tag ml-auto">
            {rows.every((r) => r.input === r.kept + r.duplicates + r.rejected)
              ? "Balanced"
              : "Review"}
          </span>
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {["Source", "Input", "Kept", "Duplicates", "Rejected"].map(
                  (x) => (
                    <th key={x}>{x}</th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name}>
                  <td>{r.name}.csv</td>
                  {[r.input, r.kept, r.duplicates, r.rejected].map((v, i) => (
                    <td key={i}>{fmt(v)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card mt-5">
        <div className="cardhead">
          <Activity />
          Rows retained by source
        </div>
        <section style={{ height: 210 }}>
          <ResponsiveContainer>
            <BarChart data={rows} layout="vertical" margin={{ right: 24 }}>
              <CartesianGrid horizontal={false} stroke="var(--line)" />
              <XAxis
                type="number"
                tickFormatter={(v) =>
                  v >= 1e6 ? v / 1e6 + "M" : v >= 1000 ? v / 1000 + "k" : v
                }
                tick={{ fill: "var(--muted)" }}
                fontSize={12}
              />
              <YAxis
                type="category"
                dataKey="name"
                width={95}
                tick={{ fill: "var(--muted)" }}
                fontSize={12}
              />
              <Tooltip
                contentStyle={{ background: "var(--paper)" }}
                cursor={false}
              />
              <Bar dataKey="kept" fill="var(--green)" radius={4} barSize={18} />
            </BarChart>
          </ResponsiveContainer>
        </section>
      </div>
      <RuleReport data={data} />
    </>
  );
}

type Check = {
  name: string;
  expected: string;
  actual: string;
  trace?: string;
  passed: boolean;
};
export function Checks() {
  const run = useMutation({
    mutationFn: () => api<Check[]>("checks", {}),
    onSuccess: (r) =>
      r.every((c) => c.passed)
        ? notify(
            "success",
            "All checks passed",
            "Pipeline and privacy checks are complete.",
          )
        : notify(
            "warning",
            "Some checks failed",
            "Review the observed results in the table.",
          ),
    onError: () =>
      notify(
        "error",
        "Validation unavailable",
        "Check the server and run the checks again.",
      ),
  });
  const [days, setDays] = useState(0),
    [value, setValue] = useState(5.8);
  const ok = days > 0 && value > 5.7;
  return (
    <>
      <div className="heading">
        <div>
          <h1>Validation lab</h1>
          <p>
            Run the importer and count service on isolated, derived test
            records.
          </p>
        </div>
        <Button onClick={() => run.mutate()} disabled={run.isPending}>
          {run.isPending ? <Spinner /> : <Play />}
          {run.isPending ? "Running…" : "Run checks"}
        </Button>
      </div>
      <div className="card">
        <div className="cardhead">
          <CheckCircle2 />
          Pipeline & privacy checks
          {run.data && (
            <span className="tag ml-auto">
              {run.data.filter((r) => r.passed).length} / {run.data.length}{" "}
              passed
            </span>
          )}
        </div>
        {run.isPending ? (
          <TableSkeleton label="Running validation checks" />
        ) : run.data ? (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Test case</th>
                  <th>Expected</th>
                  <th>Observed</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {run.data.filter(r => r.trace).map(r => (
                  <tr key={r.trace}>
                    <td colSpan={4} className="bg-muted font-mono text-xs">{r.trace}</td>
                  </tr>
                ))}
                {run.data.map((r) => (
                  <tr key={r.name}>
                    <td>{r.name}</td>
                    <td>{r.expected}</td>
                    <td>{r.actual}</td>
                    <td>
                      {r.passed ? <span className="tag">Pass</span> : "Failed"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <section>
            {run.isError
              ? "Checks unavailable."
              : "Check invalid inputs, duplicates, date shifting, first exposure and privacy thresholds."}
          </section>
        )}
      </div>
      <h2>Boundary explorer</h2>
      <p>
        Try a lab result against the challenge rule. This illustration never
        accesses the database.
      </p>
      <div className="card">
        <section>
          <div className="pair">
            <label>
              Days from first prescription · {days}
              <input
                type="range"
                min="-5"
                max="5"
                value={days}
                onChange={(e) => setDays(+e.target.value)}
              />
            </label>
            <label>
              HbA1c · {value.toFixed(1)}%
              <input
                type="range"
                min="5"
                max="6.5"
                step=".1"
                value={value}
                onChange={(e) => setValue(+e.target.value)}
              />
            </label>
          </div>
          <h3 aria-live="polite">
            {ok
              ? "Meets both lab criteria"
              : days <= 0
                ? "Excluded · must be a later calendar day"
                : "Excluded · result must exceed 5.7%"}
          </h3>
          <p>
            {days === 0 && value > 5.7
              ? "Allowing same-day results would incorrectly include this example."
              : value === 5.7 && days > 0
                ? "An inclusive threshold would incorrectly include this example."
                : "Age and diagnosis are evaluated separately."}
          </p>
        </section>
      </div>
    </>
  );
}

function LocalSetup() {
  return (
    <div className="card mt-6">
      <section>
        <details>
          <summary className="cursor-pointer font-semibold">Run Clarity locally</summary>
          <p className="mt-3">
            Install Python 3.13 and extract Clarity-Submission.zip. Use the
            dataset folder beside requirements.txt. If it is missing, download
            the synthetic data from the Dumroo Problem 3 brief and extract
            patients.csv, conditions.csv, medications.csv and observations.csv
            directly into dataset/. Open a terminal beside requirements.txt.
          </p>
          <h3 className="mt-4">Windows PowerShell</h3>
          <pre>{String.raw`py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m clarity --data dataset --operator`}</pre>
          <h3 className="mt-4">macOS or Linux</h3>
          <pre>{`python3.13 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m clarity --data dataset --operator`}</pre>
          <p className="mt-3">
            Clarity uses dataset/ on first launch. To refresh the saved import
            after changing the CSVs, stop the server and repeat the last
            command with --data dataset. You can also supply another folder
            or ZIP path. Use --operator only on a trusted computer.
          </p>
          <h3 className="mt-4">Open and restart</h3>
          <p>
            When Uvicorn starts, open <a className="underline" href="http://127.0.0.1:8000/">http://127.0.0.1:8000/</a>.
            If port 8000 is busy, add --port 8178 and open http://127.0.0.1:8178/
            instead. Keep the terminal open. Press Ctrl+C to stop.
          </p>
          <p className="mt-3">Reuse the previous import from the same folder.</p>
          <pre>{String.raw`# Windows PowerShell
.\.venv\Scripts\python.exe -m clarity --operator

# macOS or Linux
.venv/bin/python -m clarity --operator`}</pre>
        </details>
      </section>
    </div>
  );
}

export function Guide({
  c,
  privacy = false,
}: {
  c: Config;
  privacy?: boolean;
}) {
  const entries = privacy
    ? [
        [
          "Stable pseudonyms",
          "The same local secret reproduces each replacement across imports. Replacing the secret changes the keys. Personal details and unnecessary identifiers stay out of the research database. Keep the database and secret private.",
        ],
        [
          "Date shifting · " + (c.shifted ? "enabled" : "disabled"),
          "One patient-specific offset applies to all calendar dates. Age at medication start is computed before shifting.",
        ],
        [
          "Minimum release size · 10",
          "The server returns the same suppression response for every count from zero to nine. It rejects identifier filters and returns no individual records.",
        ],
        [
          "Repeated queries",
          "Two allowed counts can differ by one and expose membership. A shared deployment would require authenticated access, query history across users, overlap checks and refusal of revealing differences. This local demo only enforces per-query suppression.",
        ],
      ]
    : [
        [
          "Research explorer",
          "Select at least one condition, generic ingredient or numeric lab. Search by name or by SNOMED CT or LOINC code. Choose a match with Enter or a click. Use the × button to clear a filter. Conditions can occur on any date. Age is measured in completed years at first exposure.",
        ],
        [
          "Calendar rules",
          "Only the written calendar day is compared. An after filter excludes the whole first day. The 18th birthday qualifies. A February 29 birthday advances on March 1 in non-leap years.",
        ],
        [
          "Normalization",
          "The versioned local catalog maps source codes to ingredients and canonical lab units. Unsupported codes and incompatible units are excluded with a reason. New vocabularies require review.",
        ],
        [
          "API · POST /api/count",
          "Use the preset below as an example JSON body. Omit unused filters. Valid comparison keys are gt, gte, lt, lte and eq. Timing is any, after or on_or_after.",
        ],
        [
          "Data source",
          "MITRE Coherent Data Set · CC BY 4.0. Synthetic data only. For hackathon research demonstrations.",
        ],
      ];
  return (
    <>
      <h1>{privacy ? "Privacy center" : "Documentation"}</h1>
      <p>
        {privacy
          ? "How Clarity protects research outputs and where the limits are."
          : "Local setup, query rules and API reference."}
      </p>
      <Link className="qp-link" to="/query-api">
        Open Query API playground →
      </Link>
      {!privacy && <LocalSetup />}
      {privacy && (
        <>
          <PrivacyEvidence operator={c.operator} />
          <h2>Privacy controls &amp; limits</h2>
        </>
      )}
      <div className="card mt-6">
        {entries.map(([k, v]) => (
          <section key={k}>
            <h3>
              {privacy ? <LockKeyhole /> : <BookOpen />}
              {k}
            </h3>
            <p>{v}</p>
            {k.startsWith("API") && (
              <pre>{JSON.stringify(c.preset, null, 2)}</pre>
            )}
          </section>
        ))}
      </div>
      <div className="mt-5">{privacy ? <Difference /> : <Reference />}</div>
    </>
  );
}
