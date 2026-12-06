"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Clock3, Plus, TimerReset } from "lucide-react";
import { api, badge, getUser } from "@/lib/api";
import { formatDateTime, formatMinutes, isoDate, mondayDate, type BeatTask, type Option, type TimesheetEntry } from "@/lib/beat";
import { TimeLogDrawer } from "./TaskWorkspace";
import DataGrid from "@/components/grid/DataGrid";

export default function BeatTimesheet({ tasks, projects, onChanged }: { tasks: BeatTask[]; projects: Option[]; onChanged: () => void }) {
  const me = getUser(); const [entries, setEntries] = useState<TimesheetEntry[]>([]); const [loading, setLoading] = useState(true);
  const [user, setUser] = useState(""); const [task, setTask] = useState(""); const [showLog, setShowLog] = useState(false); const [error, setError] = useState("");
  const load = useCallback(async () => { setLoading(true); try { const r = await api<{ data: TimesheetEntry[] }>("/api/v1/timesheets?limit=500"); setEntries(r.data.filter((e) => e.beat_task_id)); } catch (e) { setError(e instanceof Error ? e.message : "Could not load Beat timesheets."); } finally { setLoading(false); } }, []);
  useEffect(() => { void load(); }, [load]);
  const users = useMemo(() => [...new Map(entries.map((e) => [e.user_id, e.user_name])).entries()], [entries]);
  const filtered = entries.filter((e) => (!user || e.user_id === user) && (!task || e.beat_task_id === task));
  const totalMinutes = filtered.reduce((sum, e) => sum + e.duration_minutes, 0);
  const approvedMinutes = filtered.filter((e) => e.status === "approved").reduce((sum, e) => sum + e.duration_minutes, 0);
  const draftMinutes = filtered.filter((e) => e.status === "draft").reduce((sum, e) => sum + e.duration_minutes, 0);
  const draftWeeks = [...new Set(entries.filter((e) => e.user_id === me?.id && e.status === "draft").map((e) => isoDate(mondayDate(e.work_date))))];
  async function submitWeek(week: string) { try { await api("/api/v1/timesheets/submit", { method: "POST", body: JSON.stringify({ week_start: week }) }); await load(); onChanged(); } catch (e) { setError(e instanceof Error ? e.message : "Could not submit timesheet week."); } }
  return <div className="beat-timesheet-view">
    <div className="beat-stat-row time-stats"><div><span>Total tracked</span><strong>{formatMinutes(totalMinutes)}</strong><small>{filtered.length} work sessions</small></div><div><span>Approved</span><strong>{formatMinutes(approvedMinutes)}</strong><small>Approved working time</small></div><div><span>Draft</span><strong>{formatMinutes(draftMinutes)}</strong><small>Not yet submitted</small></div><div><span>Utilization</span><strong>{totalMinutes ? Math.round(approvedMinutes / totalMinutes * 100) : 0}%</strong><small>Approved share of logged time</small></div></div>
    <div className="task-controls"><div><h2>Beat time entries</h2><p className="muted">Exact start, end, break, and calculated net duration for every task.</p></div><div><a className="button-link ghost" href="/timesheets">Full approval workspace <ArrowUpRight size={14} /></a><button onClick={() => setShowLog(true)}><Plus size={15} /> Log Beat time</button></div></div>
    {draftWeeks.length > 0 && <div className="submit-week-bar"><TimerReset size={17} /><span>You have draft Beat time ready for weekly approval.</span>{draftWeeks.map((week) => <button key={week} className="small" onClick={() => submitWeek(week)}>Submit week of {week}</button>)}</div>}
    {error && <div className="beat-form-error">{error}</div>}
    <div className="task-filterbar"><select aria-label="Filter time by user" value={user} onChange={(e) => setUser(e.target.value)}><option value="">All users</option>{users.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select><select aria-label="Filter time by task" value={task} onChange={(e) => setTask(e.target.value)}><option value="">All Beat tasks</option>{tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select><span>{filtered.length} entries</span></div>
    <DataGrid label="Beat time entries" rows={filtered} rowKey={(entry) => entry.id} loading={loading} empty={<div className="empty-plan compact"><Clock3 size={24} /><h3>No Beat time logged</h3><p>Select a task and record exact working timestamps to begin.</p><button onClick={() => setShowLog(true)}>Log first time entry</button></div>} showToolbar columns={[
      { key: "user_name", header: "User / task", render: (entry) => <><strong>{entry.user_name}</strong><small>{entry.task_title ?? entry.description}</small></> },
      { key: "project_name", header: "Project" },
      { key: "started_at", header: "Start time", render: (entry) => formatDateTime(entry.started_at) },
      { key: "ended_at", header: "End time", render: (entry) => formatDateTime(entry.ended_at) },
      { key: "break_minutes", header: "Break", render: (entry) => `${entry.break_minutes} min` },
      { key: "duration_minutes", header: "Net duration", render: (entry) => <><strong>{formatMinutes(entry.duration_minutes)}</strong><small>{entry.hours.toFixed(2)} hours</small></> },
      { key: "status", header: "Status", render: (entry) => <span className={`badge ${badge(entry.status)}`}>{entry.status}</span> },
    ]} />
    {showLog && <TimeLogDrawer tasks={tasks} projects={projects} onClose={() => setShowLog(false)} onSaved={() => { setShowLog(false); void load(); onChanged(); }} />}
  </div>;
}
