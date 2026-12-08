"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, getUser } from "@/lib/api";
import Drawer from "@/components/Drawer";
import AdminTable from "@/components/admin/AdminTable";
import EmptyState from "@/components/admin/EmptyState";
import RowActions from "@/components/admin/RowActions";
import DrawerFooter from "@/components/admin/DrawerFooter";
import FieldHelp from "@/components/admin/FieldHelp";
import { confirmDialog } from "@/components/Confirm";
import { useUnsavedChanges } from "@/components/admin/useUnsavedChanges";

type ChainStep = { name: string; sla_hours?: number; manager?: boolean; role?: string; user_id?: string };
type FormField = { key: string; label: string; type: "text" | "number" | "date" | "select"; required?: boolean; options?: string[] };
type RequestType = {
  id: string; key: string; name: string; department: string; description: string;
  form_schema: FormField[]; chain: ChainStep[]; is_active: boolean;
};
type Approval = {
  id: string; level: number; step_name: string; approver_id: string | null; approver_name: string | null;
  status: string; due_at: string | null; acted_at: string | null; comment: string;
};
type Ticket = {
  id: string; request_type_id: string; request_type_key: string; request_type_name: string; department: string;
  requester_id: string; requester_name: string; subject: string; description: string;
  payload: Record<string, unknown>; status: string; current_level: number; chain: ChainStep[];
  created_at: string; updated_at: string;
};
type UserOpt = { id: string; name?: string; first_name?: string; last_name?: string; employee_code?: string };

const TABS = ["mine", "approvals", "all", "types"] as const;
type Tab = (typeof TABS)[number];

const TICKET_STATUSES = ["submitted", "approved", "rejected", "cancelled", "closed"];
const APPROVER_KINDS = [
  { value: "manager", label: "Requester's manager" },
  { value: "role", label: "Role holder" },
  { value: "user", label: "Specific user" },
];
const BASE_ROLES = ["manager", "lead", "hr_admin", "md", "finance", "super_admin"];

const statusBadge = (s: string) => ({ submitted: "blue", approved: "green", rejected: "red", cancelled: "gray", closed: "gray" }[s] ?? "gray");
const approvalBadge = (s: string) => ({ pending: "amber", approved: "green", rejected: "red", escalated: "pink" }[s] ?? "gray");
const fmt = (iso: string | null) => iso ? new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
const userName = (u: UserOpt) => u.name || `${u.first_name ?? ""} ${u.last_name ?? ""}`.trim() || u.employee_code || "User";

function stepApproverLabel(step: ChainStep): string {
  if (step.manager) return "Requester's manager";
  if (step.role) return `Role: ${step.role}`;
  if (step.user_id) return "Specific user";
  return "—";
}

export default function RequestsPage() {
  const user = getUser();
  const canAdmin = !!user && ["super_admin", "hr_admin"].includes(user.role);
  const canSeeAll = !!user && ["super_admin", "hr_admin", "md", "manager"].includes(user.role);

  const [tab, setTab] = useState<Tab>("mine");
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [types, setTypes] = useState<RequestType[]>([]);
  const [users, setUsers] = useState<UserOpt[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");

  // New-request drawer.
  const [showForm, setShowForm] = useState(false);
  const [formTypeId, setFormTypeId] = useState("");
  const [formSubject, setFormSubject] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formPayload, setFormPayload] = useState<Record<string, string>>({});
  const [formBusy, setFormBusy] = useState(false);

  // Detail drawer.
  const [detail, setDetail] = useState<{ ticket: Ticket; approvals: Approval[] } | null>(null);
  const [decision, setDecision] = useState<{ which: "approve" | "reject"; comment: string }>({ which: "approve", comment: "" });
  const [decisionBusy, setDecisionBusy] = useState(false);

  // Request-type configuration drawer.
  const [typeForm, setTypeForm] = useState<RequestType | null>(null);
  const [typeBusy, setTypeBusy] = useState(false);

  const activeTypes = useMemo(() => types.filter((t) => t.is_active), [types]);
  const formType = useMemo(() => activeTypes.find((t) => t.id === formTypeId) ?? null, [activeTypes, formTypeId]);
  const guard = useUnsavedChanges((showForm && (!!formSubject || !!formDescription)) || !!typeForm);

  const loadTypes = useCallback(async () => {
    try {
      const res = await api<{ data: RequestType[] }>(`/api/v1/request-types${canAdmin ? "?all=1" : ""}`);
      setTypes(res.data);
    } catch { /* types are optional for non-admins */ }
  }, [canAdmin]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (tab === "approvals") params.set("approvals", "mine");
      if (tab === "all" && canSeeAll) params.set("all", "1");
      if (statusFilter) params.set("status", statusFilter);
      params.set("limit", "100");
      const res = await api<{ data: Ticket[] }>(`/api/v1/tickets?${params}`);
      setTickets(res.data);
      if (tab === "approvals") setPendingCount(res.data.length);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load requests"); } finally { setLoading(false); }
  }, [tab, statusFilter, canSeeAll]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { void loadTypes(); }, [loadTypes]);
  useEffect(() => { api<{ data: UserOpt[] }>("/api/v1/users?limit=500").then((r) => setUsers(r.data)).catch(() => {}); }, []);
  useEffect(() => {
    if (tab !== "approvals") {
      api<{ data: Ticket[] }>("/api/v1/tickets?approvals=mine&limit=100").then((r) => setPendingCount(r.data.length)).catch(() => {});
    }
  }, [tab, tickets]);

  function openForm() {
    setFormTypeId(activeTypes[0]?.id ?? ""); setFormSubject(""); setFormDescription(""); setFormPayload({});
    setShowForm(true); setError(null);
  }
  async function closeForm() { if (await guard()) { setShowForm(false); setTypeForm(null); } }

  async function saveTicket(e: React.FormEvent) {
    e.preventDefault();
    if (!formType) return;
    setFormBusy(true); setError(null);
    try {
      const payload: Record<string, unknown> = {};
      for (const f of formType.form_schema ?? []) {
        const v = formPayload[f.key];
        if (v === undefined || v === "") { if (f.required) { setError(`"${f.label}" is required`); setFormBusy(false); return; } continue; }
        payload[f.key] = f.type === "number" ? Number(v) : v;
      }
      await api("/api/v1/tickets", { method: "POST", body: JSON.stringify({ request_type_id: formType.id, subject: formSubject, description: formDescription || undefined, payload }) });
      setShowForm(false); setNotice("Request submitted — the approver has been notified."); await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Submit failed"); } finally { setFormBusy(false); }
  }

  async function openDetail(t: Ticket) {
    try {
      const res = await api<{ data: Ticket; approvals: Approval[] }>(`/api/v1/tickets/${t.id}`);
      setDetail({ ticket: res.data, approvals: res.approvals ?? [] });
      setDecision({ which: "approve", comment: "" }); setError(null);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to open request"); }
  }

  async function submitDecision(ticketId: string) {
    setDecisionBusy(true); setError(null);
    try {
      await api(`/api/v1/tickets/${ticketId}/decision`, { method: "POST", body: JSON.stringify({ decision: decision.which, comment: decision.comment || undefined }) });
      setNotice(decision.which === "approve" ? "Request approved." : "Request rejected — the requester has been notified.");
      if (detail) await openDetail(detail.ticket);
      await load();
      api<{ data: Ticket[] }>("/api/v1/tickets?approvals=mine&limit=100").then((r) => setPendingCount(r.data.length)).catch(() => {});
    } catch (e) { setError(e instanceof Error ? e.message : "Decision failed"); } finally { setDecisionBusy(false); }
  }

  async function cancelTicket(t: Ticket) {
    if (!await confirmDialog({ title: "Cancel this request?", message: `"${t.subject}" will be withdrawn and no approver will act on it.`, confirmLabel: "Cancel request", danger: true })) return;
    try { await api(`/api/v1/tickets/${t.id}/cancel`, { method: "POST" }); setNotice("Request cancelled."); if (detail?.ticket.id === t.id) setDetail(null); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Cancel failed"); }
  }

  async function closeTicket(t: Ticket) {
    if (!await confirmDialog({ title: "Mark as completed?", message: `Close "${t.subject}" once the request has been fulfilled (ticket booked, advance released, card printed…).`, confirmLabel: "Close request" })) return;
    try { await api(`/api/v1/tickets/${t.id}/close`, { method: "POST" }); setNotice("Request closed. Thank you for confirming completion."); if (detail?.ticket.id === t.id) setDetail(null); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Close failed"); }
  }

  function openTypeForm(t?: RequestType) {
    setTypeForm(t ? JSON.parse(JSON.stringify(t)) : {
      id: "", key: "", name: "", department: "", description: "",
      form_schema: [], chain: [{ name: "Manager approval", sla_hours: 3, manager: true }], is_active: true,
    });
    setError(null);
  }

  async function saveType(e: React.FormEvent) {
    e.preventDefault();
    if (!typeForm) return;
    setTypeBusy(true); setError(null);
    try {
      const body = JSON.stringify({
        name: typeForm.name, department: typeForm.department, description: typeForm.description || undefined,
        form_schema: typeForm.form_schema.length ? typeForm.form_schema : undefined,
        chain: typeForm.chain, is_active: typeForm.is_active,
      });
      if (typeForm.id) {
        await api(`/api/v1/request-types/${typeForm.id}`, { method: "PATCH", body });
        setNotice("Request type updated.");
      } else {
        await api("/api/v1/request-types", { method: "POST", body: JSON.stringify({ ...JSON.parse(body), key: typeForm.key }) });
        setNotice("Request type created.");
      }
      setTypeForm(null); await loadTypes();
    } catch (err) { setError(err instanceof Error ? err.message : "Save failed"); } finally { setTypeBusy(false); }
  }

  const columns = useMemo(() => [
    {
      key: "subject", header: "Request", minWidth: 280,
      value: (t: Ticket) => `${t.subject} ${t.description}`,
      render: (t: Ticket) => <div className="req-subject-cell"><button type="button" className="link-button" onClick={() => void openDetail(t)}><b>{t.subject}</b></button><small className="muted">{t.request_type_name} · {t.department}</small></div>,
    },
    { key: "requester_name", header: "Requester", value: (t: Ticket) => t.requester_name },
    {
      key: "status", header: "Status", width: 110,
      value: (t: Ticket) => t.status,
      render: (t: Ticket) => <span className={`badge ${statusBadge(t.status)}`}>{t.status}</span>,
    },
    {
      key: "current_level", header: "Progress", width: 120,
      value: (t: Ticket) => `${t.current_level}/${t.chain.length}`,
      render: (t: Ticket) => <span className="req-progress" title={`Level ${t.current_level} of ${t.chain.length}`}>{t.chain.map((_, i) => <span key={i} className={`dot ${i + 1 < t.current_level || t.status === "approved" ? "done" : i + 1 === t.current_level && t.status === "submitted" ? "current" : ""}`} />)}<small className="muted">{t.current_level}/{t.chain.length}</small></span>,
    },
    { key: "created_at", header: "Raised", width: 150, value: (t: Ticket) => t.created_at, render: (t: Ticket) => fmt(t.created_at) },
    {
      key: "actions", header: "", width: 130, sortable: false, filter: false, value: () => "",
      render: (t: Ticket) => <RowActions label={t.subject} actions={[{ key: "view", label: "View", onClick: () => void openDetail(t) }]}
        menuActions={[
          ...(t.status === "submitted" && user && t.requester_id === user.id ? [{ key: "cancel", label: "Cancel request", danger: true, onClick: () => void cancelTicket(t) }] : []),
          ...(t.status === "approved" && user && t.requester_id === user.id ? [{ key: "close", label: "Mark completed", onClick: () => void closeTicket(t) }] : []),
        ]} />,
    },
  ], [user]); // eslint-disable-line react-hooks/exhaustive-deps

  const approvalColumns = useMemo(() => [
    {
      key: "subject", header: "Request", minWidth: 280,
      value: (t: Ticket) => `${t.subject} ${t.description}`,
      render: (t: Ticket) => <div className="req-subject-cell"><button type="button" className="link-button" onClick={() => void openDetail(t)}><b>{t.subject}</b></button><small className="muted">{t.request_type_name} · level {t.current_level}: {t.chain[t.current_level - 1]?.name}</small></div>,
    },
    { key: "requester_name", header: "Requester", value: (t: Ticket) => t.requester_name },
    {
      key: "status", header: "Waiting at", width: 130,
      value: (t: Ticket) => t.chain[t.current_level - 1]?.name ?? "",
      render: (t: Ticket) => <span className="badge purple">{t.chain[t.current_level - 1]?.name ?? "—"}</span>,
    },
    { key: "created_at", header: "Raised", width: 150, value: (t: Ticket) => t.created_at, render: (t: Ticket) => fmt(t.created_at) },
    {
      key: "actions", header: "", width: 150, sortable: false, filter: false, value: () => "",
      render: (t: Ticket) => <RowActions label={t.subject} actions={[{ key: "view", label: "Review & decide", onClick: () => void openDetail(t) }]} />,
    },
  ], []);

  const detailTicket = detail?.ticket ?? null;
  const isApprover = !!detailTicket && !!user && tab === "approvals";
  const isRequester = !!detailTicket && !!user && detailTicket.requester_id === user.id;

  return <>
    <div className="page-head page-head-actions">
      <div>
        <h1>Requests</h1>
        <div className="sub">Raise internal requests — travel tickets, advances, IT support, visiting cards. Every request walks a configurable approval chain and escalates automatically when an approver misses the SLA.</div>
      </div>
      <div className="page-actions">
        {canAdmin && <button type="button" className="ghost" onClick={() => setTab("types")}>Request types</button>}
        <button onClick={openForm}>+ New request</button>
      </div>
    </div>

    {error && <div className="error-banner" role="alert">{error}<button className="link-button" onClick={() => setError(null)}>Dismiss</button></div>}
    {notice && <div className="success-banner" role="status">{notice}<button className="link-button" onClick={() => setNotice(null)}>Dismiss</button></div>}

    <div className="req-tabs" role="tablist">
      <button type="button" role="tab" aria-selected={tab === "mine"} className={tab === "mine" ? "active" : ""} onClick={() => setTab("mine")}>My requests</button>
      <button type="button" role="tab" aria-selected={tab === "approvals"} className={tab === "approvals" ? "active" : ""} onClick={() => setTab("approvals")}>
        Needs my approval <span className={`req-tab-count ${pendingCount ? "" : "zero"}`}>{pendingCount}</span>
      </button>
      {canSeeAll && <button type="button" role="tab" aria-selected={tab === "all"} className={tab === "all" ? "active" : ""} onClick={() => setTab("all")}>All requests</button>}
      {canAdmin && <button type="button" role="tab" aria-selected={tab === "types"} className={tab === "types" ? "active" : ""} onClick={() => setTab("types")}>Request types</button>}
    </div>

    {tab !== "types" && <>
      <div className="toolbar">
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option>
          {TICKET_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      {!loading && !tickets.length && <EmptyState icon="ticket" title={tab === "approvals" ? "Nothing waiting on you" : "No requests found"} message={tab === "approvals" ? "When a request reaches your approval level, it will appear here with its SLA countdown." : "Raise the first request — travel tickets, advances, IT support or visiting cards."} action={tab === "mine" ? <button onClick={openForm}>+ New request</button> : undefined} />}
      {!!tickets.length && <AdminTable label="Requests" rows={tickets} rowKey={(t) => t.id} loading={loading} empty={<span />} columns={tab === "approvals" ? approvalColumns : columns} />}
    </>}

    {tab === "types" && canAdmin && <>
      <div className="toolbar"><button onClick={() => openTypeForm()}>+ New request type</button></div>
      {types.map((t) => <div key={t.id} className={`req-type-card ${t.is_active ? "" : "inactive"}`}>
        <div>
          <h3>{t.name} {!t.is_active && <span className="badge gray">inactive</span>}</h3>
          <p>{t.key} · {t.department || "General"} · {t.form_schema.length} form field{t.form_schema.length === 1 ? "" : "s"}</p>
          <p className="chain-summary">{t.chain.map((s, i) => `${i + 1}. ${s.name} (${s.sla_hours ?? 3}h · ${stepApproverLabel(s)})`).join(" → ")}</p>
        </div>
        <div className="workflow-inline-actions">
          <button type="button" className="small" onClick={() => openTypeForm(t)}>Edit</button>
        </div>
      </div>)}
    </>}

    {/* ---- New request drawer ---- */}
    <Drawer open={showForm} title="New request" dirty={!!formSubject || !!formDescription} onClose={() => void closeForm()}><form onSubmit={saveTicket}>
      {!activeTypes.length && <p className="muted">No active request types. Ask an administrator to configure one.</p>}
      {!!activeTypes.length && <>
        <div className="field"><label>Request type<span className="required-mark">*</span></label>
          <select value={formTypeId} onChange={(e) => { setFormTypeId(e.target.value); setFormPayload({}); }}>
            {activeTypes.map((t) => <option key={t.id} value={t.id}>{t.name}{t.department ? ` — ${t.department}` : ""}</option>)}
          </select>
          {formType?.description && <FieldHelp>{formType.description}</FieldHelp>}
        </div>
        <div className="field"><label>Subject<span className="required-mark">*</span></label><input required maxLength={200} value={formSubject} onChange={(e) => setFormSubject(e.target.value)} placeholder="Short summary of what you need" /></div>
        {(formType?.form_schema ?? []).map((f) => <div className="field" key={f.key}>
          <label>{f.label}{f.required && <span className="required-mark">*</span>}</label>
          {f.type === "select"
            ? <select required={f.required} value={formPayload[f.key] ?? ""} onChange={(e) => setFormPayload({ ...formPayload, [f.key]: e.target.value })}><option value="">Choose…</option>{(f.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}</select>
            : <input required={f.required} type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"} value={formPayload[f.key] ?? ""} onChange={(e) => setFormPayload({ ...formPayload, [f.key]: e.target.value })} />}
        </div>)}
        <div className="field"><label>Additional details (optional)</label><textarea rows={4} value={formDescription} onChange={(e) => setFormDescription(e.target.value)} placeholder="Anything the approver should know…" /></div>
        {formType && <FieldHelp>Goes to: {formType.chain.map((s) => s.name).join(" → ")}. Unanswered approvals escalate automatically after their SLA.</FieldHelp>}
      </>}
      <DrawerFooter onCancel={() => void closeForm()} submitLabel="Submit request" busy={formBusy} />
    </form></Drawer>

    {/* ---- Detail / decision drawer ---- */}
    <Drawer open={!!detail} title={detailTicket ? detailTicket.subject : ""} onClose={() => setDetail(null)}>
      {detailTicket && <>
        <div className="req-detail-meta">
          <span className={`badge ${statusBadge(detailTicket.status)}`}>{detailTicket.status}</span>
          <span className="badge blue">{detailTicket.request_type_name}</span>
          {detailTicket.department && <span className="badge gray">{detailTicket.department}</span>}
        </div>
        <p className="req-detail-people muted">Raised by {detailTicket.requester_name} · {fmt(detailTicket.created_at)}</p>
        {detailTicket.description && <p>{detailTicket.description}</p>}

        {Object.keys(detailTicket.payload ?? {}).length > 0 && <div className="req-payload">
          {Object.entries(detailTicket.payload).map(([k, v]) => <div className="kv" key={k}><b>{k.replace(/_/g, " ")}</b><span>{typeof v === "object" ? JSON.stringify(v) : String(v)}</span></div>)}
        </div>}

        <h3>Approval trail</h3>
        <ul className="req-trail">
          {(detail?.approvals ?? []).map((a) => <li key={a.id} className={a.status === "pending" ? (a.due_at && new Date(a.due_at) < new Date() ? "escalated" : "current") : a.status}>
            <div className="step-head"><b>{a.step_name}</b><span className={`badge ${approvalBadge(a.status)}`}>{a.status}</span>{a.approver_name && <span className="muted">{a.approver_name}</span>}</div>
            <div className="step-note">
              {a.status === "pending" ? <>SLA: {fmt(a.due_at)}{a.due_at && new Date(a.due_at) < new Date() ? " — overdue, will escalate" : ""}</> : <>{a.status === "approved" ? "Approved" : a.status === "rejected" ? "Rejected" : "Escalated"} {fmt(a.acted_at)}</>}
            </div>
            {a.comment && <div className="step-comment">{a.comment}</div>}
          </li>)}
          {detailTicket.status === "approved" && <li className="done"><div className="step-head"><b>Completed</b><span className="badge green">approved</span></div></li>}
        </ul>

        {isApprover && detailTicket.status === "submitted" && <>
          <h3>Your decision</h3>
          <div className="field-row">
            <div className="field"><label>Decision</label><select value={decision.which} onChange={(e) => setDecision({ ...decision, which: e.target.value as "approve" | "reject" })}><option value="approve">Approve</option><option value="reject">Reject</option></select></div>
          <div className="field"><label>Comment {decision.which === "reject" ? "(required for reject)" : "(optional)"}</label><input value={decision.comment} onChange={(e) => setDecision({ ...decision, comment: e.target.value })} placeholder="Note for the requester" /></div>
          </div>
          <div className="req-decision-actions">
            <button type="button" disabled={decisionBusy || (decision.which === "reject" && !decision.comment.trim())} onClick={() => void submitDecision(detailTicket.id)}>
              {decisionBusy ? "Saving…" : decision.which === "approve" ? "Approve request" : "Reject request"}
            </button>
          </div>
        </>}

        {isRequester && detailTicket.status === "submitted" && <div className="req-decision-actions">
          <button type="button" className="danger-btn" onClick={() => void cancelTicket(detailTicket)}>Cancel request</button>
        </div>}
        {isRequester && detailTicket.status === "approved" && <div className="req-decision-actions">
          <button type="button" onClick={() => void closeTicket(detailTicket)}>Mark as completed</button>
        </div>}
      </>}
    </Drawer>

    {/* ---- Request-type config drawer ---- */}
    <Drawer open={!!typeForm} title={typeForm?.id ? `Edit: ${typeForm.name}` : "New request type"} dirty={!!typeForm} onClose={() => { setTypeForm(null); }}><form onSubmit={saveType}>
      {typeForm && <>
        {!typeForm.id && <div className="field"><label>Key<span className="required-mark">*</span></label><input required pattern="[a-z0-9_\-]+" value={typeForm.key} onChange={(e) => setTypeForm({ ...typeForm, key: e.target.value.toLowerCase() })} placeholder="e.g. travel_ticket" /><FieldHelp>Lowercase letters, numbers, dashes and underscores. Cannot be changed later.</FieldHelp></div>}
        <div className="field-row">
          <div className="field"><label>Name<span className="required-mark">*</span></label><input required maxLength={120} value={typeForm.name} onChange={(e) => setTypeForm({ ...typeForm, name: e.target.value })} placeholder="e.g. Travel ticket booking" /></div>
          <div className="field"><label>Department</label><input maxLength={60} value={typeForm.department} onChange={(e) => setTypeForm({ ...typeForm, department: e.target.value })} placeholder="IT, HR, Finance…" /></div>
        </div>
        <div className="field"><label>Description</label><textarea rows={2} value={typeForm.description} onChange={(e) => setTypeForm({ ...typeForm, description: e.target.value })} placeholder="Shown to employees when they raise this request" /></div>
        <label className="bug-mine-toggle"><input type="checkbox" checked={typeForm.is_active} onChange={(e) => setTypeForm({ ...typeForm, is_active: e.target.checked })} /> Active (employees can raise this request)</label>

        <h3>Approval chain</h3>
        <FieldHelp>Each step names its approver and an SLA in hours. If the approver does not respond within the SLA, the request escalates to the next step automatically; the final approver gets a reminder every SLA window.</FieldHelp>
        <div className="req-chain-list">
          {typeForm.chain.map((s, i) => <div className="req-chain-step" key={i}>
            <div className="field"><label>Name</label><input required value={s.name} onChange={(e) => { const c = [...typeForm.chain]; c[i] = { ...s, name: e.target.value }; setTypeForm({ ...typeForm, chain: c }); }} placeholder="Manager approval" /></div>
            <div className="field"><label>SLA (hours)</label><input required type="number" min={1} max={720} value={s.sla_hours ?? 3} onChange={(e) => { const c = [...typeForm.chain]; c[i] = { ...s, sla_hours: Number(e.target.value) }; setTypeForm({ ...typeForm, chain: c }); }} /></div>
            <div className="field"><label>Approver</label>
              <select value={s.manager ? "manager" : s.role ? "role" : "user"} onChange={(e) => { const kind = e.target.value; const c = [...typeForm.chain]; c[i] = { name: s.name, sla_hours: s.sla_hours, manager: kind === "manager", role: kind === "role" ? (s.role ?? "hr_admin") : undefined, user_id: kind === "user" ? s.user_id ?? users[0]?.id ?? "" : undefined }; setTypeForm({ ...typeForm, chain: c }); }}>
                {APPROVER_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
              </select>
            </div>
            <div className="field">
              {!s.manager && <label>{s.role ? "Role" : "User"}</label>}
              {!s.manager && s.role && <select value={s.role} onChange={(e) => { const c = [...typeForm.chain]; c[i] = { ...s, role: e.target.value }; setTypeForm({ ...typeForm, chain: c }); }}>{BASE_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}</select>}
              {!s.manager && !s.role && <select value={s.user_id ?? ""} onChange={(e) => { const c = [...typeForm.chain]; c[i] = { ...s, user_id: e.target.value }; setTypeForm({ ...typeForm, chain: c }); }}>{users.map((u) => <option key={u.id} value={u.id}>{userName(u)}</option>)}</select>}
              {s.manager && <span className="muted" style={{ fontSize: 12, display: "block", paddingBottom: 8 }}>Resolved per requester</span>}
            </div>
            <button type="button" className="icon-btn" aria-label="Remove step" disabled={typeForm.chain.length <= 1} onClick={() => setTypeForm({ ...typeForm, chain: typeForm.chain.filter((_, j) => j !== i) })}>×</button>
          </div>)}
        </div>
        <button type="button" className="small req-row-add" disabled={typeForm.chain.length >= 6} onClick={() => setTypeForm({ ...typeForm, chain: [...typeForm.chain, { name: "", sla_hours: 3, manager: true }] })}>+ Add step</button>

        <h3>Form fields</h3>
        <FieldHelp>Shown in the raise form. Keys become the payload fields the approver sees.</FieldHelp>
        <div className="req-schema-list">
          {typeForm.form_schema.map((f, i) => <div className="req-schema-field" key={i}>
            <div className="field"><label>Key</label><input required pattern="[a-z0-9_]+" value={f.key} onChange={(e) => { const c = [...typeForm.form_schema]; c[i] = { ...f, key: e.target.value.toLowerCase() }; setTypeForm({ ...typeForm, form_schema: c }); }} placeholder="amount" /></div>
            <div className="field"><label>Label</label><input required value={f.label} onChange={(e) => { const c = [...typeForm.form_schema]; c[i] = { ...f, label: e.target.value }; setTypeForm({ ...typeForm, form_schema: c }); }} placeholder="Advance amount" /></div>
            <div className="field"><label>Type</label><select value={f.type} onChange={(e) => { const c = [...typeForm.form_schema]; c[i] = { ...f, type: e.target.value as FormField["type"] }; setTypeForm({ ...typeForm, form_schema: c }); }}><option value="text">Text</option><option value="number">Number</option><option value="date">Date</option><option value="select">Select</option></select></div>
            <div className="field">
              <label>Required</label>
              {f.type === "select"
                ? <input value={(f.options ?? []).join(", ")} onChange={(e) => { const c = [...typeForm.form_schema]; c[i] = { ...f, options: e.target.value.split(",").map((o) => o.trim()).filter(Boolean) }; setTypeForm({ ...typeForm, form_schema: c }); }} placeholder="opt1, opt2" />
                : <label className="bug-mine-toggle" style={{ paddingTop: 6 }}><input type="checkbox" checked={!!f.required} onChange={(e) => { const c = [...typeForm.form_schema]; c[i] = { ...f, required: e.target.checked }; setTypeForm({ ...typeForm, form_schema: c }); }} /> Required</label>}
            </div>
            <button type="button" className="icon-btn" aria-label="Remove field" onClick={() => setTypeForm({ ...typeForm, form_schema: typeForm.form_schema.filter((_, j) => j !== i) })}>×</button>
          </div>)}
        </div>
        <button type="button" className="small req-row-add" onClick={() => setTypeForm({ ...typeForm, form_schema: [...typeForm.form_schema, { key: "", label: "", type: "text", required: false }] })}>+ Add field</button>
      </>}
      <DrawerFooter onCancel={() => setTypeForm(null)} submitLabel={typeForm?.id ? "Save changes" : "Create request type"} busy={typeBusy} />
    </form></Drawer>
  </>;
}
