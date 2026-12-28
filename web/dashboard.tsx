import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  Database,
  Users,
  Copy,
  FileCheck2,
  FileWarning,
  Stethoscope,
  Pill,
  TestTube2,
  FlaskConical,
  LockKeyhole,
  CalendarDays,
  Fingerprint,
  BookOpen,
  Layers3,
  CheckCircle2,
} from "lucide-react";
import { Button } from "./button";
import { Skeleton, PageSkeleton } from "./loading";
import { api, type Config } from "./logic";
import type { Result } from "./explorer";
import type { Metrics } from "./reports";
import "./dashboard.css";

const fmt = (n: number) => n.toLocaleString("en-US");
const sources = [
  { id: "patients", name: "Patients", icon: Users },
  { id: "conditions", name: "Conditions", icon: Stethoscope },
  { id: "medications", name: "Medications", icon: Pill },
  { id: "observations", name: "Observations", icon: TestTube2 },
];
const colors = ["#0d9987", "#7192ed", "#e7a348", "#ac85df"];

function Helix() {
  return (
    <svg className="helix" viewBox="0 0 260 220" aria-hidden="true">
      <g transform="rotate(34 130 110)">
        {Array.from({ length: 70 }, (_, i) => {
          const y = i * 5 - 60,
            angle = i * 0.135,
            x = Math.sin(angle) * 62,
            d = Math.cos(angle);
          return (
            <g key={i}>
              <line
                x1={130 - x}
                y1={y - 7}
                x2={130 + x}
                y2={y + 7}
                stroke="#a1f4da"
                opacity={0.17 + 0.18 * Math.abs(d)}
                strokeWidth="1.4"
              />
              <circle
                cx={130 - x}
                cy={y - 7}
                r={2.55 + d}
                fill="#adffe5"
                opacity={0.6 + 0.34 * d}
              />
              <circle
                cx={130 + x}
                cy={y + 7}
                r={2.55 - d}
                fill="#78efdb"
                opacity={0.6 - 0.34 * d}
              />
            </g>
          );
        })}
      </g>
    </svg>
  );
}

function Cohort({ c }: { c: Config }) {
  const { data, isError, refetch } = useQuery({
    queryKey: ["preset", c.preset],
    queryFn: () => api<Result>("count", c.preset),
  });
  const p = c.preset;
  return (
    <article className="spotlight">
      <Helix />
      <div className="spot-copy">
        <div className="spot-label">
          <Users size={16} /> Challenge cohort
        </div>
        <div className="cohort-number" aria-live="polite">
          {isError ? (
            <button onClick={() => refetch()}>Count unavailable · Retry</button>
          ) : !data ? (
            <Skeleton className="w-24 h-12" />
          ) : data.status === "released" ? (
            <>
              <strong>{fmt(data.count)}</strong> matching patients
            </>
          ) : (
            <>
              <LockKeyhole size={19} />
              Count withheld for privacy
            </>
          )}
        </div>
        <h2>Type 2 diabetes &amp; metformin</h2>
        <p>
          Age {p.min_age}+ at first {p.drug} prescription with HbA1c above{" "}
          {p.lab.value}% on a later day.
        </p>
        <Link to="/explorer">
          Review criteria <ArrowRight size={15} />
        </Link>
      </div>
    </article>
  );
}

type Part = { name: string; value: number };
function Breakdown({ parts, caption }: { parts: Part[]; caption: string }) {
  const [focus, setFocus] = useState<number | null>(null);
  const total = parts.reduce((sum, r) => sum + r.value, 0);
  const active = focus === null ? null : parts[focus];
  let offset = 0;
  return (
    <div className="breakdown">
      <div className="donut">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle
            cx="60"
            cy="60"
            r="51"
            stroke="var(--line)"
            fill="none"
            strokeWidth="12"
          />
          {parts.map(({ name, value }, i) => {
            const span = total ? (value / total) * 100 : 0;
            const start = offset;
            offset += span;
            return (
              <circle
                key={name}
                cx="60"
                cy="60"
                r="51"
                pathLength="100"
                fill="none"
                stroke={colors[i]}
                strokeWidth={focus === i ? 15 : 12}
                strokeDasharray={span - Math.min(0.45, span * 0.08) + " 100"}
                strokeDashoffset={-start}
                opacity={focus === null || focus === i ? 1 : 0.38}
                onMouseEnter={() => setFocus(i)}
                onMouseLeave={() => setFocus(null)}
              />
            );
          })}
        </svg>
        <div>
          <b>
            {active
              ? ((active.value / (total || 1)) * 100).toFixed(2) + "%"
              : fmt(total)}
          </b>
          <small>{active ? active.name : caption}</small>
        </div>
      </div>
      <div className="legend">
        {parts.map((part, i) => (
          <div
            tabIndex={0}
            key={part.name}
            onFocus={() => setFocus(i)}
            onBlur={() => setFocus(null)}
            onMouseEnter={() => setFocus(i)}
            onMouseLeave={() => setFocus(null)}
            className={focus === i ? "highlight" : ""}
            aria-label={
              part.name +
              ", " +
              fmt(part.value) +
              ", " +
              ((part.value / (total || 1)) * 100).toFixed(2) +
              "%"
            }
          >
            <span style={{ background: colors[i] }} />
            {part.name}
            <b>{fmt(part.value)}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

function Privacy({ c }: { c: Config }) {
  return (
    <article className="card dash-panel">
      <div className="panel-title">
        <h2>Privacy controls</h2>
        <Link to="/privacy">
          Details <ArrowUpRight />
        </Link>
      </div>
      {(
        [
          [Fingerprint, "Patient identities", "Pseudonymized"],
          [CalendarDays, "Date shifting", c.shifted ? "Enabled" : "Disabled"],
          [LockKeyhole, "Minimum count", "10 patients"],
        ] as const
      ).map(([Icon, label, value]) => {
        return (
          <div key={label} className="policy">
            <Icon size={17} />
            {label}
            <b>{value}</b>
          </div>
        );
      })}
      <Link className="dash-action" to={c.operator ? "/lab" : "/guide"}>
        {c.operator ? <FlaskConical /> : <BookOpen />}
        {c.operator ? "Open validation lab" : "Read query documentation"}
        <ArrowRight />
      </Link>
    </article>
  );
}

export function Dashboard({ c }: { c: Config }) {
  const [basis, setBasis] = useState<"input" | "kept">("kept");
  const quality = useQuery({
    queryKey: ["quality"],
    queryFn: () => api<Record<string, Metrics>>("quality"),
    enabled: c.operator,
  });
  if (c.operator && quality.isPending) return <PageSkeleton path="/" />;
  const report = c.operator ? quality.data : undefined;
  const rows = report ? sources.map((s) => ({ ...s, ...report[s.id] })) : [];
  const sum = (key: "input" | "kept" | "duplicates" | "rejected") =>
    rows.reduce((s, r) => s + r[key], 0);
  const catalog = [
    { name: "Conditions", value: Object.keys(c.diagnoses).length },
    { name: "Ingredients", value: c.drugs.length },
    { name: "Numeric tests", value: Object.keys(c.labs).length },
  ];
  const cards = report
    ? [
        { label: "Input rows", value: sum("input"), Icon: Database },
        { label: "Retained rows", value: sum("kept"), Icon: FileCheck2 },
        { label: "Duplicates", value: sum("duplicates"), Icon: Copy },
        { label: "Rejected rows", value: sum("rejected"), Icon: FileWarning },
      ]
    : [];
  const parts = report
    ? rows
        .map((r) => ({ name: r.name, value: r[basis] }))
        .sort((a, b) => b.value - a.value)
    : catalog;
  return (
    <div className="overview">
      <div className="heading">
        <div>
          <h1>Dashboard</h1>
          <p>
            {report
              ? "Clinical data quality, cohort results and privacy controls."
              : "Explore the challenge cohort and available research filters."}
          </p>
        </div>
        <Button asChild>
          <Link to="/explorer">
            <Layers3 />
            Open research explorer
          </Link>
        </Button>
      </div>
      {c.operator && quality.isError && (
        <div className="report-error" role="alert">
          Quality report unavailable.{" "}
          <button onClick={() => quality.refetch()}>Retry</button>
        </div>
      )}
      {report && (
        <div className="stat-grid">
          {cards.map(({ label, value, Icon }) => (
            <div className="card statistic" key={label}>
              <div>
                <span>{label}</span>
                <Icon size={17} />
              </div>
              <b>{fmt(value)}</b>
            </div>
          ))}
        </div>
      )}
      <div className="overview-grid">
        <Cohort c={c} />
        <article className="card dash-panel composition">
          <div className="panel-title">
            <h2>{report ? "Records by source" : "Filter catalog"}</h2>
            {report && (
              <div className="basis" role="group" aria-label="Record totals">
                {(["input", "kept"] as const).map((k) => (
                  <button
                    key={k}
                    aria-pressed={basis === k}
                    onClick={() => setBasis(k)}
                  >
                    {k === "input" ? "Input" : "Retained"}
                  </button>
                ))}
              </div>
            )}
          </div>
          <Breakdown
            parts={parts}
            caption={
              report
                ? basis === "input"
                  ? "Input rows"
                  : "Retained rows"
                : "Filter options"
            }
          />
        </article>
        {report ? (
          <article className="card source-table">
            <div className="panel-title">
              <h2>Source files</h2>
              <Link to="/quality">
                Data quality <ArrowUpRight />
              </Link>
            </div>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Source</th>
                    <th>Input</th>
                    <th>Retained</th>
                    <th>Duplicates</th>
                    <th>Rejected</th>
                    <th>Retained %</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(
                    ({ id, icon: Icon, input, kept, duplicates, rejected }) => (
                      <tr key={id}>
                        <td>
                          <div>
                            <Icon size={15} />
                            {id}.csv
                          </div>
                        </td>
                        <td data-label="Input">{fmt(input)}</td>
                        <td data-label="Retained">{fmt(kept)}</td>
                        <td data-label="Duplicates">{fmt(duplicates)}</td>
                        <td data-label="Rejected">{fmt(rejected)}</td>
                        <td data-label="Retained %">
                          {input
                            ? ((kept / input) * 100).toFixed(2) + "%"
                            : "—"}
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          </article>
        ) : (
          <article className="card dash-panel">
            <div className="panel-title">
              <h2>Research criteria</h2>
              <Link to="/explorer">
                Edit filters <ArrowUpRight />
              </Link>
            </div>
            {[
              "Diagnosis at any time",
              "Age at first medication exposure",
              "Numeric lab threshold and timing",
              "Distinct patients only",
            ].map((text) => (
              <div className="policy" key={text}>
                <CheckCircle2 size={16} />
                {text}
              </div>
            ))}
          </article>
        )}
        <Privacy c={c} />
      </div>
    </div>
  );
}
