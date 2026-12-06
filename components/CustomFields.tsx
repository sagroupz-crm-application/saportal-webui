"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "@/lib/api";

export type CustomFieldValue = string | number | boolean | string[] | null | undefined;
export type CustomFieldValues = Record<string, CustomFieldValue>;
export type FieldDef = {
  id: string;
  entity: string;
  name: string;
  label: string;
  field_type: "text" | "textarea" | "number" | "date" | "time" | "datetime" | "select" | "multiselect" | "boolean" | "url" | "currency" | "file" | "lookup" | "user" | "formula";
  options: string[];
  required: boolean;
  section: string;
  default_value?: CustomFieldValue;
  validation_rules: { min?: number; max?: number; min_length?: number; max_length?: number; regex?: string };
  conditional_visibility: { field?: string; operator?: string; value?: CustomFieldValue };
  lookup_entity?: "user" | "customer" | "product";
  formula?: string;
  sort_order: number;
  is_active: boolean;
};
type Opt = { id: string; label: string };
type UserOpt = { id: string; name?: string; first_name?: string; last_name?: string; employee_code?: string | null };

export function useFieldDefs(entity: string): FieldDef[] {
  const [defs, setDefs] = useState<FieldDef[]>([]);
  useEffect(() => {
    let live = true;
    api<{ data: FieldDef[] }>(`/api/v1/custom-fields?entity=${encodeURIComponent(entity)}`)
      .then((r) => live && setDefs(r.data.filter((d) => d.is_active).sort((a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label))))
      .catch(() => {});
    return () => { live = false; };
  }, [entity]);
  return defs;
}

function useLookupOptions(defs: FieldDef[]) {
  const needsUsers = defs.some((d) => d.field_type === "user" || (d.field_type === "lookup" && d.lookup_entity === "user"));
  const needsCustomers = defs.some((d) => d.field_type === "lookup" && d.lookup_entity === "customer");
  const needsProducts = defs.some((d) => d.field_type === "lookup" && d.lookup_entity === "product");
  const [users, setUsers] = useState<Opt[]>([]);
  const [customers, setCustomers] = useState<Opt[]>([]);
  const [products, setProducts] = useState<Opt[]>([]);
  useEffect(() => {
    let live = true;
    if (needsUsers) api<{ data: UserOpt[] }>("/api/v1/users?limit=500").then((r) => live && setUsers(r.data.map((u) => ({ id: u.id, label: `${u.name ?? `${u.first_name ?? ""} ${u.last_name ?? ""}`.trim()}${u.employee_code ? ` · ${u.employee_code}` : ""}` })))).catch(() => {});
    if (needsCustomers) api<{ data: { id: string; name: string }[] }>("/api/v1/organizations?kind=customer&limit=500").then((r) => live && setCustomers(r.data.map((o) => ({ id: o.id, label: o.name })))).catch(() => {});
    if (needsProducts) api<{ data: { id: string; name: string; item_code?: string }[] }>("/api/v1/products").then((r) => live && setProducts(r.data.map((p) => ({ id: p.id, label: `${p.name}${p.item_code ? ` · ${p.item_code}` : ""}` })))).catch(() => {});
    return () => { live = false; };
  }, [needsUsers, needsCustomers, needsProducts]);
  return { users, customers, products };
}

function isEmpty(value: CustomFieldValue): boolean {
  return value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0);
}
function comparable(value: CustomFieldValue): string | number | boolean | null | undefined {
  return Array.isArray(value) ? JSON.stringify(value) : value;
}
export function conditionMatches(condition: FieldDef["conditional_visibility"], values: CustomFieldValues): boolean {
  if (!condition?.field) return true;
  const actual = values[condition.field];
  const expected = condition.value;
  const op = condition.operator ?? "equals";
  if (op === "empty") return isEmpty(actual);
  if (op === "not_empty") return !isEmpty(actual);
  if (op === "in" || op === "not_in") {
    const list = Array.isArray(expected) ? expected : [];
    const found = list.some((v) => comparable(v) === comparable(actual) || String(v) === String(actual ?? ""));
    return op === "in" ? found : !found;
  }
  if (op === "contains") {
    return Array.isArray(actual) ? actual.some((v) => v === String(expected ?? "")) : String(actual ?? "").includes(String(expected ?? ""));
  }
  if (["gt", "gte", "lt", "lte"].includes(op)) {
    const left = Number(actual); const right = Number(expected);
    if (!Number.isFinite(left) || !Number.isFinite(right)) return false;
    if (op === "gt") return left > right;
    if (op === "gte") return left >= right;
    if (op === "lt") return left < right;
    return left <= right;
  }
  const equal = comparable(actual) === comparable(expected) || String(actual ?? "") === String(expected ?? "");
  return op === "not_equals" ? !equal : equal;
}

// Restricted arithmetic parser for administrator-defined formulas. Only numeric
// field references, parentheses and + - * / are accepted; no code is evaluated.
export function evaluateFormula(expression: string, values: CustomFieldValues, defs: FieldDef[]): number | null {
  const names = new Set(defs.filter((d) => d.field_type === "number" || d.field_type === "currency").map((d) => d.name));
  const tokens = expression.match(/[A-Za-z_][A-Za-z0-9_]*|\d+(?:\.\d+)?|[()+\-*/]/g) ?? [];
  if (expression.replace(/\s+/g, "") !== tokens.join("")) return null;
  let pos = 0;
  const primary = (): number => {
    const token = tokens[pos++];
    if (token === "+") return primary();
    if (token === "-") return -primary();
    if (token === "(") { const n = additive(); if (tokens[pos++] !== ")") throw new Error("parenthesis"); return n; }
    if (/^\d/.test(token ?? "")) return Number(token);
    if (token && names.has(token)) { const n = Number(values[token] ?? 0); if (Number.isFinite(n)) return n; }
    throw new Error("operand");
  };
  const multiplicative = (): number => {
    let n = primary();
    while (tokens[pos] === "*" || tokens[pos] === "/") { const op = tokens[pos++]; const right = primary(); n = op === "*" ? n * right : n / right; }
    return n;
  };
  const additive = (): number => {
    let n = multiplicative();
    while (tokens[pos] === "+" || tokens[pos] === "-") { const op = tokens[pos++]; const right = multiplicative(); n = op === "+" ? n + right : n - right; }
    return n;
  };
  try { const result = additive(); return pos === tokens.length && Number.isFinite(result) ? result : null; } catch { return null; }
}

function inputValue(values: CustomFieldValues, d: FieldDef): CustomFieldValue {
  return values[d.name] !== undefined ? values[d.name] : d.default_value;
}
function validationHint(d: FieldDef): string {
  const rules = d.validation_rules ?? {}; const hints: string[] = [];
  if (rules.min !== undefined || rules.max !== undefined) hints.push(`Range: ${rules.min ?? "any"} to ${rules.max ?? "any"}`);
  if (rules.min_length !== undefined || rules.max_length !== undefined) hints.push(`Length: ${rules.min_length ?? 0}–${rules.max_length ?? "any"} characters`);
  if (rules.regex) hints.push(`Required format: ${rules.regex}`);
  if (d.field_type === "file") hints.push("Use an HTTPS, S3 or /api/ file reference; file content is not stored in JSON.");
  if (d.field_type === "formula") hints.push(`Calculated read-only: ${d.formula}`);
  return hints.join(" · ");
}

export function CustomFieldsInput({ entity, value, onChange }: {
  entity: string; value: CustomFieldValues; onChange: (v: CustomFieldValues) => void;
}) {
  const defs = useFieldDefs(entity);
  const lookups = useLookupOptions(defs);
  const effective = useMemo(() => {
    const next = { ...value };
    for (const d of defs) if (next[d.name] === undefined && d.default_value !== undefined) next[d.name] = d.default_value;
    return next;
  }, [defs, value]);
  if (defs.length === 0) return null;
  const set = (name: string, v: CustomFieldValue) => onChange({ ...effective, [name]: v });
  const sections = [...new Set(defs.map((d) => d.section || "Additional fields"))];
  const optionsFor = (d: FieldDef) => d.field_type === "user" || d.lookup_entity === "user" ? lookups.users : d.lookup_entity === "customer" ? lookups.customers : lookups.products;
  const renderField = (d: FieldDef): ReactNode => {
    const v = inputValue(effective, d);
    const required = d.required;
    const label = <label>{d.label}{required && " *"}</label>;
    const help = validationHint(d);
    if (d.field_type === "formula") return <div className="field" key={d.id}>{label}<input readOnly aria-readonly="true" value={evaluateFormula(d.formula ?? "", effective, defs)?.toString() ?? "—"} /><small className="muted">{help}</small></div>;
    if (d.field_type === "boolean") return <div className="field" key={d.id}><label style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 44 }}><input type="checkbox" checked={Boolean(v)} onChange={(e) => set(d.name, e.target.checked)} />{d.label}{required && " *"}</label>{help && <small className="muted">{help}</small>}</div>;
    if (d.field_type === "select" || d.field_type === "user" || d.field_type === "lookup") return <div className="field" key={d.id}>{label}<select required={required} value={String(v ?? "")} onChange={(e) => set(d.name, e.target.value)}>
      <option value="">Select {d.field_type === "select" ? "an option" : `a ${d.field_type === "user" ? "user" : d.lookup_entity}`}</option>
      {(d.field_type === "select" ? (d.options ?? []).map((o) => ({ id: o, label: o })) : optionsFor(d)).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
    </select>{help && <small className="muted">{help}</small>}</div>;
    if (d.field_type === "multiselect") {
      const selected = Array.isArray(v) ? v : [];
      return <div className="field" key={d.id}>{label}<select multiple required={required} value={selected} onChange={(e) => set(d.name, Array.from(e.target.selectedOptions).map((o) => o.value))} style={{ minHeight: 96 }}>
        {(d.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
      </select><small className="muted">Hold Ctrl/Cmd to select multiple options.{help ? ` ${help}` : ""}</small></div>;
    }
    if (d.field_type === "textarea") return <div className="field" key={d.id} style={{ gridColumn: "1 / -1" }}>{label}<textarea rows={3} required={required} value={String(v ?? "")} placeholder={d.label} minLength={d.validation_rules?.min_length} maxLength={d.validation_rules?.max_length} onChange={(e) => set(d.name, e.target.value)} />{help && <small className="muted">{help}</small>}</div>;
    const numeric = d.field_type === "number" || d.field_type === "currency";
    const inputType = d.field_type === "datetime" ? "datetime-local" : numeric ? "number" : d.field_type === "date" ? "date" : d.field_type === "time" ? "time" : d.field_type === "url" ? "url" : "text";
    return <div className="field" key={d.id}>{label}<input
      type={inputType} step={numeric ? "any" : undefined} min={d.validation_rules?.min} max={d.validation_rules?.max}
      minLength={d.validation_rules?.min_length} maxLength={d.validation_rules?.max_length}
      value={v === undefined || v === null ? "" : String(v)} required={required} placeholder={d.field_type === "file" ? "https://…, s3://… or /api/…" : d.label}
      onChange={(e) => set(d.name, numeric && e.target.value !== "" ? Number(e.target.value) : e.target.value)}
    />{help && <small className="muted">{help}</small>}</div>;
  };
  return <>{sections.map((section) => {
    const visible = defs.filter((d) => (d.section || "Additional fields") === section && conditionMatches(d.conditional_visibility, effective));
    if (!visible.length) return null;
    return <section key={section} style={{ gridColumn: "1 / -1" }}>
      <div className="muted" style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", margin: "10px 0" }}>{section}</div>
      <div className="field-row" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12 }}>{visible.map(renderField)}</div>
    </section>;
  })}</>;
}

export function CustomFieldsView({ entity, values }: { entity: string; values?: CustomFieldValues | null }) {
  const defs = useFieldDefs(entity);
  const lookups = useLookupOptions(defs);
  if (!defs.length || !values) return null;
  const rows = defs.filter((d) => (!isEmpty(values[d.name]) || d.field_type === "formula") && conditionMatches(d.conditional_visibility, values));
  if (!rows.length) return null;
  const display = (d: FieldDef) => {
    const raw = values[d.name];
    if (d.field_type === "formula") return evaluateFormula(d.formula ?? "", values, defs)?.toLocaleString("en-IN", { maximumFractionDigits: 4 }) ?? "—";
    if (d.field_type === "user" || d.field_type === "lookup") {
      const options = d.field_type === "user" || d.lookup_entity === "user" ? lookups.users : d.lookup_entity === "customer" ? lookups.customers : lookups.products;
      return options.find((o) => o.id === raw)?.label ?? String(raw);
    }
    if (d.field_type === "boolean") return raw ? "Yes" : "No";
    if (d.field_type === "currency") return `₹${Number(raw).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
    if (d.field_type === "datetime") return String(raw).replace("T", " ");
    if (Array.isArray(raw)) return raw.join(", ");
    if ((d.field_type === "url" || d.field_type === "file") && typeof raw === "string") return <a href={raw} target="_blank" rel="noreferrer">{d.field_type === "file" ? "Open file" : raw}</a>;
    return String(raw);
  };
  return <>{rows.map((d) => <span key={d.id} className="badge gray" style={{ marginRight: 6, marginBottom: 4, display: "inline-block" }}>{d.label}: <b>{display(d)}</b></span>)}</>;
}
