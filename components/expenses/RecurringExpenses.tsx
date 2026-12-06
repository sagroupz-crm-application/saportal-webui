"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { emptyExpenseDraft, expensePayload, localExpenseDate, validateExpenseDraft, type ExpenseClient, type ExpenseDraft } from "@/lib/expenses";
import Drawer from "@/components/Drawer";
import DataGrid from "@/components/grid/DataGrid";

export type RecurringExpense = {
  id: string;
  name: string;
  frequency: "daily" | "weekly" | "monthly" | "yearly";
  interval_count: number;
  start_date: string;
  next_run_on: string;
  end_date?: string | null;
  is_active: boolean;
  last_generated_on?: string | null;
  template: Record<string, unknown>;
};

type RecurringForm = {
  name: string;
  frequency: RecurringExpense["frequency"];
  interval_count: number;
  start_date: string;
  end_date: string;
  draft: ExpenseDraft;
};

const today = () => localExpenseDate();
const blank = (): RecurringForm => ({ name: "", frequency: "monthly", interval_count: 1, start_date: today(), end_date: "", draft: emptyExpenseDraft("other") });

export default function RecurringExpenses({ clients, onChanged }: { clients: ExpenseClient[]; onChanged: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<RecurringExpense[]>([]);
  const [form, setForm] = useState<RecurringForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await api<{ data: RecurringExpense[]; generation: { created: number } }>(`/api/v1/expenses/recurring?as_of=${today()}`);
      setRows(result.data); setError(null);
      if (result.generation.created) {
        setNotice(`${result.generation.created} due expense draft${result.generation.created === 1 ? "" : "s"} generated. Review and claim them normally.`);
        await onChanged();
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load recurring expenses"); }
  }, [onChanged]);

  useEffect(() => { if (open) void load(); }, [open, load]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!form) return;
    const invalid = validateExpenseDraft(form.draft);
    if (!form.name.trim() || invalid) { setError(!form.name.trim() ? "Give this schedule a recognizable name." : invalid); return; }
    setBusy(true); setError(null);
    try {
      const result = await api<{ generation: { created: number } }>("/api/v1/expenses/recurring", { method: "POST", body: JSON.stringify({
        name: form.name.trim(), frequency: form.frequency, interval_count: form.interval_count,
        start_date: form.start_date, end_date: form.end_date || null, as_of: today(), template: expensePayload({ ...form.draft, spent_on: form.start_date }),
      }) });
      setForm(null); setNotice(`Schedule saved. ${result.generation.created} due draft${result.generation.created === 1 ? "" : "s"} generated.`);
      await load(); await onChanged();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save schedule"); }
    finally { setBusy(false); }
  }

  async function change(row: RecurringExpense, action: "pause" | "resume" | "delete") {
    if (action === "delete" && !window.confirm(`Delete “${row.name}”? Existing expense drafts and claims are retained.`)) return;
    setBusy(true); setError(null);
    try {
      await api(`/api/v1/expenses/recurring/${row.id}/state`, { method: "POST", body: JSON.stringify({ action }) });
      setNotice(action === "delete" ? "Schedule deleted; existing expenses were retained." : `Schedule ${action}d.`); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update schedule"); }
    finally { setBusy(false); }
  }

  return <>
    <button type="button" className="ghost" onClick={() => { setOpen(true); setNotice(null); }}>Recurring</button>
    <Drawer open={open} title="Recurring expenses" onClose={() => { if (!busy) { setOpen(false); setForm(null); } }}>
      <div className="toolbar" style={{ marginBottom: 12 }}><p className="muted" style={{ margin: 0 }}>Due schedules create ordinary drafts when this workspace is opened. Nothing is submitted automatically.</p><button type="button" onClick={() => { setForm(blank()); setError(null); }}>+ New schedule</button></div>
      {error && !form ? <p className="error">{error}</p> : null}
      {notice ? <p className="badge green" style={{ display: "block", padding: 10 }}>{notice}</p> : null}
      <DataGrid label="Recurring expense schedules" rows={rows} rowKey={(row) => row.id} pagination={false} empty="No recurring schedules yet." columns={[
        { key: "name", header: "Schedule", minWidth: 180, render: (row) => <><div>{row.name}</div><small className="muted">{String(row.template.type || "expense")} · {String(row.template.purpose || "")}</small></> },
        { key: "frequency", header: "Repeats", minWidth: 130, render: (row) => `Every ${row.interval_count > 1 ? `${row.interval_count} ` : ""}${row.frequency === "daily" ? "day" : row.frequency === "weekly" ? "week" : row.frequency === "monthly" ? "month" : "year"}${row.interval_count > 1 ? "s" : ""}` },
        { key: "next_run_on", header: "Next occurrence", value: (row) => row.next_run_on, render: (row) => row.next_run_on.slice(0, 10), minWidth: 130 },
        { key: "is_active", header: "Status", value: (row) => row.is_active ? "Active" : "Paused", render: (row) => <span className={`badge ${row.is_active ? "green" : "gray"}`}>{row.is_active ? "Active" : "Paused"}</span> },
        { key: "actions", header: "Actions", sortable: false, filter: false, minWidth: 180, render: (row) => <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}><button className="small ghost" disabled={busy} onClick={() => change(row, row.is_active ? "pause" : "resume")}>{row.is_active ? "Pause" : "Resume"}</button><button className="small danger" disabled={busy} onClick={() => change(row, "delete")}>Delete</button></div> },
      ]} />
      <Drawer open={Boolean(form)} title="New recurring expense" onClose={() => { if (!busy) setForm(null); }}>
        {form ? <form onSubmit={save}>
          {error ? <p className="error">{error}</p> : null}
          <div className="field"><label>Schedule name</label><input required maxLength={200} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g. Monthly client parking" /></div>
          <div className="field-row"><div className="field"><label>Frequency</label><select value={form.frequency} onChange={(event) => setForm({ ...form, frequency: event.target.value as RecurringExpense["frequency"] })}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></div><div className="field"><label>Every</label><input type="number" min={1} max={52} value={form.interval_count} onChange={(event) => setForm({ ...form, interval_count: Number(event.target.value) })} /></div></div>
          <div className="field-row"><div className="field"><label>Starts</label><input type="date" required value={form.start_date} onChange={(event) => setForm({ ...form, start_date: event.target.value, draft: { ...form.draft, spent_on: event.target.value } })} /></div><div className="field"><label>Ends (optional)</label><input type="date" min={form.start_date} value={form.end_date} onChange={(event) => setForm({ ...form, end_date: event.target.value })} /></div></div>
          <hr style={{ border: 0, borderTop: "1px solid var(--border)", margin: "18px 0" }} />
          <div className="field-row"><div className="field"><label>Expense type</label><select value={form.draft.type} onChange={(event) => { const type = event.target.value; setForm({ ...form, draft: { ...form.draft, type } }); }}>{["other", "meal", "food", "parking", "toll", "bus", "train", "hotel", "flight", "travel"].map((type) => <option key={type} value={type}>{type === "travel" ? "Mileage" : type}</option>)}</select></div><div className="field"><label>Client (optional)</label><select value={form.draft.client_id} onChange={(event) => { const client = clients.find((item) => item.id === event.target.value); setForm({ ...form, draft: { ...form.draft, client_id: event.target.value, end_location: client?.address || form.draft.end_location } }); }}><option value="">No client</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}</select></div></div>
          <div className="field"><label>Purpose</label><input required maxLength={500} value={form.draft.purpose} onChange={(event) => setForm({ ...form, draft: { ...form.draft, purpose: event.target.value } })} /></div>
          {form.draft.type === "travel" ? <><div className="field-row"><div className="field"><label>Vehicle</label><select value={form.draft.vehicle} onChange={(event) => setForm({ ...form, draft: { ...form.draft, vehicle: event.target.value } })}><option value="car">Car</option><option value="two_wheeler">Two wheeler</option></select></div><div className="field"><label>One-way km</label><input type="number" required min="0.01" max="2000" step="0.01" value={form.draft.km} onChange={(event) => setForm({ ...form, draft: { ...form.draft, km: event.target.value } })} /></div></div><div className="field"><label>Destination</label><input value={form.draft.end_location} onChange={(event) => setForm({ ...form, draft: { ...form.draft, end_location: event.target.value } })} /></div><label style={{ display: "flex", gap: 8, marginBottom: 14 }}><input type="checkbox" checked={form.draft.round_trip} onChange={(event) => setForm({ ...form, draft: { ...form.draft, round_trip: event.target.checked } })} /> Round trip</label></> : <div className="field-row"><div className="field"><label>Amount</label><input type="number" required min="0.01" step="0.01" value={form.draft.amount} onChange={(event) => setForm({ ...form, draft: { ...form.draft, amount: event.target.value } })} /></div><div className="field"><label>Merchant</label><input value={form.draft.merchant} onChange={(event) => setForm({ ...form, draft: { ...form.draft, merchant: event.target.value } })} /></div></div>}
          <div className="field"><label>Note</label><textarea rows={2} value={form.draft.note} onChange={(event) => setForm({ ...form, draft: { ...form.draft, note: event.target.value } })} /></div>
          <p className="muted">Each occurrence is an independent draft. Mileage is recalculated at the effective rate on its occurrence date; receipts are not copied.</p>
          <div className="drawer-actions"><button type="button" className="ghost" onClick={() => setForm(null)}>Cancel</button><button type="submit" disabled={busy}>{busy ? "Saving…" : "Create schedule"}</button></div>
        </form> : null}
      </Drawer>
    </Drawer>
  </>;
}
