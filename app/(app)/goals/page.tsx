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

type GoalStatus = "draft" | "pending_head" | "pending_hr" | "active" | "rejected";
type Goal = {
  id: string; user_id: string; user_name: string; fy_year: string; title: string;
  description: string; category: string; target_value: number | null; unit: string;
  weightage_pct: number; status: GoalStatus;
  head_id: string | null; head_name: string; head_approved_at: string | null; head_comment: string;
  hr_id: string | null; hr_name: string; hr_approved_at: string | null; hr_comment: string;
  created_at: string; updated_at: string;
};
type Review = { id: string; quarter: number; marks: number; comments: string; reviewer_name: string; created_at: string };
type GoalDetail = Goal & { reviews: Review[] };
type UserOpt = { id: string; name?: string; first_name?: string; last_name?: string; employee_code?: string };
type PLREntry = { id: string; user_id: string; user_name: string; review_score: number | null; goals_count: number; plr_percent: number; current_gross: number; increment_amount: number; revised_gross: number; remarks: string };
type PLRCycle = { id: string; fy_year: string; name: string; status: string; entries: PLREntry[] };

const CATEGORIES = ["performance", "reward", "appraisal", "development"];
const STATUSES: GoalStatus[] = ["draft", "pending_head", "pending_hr", "active", "rejected"];
const MANAGER_ROLES = ["super_admin", "manager", "hr_admin", "md", "lead"];
const HR_ROLES = ["super_admin", "hr_admin", "md"];
const CURRENT_FY = "2026-27";

const statusBadge = (s: GoalStatus) => ({ draft: "gray", pending_head: "amber", pending_hr: "amber", active: "green", rejected: "red" }[s]);
const inr = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);
const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—");

const EMPTY_FORM = { user_id: "", fy_year: CURRENT_FY, title: "", description: "", category: "performance", target_value: "", unit: "", weightage_pct: "0", submit: true };

export default function GoalsPage() {
  const user = getUser();
  const isManager = !!user && MANAGER_ROLES.includes(user.role);
  const isHR = !!user && HR_ROLES.includes(user.role);

  const [goals, setGoals] = useState<Goal[]>([]);
  const [users, setUsers] = useState<UserOpt[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [fy, setFy] = useState(CURRENT_FY);
  const [status, setStatus] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM); const [initial, setInitial] = useState(EMPTY_FORM); const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<GoalDetail | null>(null);
  const [reviews, setReviews] = useState<Record<number, { marks: string; comments: string }>>({});
  const [reviewBusy, setReviewBusy] = useState(false);
  const [plr, setPlr] = useState<PLRCycle[]>([]);
  const [plrBusy, setPlrBusy] = useState(false);
  const [plrPct, setPlrPct] = useState("");

  const dirty = showForm && JSON.stringify(form) !== JSON.stringify(initial);
  const guard = useUnsavedChanges(dirty);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ fy_year: fy });
      if (status) params.set("status", status);
      const res = await api<{ data: Goal[] }>(`/api/v1/goals?${params}`);
      setGoals(res.data);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load goals"); } finally { setLoading(false); }
  }, [fy, status]);
  const loadPlr = useCallback(async () => {
    try { const res = await api<{ data: PLRCycle[] }>(`/api/v1/plr?fy_year=${fy}`); setPlr(res.data); } catch { setPlr([]); }
  }, [fy]);
  useEffect(() => { void load(); void loadPlr(); }, [load, loadPlr]);
  useEffect(() => { api<{ data: UserOpt[] }>("/api/v1/users?limit=500").then((r) => setUsers(r.data)).catch(() => {}); }, []);

  const userName = (u: UserOpt) => u.name || `${u.first_name ?? ""} ${u.last_name ?? ""}`.trim() || u.employee_code || "User";

  function openForm() {
    // Goals are self-set: default the new goal to the signed-in user. Managers
    // can still switch the employee to a reportee in the picker below.
    const seeded = { ...EMPTY_FORM, user_id: user?.id ?? "" };
    setForm(seeded); setInitial(seeded); setShowForm(true); setError(null);
  }
  async function closeForm() { if (await guard()) setShowForm(false); }

  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      await api("/api/v1/goals", { method: "POST", body: JSON.stringify({
        user_id: form.user_id, fy_year: form.fy_year, title: form.title, description: form.description,
        category: form.category, target_value: form.target_value ? Number(form.target_value) : null,
        unit: form.unit, weightage_pct: Number(form.weightage_pct || 0), submit: form.submit,
      }) });
      setShowForm(false); setNotice("Goal saved."); await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Save failed"); } finally { setBusy(false); }
  }

  async function openDetail(goal: Goal) {
    try {
      const res = await api<{ data: Goal; reviews: Review[] }>(`/api/v1/goals/${goal.id}`);
      const d: GoalDetail = { ...res.data, reviews: res.reviews ?? [] };
      setDetail(d);
      const map: Record<number, { marks: string; comments: string }> = {};
      for (let q = 1; q <= 4; q++) map[q] = { marks: "", comments: "" };
      for (const r of d.reviews) map[r.quarter] = { marks: String(r.marks), comments: r.comments };
      setReviews(map);
      setError(null);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to open goal"); }
  }

  async function submitGoal(g: Goal) {
    try { await api(`/api/v1/goals/${g.id}`, { method: "PATCH", body: JSON.stringify({ action: "submit" }) }); setNotice("Goal submitted for head approval."); await load(); if (detail?.id === g.id) await openDetail(g); }
    catch (e) { setError(e instanceof Error ? e.message : "Submit failed"); }
  }

  async function decide(step: "head" | "hr", approve: boolean) {
    if (!detail) return;
    if (!approve && !await confirmDialog({ title: "Reject this goal?", message: `The goal "${detail.title}" will go back to draft for correction.`, impact: "The owner can edit and resubmit after rejection.", confirmLabel: "Reject goal", danger: true })) return;
    try {
      await api(`/api/v1/goals/${detail.id}/${step}-approve`, { method: "POST", body: JSON.stringify({ approve, comment: "" }) });
      setNotice(approve ? `Goal ${step === "head" ? "approved by head — sent to HR" : "approved by HR — now active"}.` : "Goal rejected.");
      await load(); await openDetail(detail);
    } catch (e) { setError(e instanceof Error ? e.message : "Decision failed"); }
  }

  async function saveReview(q: number) {
    if (!detail) return;
    const r = reviews[q]; if (!r) return;
    setReviewBusy(true); setError(null);
    try {
      await api(`/api/v1/goals/${detail.id}/reviews/${q}`, { method: "PUT", body: JSON.stringify({ marks: Number(r.marks), comments: r.comments }) });
      setNotice(`Q${q} review saved.`); await openDetail(detail); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Review save failed"); } finally { setReviewBusy(false); }
  }

  async function generatePlr() {
    setPlrBusy(true); setError(null);
    try {
      await api("/api/v1/plr/generate", { method: "POST", body: JSON.stringify({ fy_year: fy, plr_percent: plrPct ? Number(plrPct) : undefined }) });
      setNotice("PLR generated from quarterly review scores."); await loadPlr();
    } catch (e) { setError(e instanceof Error ? e.message : "PLR generation failed"); } finally { setPlrBusy(false); }
  }

  const canActHead = (g: Goal) => g.status === "pending_head" && isManager && (g.head_id === user?.id || isHR);
  const canActHR = (g: Goal) => g.status === "pending_hr" && isHR;

  const columns = [
    { key: "title", header: "Goal", value: (g: Goal) => `${g.title} ${g.description}`, render: (g: Goal) => <div className="bug-cell"><button type="button" className="link-button bug-title" onClick={() => void openDetail(g)}><b>{g.title}</b></button><small className="muted">{g.user_name} · {g.category} · weight {g.weightage_pct}%</small></div>, minWidth: 280 },
    { key: "fy_year", header: "FY", value: (g: Goal) => g.fy_year, width: 90 },
    { key: "target", header: "Target", value: (g: Goal) => g.target_value ?? 0, render: (g: Goal) => g.target_value == null ? <span className="muted">—</span> : <>{Number(g.target_value).toLocaleString("en-IN")} {g.unit}</>, width: 130 },
    { key: "status", header: "Status", value: (g: Goal) => g.status, render: (g: Goal) => <span className={`badge ${statusBadge(g.status)}`}>{g.status.replace("_", " ")}</span>, width: 120 },
    { key: "head_name", header: "Head", value: (g: Goal) => g.head_name, render: (g: Goal) => g.head_name || <span className="muted">—</span> },
    { key: "hr_name", header: "HR", value: (g: Goal) => g.hr_name, render: (g: Goal) => g.hr_name || <span className="muted">—</span> },
    { key: "actions", header: "", value: () => "", sortable: false, filter: false, render: (g: Goal) => <RowActions label={g.title} actions={[{ key: "view", label: "View", onClick: () => void openDetail(g) }].concat(g.status === "draft" || g.status === "rejected" ? [{ key: "submit", label: "Submit", onClick: () => void submitGoal(g) }] : [])} menuActions={[]} />, width: 150 },
  ];

  const cycle = plr[0];

  return <>
    <AdminPageHeader group="People & access" title="Goals & Appraisal" subtitle="Every individual sets their own goals for appraisal and upgradation. The reporting head and HR approve them, each quarter is reviewed with marks and comments, and HR generates PLR salary revisions from the scores." action={<div className="page-actions"><button onClick={openForm}>+ Set my goal</button></div>} />
    {error && <div className="error-banner" role="alert">{error}<button className="link-button" onClick={() => setError(null)}>Dismiss</button></div>}
    {notice && <div className="success-banner" role="status">{notice}<button className="link-button" onClick={() => setNotice(null)}>Dismiss</button></div>}

    <div className="toolbar bug-toolbar">
      <select value={fy} onChange={(e) => setFy(e.target.value)} aria-label="Financial year">
        {[CURRENT_FY, "2027-28", "2025-26"].map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
      <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
        <option value="">All statuses</option>
        {STATUSES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
      </select>
    </div>

    {!loading && !goals.length && <EmptyState icon="flag" title="No goals for this filter" message="Set your own goal — it goes to your reporting head and then HR for approval." action={<button onClick={openForm}>+ Set my goal</button>} />}
    {!!goals.length && <AdminTable label="Goals" rows={goals} rowKey={(g) => g.id} loading={loading} empty={<span />} columns={columns} />}

    {isHR && <section className="goal-plr">
      <h2>PLR — Performance Linked Reward</h2>
      <div className="toolbar bug-toolbar">
        <label className="bug-mine-toggle">Reward % (blank = use review score)<input type="number" min="0" max="100" step="0.1" value={plrPct} onChange={(e) => setPlrPct(e.target.value)} placeholder="auto" style={{ width: 90 }} /></label>
        <button onClick={() => void generatePlr()} disabled={plrBusy}>{plrBusy ? "Generating…" : "Generate PLR for " + fy}</button>
      </div>
      {!cycle?.entries.length && <p className="muted">No PLR generated yet for {fy}. Generation uses the average of all quarterly review marks across active goals and applies it as the reward percentage on each user's current gross salary.</p>}
      {!!cycle?.entries.length && <AdminTable label="PLR entries" rows={cycle.entries} rowKey={(e) => e.id} loading={false} empty={<span />} columns={[
        { key: "user_name", header: "Employee", value: (e: PLREntry) => e.user_name },
        { key: "review_score", header: "Review score", value: (e: PLREntry) => e.review_score ?? 0, render: (e: PLREntry) => e.review_score == null ? "—" : `${e.review_score} (${e.goals_count} goals)` },
        { key: "plr_percent", header: "PLR %", value: (e: PLREntry) => e.plr_percent, render: (e: PLREntry) => <b>{e.plr_percent}%</b> },
        { key: "current_gross", header: "Current gross", value: (e: PLREntry) => e.current_gross, render: (e: PLREntry) => inr(e.current_gross) },
        { key: "increment", header: "Increment", value: (e: PLREntry) => e.increment_amount, render: (e: PLREntry) => <span className="badge green">+ {inr(e.increment_amount)}</span> },
        { key: "revised", header: "Revised gross", value: (e: PLREntry) => e.revised_gross, render: (e: PLREntry) => inr(e.revised_gross) },
      ]} />}
    </section>}

    <Drawer open={showForm} title="Set my goal" dirty={dirty} onClose={() => void closeForm()}><form onSubmit={save}>
      {isManager ? (
        <div className="field"><label>Employee<span className="required-mark">*</span></label><select required value={form.user_id} onChange={(e) => setForm({ ...form, user_id: e.target.value })}><option value="">Select employee</option>{users.map((u) => <option key={u.id} value={u.id}>{userName(u)}{u.id === user?.id ? " (me)" : ""}</option>)}</select><FieldHelp>Goals are normally self-set; as a manager you can also draft one for a reportee.</FieldHelp></div>
      ) : (
        <div className="field"><label>Employee</label><input value={user ? userName({ id: user.id, name: user.name }) : "Me"} disabled readOnly /><FieldHelp>This goal is for you — individuals set their own goals for appraisal and upgradation.</FieldHelp></div>
      )}
      <div className="field-row">
        <div className="field"><label>Financial year<span className="required-mark">*</span></label><select value={form.fy_year} onChange={(e) => setForm({ ...form, fy_year: e.target.value })}>{[CURRENT_FY, "2027-28", "2025-26"].map((y) => <option key={y} value={y}>{y}</option>)}</select></div>
        <div className="field"><label>Category</label><select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></div>
      </div>
      <div className="field"><label>Goal title<span className="required-mark">*</span></label><input required maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Achieve 1 Cr new business closures" /></div>
      <div className="field"><label>Description</label><textarea rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="What success looks like, how it is measured…" /></div>
      <div className="field-row">
        <div className="field"><label>Target value</label><input type="number" min="0" step="0.01" value={form.target_value} onChange={(e) => setForm({ ...form, target_value: e.target.value })} /></div>
        <div className="field"><label>Unit</label><input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="INR / count / percent" /></div>
        <div className="field"><label>Weightage %</label><input type="number" min="0" max="100" step="0.5" value={form.weightage_pct} onChange={(e) => setForm({ ...form, weightage_pct: e.target.value })} /></div>
      </div>
      <label className="bug-mine-toggle"><input type="checkbox" checked={form.submit} onChange={(e) => setForm({ ...form, submit: e.target.checked })} /> Submit for head approval immediately</label>
      <FieldHelp>Approval chain: employee's head (manager) first, then HR. Once active, the goal is reviewed every quarter with marks and comments.</FieldHelp>
      <DrawerFooter onCancel={() => void closeForm()} submitLabel="Save goal" busy={busy} />
    </form></Drawer>

    <Drawer open={!!detail} title={detail ? detail.title : ""} onClose={() => setDetail(null)}>
      {detail && <>
        <div className="bug-detail-meta">
          <span className={`badge ${statusBadge(detail.status)}`}>{detail.status.replace("_", " ")}</span>
          <span className="muted">{detail.user_name} · FY {detail.fy_year} · {detail.category} · weight {detail.weightage_pct}%</span>
        </div>
        {detail.description && <p className="bug-detail-description">{detail.description}</p>}
        {detail.target_value != null && <p><b>Target:</b> {Number(detail.target_value).toLocaleString("en-IN")} {detail.unit}</p>}

        <section className="bug-triage">
          <h3>Approval trail</h3>
          <p className="muted">Head: {detail.head_name || "—"} {detail.head_approved_at ? `· approved ${fmtDate(detail.head_approved_at)}` : ""}{detail.head_comment ? ` · "${detail.head_comment}"` : ""}</p>
          <p className="muted">HR: {detail.hr_name || "—"} {detail.hr_approved_at ? `· approved ${fmtDate(detail.hr_approved_at)}` : ""}{detail.hr_comment ? ` · "${detail.hr_comment}"` : ""}</p>
          {(canActHead(detail) || canActHR(detail)) && <div className="workflow-inline-actions">
            {canActHead(detail) && <><button type="button" className="small" onClick={() => void decide("head", true)}>Approve as head</button><button type="button" className="small danger" onClick={() => void decide("head", false)}>Reject</button></>}
            {canActHR(detail) && <><button type="button" className="small" onClick={() => void decide("hr", true)}>Approve as HR</button><button type="button" className="small danger" onClick={() => void decide("hr", false)}>Reject</button></>}
          </div>}
        </section>

        <section className="bug-comments">
          <h3>Quarterly reviews</h3>
          {[1, 2, 3, 4].map((q) => {
            const existing = detail.reviews.find((r) => r.quarter === q);
            const r = reviews[q] ?? { marks: "", comments: "" };
            return <div className="goal-review" key={q}>
              <div className="goal-review-head"><b>Q{q}</b>{existing && <span className="muted"> · {existing.reviewer_name} · {fmtDate(existing.created_at)}</span>}{existing && <span className={`badge ${existing.marks >= 75 ? "green" : existing.marks >= 50 ? "amber" : "red"}`}>{existing.marks}</span>}</div>
              <div className="field-row">
                <div className="field"><label>Marks (0–100)</label><input type="number" min="0" max="100" step="0.5" value={r.marks} onChange={(e) => setReviews({ ...reviews, [q]: { ...r, marks: e.target.value } })} /></div>
              </div>
              <div className="field"><label>Comments</label><textarea rows={2} value={r.comments} onChange={(e) => setReviews({ ...reviews, [q]: { ...r, comments: e.target.value } })} placeholder="Quarterly feedback, evidence, next-quarter expectations…" /></div>
              <div className="workflow-inline-actions"><button type="button" className="small" disabled={reviewBusy || r.marks === ""} onClick={() => void saveReview(q)}>Save Q{q}</button></div>
            </div>;
          })}
        </section>
      </>}
    </Drawer>
  </>;
}
