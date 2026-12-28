import { ClinicalCombobox, clinicalOptions } from "./combobox";
import { Spinner, Skeleton } from "./loading";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import {
  Stethoscope,
  Pill,
  TestTube2,
  RotateCcw,
  Play,
  Users,
  ShieldCheck,
  SlidersHorizontal,
  ListChecks,
  LockKeyhole,
} from "lucide-react";
import { notify } from "./notifications";
import { Button } from "./button";
import { api, payload, schema, type Filters, type Config } from "./logic";
const ops: Record<string, string> = {
  gt: "Above",
  gte: "At least",
  lt: "Below",
  lte: "At most",
  eq: "Exactly",
};
export type Result = { status: "released"; count: number } | { status: "suppressed" };
export function Explorer({ c }: { c: Config }) {
  const p = c.preset;
  const initial = {
    diagnosis: p.diagnosis,
    drug: p.drug,
    age: String(p.min_age),
    code: p.lab.code,
    op: p.lab.op,
    value: p.lab.value,
    timing: p.lab.timing,
  };
  const {
    watch,
    setValue,
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<Filters>({
    defaultValues: initial,
    resolver: zodResolver(schema),
  });
  const f = watch();
  const query = useMutation({
    mutationFn: (values: Filters) =>
      api<Result>("count", payload(values, c.labs)),
    gcTime: 0,
  });
  function run(values: Filters, action: "initial" | "restore" | "submit") {
    query.mutate(values, {
      onSuccess: (result) => {
        if (result.status === "suppressed") {
          notify(
            "warning",
            "Count withheld",
            "Clarity protects groups of fewer than 10 patients.",
          );
        } else if (action === "restore") {
          notify(
            "info",
            "Challenge preset restored",
            "The cohort result has been updated.",
          );
        } else if (action === "submit") {
          notify(
            "success",
            "Query complete",
            "The cohort result has been updated.",
          );
        }
      },
      onError: () =>
        notify(
          "error",
          "Query failed",
          "Check your filters and connection, then try again.",
        ),
    });
  }
  useEffect(() => {
    run(initial, "initial");
  }, []);
  const result = query.data;
  const test = c.labs[f.code];
  const options = useMemo(() => clinicalOptions(c), [c]);
  function filterField(
    key: "diagnosis" | "drug" | "code",
    label: string,
    system?: string,
  ) {
    return (
      <ClinicalCombobox
        label={label}
        system={system}
        value={f[key]}
        items={options[key]}
        disabled={query.isPending}
        onChange={(next) => {
          if (next === f[key]) return;
          setValue(key, next, {
            shouldDirty: true,
            shouldValidate: !!Object.keys(errors).length,
          });
          query.reset();
        }}
      />
    );
  }
  const summary = [
    f.diagnosis &&
      options.diagnosis.find((o) => o.value === f.diagnosis)?.name +
        " at any time",
    f.drug &&
      "First " +
        f.drug +
        " prescription" +
        (f.age ? " at age " + f.age + " or older" : ""),
    f.code &&
      options.code.find((o) => o.value === f.code)?.name +
        " " +
        ops[f.op].toLowerCase() +
        " " +
        f.value +
        " " +
        test[1] +
        (f.drug && f.timing !== "any"
          ? (f.timing === "after" ? " after" : " on or after") +
            " the first prescription day"
          : ""),
  ].filter(Boolean);
  return (
    <>
      <div className="heading">
        <div>
          <h1>Research explorer</h1>
          <p>
            Build a cohort and count distinct patients across clinical records.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => {
            reset(initial);
            run(initial, "restore");
          }}
        >
          <RotateCcw />
          Restore preset
        </Button>
      </div>
      <div className="columns">
        <form
          className="card"
          onChange={(event) => {
            if (!(event.target as HTMLElement).closest(".clinical-field"))
              query.reset();
          }}
          noValidate
          onSubmit={handleSubmit(
            (v) => run(v, "submit"),
            () =>
              notify(
                "warning",
                "Check your criteria",
                "Check the age and threshold before running the query.",
              ),
          )}
        >
          <div className="cardhead">
            <SlidersHorizontal />
            Cohort criteria<span className="tag ml-auto">Match all</span>
          </div>
          <fieldset disabled={query.isPending}>
            <section>
              <h3>
                <i>
                  <Stethoscope />
                </i>
                Diagnosis
              </h3>
              {filterField("diagnosis", "Condition", "SNOMED CT")}
            </section>
            <section>
              <h3>
                <i>
                  <Pill />
                </i>
                Medication
              </h3>
              <div className="pair">
                {filterField("drug", "Generic drug")}
                <label>
                  Min. age at first use
                  <input
                    disabled={!f.drug}
                    type="number"
                    min="0"
                    max="120"
                    placeholder="Any age"
                    {...register("age")}
                  />
                </label>
              </div>
            </section>
            <section>
              <h3>
                <i>
                  <TestTube2 />
                </i>
                Lab result
              </h3>
              {filterField("code", "Lab test", "LOINC")}
              {f.code && (
                <>
                  <div className="pair">
                    <label>
                      Comparison
                      <select {...register("op")}>
                        {Object.entries(ops).map(([key, v]) => (
                          <option key={key} value={key}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Threshold ({test[1]})
                      <input
                        type="number"
                        step="any"
                        required
                        {...register("value")}
                      />
                    </label>
                  </div>
                  {f.drug && (
                    <label>
                      Timing
                      <select {...register("timing")}>
                        <option value="after">
                          After first prescription day
                        </option>
                        <option value="on_or_after">
                          On or after first prescription day
                        </option>
                        <option value="any">Any date</option>
                      </select>
                    </label>
                  )}
                </>
              )}
            </section>
          </fieldset>
          {Object.keys(errors).length > 0 && (
            <p role="alert">
              Select a filter and check numeric values (up to six decimals).
            </p>
          )}
          <div className="actions">
            <Button
              variant="ghost"
              type="button"
              onClick={() => {
                reset({
                  ...initial,
                  diagnosis: "",
                  drug: "",
                  code: "",
                  age: "",
                });
                query.reset();
                notify(
                  "info",
                  "Criteria cleared",
                  "Select at least one filter to start a new query.",
                );
              }}
            >
              Clear all
            </Button>
            <Button type="submit" disabled={query.isPending || !summary.length}>
              {query.isPending ? <Spinner /> : <Play />}
              {query.isPending ? "Counting…" : "Run query"}
            </Button>
          </div>
        </form>
        <div className="stack">
          <div className="result" aria-live="polite">
            <svg
              className="wave"
              viewBox="0 0 400 200"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {Array.from({ length: 31 }, (_, i) => (
                <path
                  key={i}
                  d={
                    "M0 " +
                    (116 + i * 4) +
                    " C160 " +
                    (145 + i * 4) +
                    " 220 " +
                    (235 - i * 4) +
                    " 420 " +
                    (25 + i * 5)
                  }
                  stroke="currentColor"
                  strokeWidth=".7"
                  fill="none"
                />
              ))}
            </svg>
            <h3>
              <Users />
              Cohort result
            </h3>
            {query.isPending ? (
              <div
                role="status"
                aria-label="Counting patients"
                className="flex h-[108px] flex-col justify-end gap-4 pb-1 max-[660px]:h-[74px]"
              >
                <Skeleton className="h-12 w-20 max-[660px]:h-8" />
                <Skeleton className="h-4 w-36" />
              </div>
            ) : result?.status === "released" ? (
              <>
                <strong>{result.count.toLocaleString()}</strong>matching
                patients
              </>
            ) : (
              <div className="notice">
                {query.isError
                  ? "Request declined. Review the filters or connection."
                  : result
                    ? "Count withheld for privacy"
                    : "Run query to update"}
              </div>
            )}
            <div className="guard">
              <LockKeyhole size={14} />
              Counts below 10 are withheld
            </div>
          </div>
          <div className="card">
            <div className="cardhead">
              <ListChecks />
              Query summary
            </div>
            <section>
              {summary.length
                ? summary.map((s) => (
                    <div className="point" key={String(s)}>
                      <span />
                      {s}
                    </div>
                  ))
                : "Select at least one criterion."}
            </section>
          </div>
          <div className="hint">
            <ShieldCheck />
            <div>
              <b>Privacy protected</b>
              <p>
                Only aggregate counts are returned. Each patient is counted
                once.
              </p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
