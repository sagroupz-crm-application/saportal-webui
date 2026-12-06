"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { toast } from "@/lib/toast";
import { confirmDialog } from "@/components/Confirm";
import Drawer from "@/components/Drawer";
import AdminTable from "@/components/admin/AdminTable";
import DrawerFooter from "@/components/admin/DrawerFooter";
import FieldHelp from "@/components/admin/FieldHelp";
import { useUnsavedChanges } from "@/components/admin/useUnsavedChanges";

type DocumentType = "opportunity" | "quotation" | "order" | "claim" | "payslip" | "employee_code";
type Series = {
  id: string; document_type: DocumentType; prefix: string; company_code: string;
  padding: number; next_value: number; reset_policy: string; format_template: string;
  period_key: string; is_active: boolean; preview: string;
};
type SeriesForm = Omit<Series, "id" | "document_type" | "period_key" | "preview">;

const DOCUMENTS: { type: DocumentType; label: string; description: string; prefix: string; template: string }[] = [
  { type: "opportunity", label: "Opportunity", description: "New sales opportunities", prefix: "O", template: "{prefix}-{employee_code}-{fy}-{company}-{segment}-{seq}" },
  { type: "quotation", label: "Quotation", description: "Customer quotations", prefix: "Q", template: "{prefix}-{company}-{yyyy}-{seq}" },
  { type: "order", label: "Order", description: "Sales orders", prefix: "SO", template: "{prefix}-{company}-{yyyy}-{seq}" },
  { type: "claim", label: "Expense claim", description: "Employee reimbursement claims", prefix: "CLM", template: "{prefix}-{company}-{yyyy}-{seq}" },
  { type: "payslip", label: "Payslip", description: "Generated payroll documents", prefix: "PAY", template: "{prefix}-{company}-{yyyy}-{mm}-{seq}" },
  { type: "employee_code", label: "Employee code", description: "New users with a blank employee code", prefix: "EMP", template: "{prefix}-{company}-{seq}" },
];

function preview(form: SeriesForm) {
  const now = new Date();
  const fyStart = now.getMonth() < 3 ? now.getFullYear() - 1 : now.getFullYear();
  const values: Record<string, string> = {
    prefix: form.prefix, company: form.company_code, yyyy: String(now.getFullYear()),
    yy: String(now.getFullYear()).slice(-2), mm: String(now.getMonth() + 1).padStart(2, "0"),
    dd: String(now.getDate()).padStart(2, "0"), fy: `${String(fyStart).slice(-2)}${String(fyStart + 1).slice(-2)}`,
    seq: String(form.next_value || 1).padStart(form.padding || 1, "0"), employee_code: "130", segment: "D",
  };
  return Object.entries(values).reduce((text, [key, value]) => text.replaceAll(`{${key}}`, value), form.format_template);
}

export default function NumberSeriesPanel() {
  const [rows, setRows] = useState<Series[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<DocumentType | null>(null);
  const [form, setForm] = useState<SeriesForm | null>(null);
  const [initial, setInitial] = useState("");
  const [busy, setBusy] = useState(false);
  const dirty = !!form && JSON.stringify(form) !== initial;
  useUnsavedChanges(dirty, "You changed a number series. Leave without saving?");

  const reload = useCallback(async () => {
    setError(null);
    try {
      const response = await api<{ data: Series[] }>("/api/v1/number-series");
      setRows(response.data); setLoaded(true);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to load number series"); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  function open(type: DocumentType) {
    const metadata = DOCUMENTS.find((item) => item.type === type)!;
    const existing = rows.find((item) => item.document_type === type);
    const next: SeriesForm = existing ? {
      prefix: existing.prefix, company_code: existing.company_code, padding: existing.padding,
      next_value: existing.next_value, reset_policy: existing.reset_policy,
      format_template: existing.format_template, is_active: existing.is_active,
    } : { prefix: metadata.prefix, company_code: "", padding: 6, next_value: 1, reset_policy: "never", format_template: metadata.template, is_active: true };
    setEditing(type); setForm(next); setInitial(JSON.stringify(next)); setError(null);
  }

  async function close() {
    if (dirty && !await confirmDialog({ title: "Discard number-series changes?", message: "Your edits have not been saved.", confirmLabel: "Discard changes", danger: true })) return;
    setEditing(null); setForm(null);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!form || !editing) return;
    if ((form.format_template.match(/\{seq\}/g) ?? []).length !== 1) { setError("The format must contain exactly one {seq} token."); return; }
    if (form.padding < 1 || form.padding > 12 || form.next_value < 1) { setError("Padding must be 1–12 and next value must be positive."); return; }
    if (!await confirmDialog({ title: "Save number series?", message: `New ${DOCUMENTS.find((item) => item.type === editing)?.label.toLowerCase()} records will use this rule.`, impact: "Existing document numbers are never rewritten. Resetting or moving the next value backward can conflict with existing records; use a new prefix when restarting a sequence.", confirmLabel: "Save number series" })) return;
    setBusy(true); setError(null);
    try {
      await api(`/api/v1/number-series/${editing}`, { method: "PUT", body: JSON.stringify(form) });
      toast.success("Number series saved. Existing numbers were not changed.");
      setEditing(null); setForm(null); await reload();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to save number series"); }
    finally { setBusy(false); }
  }

  const livePreview = useMemo(() => form ? preview(form) : "", [form]);
  return <section className="card">
    <div className="section-head"><div><h2>Number series</h2><p>Workspace-specific, atomic numbering for documents and employee codes. Unconfigured types keep their legacy generator.</p></div></div>
    {error && !editing && <div className="error-banner" role="alert">{error}<button className="link-button" onClick={() => setError(null)}>Dismiss</button></div>}
    <AdminTable label="Document number series" loading={!loaded} rows={DOCUMENTS} rowKey={(item) => item.type} empty={<div />} columns={[
      { key: "document", header: "Document", render: (item) => <><strong>{item.label}</strong><div className="muted">{item.description}</div></> },
      { key: "format", header: "Current rule", render: (item) => { const series = rows.find((row) => row.document_type === item.type); return series ? <code>{series.format_template}</code> : <span className="muted">Legacy fallback</span>; } },
      { key: "next", header: "Live preview", render: (item) => { const series = rows.find((row) => row.document_type === item.type); return series ? <><code>{series.preview}</code><div className="muted">Next value: {series.next_value}</div></> : <span className="muted">Not configured</span>; } },
      { key: "status", header: "Status", render: (item) => { const series = rows.find((row) => row.document_type === item.type); return <span className={`badge ${series?.is_active ? "green" : "gray"}`}>{series ? series.is_active ? "Active" : "Inactive" : "Fallback"}</span>; } },
      { key: "action", header: "", render: (item) => <button type="button" className="small ghost" onClick={() => open(item.type)}>{rows.some((row) => row.document_type === item.type) ? "Configure" : "Set up"}</button> },
    ]} />
    <FieldHelp>Available tokens: {"{prefix}, {company}, {yyyy}, {yy}, {mm}, {dd}, {fy}, {seq}"}. Opportunity templates also support {"{employee_code}"} and {"{segment}"}. Yearly, monthly and financial-year resets start at 1 in the next period.</FieldHelp>
    <Drawer open={!!editing} title={`${rows.some((row) => row.document_type === editing) ? "Edit" : "Set up"} ${DOCUMENTS.find((item) => item.type === editing)?.label ?? "document"} number series`} dirty={dirty} onClose={() => void close()}>
      {form && <form onSubmit={save}>
        {error && <div className="error-banner" role="alert">{error}</div>}
        <div className="form-grid">
          <div className="field"><label htmlFor="series-prefix">Prefix</label><input id="series-prefix" maxLength={24} value={form.prefix} onChange={(event) => setForm({ ...form, prefix: event.target.value })} /></div>
          <div className="field"><label htmlFor="series-company">Company code</label><input id="series-company" maxLength={24} value={form.company_code} onChange={(event) => setForm({ ...form, company_code: event.target.value })} /></div>
          <div className="field"><label htmlFor="series-padding">Sequence padding</label><input id="series-padding" type="number" min={1} max={12} required value={form.padding} onChange={(event) => setForm({ ...form, padding: Number(event.target.value) })} /></div>
          <div className="field"><label htmlFor="series-next">Next value</label><input id="series-next" type="number" min={1} required value={form.next_value} onChange={(event) => setForm({ ...form, next_value: Number(event.target.value) })} /></div>
        </div>
        <div className="field"><label htmlFor="series-reset">Reset policy</label><select id="series-reset" value={form.reset_policy} onChange={(event) => setForm({ ...form, reset_policy: event.target.value })}><option value="never">Never</option><option value="yearly">Every calendar year</option><option value="monthly">Every month</option><option value="financial_year">Every financial year (April–March)</option></select></div>
        <div className="field"><label htmlFor="series-template">Format template</label><input id="series-template" required maxLength={200} value={form.format_template} onChange={(event) => setForm({ ...form, format_template: event.target.value })} /><small>Use exactly one {"{seq}"}; unknown tokens are rejected by the server.</small></div>
        <div className="rule-preview"><strong>Live preview</strong><code>{livePreview}</code><span className="muted">Sample employee 130 and segment D. Saving does not allocate this number.</span></div>
        <label className="dynamic-check"><input type="checkbox" checked={form.is_active} onChange={(event) => setForm({ ...form, is_active: event.target.checked })} />Use this series for new records</label>
        <DrawerFooter onCancel={() => void close()} submitLabel="Save number series" busy={busy} disabled={!dirty} />
      </form>}
    </Drawer>
  </section>;
}
