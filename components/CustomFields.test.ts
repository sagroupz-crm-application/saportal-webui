import { describe, expect, it } from "vitest";
import { conditionMatches, evaluateFormula, type FieldDef } from "./CustomFields";

const numericFields = [
  { name: "amount", field_type: "number" },
  { name: "tax", field_type: "currency" },
] as FieldDef[];

describe("custom field formulas", () => {
  it("evaluates arithmetic using configured numeric fields and precedence", () => {
    expect(evaluateFormula("(amount + tax) * 2 - 4 / 2", { amount: 10, tax: 5 }, numericFields)).toBe(28);
    expect(evaluateFormula("-amount + +tax", { amount: 10, tax: 5 }, numericFields)).toBe(-5);
  });

  it("rejects unknown fields, malformed expressions, code and non-finite results", () => {
    expect(evaluateFormula("unknown + 1", { amount: 10 }, numericFields)).toBeNull();
    expect(evaluateFormula("amount; alert(1)", { amount: 10 }, numericFields)).toBeNull();
    expect(evaluateFormula("amount / 0", { amount: 10 }, numericFields)).toBeNull();
    expect(evaluateFormula("(amount + 1", { amount: 10 }, numericFields)).toBeNull();
  });
});

describe("custom field conditional visibility", () => {
  it("supports equality, empty, membership and contains operators", () => {
    expect(conditionMatches({ field: "kind", operator: "equals", value: "visit" }, { kind: "visit" })).toBe(true);
    expect(conditionMatches({ field: "kind", operator: "not_equals", value: "visit" }, { kind: "other" })).toBe(true);
    expect(conditionMatches({ field: "note", operator: "empty" }, { note: "" })).toBe(true);
    expect(conditionMatches({ field: "note", operator: "not_empty" }, { note: "Ready" })).toBe(true);
    expect(conditionMatches({ field: "kind", operator: "in", value: ["visit", "wfh"] }, { kind: "wfh" })).toBe(true);
    expect(conditionMatches({ field: "tags", operator: "contains", value: "urgent" }, { tags: ["urgent", "sales"] })).toBe(true);
  });

  it("supports numeric comparisons and defaults missing conditions to visible", () => {
    expect(conditionMatches({ field: "amount", operator: "gte", value: 100 }, { amount: 125 })).toBe(true);
    expect(conditionMatches({ field: "amount", operator: "lt", value: 100 }, { amount: 125 })).toBe(false);
    expect(conditionMatches({}, {})).toBe(true);
  });
});
