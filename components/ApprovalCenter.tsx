"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, CheckCheck, Clock3, ExternalLink, Inbox, RefreshCw, X } from "lucide-react";
import { api } from "@/lib/api";
import Drawer from "@/components/Drawer";
import { mondayOf } from "@/lib/date";

type Source = "workflow" | "attendance" | "leave" | "regularization" | "visit" | "beat" | "timesheet" | "trip" | "claim" | "opportunity" | "stage";
type ApprovalItem = {
  key: string; id: string; source: Source; title: string; requester: string; summary: string;
  createdAt?: string; href: string; stage?: string; workflowStep?: number; status?: string;
  userId?: string; weekStart?: string;
};
type List<T> = { data: T[] };
type WorkflowTask = { id: string; instance_id: string; record_id: string; subject: string; step_label: string; requester_name: string; due_at?: string; branch_key?: string; delegated_from_name?: string };
type Attendance = { id: string; user_name: string; day: string; work_mode: string; approval: string; work_description?: string };
type Leave = { id: string; user_name: string; leave_type: string; from_day: string; to_day: string; days: number; reason?: string; workflow_step: number };
type Regularization = { id: string; user_name: string; day: string; work_mode: string; reason?: string };
type Visit = { id: string; user_name: string; mode: string; purpose?: string; km: number; created_at: string };
type Beat = { id: string; user_name: string; week_start: string; total_items: number; items: { start_at?: string; day: string }[] };
type TimeEntry = { id: string; user_id: string; user_name: string; work_date: string; hours: number; status: string; submission_id?: string; can_approve: boolean; workflow_step: number };
type Trip = { id: string; user_name: string; title: string; destination?: string; start_date: string; end_date: string; status: string; total_amount: number; workflow_step: number; can_approve: boolean };
type Claim = { id: string; user_name: string; period_start: string; period_end: string; total_amount: number; status: string; workflow_step: number; created_at: string };
type Opportunity = { id: string; opportunity_number: string; name: string; target_value: number; approval_level: string; requester_name?: string; salesperson_name?: string; created_at: string };
type StageRequest = { id: string; project_name: string; requested_by?: string; requester_name?: string; from_stage?: string; to_stage?: string; remark?: string; created_at: string };

const sourceLabels: Record<Source, string> = {
  workflow: "Workflow", attendance: "Attendance", leave: "Leave", regularization: "Regularization",
  visit: "Field visit", beat: "Beat plan", timesheet: "Timesheet", trip: "Travel", claim: "Expense claim",
  opportunity: "Opportunity", stage: "Stage change",
};
const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value || 0);
const day = (value?: string) => value ? new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
const when = (value?: string) => value ? new Date(value).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "Pending";
const text = (value: string) => value.replaceAll("_", " ");
async function optional<T>(request: Promise<T>): Promise<T | null> { try { return await request; } catch { return null; } }

export default function ApprovalCenter({ userId }: { userId: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ApprovalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<"all" | Source>("all");
  const [decision, setDecision] = useState<{ key: string; action: "approve" | "reject" } | null>(null);
  const [comment, setComment] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [partialFailure, setPartialFailure] = useState(false);

  const load = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true); else setRefreshing(true);
    const results = await Promise.all([
      optional(api<List<{ subject: string; label: string }>>("/api/v1/workflow-subjects")),
      optional(api<List<WorkflowTask>>("/api/v1/workflows/tasks/my?status=open")),
      optional(api<{ data: Attendance[]; stage: string }>("/api/v1/attendance/pending")),
      optional(api<{ stage: string; requests: Leave[]; regularizations: Regularization[] }>("/api/v1/leaves/pending")),
      optional(api<List<Visit>>("/api/v1/visits?status=pending_approval")),
      optional(api<List<Beat>>("/api/v1/beat-plans/pending")),
      optional(api<List<TimeEntry>>("/api/v1/timesheets?limit=500")),
      optional(api<List<Trip>>("/api/v1/trips?status=submitted")),
      optional(api<List<Claim>>("/api/v1/claims?pending_for_me=1")),
      optional(api<List<Opportunity>>("/api/v1/opportunity-approvals")),
      optional(api<List<StageRequest>>("/api/v1/stage-requests?status=pending")),
    ]);
    const [subjects, tasks, attendance, leaves, visits, beats, timesheets, trips, claims, opportunities, stages] = results;
    const direct: ApprovalItem[] = [];
    for (const row of attendance?.data ?? []) direct.push({ key: `attendance:${row.id}`, id: row.id, source: "attendance", title: `${text(row.work_mode)} attendance`, requester: row.user_name, summary: `${day(row.day)}${row.work_description ? ` · ${row.work_description}` : ""}`, createdAt: row.day, href: "/attendance", stage: row.approval || attendance?.stage });
    for (const row of leaves?.requests ?? []) direct.push({ key: `leave:${row.id}`, id: row.id, source: "leave", title: `${row.leave_type} leave`, requester: row.user_name, summary: `${day(row.from_day)} → ${day(row.to_day)} · ${row.days} day${row.days === 1 ? "" : "s"}${row.reason ? ` · ${row.reason}` : ""}`, createdAt: row.from_day, href: "/leaves", stage: leaves?.stage, workflowStep: row.workflow_step });
    for (const row of leaves?.regularizations ?? []) direct.push({ key: `regularization:${row.id}`, id: row.id, source: "regularization", title: "Attendance regularization", requester: row.user_name, summary: `${day(row.day)} · ${text(row.work_mode)}${row.reason ? ` · ${row.reason}` : ""}`, createdAt: row.day, href: "/leaves", stage: leaves?.stage });
    for (const row of visits?.data ?? []) direct.push({ key: `visit:${row.id}`, id: row.id, source: "visit", title: row.purpose || "Field visit", requester: row.user_name, summary: `${text(row.mode)} · ${Number(row.km || 0).toFixed(1)} km`, createdAt: row.created_at, href: "/visits" });
    for (const row of beats?.data ?? []) direct.push({ key: `beat:${row.id}`, id: row.id, source: "beat", title: "Weekly Beat schedule", requester: row.user_name, summary: `Week of ${day(row.week_start)} · ${row.total_items} customer visit${row.total_items === 1 ? "" : "s"}`, createdAt: row.items?.[0]?.start_at ?? row.items?.[0]?.day ?? row.week_start, href: "/beat-plans" });
    const weeks = new Map<string, ApprovalItem & { hours: number; entries: number }>();
    for (const row of timesheets?.data ?? []) {
      if (row.status !== "submitted" || !row.can_approve || !row.submission_id || row.user_id === userId) continue;
      const current = weeks.get(row.submission_id) ?? { key: `timesheet:${row.submission_id}`, id: row.submission_id, source: "timesheet" as const, title: "Weekly timesheet", requester: row.user_name, summary: "", createdAt: row.work_date, href: "/timesheets", userId: row.user_id, weekStart: mondayOf(row.work_date), workflowStep: row.workflow_step, hours: 0, entries: 0 };
      current.hours += Number(row.hours || 0); current.entries += 1;
      weeks.set(row.submission_id, current);
    }
    for (const row of weeks.values()) { row.title = `Timesheet · week of ${day(row.weekStart)}`; row.summary = `${row.entries} entr${row.entries === 1 ? "y" : "ies"} · ${row.hours.toFixed(2)} hours`; direct.push(row); }
    for (const row of trips?.data ?? []) if (row.can_approve && row.status === "submitted") direct.push({ key: `trip:${row.id}`, id: row.id, source: "trip", title: row.title, requester: row.user_name, summary: `${row.destination ? `${row.destination} · ` : ""}${day(row.start_date)} → ${day(row.end_date)} · ${money(row.total_amount)}`, createdAt: row.start_date, href: "/trips", workflowStep: row.workflow_step, status: row.status });
    for (const row of claims?.data ?? []) direct.push({ key: `claim:${row.id}`, id: row.id, source: "claim", title: "Expense reimbursement", requester: row.user_name, summary: `${day(row.period_start)} → ${day(row.period_end)} · ${money(row.total_amount)}`, createdAt: row.created_at, href: "/claims", workflowStep: row.workflow_step, status: row.status });
    for (const row of opportunities?.data ?? []) direct.push({ key: `opportunity:${row.id}`, id: row.id, source: "opportunity", title: row.name, requester: row.requester_name ?? row.salesperson_name ?? "Sales team", summary: `${row.opportunity_number} · ${money(row.target_value)} · ${text(row.approval_level)}`, createdAt: row.created_at, href: "/opportunities" });
    for (const row of stages?.data ?? []) if (row.requested_by !== userId) direct.push({ key: `stage:${row.id}`, id: row.id, source: "stage", title: row.project_name, requester: row.requester_name ?? "Opportunity owner", summary: `${row.from_stage ?? "Current stage"} → ${row.to_stage ?? "Requested stage"}${row.remark ? ` · ${row.remark}` : ""}`, createdAt: row.created_at, href: "/opportunities" });

    const directIds = new Set(direct.map((item) => item.id));
    const labels = new Map((subjects?.data ?? []).map((subject) => [subject.subject, subject.label]));
    const workflowItems: ApprovalItem[] = (tasks?.data ?? []).filter((row) => !directIds.has(row.record_id)).map((row) => ({ key: `workflow:${row.id}`, id: row.id, source: "workflow", title: labels.get(row.subject) ?? text(row.subject), requester: row.requester_name, summary: `${row.step_label}${row.branch_key ? ` · ${row.branch_key}` : ""}${row.delegated_from_name ? ` · Delegated by ${row.delegated_from_name}` : ""} · ${row.due_at ? `Due ${when(row.due_at)}` : "No deadline"}`, createdAt: row.due_at, href: `/workflows?tab=inbox&instance=${row.instance_id}` }));
    setItems([...direct, ...workflowItems].sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? "")));
    setPartialFailure(results.slice(1).some((result) => result === null));
    setLoading(false); setRefreshing(false);
  }, [userId]);

  useEffect(() => {
    void load();
    const refresh = () => { if (document.visibilityState === "visible") void load(false); };
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    window.addEventListener("approvals-changed", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); window.removeEventListener("approvals-changed", refresh); };
  }, [load]);
  useEffect(() => { setOpen(false); setDecision(null); }, [pathname]);

  const sources = useMemo(() => [...new Set(items.map((item) => item.source))], [items]);
  const visible = filter === "all" ? items : items.filter((item) => item.source === filter);
  const countLabel = items.length > 99 ? "99+" : String(items.length);

  function choose(item: ApprovalItem, action: "approve" | "reject") {
    setError(""); setNotice(""); setComment(""); setDecision({ key: item.key, action });
  }
  async function submitDecision(item: ApprovalItem, action: "approve" | "reject") {
    if (action === "reject" && !comment.trim()) { setError("Enter a reason before rejecting this request."); return; }
    setBusyKey(item.key); setError(""); setNotice("");
    const remarks = comment.trim() || undefined;
    try {
      if (item.source === "workflow") await api(`/api/v1/workflows/tasks/${item.id}/decision`, { method: "POST", body: JSON.stringify({ action, comment: remarks ?? "" }) });
      else if (item.source === "attendance") await api(`/api/v1/daily-logs/${item.id}/${item.stage === "pending_lead" ? "lead-decision" : "hr-decision"}`, { method: "POST", body: JSON.stringify({ action, remarks: remarks ?? null }) });
      else if (item.source === "leave") await api(item.workflowStep ? `/api/v1/leaves/requests/${item.id}/workflow` : `/api/v1/leaves/requests/${item.id}/${item.stage === "pending_lead" ? "lead" : "hr"}`, { method: "POST", body: JSON.stringify({ action, remarks: remarks ?? null }) });
      else if (item.source === "regularization") await api(`/api/v1/leaves/regularizations/${item.id}/${item.stage === "pending_lead" ? "lead" : "hr"}`, { method: "POST", body: JSON.stringify({ action, remarks: remarks ?? null }) });
      else if (item.source === "visit") await api(`/api/v1/visits/${item.id}/${action === "approve" ? "approve" : "reject"}`, { method: "POST", body: JSON.stringify({ remarks }) });
      else if (item.source === "beat") await api(`/api/v1/beat-plans/${item.id}/decision`, { method: "POST", body: JSON.stringify({ action, remarks: remarks ?? null }) });
      else if (item.source === "timesheet") await api("/api/v1/timesheets/decide", { method: "POST", body: JSON.stringify({ user_id: item.userId, week_start: item.weekStart, action, remarks }) });
      else if (item.source === "trip") await api(`/api/v1/trips/${item.id}/decision`, { method: "POST", body: JSON.stringify({ action, remarks: remarks ?? "" }) });
      else if (item.source === "claim") await api(item.workflowStep ? `/api/v1/claims/${item.id}/workflow-decision` : `/api/v1/claims/${item.id}/tier${item.status === "submitted" ? 1 : 2}-decision`, { method: "POST", body: JSON.stringify({ approve: action === "approve", remarks }) });
      else if (item.source === "opportunity") await api(`/api/v1/opportunity-approvals/${item.id}/decide`, { method: "POST", body: JSON.stringify({ decision: action === "approve" ? "approved" : "rejected", note: remarks }) });
      else if (item.source === "stage") await api(`/api/v1/stage-requests/${item.id}/decide`, { method: "POST", body: JSON.stringify({ decision: action === "approve" ? "approved" : "rejected" }) });
      setNotice(`${item.title} ${action === "approve" ? "approved" : "rejected"}.`); setDecision(null); setComment("");
      await load(false);
      window.dispatchEvent(new Event("approval-decision-recorded"));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The decision could not be recorded."); }
    finally { setBusyKey(""); }
  }

  return <>
    {!open && <button type="button" className="approval-rail" onClick={() => { setOpen(true); void load(false); }} aria-label={`Open approvals, ${items.length} pending`}>
      <CheckCheck size={18} /><span>Approvals</span><strong aria-live="polite">{countLabel}</strong>
    </button>}
    <Drawer open={open} title="Pending approvals" className="approval-drawer" onClose={() => { setOpen(false); setDecision(null); }}>
      <div className="approval-center">
        <div className="approval-center-toolbar">
          <div><strong>{items.length}</strong><span>request{items.length === 1 ? "" : "s"} waiting for you</span></div>
          <select aria-label="Filter approval type" value={filter} onChange={(event) => { setFilter(event.target.value as "all" | Source); setDecision(null); }}>
            <option value="all">All types · {items.length}</option>
            {sources.map((source) => <option key={source} value={source}>{sourceLabels[source]} · {items.filter((item) => item.source === source).length}</option>)}
          </select>
          <button type="button" className="icon-button" aria-label="Refresh approvals" title="Refresh approvals" disabled={refreshing} onClick={() => void load(false)}><RefreshCw size={16} className={refreshing ? "spinning" : ""} /></button>
        </div>
        {partialFailure && <div className="approval-queue-warning" role="status">Some queues are unavailable. The available approvals are still shown.</div>}
        {error && <div className="approval-center-message error" role="alert">{error}</div>}
        {notice && <div className="approval-center-message success" role="status">{notice}</div>}
        <div className="approval-center-list">
          {loading && <div className="approval-center-empty"><RefreshCw className="spinning" size={22} /><p>Loading your approval queues…</p></div>}
          {!loading && !visible.length && <div className="approval-center-empty"><Inbox size={28} /><h3>{items.length ? "No requests in this filter" : "You’re all caught up"}</h3><p>{items.length ? "Choose another approval type." : "New requests assigned to you will appear here automatically."}</p></div>}
          {!loading && visible.map((item) => <article className={`approval-card ${decision?.key === item.key ? "reviewing" : ""}`} key={item.key}>
            <div className="approval-card-top"><span>{sourceLabels[item.source]}</span><time><Clock3 size={11} />{when(item.createdAt)}</time></div>
            <h3>{item.title}</h3>
            <p className="approval-requester">Requested by <strong>{item.requester}</strong></p>
            <p className="approval-summary">{item.summary}</p>
            <div className="approval-card-actions">
              {item.source !== "workflow" && <Link href={item.href} onClick={() => setOpen(false)}>Open source <ExternalLink size={12} /></Link>}
              <div><button type="button" className="small ghost" disabled={busyKey === item.key} onClick={() => choose(item, "reject")}><X size={13} /> Reject</button><button type="button" className="small" disabled={busyKey === item.key} onClick={() => choose(item, "approve")}><Check size={13} /> Approve</button></div>
            </div>
            {decision?.key === item.key && <form className="approval-decision" onSubmit={(event) => { event.preventDefault(); void submitDecision(item, decision.action); }}>
              <label htmlFor={`comment-${item.key}`}>{decision.action === "approve" ? "Approval remarks (optional)" : "Rejection reason"}</label>
              <textarea id={`comment-${item.key}`} autoFocus rows={2} maxLength={4000} required={decision.action === "reject"} placeholder={decision.action === "approve" ? "Add context for the requester…" : "Explain why this request is rejected…"} value={comment} onChange={(event) => setComment(event.target.value)} />
              <div><button type="button" className="small ghost" onClick={() => setDecision(null)}>Cancel</button><button type="submit" className={`small ${decision.action === "reject" ? "danger" : ""}`} disabled={busyKey === item.key}>{busyKey === item.key ? "Recording…" : decision.action === "approve" ? "Confirm approval" : "Confirm rejection"}</button></div>
            </form>}
          </article>)}
        </div>
      </div>
    </Drawer>
  </>;
}
