"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlarmClock, ArrowLeft, BellRing, CalendarDays, Check, CheckCircle2, ChevronLeft, ChevronRight, Circle, Clock3, Columns3, ExternalLink, Flag, LayoutList, Link2, MessageSquare, Paperclip, Plus, Search, Send, ThumbsUp, Trash2, UserRound, Users, X } from "lucide-react";
import { api, getUser } from "@/lib/api";
import Drawer from "@/components/Drawer";
import { addDays, durationBetween, formatDateTime, formatMinutes, fromLocalInput, isDueToday, isOverdue, isoDate, mondayDate, TASK_COLUMNS, taskProgress, toLocalInput, type BeatTask, type Option, type TaskDetail } from "@/lib/beat";
import DataGrid from "@/components/grid/DataGrid";

type TaskForm = {
  title: string; description: string; client_id: string; project_id: string; status: BeatTask["status"];
  priority: BeatTask["priority"]; labels: string; assignee_ids: string[]; start_at: string; due_at: string;
  estimated_hours: string; reminder_at: string; recurrence: BeatTask["recurrence"];
};

const emptyForm = (userId = ""): TaskForm => ({
  title: "", description: "", client_id: "", project_id: "", status: "todo", priority: "normal",
  labels: "", assignee_ids: userId ? [userId] : [], start_at: "", due_at: "", estimated_hours: "1",
  reminder_at: "", recurrence: "none",
});

const formFromTask = (task: BeatTask): TaskForm => ({
  title: task.title, description: task.description ?? "", client_id: task.client_id ?? "", project_id: task.project_id ?? "",
  status: task.status, priority: task.priority, labels: task.labels.join(", "), assignee_ids: task.assignees.map((a) => a.user_id),
  start_at: toLocalInput(task.start_at), due_at: toLocalInput(task.due_at), estimated_hours: String(task.estimated_minutes / 60 || 1),
  reminder_at: toLocalInput(task.reminder_at), recurrence: task.recurrence,
});

function TaskEditor({ task, users, clients, projects, onClose, onSaved }: {
  task?: BeatTask; users: Option[]; clients: Option[]; projects: Option[]; onClose: () => void; onSaved: (id: string) => void;
}) {
  const me = getUser();
  const [form, setForm] = useState<TaskForm>(() => task ? formFromTask(task) : emptyForm(me?.id));
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const update = <K extends keyof TaskForm>(key: K, value: TaskForm[K]) => setForm((old) => ({ ...old, [key]: value }));
  const scheduleMinutes = durationBetween(form.start_at ? new Date(form.start_at).toISOString() : undefined, form.due_at ? new Date(form.due_at).toISOString() : undefined);

  async function save(event: React.FormEvent) {
    event.preventDefault(); setError("");
    if (!form.title.trim()) return setError("Enter a clear task title.");
    if (!form.assignee_ids.length) return setError("Assign at least one teammate.");
    if (form.start_at && form.due_at && new Date(form.due_at) < new Date(form.start_at)) return setError("Due time cannot be before the start time.");
    setBusy(true);
    try {
      const payload = {
        title: form.title.trim(), description: form.description.trim(), client_id: form.client_id || null, project_id: form.project_id || null,
        status: form.status, priority: form.priority, labels: form.labels.split(",").map((v) => v.trim()).filter(Boolean),
        assignee_ids: form.assignee_ids, start_at: fromLocalInput(form.start_at) ?? null, due_at: fromLocalInput(form.due_at) ?? null,
        estimated_minutes: Math.max(0, Math.round(Number(form.estimated_hours || 0) * 60)),
        reminder_at: fromLocalInput(form.reminder_at) ?? null, recurrence: form.recurrence, plan_item_id: task?.plan_item_id ?? null,
      };
      const result = task
        ? await api<{ data: { id: string } }>(`/api/v1/beat-tasks/${task.id}`, { method: "PATCH", body: JSON.stringify(payload) })
        : await api<{ data: { id: string } }>("/api/v1/beat-tasks", { method: "POST", body: JSON.stringify(payload) });
      onSaved(result.data.id);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save the task."); }
    finally { setBusy(false); }
  }

  return <Drawer open title={task ? "Edit task" : "Create and assign task"} onClose={onClose}>
    <form onSubmit={save} className="beat-form">
      {error && <div className="beat-form-error" role="alert">{error}</div>}
      <div className="field"><label htmlFor="task-title">Task title</label><input id="task-title" autoFocus maxLength={240} required placeholder="What needs to be accomplished?" value={form.title} onChange={(e) => update("title", e.target.value)} /></div>
      <div className="field"><label htmlFor="task-description">Description</label><textarea id="task-description" rows={4} placeholder="Add context, expected outcome, and completion notes…" value={form.description} onChange={(e) => update("description", e.target.value)} /></div>
      <div className="field"><label>Assignees</label><div className="assignee-picker">{users.map((user) => <label key={user.id} className={form.assignee_ids.includes(user.id) ? "selected" : ""}><input type="checkbox" checked={form.assignee_ids.includes(user.id)} onChange={() => update("assignee_ids", form.assignee_ids.includes(user.id) ? form.assignee_ids.filter((id) => id !== user.id) : [...form.assignee_ids, user.id])} /><span>{user.name}</span>{form.assignee_ids.includes(user.id) && <Check size={14} />}</label>)}</div></div>
      <div className="field-row"><div className="field"><label>Customer</label><select value={form.client_id} onChange={(e) => update("client_id", e.target.value)}><option value="">No customer</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div><div className="field"><label>Project</label><select value={form.project_id} onChange={(e) => update("project_id", e.target.value)}><option value="">No project</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div></div>
      <div className="field-row"><div className="field"><label>Start date and time</label><input type="datetime-local" value={form.start_at} onChange={(e) => update("start_at", e.target.value)} /></div><div className="field"><label>Due date and time</label><input type="datetime-local" value={form.due_at} onChange={(e) => update("due_at", e.target.value)} /></div></div>
      {scheduleMinutes > 0 && <div className="schedule-duration"><Clock3 size={15} /> Scheduled duration: <strong>{formatMinutes(scheduleMinutes)}</strong></div>}
      <div className="field-row"><div className="field"><label>Status</label><select value={form.status} onChange={(e) => update("status", e.target.value as BeatTask["status"])}>{TASK_COLUMNS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}<option value="cancelled">Cancelled</option></select></div><div className="field"><label>Priority</label><select value={form.priority} onChange={(e) => update("priority", e.target.value as BeatTask["priority"])}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select></div></div>
      <div className="field-row"><div className="field"><label>Estimated hours</label><input type="number" min="0" max="1000" step="0.25" value={form.estimated_hours} onChange={(e) => update("estimated_hours", e.target.value)} /></div><div className="field"><label>Repeat after completion</label><select value={form.recurrence} onChange={(e) => update("recurrence", e.target.value as BeatTask["recurrence"])}><option value="none">Does not repeat</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></div></div>
      <div className="field"><label>Reminder date and time</label><input type="datetime-local" value={form.reminder_at} onChange={(e) => update("reminder_at", e.target.value)} /><small>Assignees receive an in-app reminder at this time.</small></div>
      <div className="field"><label>Labels</label><input placeholder="Customer visit, quotation, follow-up" value={form.labels} onChange={(e) => update("labels", e.target.value)} /><small>Separate labels with commas. Use them to filter and group work.</small></div>
      <div className="drawer-actions"><button type="button" className="ghost" onClick={onClose}>Cancel</button><button type="submit" disabled={busy}>{busy ? "Saving…" : task ? "Save changes" : "Create task"}</button></div>
    </form>
  </Drawer>;
}

export function TimeLogDrawer({ task, tasks, projects, onClose, onSaved }: {
  task?: BeatTask; tasks?: BeatTask[]; projects: Option[]; onClose: () => void; onSaved: () => void;
}) {
  const [taskId, setTaskId] = useState(task?.id ?? "");
  const selected = task ?? tasks?.find((t) => t.id === taskId);
  const now = new Date(); const earlier = new Date(now.getTime() - 60 * 60000);
  const [projectId, setProjectId] = useState(task?.project_id ?? "");
  const [start, setStart] = useState(toLocalInput(task?.start_at ?? earlier));
  const [end, setEnd] = useState(toLocalInput(now));
  const [breakMinutes, setBreakMinutes] = useState(0); const [description, setDescription] = useState(task ? `Beat task: ${task.title}` : "");
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const minutes = durationBetween(start ? new Date(start).toISOString() : undefined, end ? new Date(end).toISOString() : undefined, breakMinutes);
  useEffect(() => { if (selected) { setProjectId(selected.project_id ?? ""); if (!description) setDescription(`Beat task: ${selected.title}`); } }, [selected, description]);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setError("");
    if (!selected || !projectId) return setError("Select a task and its project.");
    if (!minutes) return setError("End time and break must produce a positive working duration.");
    setBusy(true);
    try {
      await api("/api/v1/timesheets", { method: "POST", body: JSON.stringify({ project_id: projectId, beat_task_id: selected.id, started_at: fromLocalInput(start), ended_at: fromLocalInput(end), break_minutes: breakMinutes, description }) });
      onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save the time entry."); }
    finally { setBusy(false); }
  }
  return <Drawer open title="Log Beat time" onClose={onClose}><form onSubmit={save}>
    {error && <div className="beat-form-error" role="alert">{error}</div>}
    {!task && <div className="field"><label>Beat task</label><select required value={taskId} onChange={(e) => { setTaskId(e.target.value); setDescription(""); }}><option value="">Select assigned task…</option>{(tasks ?? []).filter((t) => t.status !== "cancelled").map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></div>}
    {task && <div className="time-task-context"><CheckCircle2 size={18} /><div><strong>{task.title}</strong><span>{task.client_name ?? "Internal work"}</span></div></div>}
    <div className="field"><label>Project</label><select required value={projectId} onChange={(e) => setProjectId(e.target.value)}><option value="">Select project…</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
    <div className="field-row"><div className="field"><label>Started at</label><input required type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></div><div className="field"><label>Ended at</label><input required type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} /></div></div>
    <div className="field"><label>Break (minutes)</label><input type="number" min="0" max={Math.max(0, minutes)} value={breakMinutes} onChange={(e) => setBreakMinutes(Number(e.target.value))} /></div>
    <div className="calculated-time"><span>Net working time</span><strong>{formatMinutes(minutes)}</strong><small>{(minutes / 60).toFixed(2)} hours will be submitted for approval</small></div>
    <div className="field"><label>Work completed</label><textarea required rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe the outcome of this work session…" /></div>
    <p className="muted">The server validates overlaps and calculates hours from these exact timestamps. The entry remains editable until the week is submitted.</p>
    <div className="drawer-actions"><button type="button" className="ghost" onClick={onClose}>Cancel</button><button disabled={busy}>{busy ? "Saving…" : "Save time entry"}</button></div>
  </form></Drawer>;
}

function TaskDetailDrawer({ id, users, clients, projects, onClose, onEdit, onChanged, onLogTime }: {
  id: string; users: Option[]; clients: Option[]; projects: Option[]; onClose: () => void; onEdit: (task: BeatTask) => void; onChanged: () => void; onLogTime: (task: BeatTask) => void;
}) {
  const me = getUser(); const [detail, setDetail] = useState<TaskDetail | null>(null); const [tab, setTab] = useState("checklist");
  const [checkTitle, setCheckTitle] = useState(""); const [comment, setComment] = useState(""); const [mention, setMention] = useState("");
  const [linkName, setLinkName] = useState(""); const [linkURL, setLinkURL] = useState(""); const [error, setError] = useState(""); const [uploading, setUploading] = useState(false);
  const load = useCallback(async () => { try { const r = await api<{ data: TaskDetail }>(`/api/v1/beat-tasks/${id}`); setDetail(r.data); } catch (e) { setError(e instanceof Error ? e.message : "Could not load task details."); } }, [id]);
  useEffect(() => { void load(); }, [load]);
  async function action(path: string, method = "POST", body?: unknown) { setError(""); try { await api(path, { method, body: body === undefined ? undefined : JSON.stringify(body) }); await load(); onChanged(); } catch (e) { setError(e instanceof Error ? e.message : "Action failed."); } }
  async function upload(file?: File) {
    if (!file) return; if (file.size > 25 * 1024 * 1024) return setError("Choose a file smaller than 25 MB.");
    setUploading(true); setError("");
    try {
      const signed = await api<{ data: { upload_url: string } }>(`/api/v1/beat-tasks/${id}/attachments/upload`, { method: "POST", body: JSON.stringify({ filename: file.name, content_type: file.type || "application/octet-stream", size_bytes: file.size }) });
      const response = await fetch(signed.data.upload_url, { method: "PUT", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file });
      if (!response.ok) throw new Error("The file could not be uploaded to document storage.");
      await load(); onChanged();
    } catch (e) { setError(e instanceof Error ? e.message : "File upload failed."); }
    finally { setUploading(false); }
  }
  if (!detail) return <Drawer open title="Task details" onClose={onClose}>{error ? <p className="error">{error}</p> : <p className="muted">Loading task workspace…</p>}</Drawer>;
  const task = detail.task;
  return <Drawer open title="Task workspace" onClose={onClose}>
    <div className="task-detail-head"><div><span className={`priority priority-${task.priority}`}><Flag size={12} />{task.priority}</span><h3>{task.title}</h3><p>{task.description || "No description added."}</p></div><span className={`task-status status-${task.status}`}>{task.status.replace("_", " ")}</span></div>
    {error && <div className="beat-form-error">{error}</div>}
    <div className="task-facts"><div><CalendarDays size={15} /><span>Start</span><strong>{formatDateTime(task.start_at)}</strong></div><div><AlarmClock size={15} /><span>Due</span><strong>{formatDateTime(task.due_at)}</strong></div><div><Clock3 size={15} /><span>Time</span><strong>{task.actual_hours.toFixed(2)} / {(task.estimated_minutes / 60).toFixed(2)} hrs</strong></div><div><Users size={15} /><span>Team</span><strong>{task.assignees.map((a) => a.name).join(", ") || "Unassigned"}</strong></div></div>
    <div className="task-labels">{task.labels.map((label) => <span key={label}>{label}</span>)}{task.recurrence !== "none" && <span>Repeats {task.recurrence}</span>}</div>
    <div className="task-detail-actions"><button className="small" onClick={() => onLogTime(task)}><Clock3 size={14} /> Log time</button><button className="small ghost" onClick={() => action(`/api/v1/beat-tasks/${id}/nudge`)}><BellRing size={14} /> Nudge team</button>{task.can_manage && <button className="small ghost" onClick={() => onEdit(task)}>Edit details</button>}</div>
    <div className="detail-tabs" role="tablist">{[["checklist", `Checklist ${task.checklist_done}/${task.checklist_total}`], ["comments", `Comments ${detail.comments.length}`], ["files", `Files ${detail.attachments.length}`], ["activity", "Activity"]].map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>{label}</button>)}</div>
    {tab === "checklist" && <section className="detail-section"><div className="detail-progress"><div style={{ width: `${taskProgress(task)}%` }} /></div>{detail.checklist.map((item) => <div className="checklist-row" key={item.id}><button className={item.completed_at ? "check done" : "check"} aria-label={item.completed_at ? `Reopen ${item.title}` : `Complete ${item.title}`} onClick={() => action(`/api/v1/beat-tasks/${id}/checklist/${item.id}`, "PATCH", { done: !item.completed_at })}>{item.completed_at && <Check size={14} />}</button><span className={item.completed_at ? "completed" : ""}>{item.title}</span><button className="icon-button" aria-label={`Delete ${item.title}`} onClick={() => action(`/api/v1/beat-tasks/${id}/checklist/${item.id}`, "DELETE")}><X size={14} /></button></div>)}{!detail.checklist.length && <p className="muted">Break this task into clear, trackable steps.</p>}<form className="inline-add" onSubmit={(e) => { e.preventDefault(); if (checkTitle.trim()) { void action(`/api/v1/beat-tasks/${id}/checklist`, "POST", { title: checkTitle, position: detail.checklist.length }); setCheckTitle(""); } }}><input aria-label="New checklist item" placeholder="Add a checklist step…" value={checkTitle} onChange={(e) => setCheckTitle(e.target.value)} /><button className="small" disabled={!checkTitle.trim()}><Plus size={14} /> Add</button></form></section>}
    {tab === "comments" && <section className="detail-section"><div className="comment-thread">{detail.comments.map((item) => <article key={item.id} className="comment"><div className="avatar">{(item.name ?? "U").slice(0, 1)}</div><div><header><strong>{item.name ?? "Former user"}</strong><time>{formatDateTime(item.created_at)}</time></header><p>{item.body}</p><button className="reaction-button" onClick={() => action(`/api/v1/beat-tasks/${id}/reactions`, "POST", { reaction: "like", comment_id: item.id })}><ThumbsUp size={13} /> {item.reactions?.filter((r) => r.reaction === "like").length || "Like"}</button></div></article>)}{!detail.comments.length && <p className="muted">Share updates, decisions, and context with the task team.</p>}</div><form className="comment-compose" onSubmit={(e) => { e.preventDefault(); if (comment.trim()) { void action(`/api/v1/beat-tasks/${id}/comments`, "POST", { body: comment, mentioned_ids: mention ? [mention] : [] }); setComment(""); setMention(""); } }}><textarea aria-label="Task comment" rows={3} placeholder="Write an update for the team…" value={comment} onChange={(e) => setComment(e.target.value)} /><div><select aria-label="Mention teammate" value={mention} onChange={(e) => setMention(e.target.value)}><option value="">Mention a teammate…</option>{users.filter((u) => u.id !== me?.id).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select><button className="small" disabled={!comment.trim()}><Send size={14} /> Send</button></div></form></section>}
    {tab === "files" && <section className="detail-section"><label className="file-upload"><Paperclip size={16} /><span>{uploading ? "Uploading document…" : "Upload a document"}</span><small>PDF, image, spreadsheet, or document · up to 25 MB</small><input type="file" disabled={uploading} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} /></label>{detail.attachments.map((file) => <button type="button" className="attachment-row" key={file.id} onClick={async () => { try { const r = await api<{ data: { download_url: string } }>(`/api/v1/beat-tasks/${id}/attachments/${file.id}`); window.open(r.data.download_url, "_blank", "noopener,noreferrer"); } catch (e) { setError(e instanceof Error ? e.message : "Could not open attachment."); } }}><Link2 size={16} /><span><strong>{file.filename}</strong><small>{file.name ?? "Shared document"} · {formatDateTime(file.created_at)}</small></span><ExternalLink size={14} /></button>)}{!detail.attachments.length && <p className="muted">Keep supporting documents and reference links with the task.</p>}<form className="attachment-form" onSubmit={(e) => { e.preventDefault(); if (linkURL.trim()) { void action(`/api/v1/beat-tasks/${id}/attachments/link`, "POST", { filename: linkName || linkURL, url: linkURL }); setLinkName(""); setLinkURL(""); } }}><div className="field"><label>Link name</label><input placeholder="Customer brief" value={linkName} onChange={(e) => setLinkName(e.target.value)} /></div><div className="field"><label>Document URL</label><input required type="url" placeholder="https://…" value={linkURL} onChange={(e) => setLinkURL(e.target.value)} /></div><button className="small"><Link2 size={14} /> Attach link</button></form></section>}
    {tab === "activity" && <section className="detail-section activity-list">{detail.activity.map((item) => <div key={item.id}><span className="activity-dot" /><p><strong>{item.name ?? "System"}</strong> {item.action.replaceAll("_", " ")}<time>{formatDateTime(item.created_at)}</time></p></div>)}{!detail.activity.length && <p className="muted">Task changes will appear here.</p>}</section>}
  </Drawer>;
}

export default function TaskWorkspace({ tasks, users, clients, projects, onReload, initialTaskId }: {
  tasks: BeatTask[]; users: Option[]; clients: Option[]; projects: Option[]; onReload: () => void; initialTaskId?: string;
}) {
  const me = getUser(); const [mode, setMode] = useState<"board" | "list" | "schedule">("board");
  const [query, setQuery] = useState(""); const [status, setStatus] = useState(""); const [assignee, setAssignee] = useState(""); const [mine, setMine] = useState(false);
  const [editor, setEditor] = useState<BeatTask | "new" | null>(null); const [selected, setSelected] = useState(initialTaskId ?? ""); const [timeTask, setTimeTask] = useState<BeatTask | null>(null);
  const [week, setWeek] = useState(mondayDate(new Date())); const [notice, setNotice] = useState("");
  useEffect(() => { if (initialTaskId) setSelected(initialTaskId); }, [initialTaskId]);
  const filtered = useMemo(() => tasks.filter((t) => {
    const text = `${t.title} ${t.description ?? ""} ${t.client_name ?? ""} ${t.project_name ?? ""} ${t.labels.join(" ")}`.toLowerCase();
    return (!query || text.includes(query.toLowerCase())) && (!status || t.status === status) && (!assignee || t.assignees.some((a) => a.user_id === assignee)) && (!mine || t.assignees.some((a) => a.user_id === me?.id));
  }), [tasks, query, status, assignee, mine, me?.id]);
  const overdue = tasks.filter(isOverdue).length; const dueToday = tasks.filter(isDueToday).length;
  const estimated = tasks.filter((t) => t.status !== "cancelled").reduce((sum, t) => sum + t.estimated_minutes, 0);
  const actual = tasks.reduce((sum, t) => sum + t.actual_hours, 0);
  async function setTaskStatus(id: string, next: string) { try { await api(`/api/v1/beat-tasks/${id}/status`, { method: "POST", body: JSON.stringify({ status: next }) }); setNotice(next === "done" ? "Task completed. Any recurring next occurrence was scheduled." : "Task status updated."); onReload(); if (selected) setSelected(selected); } catch { onReload(); } }
  function card(task: BeatTask) {
    return <article className={`beat-task-card ${isOverdue(task) ? "overdue" : ""}`} key={task.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/task-id", task.id)}>
      <div className="task-card-top"><span className={`priority priority-${task.priority}`}><Flag size={11} />{task.priority}</span><select aria-label={`Status for ${task.title}`} value={task.status} onChange={(e) => setTaskStatus(task.id, e.target.value)}>{TASK_COLUMNS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}<option value="cancelled">Cancelled</option></select></div>
      <button className="task-open" onClick={() => setSelected(task.id)}>{task.title}</button>
      <p>{task.client_name ?? task.project_name ?? "Internal task"}</p>
      <div className="task-labels">{task.labels.slice(0, 3).map((label) => <span key={label}>{label}</span>)}</div>
      <div className="task-card-schedule"><CalendarDays size={13} /><span>{formatDateTime(task.due_at ?? task.start_at)}</span></div>
      {task.checklist_total > 0 && <div className="mini-progress"><div><i style={{ width: `${taskProgress(task)}%` }} /></div><span>{task.checklist_done}/{task.checklist_total}</span></div>}
      <footer><div className="avatar-stack">{task.assignees.slice(0, 3).map((a) => <span key={a.user_id} title={a.name}>{a.name.slice(0, 1)}</span>)}{task.assignees.length > 3 && <span>+{task.assignees.length - 3}</span>}</div><div className="task-card-meta"><span><MessageSquare size={12} />{task.comment_count}</span><span><Paperclip size={12} />{task.attachment_count}</span><span><Clock3 size={12} />{task.actual_hours.toFixed(1)}h</span></div></footer>
    </article>;
  }
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  return <div className="task-workspace">
    <div className="beat-stat-row"><div><span>Open work</span><strong>{tasks.filter((t) => !["done", "cancelled"].includes(t.status)).length}</strong><small>Across your visible teams</small></div><div className={dueToday ? "attention" : ""}><span>Due today</span><strong>{dueToday}</strong><small>Scheduled by exact time</small></div><div className={overdue ? "danger" : ""}><span>Overdue</span><strong>{overdue}</strong><small>Needs reprioritization</small></div><div><span>Logged vs estimated</span><strong>{actual.toFixed(1)} / {(estimated / 60).toFixed(1)}h</strong><small>Approved and draft time</small></div></div>
    <div className="task-controls"><div className="view-switch"><button className={mode === "board" ? "active" : ""} onClick={() => setMode("board")}><Columns3 size={15} /> Board</button><button className={mode === "list" ? "active" : ""} onClick={() => setMode("list")}><LayoutList size={15} /> List</button><button className={mode === "schedule" ? "active" : ""} onClick={() => setMode("schedule")}><CalendarDays size={15} /> Schedule</button></div><button onClick={() => setEditor("new")}><Plus size={16} /> New task</button></div>
    {notice && <div className="beat-notice" onClick={() => setNotice("")}>{notice}<X size={14} /></div>}
    <div className="task-filterbar"><label className="search-box"><Search size={15} /><input aria-label="Search tasks" placeholder="Search tasks, customers, projects, labels…" value={query} onChange={(e) => setQuery(e.target.value)} /></label><select aria-label="Filter status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{TASK_COLUMNS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}<option value="cancelled">Cancelled</option></select><select aria-label="Filter assignee" value={assignee} onChange={(e) => setAssignee(e.target.value)}><option value="">All assignees</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select><button className={mine ? "filter-active" : "ghost"} onClick={() => setMine(!mine)}><UserRound size={14} /> My tasks</button><span>{filtered.length} tasks</span></div>
    {mode === "board" && <div className="task-board">{TASK_COLUMNS.map((column) => { const items = filtered.filter((t) => t.status === column.id); return <section key={column.id} className={`task-column column-${column.id}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData("text/task-id"); if (id) void setTaskStatus(id, column.id); }}><header><div><h3>{column.label}</h3><p>{column.hint}</p></div><span>{items.length}</span></header><div className="task-column-body">{items.map(card)}{!items.length && <div className="column-empty"><Circle size={18} /><span>Drop tasks here or create a task.</span></div>}</div></section>; })}</div>}
    {mode === "list" && <DataGrid label="Task list" rows={filtered} rowKey={(task) => task.id} showToolbar enterpriseFeatures enableCharts empty="No tasks match these filters." columns={[
      { key: "title", header: "Task", minWidth: 260, value: (task) => task.title, render: (task) => <><button className="task-list-title" onClick={() => setSelected(task.id)}>{task.title}</button><small>{task.client_name ?? task.project_name ?? "Internal"}</small></> },
      { key: "assignees", header: "Assignees", minWidth: 200, value: (task) => task.assignees.map((a) => a.name).join(", ") },
      { key: "start_at", header: "Schedule", minWidth: 210, value: (task) => task.start_at, render: (task) => <>{formatDateTime(task.start_at)}<small>Due {formatDateTime(task.due_at)}</small></> },
      { key: "checklist_done", header: "Progress", value: (task) => task.checklist_done, render: (task) => `${task.checklist_done}/${task.checklist_total} steps` },
      { key: "actual_hours", header: "Time", value: (task) => task.actual_hours, render: (task) => `${task.actual_hours.toFixed(2)} / ${(task.estimated_minutes / 60).toFixed(2)}h` },
      { key: "status", header: "Status", minWidth: 155, render: (task) => <select aria-label={`Status for ${task.title}`} value={task.status} onChange={(e) => setTaskStatus(task.id, e.target.value)}>{TASK_COLUMNS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}<option value="cancelled">Cancelled</option></select> },
    ]} />}
    {mode === "schedule" && <div className="schedule-view"><header><button className="ghost" onClick={() => setWeek(addDays(week, -7))}><ChevronLeft size={16} /> Previous</button><div><strong>{week.toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" })}</strong><span>Week schedule · times shown in your workspace timezone</span></div><button className="ghost" onClick={() => setWeek(addDays(week, 7))}>Next <ChevronRight size={16} /></button><button className="ghost" onClick={() => setWeek(mondayDate(new Date()))}>This week</button></header><div className="week-grid">{weekDays.map((day) => { const key = isoDate(day); const items = filtered.filter((t) => (t.start_at || t.due_at) && isoDate(new Date(t.start_at ?? t.due_at!)) === key); return <section key={key} className={key === isoDate(new Date()) ? "today" : ""}><header><span>{day.toLocaleDateString("en-IN", { weekday: "short" })}</span><strong>{day.getDate()}</strong></header><div>{items.sort((a, b) => new Date(a.start_at ?? a.due_at!).getTime() - new Date(b.start_at ?? b.due_at!).getTime()).map((task) => <button key={task.id} className={`schedule-task status-${task.status}`} onClick={() => setSelected(task.id)}><time>{task.start_at ? new Date(task.start_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "Due"}</time><strong>{task.title}</strong><span>{task.start_at && task.due_at ? formatMinutes(durationBetween(task.start_at, task.due_at)) : "Unscheduled duration"}</span><small>{task.assignees.map((a) => a.name).join(", ")}</small></button>)}{!items.length && <p>No work scheduled</p>}</div></section>; })}</div><div className="unscheduled"><h3>Unscheduled tasks</h3><div>{filtered.filter((t) => !t.start_at && !t.due_at).map((t) => <button key={t.id} className="ghost" onClick={() => setEditor(t)}>{t.title}</button>)}{!filtered.some((t) => !t.start_at && !t.due_at) && <span>Every visible task has a schedule.</span>}</div></div></div>}
    {editor && <TaskEditor task={editor === "new" ? undefined : editor} users={users} clients={clients} projects={projects} onClose={() => setEditor(null)} onSaved={(id) => { setEditor(null); onReload(); setSelected(id); }} />}
    {selected && <TaskDetailDrawer id={selected} users={users} clients={clients} projects={projects} onClose={() => setSelected("")} onEdit={(task) => { setSelected(""); setEditor(task); }} onChanged={onReload} onLogTime={(task) => { setSelected(""); setTimeTask(task); }} />}
    {timeTask && <TimeLogDrawer task={timeTask} projects={projects} onClose={() => setTimeTask(null)} onSaved={() => { setTimeTask(null); onReload(); setNotice("Time entry saved and linked to the Beat task."); }} />}
  </div>;
}
