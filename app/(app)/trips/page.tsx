"use client";

import { useEffect, useState } from "react";
import { api, badge, getUser } from "@/lib/api";
import Drawer from "@/components/Drawer";
import DataGrid from "@/components/grid/DataGrid";

type Trip = {
  id: string;
  user_id: string;
  user_name: string;
  title: string;
  destination?: string;
  start_date: string;
  end_date: string;
  status: string;
  total_amount: number;
  workflow_step: number;
  can_approve: boolean;
};

type ApprovalEvent = { step_order: number; step_label?: string; actor_name?: string; action: string; remarks?: string; created_at: string };

type TripExpense = {
  id: string;
  type: string;
  amount: number;
  spent_on: string;
  note?: string;
  receipt_key?: string;
};

type TripDetail = Trip & { expenses: TripExpense[]; approval_history: ApprovalEvent[] };

const BILL_TYPES = ["flight", "train", "bus", "hotel", "food", "toll", "other"];
const emptyTrip = { title: "", destination: "", start_date: "", end_date: "" };
const emptyBill = { type: "flight", amount: "", spent_on: "", note: "" };

export default function TripsPage() {
  const me = getUser();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [details, setDetails] = useState<Record<string, TripDetail>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [tripForm, setTripForm] = useState(emptyTrip);
  const [billTrip, setBillTrip] = useState<string | null>(null);
  const [billForm, setBillForm] = useState(emptyBill);
  const [billFile, setBillFile] = useState<File | null>(null);

  async function load() {
    try {
      const q = statusFilter ? `?status=${statusFilter}` : "";
      const res = await api<{ data: Trip[] }>(`/api/v1/trips${q}`);
      setTrips(res.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed to load");
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  async function toggle(t: Trip) {
    if (expanded === t.id) {
      setExpanded(null);
      return;
    }
    setExpanded(t.id);
    if (!details[t.id]) {
      try {
        const d = await api<TripDetail>(`/api/v1/trips/${t.id}`);
        setDetails((prev) => ({ ...prev, [t.id]: d }));
      } catch (e) {
        setError(e instanceof Error ? e.message : "failed to load trip");
      }
    }
  }

  async function refreshDetail(id: string) {
    const d = await api<TripDetail>(`/api/v1/trips/${id}`);
    setDetails((prev) => ({ ...prev, [id]: d }));
  }

  async function createTrip(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api("/api/v1/trips", { method: "POST", body: JSON.stringify(tripForm) });
      setTripForm(emptyTrip);
      setShowForm(false);
      setNotice("Trip created — add your bills below.");
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "create failed");
    }
  }

  async function uploadBill(): Promise<string | undefined> {
    if (!billFile) return undefined;
    const sign = await api<{ upload_url: string; receipt_key: string }>(
      "/api/v1/expenses/receipt-sign",
      { method: "POST", body: JSON.stringify({ filename: billFile.name, content_type: billFile.type }) },
    );
    const put = await fetch(sign.upload_url, { method: "PUT", body: billFile, headers: { "Content-Type": billFile.type } });
    if (!put.ok) throw new Error(`bill upload failed (${put.status}) — is MinIO running with bucket "saportal-docs"?`);
    return sign.receipt_key;
  }

  async function addBill(e: React.FormEvent) {
    e.preventDefault();
    if (!billTrip) return;
    setError(null);
    try {
      const receiptKey = await uploadBill();
      await api(`/api/v1/trips/${billTrip}/expenses`, {
        method: "POST",
        body: JSON.stringify({
          type: billForm.type,
          amount: parseFloat(billForm.amount),
          spent_on: billForm.spent_on || undefined,
          note: billForm.note || undefined,
          receipt_key: receiptKey,
        }),
      });
      setBillForm(emptyBill);
      setBillFile(null);
      setBillTrip(null);
      await refreshDetail(billTrip);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "add bill failed");
    }
  }

  async function submit(tripId: string) {
    try {
      await api(`/api/v1/trips/${tripId}/submit`, { method: "POST" });
      setNotice("Trip submitted for approval.");
      await refreshDetail(tripId);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "submit failed");
    }
  }

  async function decide(tripId: string, action: "approve" | "reject") {
    const remarks = window.prompt(`Remarks for ${action} (optional)`) ?? "";
    try {
      await api(`/api/v1/trips/${tripId}/decision`, { method: "POST", body: JSON.stringify({ action, remarks }) });
      setNotice(`Trip ${action}d.`);
      await refreshDetail(tripId);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "decision failed");
    }
  }

  const fmtDate = (s: string) => new Date(s).toLocaleDateString();

  return (
    <>
      <h1>Travel &amp; Bills</h1>
      <p className="muted">
        Outstation travel — create a trip, attach flight / train / bus / hotel / food bills,
        then submit for approval. Approved trips flow into your reimbursement claim.
      </p>
      {error && <p className="error">{error}</p>}
      {notice && <p className="badge green" style={{ marginBottom: 12 }}>{notice}</p>}
      <div className="toolbar">
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All statuses</option>
          {["draft", "submitted", "approved", "rejected"].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <button onClick={() => setShowForm(true)}>+ New trip</button>
      </div>
      <Drawer open={showForm} title="New trip" onClose={() => setShowForm(false)}>
        <form onSubmit={createTrip}>
          <div className="field">
            <label>Trip title</label>
            <input placeholder="Trip title (e.g. Chennai client meetings)" value={tripForm.title} required
              onChange={(e) => setTripForm({ ...tripForm, title: e.target.value })} />
          </div>
          <div className="field">
            <label>Destination</label>
            <input placeholder="Destination" value={tripForm.destination}
              onChange={(e) => setTripForm({ ...tripForm, destination: e.target.value })} />
          </div>
          <div className="field-row">
            <div className="field">
              <label>From</label>
              <input type="date" value={tripForm.start_date} required
                onChange={(e) => setTripForm({ ...tripForm, start_date: e.target.value })} />
            </div>
            <div className="field">
              <label>To</label>
              <input type="date" value={tripForm.end_date} required
                onChange={(e) => setTripForm({ ...tripForm, end_date: e.target.value })} />
            </div>
          </div>
          <div className="drawer-actions">
            <button type="button" className="ghost" onClick={() => setShowForm(false)}>Cancel</button>
            <button type="submit">Create trip</button>
          </div>
        </form>
      </Drawer>
      <DataGrid
        label="Travel and bills"
        rows={trips}
        rowKey={(trip) => trip.id}
        empty="No trips found."
        showToolbar
        onRowClick={(trip) => void toggle(trip)}
        columns={[
          { key: "title", header: "Trip", value: (trip) => `${trip.title} ${trip.destination ?? ""}`, render: (trip) => <>{trip.title}{trip.destination ? ` — ${trip.destination}` : ""}</> },
          { key: "start_date", header: "Dates", value: (trip) => `${trip.start_date} ${trip.end_date}`, render: (trip) => <>{fmtDate(trip.start_date)} → {fmtDate(trip.end_date)}</> },
          { key: "user_name", header: "By" },
          { key: "total_amount", header: "Total", render: (trip) => `₹${trip.total_amount.toLocaleString()}` },
          { key: "status", header: "Status", render: (trip) => <span className={`badge ${badge(trip.status)}`}>{trip.status}</span> },
          { key: "expand", header: "", value: () => "", render: (trip) => expanded === trip.id ? "▲" : "▼", sortable: false, filter: false, width: 70 },
        ]}
      />
      {expanded && details[expanded] && <div className="app-grid-detail-panel">
        <DataGrid
          label={`Expenses for ${details[expanded].title}`}
          rows={details[expanded].expenses}
          rowKey={(expense) => expense.id}
          empty="No bills yet."
          height={280}
          compact
          autoHeight
          columns={[
            { key: "type", header: "Type", render: (expense) => <span className="badge blue">{expense.type}</span> },
            { key: "spent_on", header: "Date", render: (expense) => fmtDate(expense.spent_on) },
            { key: "amount", header: "Amount", render: (expense) => `₹${expense.amount.toLocaleString()}` },
            { key: "receipt_key", header: "Bill", value: (expense) => expense.receipt_key ? "attached" : "", render: (expense) => expense.receipt_key ? "attached ✓" : "—" },
            { key: "note", header: "Note", value: (expense) => expense.note ?? "", render: (expense) => expense.note ?? "—" },
          ]}
        />
        {details[expanded].status === "submitted" && <p className="muted" style={{ fontSize: 12 }}>{details[expanded].workflow_step > 0 ? `Awaiting workflow step ${details[expanded].workflow_step}.` : "Awaiting the default approver."}</p>}
        <div style={{ margin: "12px 0" }}>
          <strong style={{ fontSize: 13 }}>Approval history</strong>
          {details[expanded].approval_history.length === 0 && <p className="muted">No approval activity yet.</p>}
          {details[expanded].approval_history.map((event, index) => <div key={`${event.created_at}-${index}`} style={{ padding: "8px 0", borderBottom: "1px solid #e2e8f0", fontSize: 12 }}>
            <b>{event.step_label || `Step ${event.step_order}`}</b> · {event.actor_name || "System"} · {event.action}
            <div className="muted">{new Date(event.created_at).toLocaleString()}{event.remarks ? ` · ${event.remarks}` : ""}</div>
          </div>)}
        </div>
        {details[expanded].status === "draft" && details[expanded].user_id === me?.id && <div className="toolbar" style={{ marginTop: 8, marginBottom: 0 }}>
          <button className="small" onClick={() => setBillTrip(expanded)}>+ Add bill</button>
          <button type="button" className="small ghost" onClick={() => submit(expanded)}>Submit for approval</button>
        </div>}
        {details[expanded].can_approve && <div className="row" style={{ marginTop: 8 }}>
          <button className="small" onClick={() => decide(expanded, "approve")}>Approve current step</button>
          <button className="small danger" onClick={() => decide(expanded, "reject")}>Reject</button>
        </div>}
        {details[expanded].status === "rejected" && details[expanded].user_id === me?.id && <button className="small ghost" onClick={() => submit(expanded)}>Resubmit</button>}
      </div>}
      <Drawer open={billTrip !== null} title="Add bill" onClose={() => setBillTrip(null)}>
        <form onSubmit={addBill}>
          <div className="field">
            <label>Bill type</label>
            <select value={billForm.type} onChange={(e) => setBillForm({ ...billForm, type: e.target.value })}>
              {BILL_TYPES.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </div>
          <div className="field-row">
            <div className="field">
              <label>Amount ₹</label>
              <input type="number" min="0.01" step="0.01" placeholder="Amount ₹" value={billForm.amount} required
                onChange={(e) => setBillForm({ ...billForm, amount: e.target.value })} />
            </div>
            <div className="field">
              <label>Spent on</label>
              <input type="date" value={billForm.spent_on}
                onChange={(e) => setBillForm({ ...billForm, spent_on: e.target.value })} />
            </div>
          </div>
          <div className="field">
            <label>Note</label>
            <input placeholder="Note" value={billForm.note}
              onChange={(e) => setBillForm({ ...billForm, note: e.target.value })} />
          </div>
          <div className="field">
            <label>Receipt (image or PDF)</label>
            <input type="file" accept="image/*,.pdf" onChange={(e) => setBillFile(e.target.files?.[0] ?? null)} />
          </div>
          <div className="drawer-actions">
            <button type="button" className="ghost" onClick={() => setBillTrip(null)}>Cancel</button>
            <button type="submit">Add bill</button>
          </div>
        </form>
      </Drawer>
    </>
  );
}
