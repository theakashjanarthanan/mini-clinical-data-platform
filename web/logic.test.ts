import { test, expect } from "vitest";
import { payload, schema } from "./logic";
const f = {
  drug: "",
  age: "18",
  diagnosis: "",
  op: "gt",
  code: "4548-4",
  timing: "after",
  value: "5.7",
};
test("removing drug clears temporal and age constraints", () => {
  const p = payload(f, { "4548-4": ["HbA1c", "%"] });
  expect(p.lab?.timing).toBe("any");
  expect(p.min_age).toBeUndefined();
});
test("empty or invalid criteria cannot run", () => {
  expect(schema.safeParse({ ...f, code: "" }).success).toBe(false);
  expect(schema.safeParse({ ...f, value: "NaN" }).success).toBe(false);
});
