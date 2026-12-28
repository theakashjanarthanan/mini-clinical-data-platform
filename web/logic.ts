import { z } from "zod";
export type Config = {
  diagnoses: Record<string, string>;
  labs: Record<string, [string, string]>;
  drugs: string[];
  operator: boolean;
  demo?: boolean;
  shifted: boolean;
  preset: {
    diagnosis: string;
    drug: string;
    min_age: number;
    lab: {
      code: string;
      unit: string;
      value: string;
      op: string;
      timing: string;
    };
  };
};
export const schema = z
  .object({
    diagnosis: z.string(),
    drug: z.string(),
    age: z.string(),
    code: z.string(),
    op: z.string(),
    value: z.string(),
    timing: z.string(),
  })
  .refine(
    (x) =>
      Boolean(x.diagnosis || x.drug || x.code) &&
      (!x.code || /^[+-]?(?:\d+(?:\.\d{0,6})?|\.\d{1,6})$/.test(x.value)) &&
      (!x.drug || !x.age || (/^\d+$/.test(x.age) && +x.age <= 120)),
  );
export type Filters = z.infer<typeof schema>;
export function payload(f: Filters, labs: Config["labs"]) {
  return {
    diagnosis: f.diagnosis || undefined,
    drug: f.drug || undefined,
    min_age: f.drug && f.age ? Number(f.age) : undefined,
    lab: f.code
      ? {
          code: f.code,
          value: f.value,
          unit: labs[f.code][1],
          op: f.op,
          timing: f.drug ? f.timing : "any",
        }
      : undefined,
  };
}
export async function api<T>(route: string, body?: unknown): Promise<T> {
  const r = await fetch(
    "/api/" + route,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (!r.ok) throw Error("Request declined");
  return r.json();
}
