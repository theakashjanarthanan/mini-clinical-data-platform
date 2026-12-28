import { useState } from "react";
import { z } from "zod";
import {
  Braces,
  Play,
  Copy,
  ShieldCheck,
  LockKeyhole,
  BookOpen,
  ArrowDown,
  Terminal,
  ScanEye,
} from "lucide-react";
import { Button } from "./button";
import { Spinner } from "./loading";
import { notify } from "./notifications";
import type { Config } from "./logic";
import "./query-api.css";

const pretty = (value: unknown) => JSON.stringify(value, null, 2);
const responseSchema = z.union([
  z.strictObject({
    status: z.literal("released"),
    count: z.number().int().min(10),
  }),
  z.strictObject({ status: z.literal("suppressed") }),
]);
type Result = {
  label: string;
  message: string;
  json?: string;
  warning?: boolean;
};

export default function Playground({ c }: { c: Config }) {
  const { diagnosis, drug, lab } = c.preset;
  const simpleLab = {
    code: lab.code,
    unit: lab.unit,
    op: lab.op,
    value: lab.value,
  };
  const presets: Record<string, unknown> = {
    Challenge: c.preset,
    Diagnosis: { diagnosis },
    Drug: { drug },
    "Lab value": { lab: simpleLab },
    "High threshold": { lab: { ...simpleLab, value: "99999" } },
    "Invalid unit": { lab: { ...simpleLab, unit: "mg/dL" } },
  };
  const [text, setText] = useState(pretty(c.preset));
  const [result, setResult] = useState<Result>();
  const [busy, setBusy] = useState(false);
  function edit(next: string) {
    setText(next);
    setResult(undefined);
  }
  async function run() {
    if (busy) return;
    try {
      JSON.parse(text);
    } catch {
      setResult({
        label: "Invalid JSON",
        message: "Check quotes, commas and braces. No request was sent.",
        warning: true,
      });
      return;
    }
    setBusy(true);
    setResult(undefined);
    try {
      const response = await fetch("/api/count", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: text,
        signal: AbortSignal.timeout(30000),
      });
      if (response.status === 422) {
        const error = z
          .strictObject({ error: z.literal("invalid_filters") })
          .parse(await response.json());
        setResult({
          label: "422 · Invalid filters",
          message:
            "Check the allowed fields, value types and lab unit in the API reference.",
          json: pretty(error),
          warning: true,
        });
        return;
      }
      if (!response.ok) throw Error();
      // Never render arbitrary server text, identifiers or unexpected small counts.
      const body = responseSchema.parse(await response.json());
      const released = body.status === "released";
      setResult({
        label: released ? "200 · Released" : "200 · Suppressed",
        message: released
          ? "Distinct patients matching all filters."
          : "The result is below the release threshold. No count is returned.",
        json: pretty(body),
      });
    } catch {
      setResult({
        label: "Response unavailable",
        message:
          "No verified result was received. Check the local service and try again.",
        warning: true,
      });
    } finally {
      setBusy(false);
    }
  }
  async function copy(json: string) {
    try {
      await navigator.clipboard.writeText(json);
      notify("success", "JSON copied");
    } catch {
      notify(
        "warning",
        "Copy unavailable",
        "Select the JSON and copy it manually.",
      );
    }
  }
  return (
    <>
      <h1>Query API</h1>
      <p>
        Run a patient count against the local dataset. Use clinical filters only
        and leave out personal details.
      </p>
      <div className="card qp-console">
        <div className="cardhead">
          <span className="tag">POST</span>
          <code>/api/count</code>
          <small>application/json</small>
          <Button className="ml-auto" onClick={run} disabled={busy}>
            {busy ? <Spinner /> : <Play />}
            {busy ? "Running…" : "Run request"}
          </Button>
        </div>
        <div className="qp-presets" role="group" aria-label="Example requests">
          {Object.entries(presets).map(([name, value]) => (
            <button
              key={name}
              aria-pressed={text === pretty(value)}
              disabled={busy}
              onClick={() => edit(pretty(value))}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="qp-panels">
          <div>
            <div className="qp-toolbar">
              <Braces size={16} />
              Request body
              <Button
                className="ml-auto"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => copy(text)}
                aria-label="Copy request"
              >
                <Copy />
                Copy
              </Button>
            </div>
            <textarea
              aria-label="JSON request body"
              spellCheck={false}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              value={text}
              disabled={busy}
              onChange={(e) => edit(e.target.value)}
            />
          </div>
          <div aria-live="polite" aria-busy={busy}>
            <div className="qp-toolbar">
              <Terminal size={16} />
              Response
              {result?.json && (
                <Button
                  variant="ghost"
                  className="ml-auto"
                  size="sm"
                  onClick={() => copy(result.json!)}
                  aria-label="Copy response"
                >
                  <Copy />
                  Copy
                </Button>
              )}
            </div>
            {result ? (
              <div className="qp-result">
                <span className={result.warning ? "tag qp-warning" : "tag"}>
                  {result.label}
                </span>
                {result.json && (
                  <pre aria-label="Response JSON">{result.json}</pre>
                )}
                <p>{result.message}</p>
              </div>
            ) : (
              <div className="qp-empty">
                {busy ? <Spinner /> : <ShieldCheck size={30} />}
                <strong>{busy ? "Counting patients…" : "Ready to run"}</strong>
                <span>
                  {busy
                    ? "Waiting for the local API."
                    : "Choose an example or edit the JSON, then run the request."}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
      <h2>Privacy demonstrations</h2>
      <p>
        These examples use fictional groups. Moving the slider makes no API
        requests.
      </p>
      <div className="qp-demos">
        <Suppression />
        <Difference />
      </div>
      <h2>API reference</h2>
      <Reference />
    </>
  );
}

function Dots({
  count,
  max,
  highlight = false,
}: {
  count: number;
  max: number;
  highlight?: boolean;
}) {
  return (
    <div aria-hidden="true" className="qp-dots">
      {Array.from({ length: max }, (_, i) => (
        <span
          key={i}
          className={
            i >= count
              ? ""
              : highlight && i === count - 1
                ? "qp-difference"
                : "qp-dot"
          }
        />
      ))}
    </div>
  );
}
function Suppression() {
  const [n, setN] = useState(9);
  return (
    <div className="card">
      <div className="cardhead">
        <LockKeyhole />
        Minimum group size
      </div>
      <section>
        <div className="qp-count">
          <strong>{n} fictional patients</strong>
          <span className="tag">{n >= 10 ? "Released" : "Suppressed"}</span>
        </div>
        <Dots count={n} max={15} />
        <input
          type="range"
          aria-label="Fictional patient count"
          min={0}
          max={15}
          step={1}
          value={n}
          onChange={(e) => setN(Number(e.target.value))}
        />
        <div className="qp-count">
          <small>0</small>
          <small>15</small>
        </div>
        <div className="qp-presets">
          {[9, 10].map((x) => (
            <button key={x} aria-pressed={x === n} onClick={() => setN(x)}>
              Try {x}
            </button>
          ))}
        </div>
        <pre aria-live="polite">
          {pretty(
            n < 10
              ? { status: "suppressed" }
              : { status: "released", count: n },
          )}
        </pre>
        <p>
          Every group from zero to nine receives the same response. Ten is the
          first count the API releases.
        </p>
      </section>
    </div>
  );
}
export function Difference() {
  return (
    <div className="card qp-risk">
      <div className="cardhead">
        <ScanEye />
        How two counts reveal one person
      </div>
      <section>
        <div className="qp-count">
          <strong>A · Fictional cohort</strong>
          <b>12</b>
        </div>
        <Dots count={12} max={12} highlight />
        <div className="qp-count">
          <strong>B · Same group, one excluded</strong>
          <b>11</b>
        </div>
        <Dots count={11} max={12} />
        <div className="qp-equation">
          <ArrowDown size={16} />
          12 − 11 = 1
        </div>
        <p>
          If a researcher knows who was excluded, subtracting these counts can
          reveal that person’s membership. Both counts pass the minimum size
          check.
        </p>
        <p>
          <strong>Proposed safeguard</strong> — Privately track released cohorts
          across related users and time. Compare new groups with previous groups
          and their combinations. Withhold results that expose small differences
          or complements, and audit repeated attempts.
        </p>
        <small>Clarity currently enforces the threshold per query.</small>
      </section>
    </div>
  );
}
export function Reference() {
  return (
    <div className="card qp-reference">
      <div className="cardhead">
        <BookOpen />
        POST /api/count
      </div>
      <section>
        <p>
          Send a JSON object with at least one diagnosis, drug or lab filter.
          Filters combine with AND. Each matching patient counts once. Get
          accepted codes, ingredients, units and the preset from{" "}
          <code>GET /api/config</code>.
        </p>
        <dl>
          {[
            [
              "diagnosis",
              "SNOMED CT code as a string. A diagnosis on any date qualifies.",
            ],
            [
              "drug",
              "Generic ingredient from the catalog. Combination medications qualify.",
            ],
            [
              "min_age",
              "Integer from 0 to 120. Requires drug. Age is measured at the first recorded start.",
            ],
            [
              "lab",
              "Object with code, unit, op and value. Use a LOINC code and its exact catalog unit. Supply the threshold as a decimal string with up to six fractional digits.",
            ],
            ["lab.op", "gt (>), gte (≥), eq (=), lt (<) or lte (≤)."],
            [
              "lab.timing",
              "Defaults to any. With a drug, after means a later calendar day and on_or_after includes the first day.",
            ],
          ].map(([key, description]) => (
            <div key={key}>
              <dt>
                <code>{key}</code>
              </dt>
              <dd>{description}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section>
        <h3>Request examples</h3>
        <div className="qp-samples">
          {[
            ["Diagnosis", { diagnosis: "44054006" }],
            ["Drug", { drug: "metformin" }],
            [
              "Lab value",
              { lab: { code: "4548-4", unit: "%", op: "gt", value: "5.7" } },
            ],
          ].map(([name, body]) => (
            <div key={String(name)}>
              <small>{String(name)}</small>
              <pre>{pretty(body)}</pre>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h3>Response examples</h3>
        <div className="qp-samples">
          {[
            ["200 · Released", { status: "released", count: 12 }],
            ["200 · Suppressed", { status: "suppressed" }],
            ["422 · Invalid filters", { error: "invalid_filters" }],
          ].map(([name, body]) => (
            <div key={String(name)}>
              <small>{String(name)}</small>
              <pre>{pretty(body)}</pre>
            </div>
          ))}
        </div>
        <p>
          Empty filters, identifier fields, unknown codes and mismatched units
          return HTTP 422. For example, using mg/dL for HbA1c fails because this
          catalog expects %. The API omits the submitted values from the error.
        </p>
      </section>
    </div>
  );
}
