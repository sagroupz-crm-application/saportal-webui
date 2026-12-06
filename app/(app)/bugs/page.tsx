"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, getUser } from "@/lib/api";
import Drawer from "@/components/Drawer";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminTable from "@/components/admin/AdminTable";
import EmptyState from "@/components/admin/EmptyState";
import RowActions from "@/components/admin/RowActions";
import DrawerFooter from "@/components/admin/DrawerFooter";
import FieldHelp from "@/components/admin/FieldHelp";
import { confirmDialog } from "@/components/Confirm";
import { useUnsavedChanges } from "@/components/admin/useUnsavedChanges";

type BugStatus = "open" | "in_progress" | "resolved" | "closed";
type Severity = "low" | "medium" | "high" | "critical";

type BugReport = {
  id: string; title: string; description: string; module: string;
  severity: Severity; status: BugStatus; page_url: string;
  reporter_id: string; reporter_name: string;
  assignee_id: string | null; assignee_name: string;
  resolution_note: string; created_at: string; updated_at: string;
};

type BugComment = { id: string; body: string; author_id: string; author_name: string; created_at: string };

type BugDetail = BugReport & { comments: BugComment[] };

type UserOpt = { id: string; name?: string; first_name?: string; last_name?: string; employee_code?: string };

const MODULES = ["dashboard", "leads", "opportunities", "orders", "service-orders", "visits", "beat-plans", "attendance", "timesheets", "leaves", "payroll", "trips", "claims", "customers", "products", "reports", "collaboration", "notifications", "settings", "admin", "general"];
const SEVERITIES: Severity[] = ["low", "medium", "high", "critical"];
const STATUSES: BugStatus[] = ["open", "in_progress", "resolved", "closed"];
const TRIAGE_ROLES = ["super_admin", "manager", "hr_admin", "md"];

const EMPTY_FORM = { title: "", module: "general", severity: "medium" as Severity, description: "", page_url: "" };

const severityBadge = (s: Severity) => ({ low: "gray", medium: "blue", high: "amber", critical: "red" }[s]);
const statusBadge = (s: BugStatus) => ({ open: "blue", in_progress: "amber", resolved: "green", closed: "gray" }[s]);
const fmt = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

export default function BugsPage() {
  const user = getUser();
  const canTriage = !!user && TRIAGE_ROLES.includes(user.role);

  const [bugs, setBugs] = useState<BugReport[]>([]);
  const [users, setUsers] = useState<UserOpt[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState(""); const [severity, setSeverity] = useState(""); const [module, setModule] = useState(""); const [mine, setMine] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM); const [initial, setInitial] = useState(EMPTY_FORM); const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<BugDetail | null>(null);
  const [triage, setTriage] = useState<{ status: BugStatus; assignee_id: string; resolution_note: string }>({ status: "open", assignee_id: "", resolution_note: "" });
  const [triageBusy, setTriageBusy] = useState(false);
  const [comment, setComment] = useState(""); const [commentBusy, setCommentBusy] = useState(false);

  const dirty = showForm && JSON.stringify(form) !== JSON.stringify(initial);
  const guard = useUnsavedChanges(dirty);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (status) params.set("status", status);
      if (severity) params.set("severity", severity);
      if (module) params.set("module", module);
      if (mine) params.set("mine", "1");
      const res = await api<{ data: BugReport[] }>(`/api/v1/bug-reports${params.size ? `?${params}` : ""}`);
      setBugs(res.data);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load bug reports"); } finally { setLoading(false); }
  }, [status, severity, module, mine]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { api<{ data: UserOpt[] }>("/api/v1/users?limit=500").then((r) => setUsers(r.data)).catch(() => {}); }, []);

  const userName = (u: UserOpt) => u.name || `${u.first_name ?? ""} ${u.last_name ?? ""}`.trim() || u.employee_code || "User";

  function openForm() {
    const next = { ...EMPTY_FORM, page_url: typeof window !== "undefined" ? window.location.pathname : "" };
    setForm(next); setInitial(next); setShowForm(true); setError(null);
  }
  async function closeForm() { if (await guard()) setShowForm(false); }

  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      await api("/api/v1/bug-reports", { method: "POST", body: JSON.stringify({ title: form.title, module: form.module, severity: form.severity, description: form.description, page_url: form.page_url || undefined }) });
      setShowForm(false); setNotice("Bug reported. The team has been notified."); await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Report failed"); } finally { setBusy(false); }
  }

  async function openDetail(bug: BugReport) {
    try { const res = await api<{ data: BugReport; comments: BugComment[] }>(`/api/v1/bug-reports/${bug.id}`); const d: BugDetail = { ...res.data, comments: res.comments ?? [] }; setDetail(d); setTriage({ status: d.status, assignee_id: d.assignee_id ?? "", resolution_note: d.resolution_note ?? "" }); setComment(""); setError(null); }
    catch (e) { setError(e instanceof Error ? e.message : "Failed to open bug"); }
  }

  async function saveTriage() {
    if (!detail) return; setTriageBusy(true); setError(null);
    try {
      await api(`/api/v1/bug-reports/${detail.id}`, { method: "PATCH", body: JSON.stringify({ status: triage.status, assignee_id: triage.assignee_id || null, resolution_note: triage.resolution_note }) });
      setNotice("Bug updated."); await load(); await openDetail(detail);
    } catch (e) { setError(e instanceof Error ? e.message : "Update failed"); } finally { setTriageBusy(false); }
  }

  async function addComment() {
    if (!detail || !comment.trim()) return; setCommentBusy(true); setError(null);
    try { await api(`/api/v1/bug-reports/${detail.id}/comments`, { method: "POST", body: JSON.stringify({ body: comment.trim() }) }); setComment(""); await openDetail(detail); }
    catch (e) { setError(e instanceof Error ? e.message : "Comment failed"); } finally { setCommentBusy(false); }
  }

  async function remove(bug: BugReport) {
    if (!await confirmDialog({ title: `Delete "${bug.title}"?`, message: "The report and its comments will be hidden from the tracker.", impact: "Use this only for duplicate or invalid reports. Deleting cannot be undone from the UI.", typedConfirmation: "DELETE", confirmLabel: "Delete report", danger: true })) return;
    try { await api(`/api/v1/bug-reports/${bug.id}`, { method: "DELETE" }); setNotice("Bug report deleted."); if (detail?.id === bug.id) setDetail(null); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Delete failed"); }
  }

  const counts = useMemo(() => ({ total: bugs.length, open: bugs.filter((b) => b.status === "open").length, inProgress: bugs.filter((b) => b.status === "in_progress").length }), [bugs]);

  const columns = [
    { key: "title", header: "Bug", value: (b: BugReport) => `${b.title} ${b.description}`, render: (b: BugReport) => <div className="bug-cell"><button type="button" className="link-button bug-title" onClick={() => void openDetail(b)}><b>{b.title}</b></button><small className="muted">{b.description.length > 90 ? `${b.description.slice(0, 90)}…` : b.description}</small></div>, minWidth: 280 },
    { key: "module", header: "Module", value: (b: BugReport) => b.module, width: 130 },
    { key: "severity", header: "Severity", value: (b: BugReport) => b.severity, render: (b: BugReport) => <span className={`badge ${severityBadge(b.severity)}`}>{b.severity}</span>, width: 100 },
    { key: "status", header: "Status", value: (b: BugReport) => b.status, render: (b: BugReport) => <span className={`badge ${statusBadge(b.status)}`}>{b.status.replace("_", " ")}</span>, width: 110 },
    { key: "reporter_name", header: "Reported by", value: (b: BugReport) => b.reporter_name },
    { key: "assignee_name", header: "Assignee", value: (b: BugReport) => b.assignee_name, render: (b: BugReport) => b.assignee_name || <span className="muted">—</span> },
    { key: "created_at", header: "Reported", value: (b: BugReport) => b.created_at, render: (b: BugReport) => fmt(b.created_at), width: 150 },
    { key: "actions", header: "", value: () => "", sortable: false, filter: false, render: (b: BugReport) => <RowActions label={b.title} actions={[{ key: "view", label: "View", onClick: () => void openDetail(b) }]} menuActions={canTriage ? [{ key: "delete", label: "Delete", danger: true, onClick: () => void remove(b) }] : []} />, width: 130 },
  ];

  return <>
    <AdminPageHeader group="Workspace setup" title="Report & Bug" subtitle="Report application issues from any screen and track them to closure. Managers triage severity, assignee and status." action={<div className="page-actions"><button onClick={openForm}>+ Report bug</button></div>} />
    {error && <div className="error-banner" role="alert">{error}<button className="link-button" onClick={() => setError(null)}>Dismiss</button></div>}
    {notice && <div className="success-banner" role="status">{notice}<button className="link-button" onClick={() => setNotice(null)}>Dismiss</button></div>}

    <div className="toolbar bug-toolbar">
      <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
        <option value="">All statuses ({counts.total})</option>
        {STATUSES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
      </select>
      <select value={severity} onChange={(e) => setSeverity(e.target.value)} aria-label="Filter by severity">
        <option value="">All severities</option>
        {SEVERITIES.map((s) => <option key={s} value={s}>{s}</option>)}
      </select>
      <select value={module} onChange={(e) => setModule(e.target.value)} aria-label="Filter by module">
        <option value="">All modules</option>
        {MODULES.map((m) => <option key={m} value={m}>{m}</option>)}
      </select>
      <label className="bug-mine-toggle"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> My reports only</label>
    </div>

    {!loading && !bugs.length && <EmptyState icon="flag" title="No bug reports found" message="Report the first issue so the team can track and fix it." action={<button onClick={openForm}>+ Report bug</button>} />}
    {!!bugs.length && <AdminTable label="Bug reports" rows={bugs} rowKey={(b) => b.id} loading={loading} empty={<span />} columns={columns} />}

    <Drawer open={showForm} title="Report a bug" dirty={dirty} onClose={() => void closeForm()}><form onSubmit={save}>
      <div className="field"><label>Title<span className="required-mark">*</span></label><input required maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Short summary of the problem" /></div>
      <div className="field-row">
        <div className="field"><label>Module<span className="required-mark">*</span></label><select value={form.module} onChange={(e) => setForm({ ...form, module: e.target.value })}>{MODULES.map((m) => <option key={m} value={m}>{m}</option>)}</select></div>
        <div className="field"><label>Severity<span className="required-mark">*</span></label><select value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value as Severity })}>{SEVERITIES.map((s) => <option key={s} value={s}>{s}</option>)}</select></div>
      </div>
      <div className="field"><label>What happened?<span className="required-mark">*</span></label><textarea required minLength={10} rows={6} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Steps to reproduce, expected vs actual behaviour…" /><FieldHelp>Minimum 10 characters. The more detail, the faster the fix.</FieldHelp></div>
      <div className="field"><label>Page URL (optional)</label><input value={form.page_url} onChange={(e) => setForm({ ...form, page_url: e.target.value })} placeholder="/dashboard" /></div>
      <DrawerFooter onCancel={() => void closeForm()} submitLabel="Submit report" busy={busy} />
    </form></Drawer>

    <Drawer open={!!detail} title={detail ? detail.title : ""} onClose={() => setDetail(null)}>
      {detail && <>
        <div className="bug-detail-meta">
          <span className={`badge ${severityBadge(detail.severity)}`}>{detail.severity}</span>
          <span className={`badge ${statusBadge(detail.status)}`}>{detail.status.replace("_", " ")}</span>
          <span className="muted">module: {detail.module}{detail.page_url ? ` · ${detail.page_url}` : ""}</span>
        </div>
        <p className="bug-detail-description">{detail.description}</p>
        <p className="muted bug-detail-people">Reported by {detail.reporter_name} · {fmt(detail.created_at)}{detail.assignee_name ? ` · Assigned to ${detail.assignee_name}` : ""}</p>
        {detail.resolution_note && <div className="bug-resolution"><b>Resolution</b><p>{detail.resolution_note}</p></div>}

        {canTriage && <section className="bug-triage">
          <h3>Triage</h3>
          <div className="field-row">
            <div className="field"><label>Status</label><select value={triage.status} onChange={(e) => setTriage({ ...triage, status: e.target.value as BugStatus })}>{STATUSES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}</select></div>
            <div className="field"><label>Assignee</label><select value={triage.assignee_id} onChange={(e) => setTriage({ ...triage, assignee_id: e.target.value })}><option value="">Unassigned</option>{users.map((u) => <option key={u.id} value={u.id}>{userName(u)}</option>)}</select></div>
          </div>
          <div className="field"><label>Resolution note</label><textarea rows={3} value={triage.resolution_note} onChange={(e) => setTriage({ ...triage, resolution_note: e.target.value })} placeholder="What was done to fix it (shown when resolved)" /></div>
          <div className="workflow-inline-actions"><button type="button" className="small" disabled={triageBusy} onClick={() => void saveTriage()}>{triageBusy ? "Saving…" : "Save update"}</button></div>
        </section>}

        <section className="bug-comments">
          <h3>Comments ({detail.comments.length})</h3>
          {detail.comments.length === 0 && <p className="muted">No comments yet.</p>}
          {detail.comments.map((c) => <div className="bug-comment" key={c.id}><b>{c.author_name}</b><small className="muted"> · {fmt(c.created_at)}</small><p>{c.body}</p></div>)}
          <div className="field"><label>Add a comment</label><textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Update or ask a question…" /></div>
          <div className="workflow-inline-actions"><button type="button" className="small" disabled={commentBusy || !comment.trim()} onClick={() => void addComment()}>{commentBusy ? "Posting…" : "Post comment"}</button></div>
        </section>
      </>}
    </Drawer>
  </>;
}
