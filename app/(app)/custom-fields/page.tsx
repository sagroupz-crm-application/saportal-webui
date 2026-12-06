"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { confirmDialog } from "@/components/Confirm";
import { type CustomFieldValue, type FieldDef } from "@/components/CustomFields";
import Drawer from "@/components/Drawer";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminTable from "@/components/admin/AdminTable";
import EmptyState from "@/components/admin/EmptyState";
import RowActions from "@/components/admin/RowActions";
import StatusBadge from "@/components/admin/StatusBadge";
import DrawerFooter from "@/components/admin/DrawerFooter";
import FieldHelp from "@/components/admin/FieldHelp";
import { useUnsavedChanges } from "@/components/admin/useUnsavedChanges";

const ENTITIES = [
  { key: "opportunity", label: "Opportunity" }, { key: "user", label: "User" },
  { key: "expense_claim", label: "Expense claim" }, { key: "visit", label: "Visit" },
  { key: "customer", label: "Customer" }, { key: "product", label: "Product" },
  { key: "quotation", label: "Quotation" }, { key: "order", label: "Order" },
  { key: "leave_request", label: "Leave request" },
];
const TYPES = ["text", "textarea", "number", "currency", "date", "time", "datetime", "select", "multiselect", "boolean", "url", "file", "lookup", "user", "formula"];
const OPERATORS = ["equals", "not_equals", "in", "not_in", "contains", "empty", "not_empty", "gt", "gte", "lt", "lte"];
type FieldForm = {
  name: string; label: string; field_type: string; options: string; required: boolean; section: string; sort_order: string;
  default_value: string; lookup_entity: string; formula: string; condition_field: string; condition_operator: string; condition_value: string;
  min: string; max: string; min_length: string; max_length: string; regex: string;
};
const EMPTY: FieldForm = { name: "", label: "", field_type: "text", options: "", required: false, section: "Additional fields", sort_order: "0", default_value: "", lookup_entity: "user", formula: "", condition_field: "", condition_operator: "equals", condition_value: "", min: "", max: "", min_length: "", max_length: "", regex: "" };
function defaultText(value: CustomFieldValue): string {
  if (value === undefined || value === null) return "";
  return Array.isArray(value) ? value.join(", ") : String(value);
}
function numberOrUndefined(value: string): number | undefined { return value.trim() === "" ? undefined : Number(value); }

export default function CustomFieldsPage() {
  const [entity, setEntity] = useState("opportunity"); const [all, setAll] = useState<FieldDef[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null); const [notice, setNotice] = useState<string | null>(null);
  const [show, setShow] = useState(false); const [editing, setEditing] = useState<FieldDef | null>(null); const [form, setForm] = useState<FieldForm>(EMPTY); const [initial, setInitial] = useState<FieldForm>(EMPTY); const [busy, setBusy] = useState(false);
  const dirty = show && JSON.stringify(form) !== JSON.stringify(initial); const guard = useUnsavedChanges(dirty);
  const reload = useCallback(async () => { setLoading(true); try { const r = await api<{ data: FieldDef[] }>(`/api/v1/custom-fields?entity=${entity}`); setAll(r.data); setError(null); } catch (e) { setError(e instanceof Error ? e.message : "Failed to load field definitions"); } finally { setLoading(false); } }, [entity]);
  useEffect(() => { void reload(); }, [reload]);
  function open(field?: FieldDef) {
    const next = field ? {
      name: field.name, label: field.label, field_type: field.field_type, options: (field.options ?? []).join(", "), required: field.required,
      section: field.section || "Additional fields", sort_order: String(field.sort_order), default_value: defaultText(field.default_value),
      lookup_entity: field.lookup_entity || "user", formula: field.formula || "", condition_field: field.conditional_visibility?.field || "",
      condition_operator: field.conditional_visibility?.operator || "equals", condition_value: defaultText(field.conditional_visibility?.value),
      min: String(field.validation_rules?.min ?? ""), max: String(field.validation_rules?.max ?? ""),
      min_length: String(field.validation_rules?.min_length ?? ""), max_length: String(field.validation_rules?.max_length ?? ""), regex: field.validation_rules?.regex ?? "",
    } : { ...EMPTY, sort_order: String(all.length + 1) };
    setEditing(field ?? null); setForm(next); setInitial(next); setShow(true); setError(null);
  }
  async function close() { if (await guard()) setShow(false); }
  function parsedDefault(): CustomFieldValue {
    const raw = form.default_value.trim(); if (!raw) return null;
    if (form.field_type === "number" || form.field_type === "currency") return Number(raw);
    if (form.field_type === "boolean") return raw === "true";
    if (form.field_type === "multiselect") return form.default_value.split(",").map((s) => s.trim()).filter(Boolean);
    return form.default_value;
  }
  function conditionValue(): CustomFieldValue {
    const raw = form.condition_value.trim(); if (["empty", "not_empty"].includes(form.condition_operator)) return null;
    if (["in", "not_in"].includes(form.condition_operator)) return form.condition_value.split(",").map((s) => s.trim()).filter(Boolean);
    const source = all.find((d) => d.name === form.condition_field);
    if (source && ["number", "currency"].includes(source.field_type)) return Number(raw);
    if (source?.field_type === "boolean") return raw === "true";
    return form.condition_value;
  }
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    const validationRules = { min: numberOrUndefined(form.min), max: numberOrUndefined(form.max), min_length: numberOrUndefined(form.min_length), max_length: numberOrUndefined(form.max_length), regex: form.regex.trim() || undefined };
    const body = {
      ...(editing ? {} : { entity, name: form.name, field_type: form.field_type }), label: form.label,
      options: ["select", "multiselect"].includes(form.field_type) ? form.options.split(",").map((s) => s.trim()).filter(Boolean) : [],
      required: form.required, section: form.section, sort_order: Number(form.sort_order) || 0, default_value: parsedDefault(),
      validation_rules: validationRules, conditional_visibility: form.condition_field ? { field: form.condition_field, operator: form.condition_operator, value: conditionValue() } : {},
      lookup_entity: form.field_type === "lookup" ? form.lookup_entity : "", formula: form.field_type === "formula" ? form.formula : "",
    };
    try { await api(editing ? `/api/v1/custom-fields/${editing.id}` : "/api/v1/custom-fields", { method: editing ? "PATCH" : "POST", body: JSON.stringify(body) }); setNotice(editing ? "Field definition updated. New validation applies when values are saved." : "Field created and available in dynamic forms."); setShow(false); await reload(); }
    catch (err) { setError(err instanceof Error ? err.message : "Field save failed"); } finally { setBusy(false); }
  }
  async function remove(field: FieldDef) { if (!await confirmDialog({ title: `Delete field “${field.label}”?`, message: "The field disappears from dynamic forms and detail views.", impact: "Existing JSON values are preserved but become inaccessible through this definition. Export any required values before deleting.", typedConfirmation: "DELETE", confirmLabel: "Delete field", danger: true })) return; try { await api(`/api/v1/custom-fields/${field.id}`, { method: "DELETE" }); setNotice("Field deleted. Existing stored values were not erased."); await reload(); } catch (err) { setError(err instanceof Error ? err.message : "Delete failed"); } }
  async function toggle(field: FieldDef) { try { await api(`/api/v1/custom-fields/${field.id}`, { method: "PATCH", body: JSON.stringify({ is_active: !field.is_active }) }); await reload(); } catch (err) { setError(err instanceof Error ? err.message : "Status update failed"); } }
  const set = <K extends keyof FieldForm>(key: K, value: FieldForm[K]) => setForm((current) => ({ ...current, [key]: value }));
  return <>
    <AdminPageHeader group="Automation & customization" title="Custom Fields" subtitle="Extend business records with workspace-specific fields stored in JSONB, without source-code changes or per-field migrations." action={<button onClick={() => open()}>+ New field</button>} />
    {error && <div className="error-banner" role="alert">{error}<button className="link-button" onClick={() => setError(null)}>Dismiss</button></div>}{notice && <div className="success-banner" role="status">{notice}<button className="link-button" onClick={() => setNotice(null)}>Dismiss</button></div>}
    <div className="toolbar"><select aria-label="Custom field entity" value={entity} onChange={(e) => setEntity(e.target.value)}>{ENTITIES.map((en) => <option key={en.key} value={en.key}>{en.label}</option>)}</select><span className="muted">{all.length} definitions · values are validated by the backend for this workspace.</span></div>
    <AdminTable label={`${entity} custom fields`} rows={all} rowKey={(d) => d.id} loading={loading} empty={<EmptyState icon="fields" title={`No fields for ${ENTITIES.find((e) => e.key === entity)?.label}`} message="Create a field to capture client-specific information on this record." action={<button onClick={() => open()}>+ New field</button>} />} columns={[
      { key: "label", header: "Field", render: (d: FieldDef) => <><b>{d.label}</b><div className="muted"><code>{d.name}</code></div></> },
      { key: "section", header: "Section", render: (d: FieldDef) => d.section || "Additional fields" },
      { key: "type", header: "Type", render: (d: FieldDef) => <span className="badge gray">{d.field_type}{d.lookup_entity ? ` → ${d.lookup_entity}` : ""}</span> },
      { key: "configuration", header: "Configuration", render: (d: FieldDef) => <span className="muted">{d.field_type === "formula" ? d.formula : (d.options ?? []).join(", ") || (d.default_value !== undefined && d.default_value !== null ? `Default: ${defaultText(d.default_value)}` : "—")}</span> },
      { key: "required", header: "Mandatory", render: (d: FieldDef) => d.required ? "Yes" : "No" },
      { key: "order", header: "Order", render: (d: FieldDef) => d.sort_order },
      { key: "status", header: "Status", render: (d: FieldDef) => <StatusBadge active={d.is_active} /> },
      { key: "actions", header: "", render: (d: FieldDef) => <RowActions label={d.label} actions={[{ key: "edit", label: "Edit", onClick: () => open(d) }, { key: "active", label: d.is_active ? "Deactivate" : "Activate", onClick: () => void toggle(d) }]} menuActions={[{ key: "delete", label: "Delete", danger: true, onClick: () => void remove(d) }]} /> },
    ]} />
    <Drawer open={show} title={editing ? `Edit field — ${editing.label}` : "New custom field"} dirty={dirty} onClose={() => void close()}><form onSubmit={save}>
      <div className="field"><label>Label<span className="required-mark">*</span></label><input required maxLength={150} placeholder="e.g. Tender Reference" value={form.label} onChange={(e) => set("label", e.target.value)} /></div>
      <div className="field"><label>Field name (snake_case)<span className="required-mark">*</span></label><input required disabled={!!editing} pattern="[a-z][a-z0-9_]*" maxLength={41} placeholder="tender_reference" value={form.name} onChange={(e) => set("name", e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"))} /><FieldHelp>The API key is stable after creation so existing JSON values remain connected.</FieldHelp></div>
      <div className="field"><label>Type</label><select disabled={!!editing} value={form.field_type} onChange={(e) => set("field_type", e.target.value)}>{TYPES.map((type) => <option key={type} value={type}>{type}</option>)}</select><FieldHelp>Field type cannot change after creation; this prevents invalid historical values.</FieldHelp></div>
      <div className="field"><label>Section / group</label><input required maxLength={100} value={form.section} onChange={(e) => set("section", e.target.value)} /><FieldHelp>Fields with the same section are grouped together in record forms.</FieldHelp></div>
      {["select", "multiselect"].includes(form.field_type) && <div className="field"><label>Options (comma separated)<span className="required-mark">*</span></label><input required placeholder="Tender, Repeat order, Reference" value={form.options} onChange={(e) => set("options", e.target.value)} /></div>}
      {form.field_type === "lookup" && <div className="field"><label>Lookup record type</label><select value={form.lookup_entity} onChange={(e) => set("lookup_entity", e.target.value)}><option value="user">User</option><option value="customer">Customer</option><option value="product">Product</option></select><FieldHelp>Only records from the current workspace can be selected.</FieldHelp></div>}
      {form.field_type === "formula" && <div className="field"><label>Arithmetic formula<span className="required-mark">*</span></label><input required placeholder="quantity * unit_price" value={form.formula} onChange={(e) => set("formula", e.target.value)} /><FieldHelp>Use existing number/currency field names, numbers, parentheses and + − * / only. Formula fields are read-only.</FieldHelp></div>}
      {form.field_type !== "formula" && <div className="field"><label>Default value</label>{form.field_type === "boolean" ? <select value={form.default_value} onChange={(e) => set("default_value", e.target.value)}><option value="">No default</option><option value="true">Yes</option><option value="false">No</option></select> : <input type={["number", "currency"].includes(form.field_type) ? "number" : "text"} step="any" placeholder={form.field_type === "multiselect" ? "Comma-separated options" : "Optional default"} value={form.default_value} onChange={(e) => set("default_value", e.target.value)} />}</div>}
      <div className="field"><label>Display order</label><input type="number" min={0} max={100000} value={form.sort_order} onChange={(e) => set("sort_order", e.target.value)} /></div>
      <label className="dynamic-check"><input type="checkbox" checked={form.required} disabled={form.field_type === "formula"} onChange={(e) => set("required", e.target.checked)} />Mandatory when visible</label>
      <h3>Validation rules</h3>
      <div className="field-row"><div className="field"><label>Minimum</label><input type="number" step="any" value={form.min} onChange={(e) => set("min", e.target.value)} /></div><div className="field"><label>Maximum</label><input type="number" step="any" value={form.max} onChange={(e) => set("max", e.target.value)} /></div></div>
      <div className="field-row"><div className="field"><label>Minimum length</label><input type="number" min={0} value={form.min_length} onChange={(e) => set("min_length", e.target.value)} /></div><div className="field"><label>Maximum length</label><input type="number" min={0} value={form.max_length} onChange={(e) => set("max_length", e.target.value)} /></div></div>
      <div className="field"><label>Regular expression</label><input placeholder="^[A-Z]{3}-[0-9]+$" value={form.regex} onChange={(e) => set("regex", e.target.value)} /><FieldHelp>Optional format check, validated with a safe regular-expression engine.</FieldHelp></div>
      <h3>Conditional visibility</h3>
      <div className="field"><label>Show based on another field</label><select value={form.condition_field} onChange={(e) => set("condition_field", e.target.value)}><option value="">Always show</option>{all.filter((d) => d.name !== form.name).map((d) => <option key={d.id} value={d.name}>{d.label} ({d.name})</option>)}</select></div>
      {form.condition_field && <><div className="field"><label>Operator</label><select value={form.condition_operator} onChange={(e) => set("condition_operator", e.target.value)}>{OPERATORS.map((op) => <option key={op} value={op}>{op.replaceAll("_", " ")}</option>)}</select></div>{!["empty", "not_empty"].includes(form.condition_operator) && <div className="field"><label>Comparison value</label><input required placeholder={["in", "not_in"].includes(form.condition_operator) ? "Comma-separated values" : "Value"} value={form.condition_value} onChange={(e) => set("condition_value", e.target.value)} /></div>}</>}
      <DrawerFooter onCancel={() => void close()} submitLabel={editing ? "Save changes" : "Create field"} busy={busy} />
    </form></Drawer>
  </>;
}
