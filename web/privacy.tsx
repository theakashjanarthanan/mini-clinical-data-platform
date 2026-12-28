import { useQuery } from "@tanstack/react-query";
import {
  ShieldCheck,
  Fingerprint,
  ScanSearch,
  CheckCircle2,
  CircleDashed,
  CircleAlert,
  ChevronDown,
  KeyRound,
  ArrowRight,
  LockKeyhole,
} from "lucide-react";
import { api } from "./logic";
import { Skeleton } from "./loading";
import "./privacy.css";

type Report = {
  fields: {
    field: string;
    protected: number;
    distinct: number;
    blank: number;
  }[];
  patients: number;
  verified: number;
  links: boolean;
  scan: null | {
    responses: number;
    matches: number;
    filter: boolean;
    suppression: boolean;
  };
};
const names: Record<string, string> = {
  patient: "Patient IDs & references",
  first: "First names",
  last: "Last names",
  maiden: "Maiden names",
  ssn: "Social Security numbers",
  license: "Driver’s license numbers",
  passport: "Passport numbers",
  address: "Street addresses",
  encounter: "Encounter IDs",
  payer: "Payer IDs",
};
const fmt = (n: number) => n.toLocaleString("en-US");
const examples = [
  ["Patient ID", "DEMO-PATIENT", "Patient A"],
  ["Name", "Example Person", "First B · Last C"],
  ["Address", "Demo Street", "Address D"],
  ["Government ID", "DEMO-DOCUMENT", "Document E"],
  ["Encounter ID", "DEMO-VISIT", "Visit F"],
  ["Payer ID", "DEMO-PLAN", "Payer G"],
];
export function PrivacyEvidence({ operator }: { operator: boolean }) {
  const {
    data: r,
    isPending,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["privacy"],
    queryFn: () => api<Report | null>("privacy"),
    enabled: operator,
  });
  return (
    <div className="privacy-evidence">
      {operator &&
        (isPending ? (
          <div role="status" aria-label="Loading privacy checks">
            <Skeleton className="h-44 rounded-xl" />
            <Skeleton className="mt-4 h-64 rounded-xl" />
          </div>
        ) : isError ? (
          <p className="card p-5" role="alert">
            Privacy checks unavailable.{" "}
            <button className="underline" onClick={() => refetch()}>
              Retry
            </button>
          </p>
        ) : r ? (
          <Evidence report={r} />
        ) : (
          <p className="card p-5">
            Checks pending. Reimport the original files to generate the privacy
            report.
          </p>
        ))}
      <details className="card priv-examples">
        <summary className="cardhead">
          <KeyRound />
          Before &amp; after <span className="tag">Fictional examples</span>
          <ChevronDown className="ml-auto" />
        </summary>
        <section>
          <p>
            These labels illustrate stable replacements. Actual private keys and
            patient values stay off screen.
          </p>
          {examples.map(([label, before, after]) => (
            <div key={label} className="priv-example">
              <strong>{label}</strong>
              <span>{before}</span>
              <ArrowRight size={15} />
              <span>{after}</span>
            </div>
          ))}
        </section>
      </details>
    </div>
  );
}

function Evidence({ report: r }: { report: Report }) {
  const s = r.scan;
  const distinct = r.fields.reduce((n, f) => n + f.distinct, 0);
  const protectedCount = r.fields.reduce((n, f) => n + f.protected, 0);
  const checks: [string, string, boolean | undefined][] = [
    [
      "Stable replacements",
      "Regenerated every distinct replacement with the same local key and checked for collisions.",
      distinct ? distinct === r.verified : undefined,
    ],
    [
      "Patient links",
      "Checked stored patient keys and all clinical references.",
      r.patients ? r.links : undefined,
    ],
    [
      "Output scan",
      "Verified API fields against trusted values and checked import logs for source identifiers.",
      s ? s.matches === 0 : undefined,
    ],
    [
      "Identifier filters",
      "Verified that the API refuses a patient ID without echoing the submitted value.",
      s?.filter,
    ],
    [
      "Small groups",
      "Checked that counts below ten are withheld in isolated test cases.",
      s?.suppression,
    ],
  ];
  const passed = checks.filter((c) => c[2]).length;
  const failed = checks.filter((c) => c[2] === false).length;
  const pending = checks.length - passed - failed;
  return (
    <>
      <div className="priv-cards">
        <div className="card">
          <div className="cardhead">
            <ShieldCheck />
            Privacy summary
          </div>
          <section>
            <div className="priv-lead">
              <strong>{fmt(protectedCount)}</strong>
              <span>Values pseudonymized</span>
            </div>
            <div className="priv-stat">
              <span>Patient keys stored</span>
              <b>{fmt(r.patients)}</b>
            </div>
            <div className="priv-stat">
              <span>Distinct replacements verified</span>
              <b>{fmt(r.verified)}</b>
            </div>
          </section>
        </div>
        <div className="card">
          <div className="cardhead">
            <ScanSearch />
            Output scanner
          </div>
          <section>
            <div className="priv-lead">
              <strong className={s?.matches === 0 ? "priv-ok" : ""}>
                {s ? fmt(s.matches) : "—"}
              </strong>
              <span>{s ? "Identifier matches" : "Scan pending"}</span>
            </div>
            <p>
              {s
                ? "Checked " +
                  s.responses +
                  " API responses and the import log before publishing this snapshot."
                : "No completed scan for this snapshot."}{" "}
              The server also checks outgoing API JSON for restricted fields and
              ID patterns.
            </p>
          </section>
        </div>
      </div>
      <div className="card">
        <div className="cardhead">
          <LockKeyhole />
          Privacy validation{" "}
          <small className="ml-auto" aria-live="polite">
            {passed} passed · {failed} failed · {pending} pending
          </small>
        </div>
        <div className="priv-checks">
          {checks.map(([title, detail, ok]) => {
            const Icon =
              ok === undefined ? CircleDashed : ok ? CheckCircle2 : CircleAlert;
            return (
              <div key={title} className="priv-check">
                <div>
                  <strong>{title}</strong>
                  <small>{detail}</small>
                </div>
                <span
                  className={
                    ok === undefined
                      ? "priv-wait"
                      : ok
                        ? "priv-ok"
                        : "priv-fail"
                  }
                >
                  <Icon size={16} />
                  {ok === undefined ? "Pending" : ok ? "Passed" : "Failed"}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <div className="card priv-matrix">
        <div className="cardhead">
          <Fingerprint />
          Identifier protection matrix
        </div>
        <div className="scroll">
          <table aria-label="Identifier protection matrix">
            <thead>
              <tr>
                {[
                  "Source field",
                  "Replacement",
                  "Protected",
                  "Distinct",
                  "Blank",
                ].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.fields.map((f) => (
                <tr key={f.field}>
                  <td>{names[f.field]}</td>
                  <td>
                    <span className="tag">
                      {f.field === "patient"
                        ? "Private join key"
                        : "Temporary token"}
                    </span>
                  </td>
                  {[f.protected, f.distinct, f.blank].map((n, i) => (
                    <td
                      key={i}
                      data-label={["Protected", "Distinct", "Blank"][i]}
                    >
                      {fmt(n)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <section>
          <p>
            Counts include repeated values and later exclusions on correctly
            formed rows. Blank fields stay empty. Only the patient key is kept
            for linking records. Other replacements are discarded after
            verification.
          </p>
        </section>
      </div>
    </>
  );
}
