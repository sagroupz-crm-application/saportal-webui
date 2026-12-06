"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { clientLocationPatch, emptyExpenseDraft, expensePayload, localExpenseDate, mileagePreview, receiptSuggestionPatch, validateExpenseDraft, type ExpenseClient, type ExpenseDraft, type MileageRate, type ReceiptSuggestion } from "@/lib/expenses";
import Drawer from "@/components/Drawer";
import DataGrid from "@/components/grid/DataGrid";
import RecurringExpenses from "./RecurringExpenses";

type Expense = {
  id: string; user_name: string; type: string; amount: number; km?: number | null;
  rate_snapshot?: number | null; spent_on: string; merchant?: string | null; currency: string;
  payment_mode: string; purpose?: string | null; note?: string | null; start_location?: string | null;
  end_location?: string | null; route_stops?: string[]; vehicle?: string | null; round_trip: boolean;
  distance_source: string; receipt_key?: string | null; client_id?: string | null; client_name?: string | null;
  client_address?: string | null; client_lat?: number | null; client_lng?: number | null; recurrence_id?: string | null;
};
type SaveResult = { amount: number; km: number; rate_per_km?: number };
const GENERAL_TYPES = ["meal", "food", "flight", "train", "bus", "hotel", "toll", "parking", "other"];
const money = (value: number, currency = "INR") => new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(value);

export default function ExpenseWorkspace() {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [clients, setClients] = useState<ExpenseClient[]>([]);
  const [rates, setRates] = useState<MileageRate[]>([]);
  const [drafts, setDrafts] = useState<ExpenseDraft[]>([]);
  const [bulk, setBulk] = useState(false);
  const [receipt, setReceipt] = useState<File | null>(null);
  const [suggestion, setSuggestion] = useState<ReceiptSuggestion | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const result = await api<{ data: Expense[] }>("/api/v1/expenses?unclaimed=1&standalone=1&limit=200");
      setExpenses(result.data);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load expense drafts"); }
    finally { setLoading(false); }
  }, []);
  const loadRates = useCallback(async (spentOn?: string) => {
    try {
      const result = await api<{ data: MileageRate[] }>(`/api/v1/expenses/rates${spentOn ? `?spent_on=${spentOn}` : ""}`);
      setRates(result.data);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load mileage rates"); }
  }, []);
  const loadClients = useCallback(async () => {
    try { const result = await api<{ data: ExpenseClient[] }>("/api/v1/clients?limit=500"); setClients(result.data); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load clients"); }
  }, []);
  useEffect(() => { void load(); void loadRates(); void loadClients(); }, [load, loadRates, loadClients]);

  function open(type: string, isBulk = false) {
    setBulk(isBulk); setDrafts(Array.from({ length: isBulk ? 3 : 1 }, () => emptyExpenseDraft(type)));
    setReceipt(null); setSuggestion(null); setAiError(null); setError(null); setNotice(null);
    void loadRates(localExpenseDate());
  }
  function update(index: number, patch: Partial<ExpenseDraft>) {
    setDrafts((current) => current.map((draft, position) => position === index ? { ...draft, ...patch } : draft));
    if (patch.spent_on) void loadRates(patch.spent_on);
  }
  async function uploadReceipt(): Promise<string | undefined> {
    if (!receipt) return undefined;
    const sign = await api<{ upload_url: string; receipt_key: string }>("/api/v1/expenses/receipt-sign", {
      method: "POST", body: JSON.stringify({ filename: receipt.name, content_type: receipt.type || "application/octet-stream" }),
    });
    const response = await fetch(sign.upload_url, { method: "PUT", body: receipt, headers: { "Content-Type": receipt.type || "application/octet-stream" } });
    if (!response.ok) throw new Error(`Receipt upload failed (${response.status}). Check document storage and try again.`);
    return sign.receipt_key;
  }
  async function selectReceipt(file?: File) {
    setReceipt(file ?? null); setSuggestion(null); setAiError(null);
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { setAiError("The receipt must be 8 MB or smaller. You can still enter the expense manually."); return; }
    setAiBusy(true);
    try {
      const body = new FormData(); body.append("file", file);
      const result = await api<{ data: ReceiptSuggestion; saved: false }>("/api/v1/ai/expenses/receipt-extract", { method: "POST", body });
      setSuggestion(result.data);
    } catch (cause) { setAiError(cause instanceof Error ? cause.message : "AI could not read this receipt. Enter the details manually."); }
    finally { setAiBusy(false); }
  }
  function applySuggestion() {
    if (!suggestion || !drafts[0]) return;
    const current = drafts[0];
    if ((current.purpose || current.amount || current.merchant) && !window.confirm("Apply the reviewed AI suggestions to this draft? Corresponding fields you entered will be replaced. Client, route and distance are never changed.")) return;
    update(0, receiptSuggestionPatch(suggestion)); setSuggestion(null); setNotice("AI suggestions applied. Check every value before saving; no expense has been saved by AI.");
    if (suggestion.spent_on) void loadRates(suggestion.spent_on);
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    const invalid = drafts.map(validateExpenseDraft).find(Boolean);
    if (invalid) { setError(invalid); return; }
    setBusy(true); setError(null); setNotice(null);
    try {
      if (bulk) {
        const result = await api<{ count: number; total_amount: number; total_km: number }>("/api/v1/expenses/bulk", { method: "POST", body: JSON.stringify({ expenses: drafts.map(expensePayload) }) });
        setNotice(`${result.count} drafts saved. Total ${money(result.total_amount)}${result.total_km ? ` · ${result.total_km} km` : ""}.`);
      } else {
        const receiptKey = await uploadReceipt();
        const result = await api<SaveResult>("/api/v1/expenses/manual", { method: "POST", body: JSON.stringify({ ...expensePayload(drafts[0]), receipt_key: receiptKey }) });
        setNotice(`Draft saved: ${money(result.amount)}${result.km ? ` · ${result.km} km at ${money(result.rate_per_km ?? 0)}/km` : ""}. Amount calculated by the server.`);
      }
      setDrafts([]); setReceipt(null); setSuggestion(null); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save expenses"); }
    finally { setBusy(false); }
  }
  async function remove(expense: Expense) {
    if (!window.confirm(`Delete this ${expense.type} draft? Claimed expenses cannot be deleted.`)) return;
    setBusy(true); setError(null);
    try { await api(`/api/v1/expenses/${expense.id}`, { method: "DELETE" }); setNotice("Draft deleted. The audit record was retained as inactive."); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not delete draft"); }
    finally { setBusy(false); }
  }

  const total = expenses.reduce((sum, item) => sum + item.amount, 0);
  const totalKm = expenses.reduce((sum, item) => sum + (item.km ?? 0), 0);
  return <section aria-label="Expense drafts">
    <div className="toolbar" style={{ alignItems: "center" }}>
      <button onClick={() => open("meal")}>+ General expense</button><button onClick={() => open("travel")}>+ Manual mileage</button>
      <button className="ghost" onClick={() => open("meal", true)}>Bulk expenses</button><button className="ghost" onClick={() => open("travel", true)}>Bulk mileage</button>
      <RecurringExpenses clients={clients} onChanged={load} />
      <span className="muted" style={{ marginLeft: "auto", fontSize: 12 }}>{expenses.length} unclaimed · {money(total)} · {totalKm.toFixed(2)} km</span>
    </div>
    <p className="muted">Capture bills and mileage before creating a claim. Select a client to carry its saved address and coordinates into the expense; manual and live-GPS mileage retain server-calculated rates.</p>
    {error && !drafts.length ? <p className="error">{error}</p> : null}{notice ? <p className="badge green" style={{ marginBottom: 12 }}>{notice}</p> : null}
    {loading ? <p className="muted">Loading expense drafts…</p> : <DataGrid label="Unclaimed standalone expenses" rows={expenses} rowKey={(item) => item.id} showToolbar enterpriseFeatures enableCharts pagination={expenses.length > 25} empty="No draft expenses. Add a general bill or manual mileage entry." columns={[
      { key: "spent_on", header: "Date", value: (item) => item.spent_on, render: (item) => item.spent_on.slice(0, 10), minWidth: 110 },
      { key: "type", header: "Type", render: (item) => <>{item.type === "travel" ? "Mileage" : item.type.replaceAll("_", " ")}{item.recurrence_id ? <small className="badge blue" style={{ marginLeft: 6 }}>Recurring</small> : null}</>, minWidth: 140 },
      { key: "purpose", header: "Purpose / client", minWidth: 230, render: (item) => <><div>{item.purpose || "—"}</div><small className="muted">{item.client_name || item.merchant || "No client or merchant"}</small></> },
      { key: "route", header: "Route / address", sortable: false, minWidth: 240, render: (item) => item.type === "travel" ? <><div>{item.start_location || "Start not specified"} → {item.end_location || "End not specified"}</div>{item.route_stops?.length ? <small className="muted">via {item.route_stops.join(", ")}</small> : null}</> : item.client_address || "—" },
      { key: "distance_source", header: "Distance", minWidth: 160, render: (item) => item.km ? <><div>{item.km} km {item.round_trip ? "(round trip)" : ""}</div><small><span className={`badge ${item.distance_source === "gps_live" ? "green" : "blue"}`}>{item.distance_source === "gps_live" ? "Live GPS" : "Manual"}</span> {item.vehicle?.replaceAll("_", " ")}</small></> : "—" },
      { key: "amount", header: "Amount", aggFunc: "sum", render: (item) => <><div>{money(item.amount, item.currency)}</div>{item.rate_snapshot ? <small className="muted">Rate {item.rate_snapshot}/km</small> : null}</> },
      { key: "receipt_key", header: "Receipt", value: (item) => item.receipt_key ? "Attached" : "None", render: (item) => item.receipt_key ? <span className="badge green">Attached</span> : <span className="muted">—</span> },
      { key: "actions", header: "Actions", sortable: false, filter: false, minWidth: 100, render: (item) => <button className="small danger" disabled={busy} onClick={() => remove(item)}>Delete</button> },
    ]} />}
    <Drawer open={drafts.length > 0} title={bulk ? "Bulk expense entry" : drafts[0]?.type === "travel" ? "Manual mileage" : "New general expense"} onClose={() => { if (!busy) setDrafts([]); }}>
      <form onSubmit={save}>{error ? <p className="error">{error}</p> : null}
        <p className="muted">{bulk ? "Add up to 100 rows. The complete batch is saved atomically; any invalid row prevents the import." : "Save as an unclaimed draft. You can include it when generating a claim for its expense date."}</p>
        {drafts.map((draft, index) => <ExpenseFields key={index} draft={draft} index={index} bulk={bulk} rates={rates} clients={clients} update={update} remove={bulk && drafts.length > 1 ? () => setDrafts((current) => current.filter((_, position) => position !== index)) : undefined} />)}
        {bulk ? <button type="button" className="ghost" disabled={drafts.length >= 100} onClick={() => setDrafts((current) => [...current, { ...emptyExpenseDraft(current[0]?.type), spent_on: current[0]?.spent_on ?? localExpenseDate() }])}>+ Add row ({drafts.length}/100)</button> : drafts[0]?.type !== "travel" ? <div className="field"><label>Receipt (optional)</label><input type="file" accept="image/jpeg,image/png,image/webp,.pdf" onChange={(event) => void selectReceipt(event.target.files?.[0])} /><small className="muted">JPG, PNG, WEBP or text-based PDF, up to 8 MB. AI suggests values only; you review and save.</small>
          {aiBusy ? <p className="badge blue" style={{ padding: 10 }}>Reading receipt with AI… Your draft has not changed.</p> : null}
          {aiError ? <p className="error">{aiError}</p> : null}
          {suggestion ? <div className="card" style={{ padding: 14, marginTop: 10 }}><strong>Review AI suggestions</strong><span className="badge blue" style={{ marginLeft: 8 }}>{Math.round(suggestion.confidence * 100)}% confidence</span><dl style={{ display: "grid", gridTemplateColumns: "110px 1fr", gap: 7, fontSize: 13 }}><dt className="muted">Type</dt><dd>{suggestion.type || "Needs review"}</dd><dt className="muted">Date</dt><dd>{suggestion.spent_on || "Needs review"}</dd><dt className="muted">Merchant</dt><dd>{suggestion.merchant || "Needs review"}</dd><dt className="muted">Amount</dt><dd>{suggestion.amount ? money(suggestion.amount, suggestion.currency || "INR") : "Needs review"}</dd><dt className="muted">Purpose</dt><dd>{suggestion.purpose || "Not suggested"}</dd></dl>{suggestion.warnings.map((warning, index) => <p className="muted" key={index}>⚠ {warning}</p>)}<button type="button" className="small" onClick={applySuggestion}>Apply reviewed suggestions</button><small className="muted" style={{ display: "block", marginTop: 8 }}>This does not save the expense or change its client, route or distance.</small></div> : null}
        </div> : null}
        <div className="drawer-actions"><button type="button" className="ghost" disabled={busy} onClick={() => setDrafts([])}>Cancel</button><button type="submit" disabled={busy || aiBusy}>{busy ? "Saving…" : bulk ? `Save ${drafts.length} drafts` : "Save draft"}</button></div>
      </form>
    </Drawer>
  </section>;
}

function ExpenseFields({ draft, index, bulk, rates, clients, update, remove }: { draft: ExpenseDraft; index: number; bulk: boolean; rates: MileageRate[]; clients: ExpenseClient[]; update: (index: number, patch: Partial<ExpenseDraft>) => void; remove?: () => void }) {
  const mileage = draft.type === "travel";
  const preview = mileagePreview(draft, rates);
  const client = clients.find((item) => item.id === draft.client_id);
  function chooseClient(id: string) {
    const next = clients.find((item) => item.id === id);
    const previous = clients.find((item) => item.id === draft.client_id);
    const patch = clientLocationPatch(next);
    if (draft.end_location.trim() && draft.end_location !== previous?.address) patch.end_location = draft.end_location;
    update(index, patch);
  }
  return <fieldset style={{ border: bulk ? "1px solid var(--border, #dbe3ed)" : 0, borderRadius: 10, padding: bulk ? 14 : 0, margin: "0 0 16px", minWidth: 0 }}>
    {bulk ? <legend style={{ fontWeight: 700, fontSize: 13 }}>Expense {index + 1} {remove ? <button type="button" className="small ghost" onClick={remove}>Remove</button> : null}</legend> : null}
    <div className="field"><label>Client (optional)</label><select value={draft.client_id} onChange={(event) => chooseClient(event.target.value)}><option value="">No linked client</option>{clients.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>{client ? <div className="badge blue" style={{ display: "block", padding: 10, marginTop: 8 }}><strong>{client.name}</strong><br />{client.address || "No saved address — add one in Client Management."}{client.lat != null && client.lng != null ? <><br /><a href={`https://www.google.com/maps/search/?api=1&query=${client.lat},${client.lng}`} target="_blank" rel="noreferrer">View saved location ({client.lat.toFixed(5)}, {client.lng.toFixed(5)}) ↗</a></> : <small> No saved coordinates.</small>}</div> : null}</div>
    <div className="field-row"><div className="field"><label>Date</label><input type="date" required value={draft.spent_on} onChange={(event) => update(index, { spent_on: event.target.value })} /></div>
      {!mileage ? <div className="field"><label>Expense type</label><select value={draft.type} onChange={(event) => update(index, { type: event.target.value })}>{GENERAL_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}</select></div> : <div className="field"><label>Vehicle</label><select value={draft.vehicle} onChange={(event) => update(index, { vehicle: event.target.value })}><option value="car">Car</option><option value="two_wheeler">Two wheeler</option></select></div>}</div>
    <div className="field"><label>Purpose</label><input required maxLength={500} value={draft.purpose} onChange={(event) => update(index, { purpose: event.target.value })} placeholder={mileage ? "e.g. Customer site visit" : "Business reason for this expense"} /></div>
    {mileage ? <><div className="field-row"><div className="field"><label>Start location</label><input value={draft.start_location} onChange={(event) => update(index, { start_location: event.target.value })} placeholder="Office or starting point" /></div><div className="field"><label>End location</label><input value={draft.end_location} onChange={(event) => update(index, { end_location: event.target.value })} placeholder="Customer or destination" /></div></div>
      <div className="field"><label>Stops (optional)</label><input value={draft.route_stops} onChange={(event) => update(index, { route_stops: event.target.value })} placeholder="Comma-separated stops, maximum 8" /></div>
      <div className="field-row"><div className="field"><label>One-way distance (km)</label><input type="number" min="0.01" max="2000" step="0.01" required value={draft.km} onChange={(event) => update(index, { km: event.target.value })} /></div><div className="field"><label>Trip direction</label><label style={{ display: "flex", gap: 8, alignItems: "center", minHeight: 42 }}><input type="checkbox" checked={draft.round_trip} onChange={(event) => update(index, { round_trip: event.target.checked })} /> Round trip — double distance</label></div></div>
      <div className="badge blue" style={{ display: "block", padding: 12, marginBottom: 14 }}>{preview.km || 0} km × ₹{preview.rate}/km = <strong>{money(preview.amount)}</strong><br /><small>Preview only. The server recalculates using the effective rate on the expense date.</small></div></> : <>
      <div className="field-row"><div className="field"><label>Amount</label><input type="number" min="0.01" step="0.01" required value={draft.amount} onChange={(event) => update(index, { amount: event.target.value })} /></div><div className="field"><label>Currency</label><select value={draft.currency} onChange={(event) => update(index, { currency: event.target.value })}><option>INR</option><option>USD</option><option>EUR</option><option>GBP</option><option>AED</option></select></div></div>
      <div className="field-row"><div className="field"><label>Merchant / vendor</label><input value={draft.merchant} onChange={(event) => update(index, { merchant: event.target.value })} /></div><div className="field"><label>Payment mode</label><select value={draft.payment_mode} onChange={(event) => update(index, { payment_mode: event.target.value })}><option value="personal_cash_card">Personal cash / card</option><option value="company_card">Company card</option><option value="cash">Cash</option><option value="other">Other</option></select></div></div></>}
    <div className="field"><label>Note (optional)</label><textarea rows={bulk ? 2 : 3} value={draft.note} onChange={(event) => update(index, { note: event.target.value })} placeholder="Supporting details for the reviewer" /></div>
  </fieldset>;
}
