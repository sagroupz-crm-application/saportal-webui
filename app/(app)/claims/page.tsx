"use client";

import { useEffect, useState } from "react";
import { api, badge, download, getUser } from "@/lib/api";
import { useSettings, expenseTypeLabel } from "@/lib/settings";
import Drawer from "@/components/Drawer";
import DataGrid from "@/components/grid/DataGrid";
import { CustomFieldsInput, CustomFieldsView, type CustomFieldValues } from "@/components/CustomFields";
import ExpenseWorkspace from "@/components/expenses/ExpenseWorkspace";

type Claim = {
  id: string;
  user_id: string;
  user_name: string;
  period_start: string;
  period_end: string;
  total_km: number;
  total_amount: number;
  status: string;
  payment_status: string;
  workflow_step: number;
  created_at: string;
};

type ClaimItem = {
  item_id: string;
  expense_id: string;
  type: string;
  amount: number;
  km?: number | null;
  note?: string | null;
  decision: string;
  remarks?: string | null;
  spent_on?: string;
  merchant?: string | null;
  purpose?: string | null;
  start_location?: string | null;
  end_location?: string | null;
  route_stops?: string[];
  vehicle?: string | null;
  rate_per_km?: number | null;
  distance_source?: string;
  round_trip?: boolean;
  currency?: string;
};

type ClaimComment = { id: string; user_id?: string | null; user_name?: string | null; body: string; created_at: string };

type ApprovalEvent = {
  id?: string;
  step_order: number;
  step_label?: string | null;
  actor_id?: string | null;
  actor_name?: string | null;
  action: string;
  remarks?: string | null;
  created_at: string;
};

type ClaimDetail = {
  items: ClaimItem[];
  approval_history: ApprovalEvent[];
  comments: ClaimComment[];
  custom_fields?: CustomFieldValues;
  tier1: { by?: string; at?: string; remarks?: string };
  tier2: { by?: string; at?: string; remarks?: string };
};

type Policy = {
  id: string;
  expense_type: string;
  period: string;
  limit_amount: number;
  hard_block: boolean;
  is_active: boolean;
};

type Breach = {
  expense_type: string;
  period: string;
  window: string;
  limit: number;
  used: number;
  hard_block: boolean;
};

const TIER1 = ["super_admin", "manager", "lead"];
const TIER2 = ["super_admin", "hr_admin"];
const EXPENSE_TYPES = ["travel", "toll", "parking", "meal", "flight", "train", "bus", "hotel", "food", "other"];
const PERIODS = ["daily", "monthly", "per_claim"];
const payBadge = (s: string) => (s === "paid" ? "green" : s === "processing" ? "amber" : "gray");
const fmtWhen = (value?: string) => value ? new Date(value).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

export default function ClaimsPage() {
  const settings = useSettings();
  const expenseTypes = settings.expense_types?.length ? settings.expense_types.map((t) => t.key) : EXPENSE_TYPES;
  const me = getUser();
  const [claims, setClaims] = useState<Claim[]>([]);
  const [pendingClaims, setPendingClaims] = useState<Claim[]>([]);
  const [details, setDetails] = useState<Record<string, ClaimDetail>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [remarks, setRemarks] = useState<Record<string, string>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<Breach[]>([]);
  const [status, setStatus] = useState("");
  const [tab, setTab] = useState<"claims" | "drafts" | "approvals" | "policies">("claims");
  const [showForm, setShowForm] = useState(false);
  const [period, setPeriod] = useState({ start: "", end: "" });
  const [customFields, setCustomFields] = useState<CustomFieldValues>({});
  const role = me?.role ?? "marketing_user";
  const canTier1 = TIER1.includes(role);
  const canTier2 = TIER2.includes(role);

  // policy form
  const [pType, setPType] = useState("meal");
  const [pPeriod, setPPeriod] = useState("daily");
  const [pLimit, setPLimit] = useState("500");
  const [pHard, setPHard] = useState(false);

  async function load() {
    try {
      const params = status ? `?status=${encodeURIComponent(status)}` : "";
      const res = await api<{ data: Claim[] }>(`/api/v1/claims${params}`);
      setClaims(res.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed to load");
    }
  }

  async function loadPending() {
    try {
      const res = await api<{ data: Claim[] }>("/api/v1/claims?pending_for_me=1");
      setPendingClaims(res.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed to load approval inbox");
    }
  }

  async function loadPolicies() {
    try {
      const res = await api<{ data: Policy[] }>("/api/v1/claims/policies");
      setPolicies(res.data);
    } catch { /* policy administration is role-restricted */ }
  }

  useEffect(() => {
    load();
    loadPending();
    loadPolicies();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function openDetail(id: string) {
    if (expanded === id) {
      setExpanded(null);
      return;
    }
    setExpanded(id);
    try {
      const detail = await api<ClaimDetail>(`/api/v1/claims/${id}`);
      setDetails((current) => ({ ...current, [id]: detail }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed to load claim details");
    }
  }

  async function addComment(id: string) {
    const body = commentDrafts[id]?.trim();
    if (!body) { setError("Write a comment before posting."); return; }
    setBusyId(id); setError(null);
    try {
      await api(`/api/v1/claims/${id}/comments`, { method: "POST", body: JSON.stringify({ body }) });
      setCommentDrafts((current) => ({ ...current, [id]: "" }));
      const detail = await api<ClaimDetail>(`/api/v1/claims/${id}`);
      setDetails((current) => ({ ...current, [id]: detail }));
      setNotice("Comment added to the claim discussion.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not add comment"); }
    finally { setBusyId(null); }
  }

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api("/api/v1/claims", {
        method: "POST",
        body: JSON.stringify({ period_start: period.start, period_end: period.end, custom_fields: customFields }),
      });
      setShowForm(false);
      setCustomFields({});
      setNotice("Draft claim generated from approved GPS visits, approved travel bills and standalone expense drafts.");
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "generate failed");
    }
  }

  async function submitClaim(c: Claim) {
    setError(null);
    setWarnings([]);
    try {
      const res = await api<{ status: string; policy_warnings?: Breach[] }>(
        `/api/v1/claims/${c.id}/submit`, { method: "POST", body: "{}" });
      setWarnings(res.policy_warnings ?? []);
      setNotice(res.policy_warnings?.length
        ? "Submitted with policy warnings for the reviewer."
        : "Submitted and routed according to the configured claim workflow.");
      load();
      loadPending();
      setDetails((current) => { const next = { ...current }; delete next[c.id]; return next; });
    } catch (e) {
      setError(e instanceof Error ? e.message : "submit failed");
    }
  }

  async function act(path: string, body: unknown = {}) {
    setError(null);
    try {
      await api(path, { method: "POST", body: JSON.stringify(body) });
      await Promise.all([load(), loadPending()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "action failed");
    }
  }

  async function decide(c: Claim, tier: 1 | 2, approve: boolean) {
    const decisionRemarks = window.prompt(approve ? "Remarks (optional):" : "Rejection reason:");
    if (decisionRemarks === null) return;
    await act(`/api/v1/claims/${c.id}/tier${tier}-decision`, {
      approve,
      remarks: decisionRemarks || undefined,
    });
  }

  async function decideWorkflow(c: Claim, approve: boolean) {
    if (!approve && !remarks[c.id]?.trim()) {
      setError("Enter a rejection reason before rejecting this claim.");
      return;
    }
    setBusyId(c.id);
    setError(null);
    try {
      await api(`/api/v1/claims/${c.id}/workflow-decision`, {
        method: "POST",
        body: JSON.stringify({ approve, remarks: remarks[c.id]?.trim() || undefined }),
      });
      setNotice(approve ? "Claim approved and routed to the next configured step, if any." : "Claim rejected.");
      setExpanded(null);
      setDetails((current) => { const next = { ...current }; delete next[c.id]; return next; });
      await Promise.all([load(), loadPending()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "workflow decision failed");
    } finally {
      setBusyId(null);
    }
  }

  async function upsertPolicy() {
    setError(null);
    try {
      await api("/api/v1/claims/policies", {
        method: "POST",
        body: JSON.stringify({
          expense_type: pType, period: pPeriod,
          limit_amount: Number(pLimit) || 0, hard_block: pHard,
        }),
      });
      setNotice("Policy saved.");
      loadPolicies();
    } catch (e) {
      setError(e instanceof Error ? e.message : "save failed");
    }
  }

  function detailRow(c: Claim, review = false) {
    if (expanded !== c.id) return null;
    const detail = details[c.id];
    return (
      <section className="app-grid-detail-panel" aria-label={`Details for claim ${c.id}`}>
          {!detail ? <span className="muted">Loading claim details…</span> : (
            <div style={{ display: "grid", gap: 16 }}>
              <CustomFieldsView entity="expense_claim" values={detail.custom_fields} />
              <div>
                <h3 style={{ margin: "0 0 8px", fontSize: 14 }}>Expense lines</h3>
                <DataGrid label={`Expense lines for ${c.user_name}`} rows={detail.items} rowKey={(item) => item.item_id} compact autoHeight empty="No expense lines in this claim." columns={[
                  { key: "spent_on", header: "Date", value: (item) => item.spent_on, render: (item) => item.spent_on?.slice(0, 10) || "—" },
                  { key: "type", header: "Type", value: (item) => expenseTypeLabel(settings, item.type), render: (item) => expenseTypeLabel(settings, item.type) },
                  { key: "purpose", header: "Purpose / route", minWidth: 240, render: (item) => <><div>{item.purpose || item.note || "—"}</div>{item.start_location || item.end_location ? <small className="muted">{item.start_location || "Start"} → {item.end_location || "End"}{item.route_stops?.length ? ` via ${item.route_stops.join(", ")}` : ""}</small> : null}{item.merchant ? <small className="muted">{item.merchant}</small> : null}</> },
                  { key: "km", header: "Distance / source", minWidth: 155, value: (item) => item.km, render: (item) => item.km ? <>{item.km} km {item.round_trip ? "(round)" : ""}<br /><span className={`badge ${item.distance_source === "gps_live" ? "green" : "blue"}`}>{item.distance_source === "gps_live" ? "Live GPS" : item.distance_source === "manual" ? "Manual" : "Recorded"}</span>{item.rate_per_km ? <small className="muted"> @ ₹{item.rate_per_km}/km</small> : null}</> : "—" },
                  { key: "amount", header: "Amount", aggFunc: "sum", render: (item) => `${item.currency || "INR"} ${item.amount.toFixed(2)}` },
                  { key: "decision", header: "Decision", render: (item) => <><span className={`badge ${badge(item.decision)}`}>{item.decision}</span>{item.remarks ? <div className="muted" style={{ fontSize: 11 }}>{item.remarks}</div> : null}</> },
                ]} />
              </div>
              <div>
                <h3 style={{ margin: "0 0 8px", fontSize: 14 }}>Claim discussion</h3>
                <div style={{ display: "grid", gap: 8, maxWidth: 760 }}>
                  {(detail.comments ?? []).map((comment) => <div key={comment.id} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: 10 }}>
                    <div style={{ fontSize: 12, fontWeight: 700 }}>{comment.user_name || "Former user"} <span className="muted" style={{ fontWeight: 400 }}>· {fmtWhen(comment.created_at)}</span></div>
                    <div style={{ fontSize: 13, whiteSpace: "pre-wrap", marginTop: 4 }}>{comment.body}</div>
                  </div>)}
                  {!(detail.comments ?? []).length ? <span className="muted" style={{ fontSize: 12 }}>No comments yet. Employees and authorized reviewers can clarify expenses here.</span> : null}
                  <textarea rows={2} maxLength={4000} value={commentDrafts[c.id] ?? ""} onChange={(e) => setCommentDrafts({ ...commentDrafts, [c.id]: e.target.value })} placeholder="Add a question or clarification for the claim reviewer" />
                  <div><button className="small ghost" disabled={busyId === c.id} onClick={() => addComment(c.id)}>{busyId === c.id ? "Posting…" : "Post comment"}</button></div>
                </div>
              </div>
              <div>
                <h3 style={{ margin: "0 0 8px", fontSize: 14 }}>Approval audit trail</h3>
                <div style={{ display: "grid", gap: 8 }}>
                  {detail.approval_history.map((event, index) => (
                    <div key={event.id ?? index} style={{ borderLeft: "2px solid #94a3b8", paddingLeft: 12 }}>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{event.step_label || `Workflow step ${event.step_order}`} · <span className={`badge ${badge(event.action)}`}>{event.action}</span></div>
                      <div className="muted" style={{ fontSize: 12 }}>{event.actor_name || "System"} · {fmtWhen(event.created_at)}</div>
                      {event.remarks && <div style={{ fontSize: 12, marginTop: 3 }}>{event.remarks}</div>}
                    </div>
                  ))}
                  {detail.tier1?.at && <div className="muted" style={{ fontSize: 12 }}>Legacy tier 1 decided {fmtWhen(detail.tier1.at)}{detail.tier1.remarks ? ` · ${detail.tier1.remarks}` : ""}</div>}
                  {detail.tier2?.at && <div className="muted" style={{ fontSize: 12 }}>Legacy tier 2 decided {fmtWhen(detail.tier2.at)}{detail.tier2.remarks ? ` · ${detail.tier2.remarks}` : ""}</div>}
                  {detail.approval_history.length === 0 && !detail.tier1?.at && !detail.tier2?.at && <span className="muted" style={{ fontSize: 12 }}>No approval events recorded yet.</span>}
                </div>
              </div>
              {review && c.workflow_step > 0 && (
                <div style={{ display: "grid", gap: 10, maxWidth: 620 }}>
                  <label style={{ fontSize: 13, fontWeight: 600 }}>Decision remarks for workflow step {c.workflow_step}</label>
                  <textarea rows={3} value={remarks[c.id] ?? ""} onChange={(e) => setRemarks({ ...remarks, [c.id]: e.target.value })} placeholder="Optional for approval; required for rejection" />
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    <button className="small" disabled={busyId === c.id} onClick={() => decideWorkflow(c, true)}>{busyId === c.id ? "Working…" : "Approve step"}</button>
                    <button className="small danger" disabled={busyId === c.id} onClick={() => decideWorkflow(c, false)}>Reject claim</button>
                  </div>
                </div>
              )}
            </div>
          )}
      </section>
    );
  }

  return (
    <>
      <div className="page-head">
        <h1>Expense Claims</h1>
        <div className="sub">Claims follow workspace-specific spending limits, approval workflows and payment status.</div>
      </div>
      {error && <p className="error">{error}</p>}
      {notice && <p className="badge green" style={{ marginBottom: 12 }}>{notice}</p>}
      {warnings.length > 0 && (
        <div style={{ background: "#fef3c7", border: "1px solid #f59e0b", borderRadius: 8, padding: "10px 14px", marginBottom: 14 }}>
          <strong>Policy warnings</strong>
          <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
            {warnings.map((w, i) => (
              <li key={i}>{w.expense_type} {w.period.replace(/_/g, " ")} limit ₹{w.limit} exceeded — ₹{w.used} spent in {w.window}. Flagged for reviewer; submission allowed.</li>
            ))}
          </ul>
        </div>
      )}

      <div className="toolbar">
        <button className={tab === "claims" ? "" : "ghost"} onClick={() => setTab("claims")}>Claims</button>
        <button className={tab === "drafts" ? "" : "ghost"} onClick={() => setTab("drafts")}>Expense drafts</button>
        <button className={tab === "approvals" ? "" : "ghost"} onClick={() => setTab("approvals")}>Pending my approval ({pendingClaims.length})</button>
        {canTier2 && <button className={tab === "policies" ? "" : "ghost"} onClick={() => setTab("policies")}>Policies ({policies.filter((p) => p.is_active).length})</button>}
      </div>

      {tab === "drafts" && <ExpenseWorkspace />}

      {tab === "claims" && (
        <>
          <div className="toolbar">
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              {["draft", "submitted", "tier1_approved", "tier2_approved", "rejected"].map((s) => <option key={s} value={s}>{s.replaceAll("_", " ")}</option>)}
            </select>
            <button className="ghost" onClick={load}>Apply</button>
            <button onClick={() => setShowForm(true)}>+ Generate claim</button>
          </div>
          <Drawer open={showForm} title="Generate claim" onClose={() => setShowForm(false)}>
            <form onSubmit={generate}>
              <div className="field"><label>Period start</label><input type="date" value={period.start} required onChange={(e) => setPeriod({ ...period, start: e.target.value })} /></div>
              <div className="field"><label>Period end</label><input type="date" value={period.end} required onChange={(e) => setPeriod({ ...period, end: e.target.value })} /></div>
              <p className="muted">Includes approved live-GPS visits, approved outstation travel bills and standalone expense drafts in the selected period. Already claimed lines are excluded.</p>
              <CustomFieldsInput entity="expense_claim" value={customFields} onChange={setCustomFields} />
              <div className="drawer-actions"><button type="button" className="ghost" onClick={() => setShowForm(false)}>Cancel</button><button type="submit">Generate</button></div>
            </form>
          </Drawer>
          <DataGrid label="Expense claims" rows={claims} rowKey={(c) => c.id} showToolbar enterpriseFeatures enableCharts pagination={claims.length > 25} empty="No claims found." columns={[
            { key: "user_name", header: "User", minWidth: 170 },
            { key: "period_start", header: "Period", minWidth: 210, value: (c) => c.period_start, render: (c) => `${c.period_start.slice(0, 10)} → ${c.period_end.slice(0, 10)}` },
            { key: "total_km", header: "Km", aggFunc: "sum" }, { key: "total_amount", header: "Amount", aggFunc: "sum", render: (c) => `₹${c.total_amount.toFixed(2)}` },
            { key: "status", header: "Status", minWidth: 170, render: (c) => <><span className={`badge ${badge(c.status)}`}>{c.status.replaceAll("_", " ")}</span>{c.workflow_step > 0 && <div className="muted" style={{ fontSize: 11 }}>Workflow step {c.workflow_step}</div>}</> },
            { key: "payment_status", header: "Payment", render: (c) => <span className={`badge ${payBadge(c.payment_status)}`}>{c.payment_status}</span> },
            { key: "actions", header: "Actions", sortable: false, filter: false, minWidth: 390, render: (c) => <div className="app-grid-actions">
              <button className="small ghost" onClick={() => openDetail(c.id)}>{expanded === c.id ? "Close" : "Details"}</button>
              {(c.status === "draft" || c.status === "rejected") && c.user_id === me?.id && <button className="small" onClick={() => submitClaim(c)}>Submit</button>}
              {c.workflow_step === 0 && canTier1 && c.status === "submitted" && <><button className="small" onClick={() => decide(c, 1, true)}>Tier-1 approve</button><button className="small danger" onClick={() => decide(c, 1, false)}>Reject</button></>}
              {c.workflow_step === 0 && canTier2 && c.status === "tier1_approved" && <><button className="small" onClick={() => decide(c, 2, true)}>Tier-2 approve</button><button className="small danger" onClick={() => decide(c, 2, false)}>Reject</button></>}
              {canTier2 && c.status === "tier2_approved" && c.payment_status === "unpaid" && <button className="small" onClick={() => act(`/api/v1/claims/${c.id}/payment`, { status: "processing" })}>Processing</button>}
              {canTier2 && c.status === "tier2_approved" && c.payment_status === "processing" && <button className="small" onClick={() => act(`/api/v1/claims/${c.id}/payment`, { status: "paid" })}>Mark paid</button>}
              {canTier2 && <button className="small ghost" onClick={() => download(`/api/v1/claims/${c.id}/export`, `claim-${c.id.slice(0, 8)}.csv`)}>CSV</button>}
            </div> },
          ]} />
          {expanded && claims.some((c) => c.id === expanded) && detailRow(claims.find((c) => c.id === expanded)!)}
        </>
      )}

      {tab === "approvals" && (
        <>
          <p className="muted">Only claims for which you are the exact approver at the current configured step appear here.</p>
          <DataGrid label="Claims awaiting my approval" rows={pendingClaims} rowKey={(c) => c.id} showToolbar enterpriseFeatures empty="No claims are waiting for your approval." columns={[
            { key: "user_name", header: "Employee", minWidth: 170 },
            { key: "period_start", header: "Period", minWidth: 210, value: (c) => c.period_start, render: (c) => `${c.period_start.slice(0, 10)} → ${c.period_end.slice(0, 10)}` },
            { key: "total_km", header: "Km", aggFunc: "sum" }, { key: "total_amount", header: "Amount", aggFunc: "sum", render: (c) => `₹${c.total_amount.toFixed(2)}` },
            { key: "workflow_step", header: "Current step", value: (c) => c.workflow_step, render: (c) => `Step ${c.workflow_step}` },
            { key: "status", header: "Status", render: (c) => <span className={`badge ${badge(c.status)}`}>{c.status.replaceAll("_", " ")}</span> },
            { key: "actions", header: "Actions", sortable: false, filter: false, render: (c) => <button className="small" onClick={() => openDetail(c.id)}>{expanded === c.id ? "Close" : "Review"}</button> },
          ]} />
          {expanded && pendingClaims.some((c) => c.id === expanded) && detailRow(pendingClaims.find((c) => c.id === expanded)!, true)}
        </>
      )}

      {tab === "policies" && canTier2 && (
        <>
          <div className="toolbar">
            <select value={pType} onChange={(e) => setPType(e.target.value)}>{expenseTypes.map((t) => <option key={t} value={t}>{expenseTypeLabel(settings, t)}</option>)}</select>
            <select value={pPeriod} onChange={(e) => setPPeriod(e.target.value)}>{PERIODS.map((p) => <option key={p} value={p}>{p.replace(/_/g, " ")}</option>)}</select>
            <input type="number" min={1} value={pLimit} onChange={(e) => setPLimit(e.target.value)} title="Limit amount" style={{ width: 110 }} />
            <label style={{ display: "flex", alignItems: "center", gap: 6 }}><input type="checkbox" checked={pHard} onChange={(e) => setPHard(e.target.checked)} />Hard block</label>
            <button onClick={upsertPolicy}>Save policy</button>
          </div>
          <p className="muted" style={{ marginTop: 0 }}>Soft limits flag the claim for reviewers; hard limits stop submission until the claim is fixed.</p>
          <DataGrid label="Expense policies" rows={policies} rowKey={(p) => p.id} showToolbar enterpriseFeatures empty="No expense policies configured." columns={[
            { key: "expense_type", header: "Expense type", value: (p) => expenseTypeLabel(settings, p.expense_type), render: (p) => expenseTypeLabel(settings, p.expense_type) },
            { key: "period", header: "Period", render: (p) => p.period.replace(/_/g, " ") },
            { key: "limit_amount", header: "Limit", aggFunc: "sum", render: (p) => `₹${p.limit_amount.toFixed(2)}` },
            { key: "hard_block", header: "Enforcement", value: (p) => p.hard_block ? "Hard block" : "Warn", render: (p) => <span className={`badge ${p.hard_block ? "red" : "amber"}`}>{p.hard_block ? "Hard block" : "Warn"}</span> },
            { key: "is_active", header: "Status", value: (p) => p.is_active ? "Active" : "Inactive", render: (p) => <span className={`badge ${p.is_active ? "green" : "gray"}`}>{p.is_active ? "Active" : "Inactive"}</span> },
            { key: "actions", header: "Actions", sortable: false, filter: false, render: (p) => <button className="small ghost" onClick={() => act(`/api/v1/claims/policies/${p.id}/toggle`).then(loadPolicies)}>{p.is_active ? "Deactivate" : "Activate"}</button> },
          ]} />
        </>
      )}
    </>
  );
}
