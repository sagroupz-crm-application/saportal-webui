"use client";

import { useEffect, useMemo, useState } from "react";
import { Clock3, Plus, TimerReset } from "lucide-react";
import { api, badge, getUser } from "@/lib/api";
import Drawer from "@/components/Drawer";
import DataGrid from "@/components/grid/DataGrid";
import { mondayOf } from "@/lib/date";
import { durationBetween, formatDateTime, formatMinutes, fromLocalInput, toLocalInput, type BeatTask, type Option, type TimesheetEntry } from "@/lib/beat";
import "./timesheets.css";

type ApprovalEvent = { step_order: number; step_label?: string; actor_name?: string; action: string; remarks?: string; created_at: string };
type Submission = { id: string; status: string; workflow_step: number; total_hours: number; approval_history: ApprovalEvent[] };
type TimeForm = { project_id: string; task_id: string; started_at: string; ended_at: string; break_minutes: number; description: string };

export default function TimesheetsPage() {
  const [entries, setEntries] = useState<TimesheetEntry[]>([]); const [projects, setProjects] = useState<Option[]>([]); const [tasks, setTasks] = useState<BeatTask[]>([]);
  const [error, setError] = useState(""); const [showForm, setShowForm] = useState(false); const [editing, setEditing] = useState<TimesheetEntry | null>(null);
  const [history, setHistory] = useState<Submission | null>(null); const [busy, setBusy] = useState(false);
  const now = new Date(); const earlier = new Date(now.getTime() - 3600000);
  const blank = (): TimeForm => ({ project_id: "", task_id: "", started_at: toLocalInput(earlier), ended_at: toLocalInput(now), break_minutes: 0, description: "" });
  const [form, setForm] = useState<TimeForm>(blank);
  const [editForm, setEditForm] = useState<TimeForm>(blank);
  async function load() { try { const res = await api<{ data: TimesheetEntry[] }>("/api/v1/timesheets?limit=500"); setEntries(res.data); } catch (e) { setError(e instanceof Error ? e.message : "Failed to load timesheets."); } }
  useEffect(() => {
    void load();
    void api<{ data: Option[] }>("/api/v1/projects?limit=500").then((r) => setProjects(r.data)).catch(() => {});
    void api<{ data: BeatTask[] }>("/api/v1/beat-tasks").then((r) => setTasks(r.data)).catch(() => {});
  }, []);
  const minutes = durationBetween(form.started_at ? new Date(form.started_at).toISOString() : undefined, form.ended_at ? new Date(form.ended_at).toISOString() : undefined, form.break_minutes);
  const editMinutes = durationBetween(editForm.started_at ? new Date(editForm.started_at).toISOString() : undefined, editForm.ended_at ? new Date(editForm.ended_at).toISOString() : undefined, editForm.break_minutes);
  function selectTask(value: string, target: "new" | "edit") {
    const task = tasks.find((t) => t.id === value); const setter = target === "new" ? setForm : setEditForm;
    setter((old) => ({ ...old, task_id: value, project_id: task?.project_id ?? old.project_id, description: task ? `Beat task: ${task.title}` : old.description }));
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (!minutes) return setError("Start, end, and break must produce positive working time."); setBusy(true); setError("");
    try { await api("/api/v1/timesheets", { method: "POST", body: JSON.stringify({ project_id: form.project_id, beat_task_id: form.task_id || null, started_at: fromLocalInput(form.started_at), ended_at: fromLocalInput(form.ended_at), break_minutes: form.break_minutes, description: form.description }) }); setShowForm(false); setForm(blank()); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Save failed."); } finally { setBusy(false); }
  }
  function openEdit(entry: TimesheetEntry) { setEditing(entry); setEditForm({ project_id: entry.project_id, task_id: entry.beat_task_id ?? "", started_at: toLocalInput(entry.started_at ?? entry.work_date), ended_at: toLocalInput(entry.ended_at ?? new Date(new Date(entry.work_date).getTime() + entry.hours * 3600000)), break_minutes: entry.break_minutes, description: entry.description ?? "" }); }
  async function saveEdit(e: React.FormEvent) {
    e.preventDefault(); if (!editing || !editMinutes) return; setBusy(true);
    try { await api(`/api/v1/timesheets/${editing.id}`, { method: "PATCH", body: JSON.stringify({ started_at: fromLocalInput(editForm.started_at), ended_at: fromLocalInput(editForm.ended_at), break_minutes: editForm.break_minutes, description: editForm.description }) }); setEditing(null); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : "Update failed."); } finally { setBusy(false); }
  }
  async function submitWeek(weekStart: string) { try { await api("/api/v1/timesheets/submit", { method: "POST", body: JSON.stringify({ week_start: weekStart }) }); await load(); } catch (e) { setError(e instanceof Error ? e.message : "Submit failed."); } }
  async function decide(userId: string, weekStart: string, approve: boolean) { const remarks = window.prompt(approve ? "Approval remarks (optional):" : "Rejection reason:"); if (remarks === null) return; try { await api("/api/v1/timesheets/decide", { method: "POST", body: JSON.stringify({ user_id: userId, week_start: weekStart, action: approve ? "approve" : "reject", remarks: remarks || undefined }) }); await load(); } catch (e) { setError(e instanceof Error ? e.message : "Decision failed."); } }
  async function remove(id: string) { if (!window.confirm("Delete this draft time entry?")) return; try { await api(`/api/v1/timesheets/${id}`, { method: "DELETE" }); await load(); } catch (e) { setError(e instanceof Error ? e.message : "Delete failed."); } }
  async function openHistory(id: string) { try { setHistory(await api<Submission>(`/api/v1/timesheets/submissions/${id}`)); } catch (e) { setError(e instanceof Error ? e.message : "Failed to load history."); } }
  const me = getUser()?.id; const myDraftWeeks = [...new Set(entries.filter((e) => e.user_id === me && e.status === "draft").map((e) => mondayOf(e.work_date)))];
  const pending: Record<string, { submissionId: string; userId: string; userName: string; week: string; hours: number; days: number; step: number }> = {};
  for (const e of entries) { if (e.status !== "submitted" || e.user_id === me || !e.can_approve || !e.submission_id) continue; const key = e.submission_id; pending[key] ??= { submissionId: key, userId: e.user_id, userName: e.user_name, week: mondayOf(e.work_date), hours: 0, days: 0, step: e.workflow_step }; pending[key].hours += e.hours; pending[key].days += 1; }
  const totals = useMemo(() => ({ all: entries.reduce((s, e) => s + e.hours, 0), approved: entries.filter((e) => e.status === "approved").reduce((s, e) => s + e.hours, 0), draft: entries.filter((e) => e.status === "draft").reduce((s, e) => s + e.hours, 0) }), [entries]);
  return <div className="timesheet-page">
    <header className="timesheet-head"><div><h1>Timesheets</h1><p>Exact working sessions, calculated durations, and weekly approvals.</p></div><button onClick={() => setShowForm(true)}><Plus size={15} /> Log working time</button></header>
    {error && <div className="beat-form-error">{error}</div>}
    <div className="timesheet-summary"><div><span>Total logged</span><strong>{totals.all.toFixed(2)}h</strong></div><div><span>Approved</span><strong>{totals.approved.toFixed(2)}h</strong></div><div><span>Draft</span><strong>{totals.draft.toFixed(2)}h</strong></div><div><span>Working sessions</span><strong>{entries.length}</strong></div></div>
    <div className="timesheet-toolbar">{myDraftWeeks.map((w) => <button key={w} className="ghost" onClick={() => submitWeek(w)}><TimerReset size={14} /> Submit week of {w}</button>)}</div>
    {Object.keys(pending).length > 0 && <section className="approval-panel"><h2>Pending approvals</h2><DataGrid label="Pending timesheet approvals" rows={Object.values(pending)} rowKey={(g) => g.submissionId} showToolbar enterpriseFeatures columns={[
      { key: "userName", header: "User" }, { key: "week", header: "Week", value: (g) => g.week, render: (g) => `Week of ${g.week}` },
      { key: "days", header: "Entries", aggFunc: "sum" }, { key: "hours", header: "Hours", value: (g) => g.hours, render: (g) => g.hours.toFixed(2), aggFunc: "sum" },
      { key: "step", header: "Current step", value: (g) => g.step, render: (g) => g.step > 0 ? `Step ${g.step}` : "Default approval" },
      { key: "actions", header: "Actions", sortable: false, filter: false, minWidth: 260, render: (g) => <><button className="small ghost" onClick={() => openHistory(g.submissionId)}>History</button> <button className="small" onClick={() => decide(g.userId, g.week, true)}>Approve</button> <button className="small danger" onClick={() => decide(g.userId, g.week, false)}>Reject</button></> },
    ]} /></section>}
    <DataGrid label="Working time entries" rows={entries} rowKey={(e) => e.id} showToolbar enterpriseFeatures enableCharts pagination={entries.length > 25} empty={<div className="empty-timesheet"><Clock3 size={26} /><h3>No working time recorded</h3><p>Log an exact start and end time to calculate your first entry.</p></div>} columns={[
      { key: "user_name", header: "User / project", minWidth: 210, render: (e) => <><strong>{e.user_name}</strong><small>{e.project_name}</small></> },
      { key: "task_title", header: "Task and outcome", minWidth: 240, value: (e) => `${e.task_title ?? ""} ${e.description ?? ""}`, render: (e) => <>{e.task_title && <strong>{e.task_title}</strong>}<small>{e.description ?? "—"}</small></> },
      { key: "started_at", header: "Start", minWidth: 165, value: (e) => e.started_at ?? e.work_date, render: (e) => e.started_at ? formatDateTime(e.started_at) : e.work_date.slice(0, 10) },
      { key: "ended_at", header: "End", minWidth: 165, render: (e) => e.ended_at ? formatDateTime(e.ended_at) : "Manual entry" },
      { key: "break_minutes", header: "Break", value: (e) => e.break_minutes, render: (e) => `${e.break_minutes} min`, aggFunc: "sum" },
      { key: "duration_minutes", header: "Net time", aggFunc: "sum", render: (e) => <><strong>{formatMinutes(e.duration_minutes)}</strong><small>{e.hours.toFixed(2)} hours</small></> },
      { key: "status", header: "Status", render: (e) => <span className={`badge ${badge(e.status)}`}>{e.status}</span> },
      { key: "actions", header: "Actions", sortable: false, filter: false, minWidth: 235, render: (e) => <>{e.submission_id && <button className="small ghost" onClick={() => openHistory(e.submission_id!)}>History</button>}{e.user_id === me && e.status === "draft" && <> <button className="small ghost" onClick={() => openEdit(e)}>Edit</button> <button className="small danger" onClick={() => remove(e.id)}>Delete</button></>}</> },
    ]} />
    <Drawer open={showForm} title="Log working time" onClose={() => setShowForm(false)}><form onSubmit={submit}>
      <div className="field"><label>Beat task (optional)</label><select value={form.task_id} onChange={(e) => selectTask(e.target.value, "new")}><option value="">General project work</option>{tasks.filter((t) => t.status !== "cancelled").map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></div>
      <div className="field"><label>Project</label><select required value={form.project_id} onChange={(e) => setForm({ ...form, project_id: e.target.value })}><option value="">Select project…</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
      <div className="field-row"><div className="field"><label>Started at</label><input required type="datetime-local" value={form.started_at} onChange={(e) => setForm({ ...form, started_at: e.target.value })} /></div><div className="field"><label>Ended at</label><input required type="datetime-local" value={form.ended_at} onChange={(e) => setForm({ ...form, ended_at: e.target.value })} /></div></div>
      <div className="field"><label>Break (minutes)</label><input type="number" min="0" value={form.break_minutes} onChange={(e) => setForm({ ...form, break_minutes: Number(e.target.value) })} /></div><div className="calculated-time"><span>Net working time</span><strong>{formatMinutes(minutes)}</strong><small>{(minutes / 60).toFixed(2)} hours calculated automatically</small></div>
      <div className="field"><label>Work completed</label><textarea required rows={3} placeholder="Describe the outcome…" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div><p className="muted">The server checks client policy, daily limits, and timestamp overlaps before saving.</p><div className="drawer-actions"><button type="button" className="ghost" onClick={() => setShowForm(false)}>Cancel</button><button disabled={busy || !minutes}>{busy ? "Saving…" : "Save time entry"}</button></div>
    </form></Drawer>
    <Drawer open={editing !== null} title="Edit draft working session" onClose={() => setEditing(null)}><form onSubmit={saveEdit}><p className="muted">{editing?.project_name} · {editing?.task_title ?? "General project work"}</p><div className="field-row"><div className="field"><label>Started at</label><input required type="datetime-local" value={editForm.started_at} onChange={(e) => setEditForm({ ...editForm, started_at: e.target.value })} /></div><div className="field"><label>Ended at</label><input required type="datetime-local" value={editForm.ended_at} onChange={(e) => setEditForm({ ...editForm, ended_at: e.target.value })} /></div></div><div className="field"><label>Break (minutes)</label><input type="number" min="0" value={editForm.break_minutes} onChange={(e) => setEditForm({ ...editForm, break_minutes: Number(e.target.value) })} /></div><div className="calculated-time"><span>Recalculated net time</span><strong>{formatMinutes(editMinutes)}</strong><small>{(editMinutes / 60).toFixed(2)} hours</small></div><div className="field"><label>Work completed</label><textarea required rows={3} value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} /></div><div className="drawer-actions"><button type="button" className="ghost" onClick={() => setEditing(null)}>Cancel</button><button disabled={busy || !editMinutes}>Save and recalculate</button></div></form></Drawer>
    <Drawer open={history !== null} title="Timesheet approval history" onClose={() => setHistory(null)}>{history && <><p><span className={`badge ${badge(history.status)}`}>{history.status}</span> <b>{history.total_hours.toFixed(2)} hours</b></p><p className="muted">{history.workflow_step > 0 && history.status === "submitted" ? `Currently at workflow step ${history.workflow_step}.` : "No workflow step is currently pending."}</p>{!history.approval_history.length && <p className="muted">No approval activity yet.</p>}{history.approval_history.map((event, index) => <div key={`${event.created_at}-${index}`} className="approval-event"><b>{event.step_label || `Step ${event.step_order}`}</b><div>{event.actor_name || "System"} · {event.action}</div><div className="muted">{formatDateTime(event.created_at)}</div>{event.remarks && <p>{event.remarks}</p>}</div>)}</>}</Drawer>
  </div>;
}
