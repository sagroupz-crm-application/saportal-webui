"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, ArchiveRestore, Check, ChevronRight, Clock3, Edit3, Link2, ListChecks, PauseCircle, PlayCircle, Plus, RefreshCw, Search, Trash2, UserPlus, UsersRound, X } from "lucide-react";
import { api, badge, getUser } from "@/lib/api";
import Drawer from "@/components/Drawer";
import DataGrid from "@/components/grid/DataGrid";
import NotesPanel from "@/components/collaboration/NotesPanel";
import { confirmDialog } from "@/components/Confirm";
import { formatDateTime, taskProgress, TASK_COLUMNS, type BeatTask, type Option } from "@/lib/beat";
import { activityLabel, filterCollaborationSpaces, linkableTasks, normalizeCollaborationTask, type CollaborationDetail, type CollaborationSpace } from "@/lib/collaboration";
import "./collaboration.css";

type Tab = "work" | "notes" | "people" | "activity";
type SpaceView = "current" | "deleted";

function when(value?: string) {
  if (!value) return "No activity yet";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function statusPill(status: BeatTask["status"]) {
  return <span className={`badge ${badge(status)}`}>{TASK_COLUMNS.find((column) => column.id === status)?.label ?? status.replaceAll("_", " ")}</span>;
}

function CreateSpaceDrawer({ users, usersError, onClose, onCreated }: {
  users: Option[]; usersError: string; onClose: () => void; onCreated: (id: string) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState("");
  const [members, setMembers] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const visibleUsers = users.filter((user) => `${user.name} ${user.employee_code ?? ""}`.toLowerCase().includes(query.toLowerCase()));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!name.trim()) return setError("Give this space a clear name.");
    setBusy(true);
    try {
      const result = await api<{ data: { id: string } }>("/api/v1/collaboration-spaces", {
        method: "POST", body: JSON.stringify({ name: name.trim(), purpose: purpose.trim(), member_ids: members }),
      });
      await onCreated(result.data.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not create the space."); }
    finally { setBusy(false); }
  }

  return <Drawer open title="Create shared space" onClose={onClose}>
    <form className="collaboration-form" onSubmit={submit}>
      <p className="drawer-intro">Bring a team and its existing work into one focused workspace. You will be the space owner.</p>
      {error && <div className="error-banner" role="alert">{error}</div>}
      {usersError && <div className="warning-banner">{usersError} You can still create the space and add members later.</div>}
      <div className="field"><label htmlFor="space-name">Space name</label><input id="space-name" autoFocus required maxLength={160} placeholder="e.g. Enterprise customer launch" value={name} onChange={(event) => setName(event.target.value)} /></div>
      <div className="field"><label htmlFor="space-purpose">Purpose</label><textarea id="space-purpose" rows={4} maxLength={2000} placeholder="What is this team working toward? Add useful context for every member." value={purpose} onChange={(event) => setPurpose(event.target.value)} /><small>{purpose.length}/2000 characters</small></div>
      <div className="field"><label>Initial members <span className="optional">Optional</span></label><label className="member-search"><Search size={15} /><input aria-label="Search initial members" placeholder="Find teammates…" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <div className="member-picker">{visibleUsers.map((user) => <label key={user.id} className={members.includes(user.id) ? "selected" : ""}><input type="checkbox" checked={members.includes(user.id)} onChange={() => setMembers((current) => current.includes(user.id) ? current.filter((id) => id !== user.id) : [...current, user.id])} /><span className="member-avatar">{user.name.slice(0, 1).toUpperCase()}</span><span><strong>{user.name}</strong><small>{user.employee_code || "Active workspace user"}</small></span>{members.includes(user.id) && <Check size={15} />}</label>)}{!visibleUsers.length && <p className="muted">No active teammates match your search.</p>}</div>
        <small>{members.length} additional {members.length === 1 ? "member" : "members"} selected</small>
      </div>
      <div className="drawer-actions"><button type="button" className="ghost" onClick={onClose}>Cancel</button><button type="submit" disabled={busy}>{busy ? "Creating…" : "Create space"}</button></div>
    </form>
  </Drawer>;
}

function EditSpaceDrawer({ space, onClose, onSaved }: { space: CollaborationSpace; onClose: () => void; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(space.name);
  const [purpose, setPurpose] = useState(space.purpose ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      await api(`/api/v1/collaboration-spaces/${space.id}`, { method: "PATCH", body: JSON.stringify({ name: name.trim(), purpose: purpose.trim() }) });
      await onSaved();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update this space."); }
    finally { setBusy(false); }
  }
  return <Drawer open title="Edit shared space" onClose={onClose}><form className="collaboration-form" onSubmit={submit}>
    <p className="drawer-intro">Update the space identity and purpose without changing its members, notes, tasks, or history.</p>
    {error && <div className="error-banner" role="alert">{error}</div>}
    <div className="field"><label htmlFor="edit-space-name">Space name</label><input id="edit-space-name" autoFocus required maxLength={160} value={name} onChange={(event) => setName(event.target.value)} /></div>
    <div className="field"><label htmlFor="edit-space-purpose">Purpose</label><textarea id="edit-space-purpose" rows={5} maxLength={2000} value={purpose} onChange={(event) => setPurpose(event.target.value)} /><small>{purpose.length}/2000 characters</small></div>
    <div className="drawer-actions"><button type="button" className="ghost" onClick={onClose}>Cancel</button><button type="submit" disabled={busy || !name.trim()}>{busy ? "Saving…" : "Save changes"}</button></div>
  </form></Drawer>;
}

function LinkTaskDrawer({ space, linked, onClose, onChanged }: {
  space: CollaborationSpace; linked: BeatTask[]; onClose: () => void; onChanged: () => Promise<void>;
}) {
  const [tasks, setTasks] = useState<BeatTask[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyID, setBusyID] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    api<{ data: BeatTask[] }>("/api/v1/beat-tasks").then((response) => {
      if (live) setTasks(response.data.map(normalizeCollaborationTask));
    }).catch((cause) => { if (live) setError(cause instanceof Error ? cause.message : "Could not load available tasks."); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, []);
  const available = linkableTasks(tasks, linked, query);

  async function linkTask(taskID: string) {
    setBusyID(taskID); setError("");
    try {
      await api(`/api/v1/collaboration-spaces/${space.id}/tasks`, { method: "POST", body: JSON.stringify({ task_id: taskID }) });
      await onChanged();
      setTasks((current) => current.filter((task) => task.id !== taskID));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not link this task."); }
    finally { setBusyID(""); }
  }

  return <Drawer open title={`Link work to ${space.name}`} onClose={onClose}>
    <p className="drawer-intro">Link work you can already access. The original task, assignees, comments, files and time entries stay unchanged.</p>
    {error && <div className="error-banner" role="alert">{error}</div>}
    <label className="member-search link-task-search"><Search size={15} /><input aria-label="Search tasks to link" placeholder="Search by task, project or customer…" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
    <div className="link-task-list">
      {loading && <p className="muted">Loading accessible tasks…</p>}
      {!loading && available.map((task) => <article key={task.id} className="link-task-item"><div><div className="link-task-title"><strong>{task.title}</strong>{statusPill(task.status)}</div><p>{task.project_name ?? task.client_name ?? "Internal work"}</p><small><Clock3 size={12} /> {formatDateTime(task.due_at ?? task.start_at)} · {task.assignees.map((person) => person.name).join(", ") || "Unassigned"}</small></div><button className="small" disabled={busyID === task.id} onClick={() => void linkTask(task.id)}><Link2 size={14} />{busyID === task.id ? "Linking…" : "Link"}</button></article>)}
      {!loading && !available.length && <div className="drawer-empty"><ListChecks size={26} /><strong>{tasks.length === linked.length ? "All accessible tasks are linked" : "No tasks match your search"}</strong><p>Create a task in Beat & Tasks first, then return here to share it.</p><Link href="/beat-plans" className="button ghost">Open Beat & Tasks</Link></div>}
    </div>
  </Drawer>;
}

function MembersDrawer({ detail, users, onClose, onChanged }: {
  detail: CollaborationDetail; users: Option[]; onClose: () => void; onChanged: () => Promise<void>;
}) {
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const memberIDs = new Set(detail.members.map((member) => member.user_id));
  const candidates = users.filter((user) => !memberIDs.has(user.id));

  async function action(path: string, method: "POST" | "DELETE", body?: unknown) {
    setBusy(true); setError("");
    try {
      await api(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
      await onChanged(); setSelected("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Member update failed."); }
    finally { setBusy(false); }
  }

  return <Drawer open title="Manage space members" onClose={onClose}>
    <p className="drawer-intro">Members can see this space and collaborate on its linked tasks. Removing membership does not delete any task or comment.</p>
    {error && <div className="error-banner" role="alert">{error}</div>}
    <div className="add-member-row"><select aria-label="New space member" value={selected} onChange={(event) => setSelected(event.target.value)}><option value="">Select an active teammate…</option>{candidates.map((user) => <option key={user.id} value={user.id}>{user.name}{user.employee_code ? ` · ${user.employee_code}` : ""}</option>)}</select><button disabled={!selected || busy} onClick={() => void action(`/api/v1/collaboration-spaces/${detail.space.id}/members`, "POST", { user_id: selected })}><UserPlus size={15} /> Add</button></div>
    <div className="manage-member-list">{detail.members.map((member) => <div key={member.user_id}><span className="member-avatar">{member.name.slice(0, 1).toUpperCase()}</span><span><strong>{member.name}</strong><small>{member.employee_code || member.role}{!member.is_active ? " · Inactive" : ""}</small></span>{member.role === "owner" ? <span className="owner-label">Owner</span> : <button className="icon-button" disabled={busy} aria-label={`Remove ${member.name}`} onClick={() => void action(`/api/v1/collaboration-spaces/${detail.space.id}/members/${member.user_id}`, "DELETE")}><X size={16} /></button>}</div>)}</div>
  </Drawer>;
}

export default function CollaborationPage() {
  const [spaces, setSpaces] = useState<CollaborationSpace[]>([]);
  const [users, setUsers] = useState<Option[]>([]);
  const [usersError, setUsersError] = useState("");
  const [selectedID, setSelectedID] = useState("");
  const [detail, setDetail] = useState<CollaborationDetail | null>(null);
  const [query, setQuery] = useState("");
  const [spaceView, setSpaceView] = useState<SpaceView>("current");
  const [tab, setTab] = useState<Tab>("work");
  const [loadingSpaces, setLoadingSpaces] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [spaceBusy, setSpaceBusy] = useState(false);
  const currentUserID = getUser()?.id ?? "";

  const loadSpaces = useCallback(async (preferred = "", quiet = false) => {
    if (!quiet) setLoadingSpaces(true);
    try {
      const response = await api<{ data: CollaborationSpace[] }>("/api/v1/collaboration-spaces");
      const next = response.data;
      setSpaces(next); setLoadError("");
      const requested = new URLSearchParams(window.location.search).get("space") ?? "";
      setSelectedID((current) => preferred || (next.some((space) => space.id === requested) ? requested : next.some((space) => space.id === current) ? current : next.find((space) => space.is_active)?.id ?? next[0]?.id ?? ""));
    } catch (cause) { setLoadError(cause instanceof Error ? cause.message : "Could not load collaboration spaces."); }
    finally { if (!quiet) setLoadingSpaces(false); }
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    setLoadingDetail(true); setDetailError("");
    try {
      const response = await api<{ data: CollaborationDetail }>(`/api/v1/collaboration-spaces/${id}`);
      setDetail({ ...response.data, tasks: response.data.tasks.map(normalizeCollaborationTask) });
    } catch (cause) { setDetail(null); setDetailError(cause instanceof Error ? cause.message : "Could not open this space."); }
    finally { setLoadingDetail(false); }
  }, []);

  useEffect(() => {
    void loadSpaces();
    api<{ data: Option[] }>("/api/v1/users/options").then((response) => setUsers(response.data))
      .catch((cause) => setUsersError(cause instanceof Error ? cause.message : "The member directory is unavailable."));
  }, [loadSpaces]);
  useEffect(() => { if (selectedID) void loadDetail(selectedID); else setDetail(null); }, [selectedID, loadDetail]);

  const visibleSpaces = useMemo(() => filterCollaborationSpaces(spaces, query, spaceView), [spaces, query, spaceView]);
  const selected = detail?.space.id === selectedID ? detail : null;
  const writable = !!selected?.space.is_active && selected.space.status === "active";

  function chooseSpace(id: string) {
    setSelectedID(id); setTab("work"); setDetail(null); setDetailError("");
    window.history.replaceState(null, "", `/collaboration?space=${encodeURIComponent(id)}`);
  }
  async function changed() {
    if (!selectedID) return;
    await Promise.all([loadDetail(selectedID), loadSpaces(selectedID, true)]);
  }
  async function created(id: string) {
    setCreateOpen(false); setSelectedID(id); setTab("work"); setSpaceView("current");
    window.history.replaceState(null, "", `/collaboration?space=${encodeURIComponent(id)}`);
    await loadSpaces(id);
  }
  async function spaceAction(action: "status" | "delete" | "restore") {
    if (!selected) return;
    const space = selected.space;
    if (action === "delete" || (action === "status" && space.status === "active")) {
      const deleting = action === "delete";
      const approved = await confirmDialog({
        title: deleting ? "Move this shared space to Trash?" : "Deactivate this shared space?",
        message: deleting ? `“${space.name}” and its notes will move out of current workspaces.` : "Members can still preview tasks and notes, but cannot change space content.",
        impact: deleting ? "All notes, versions, tasks, and memberships are preserved. Restoration returns the space as inactive." : "You can reactivate it at any time without losing content.",
        confirmLabel: deleting ? "Move to Trash" : "Deactivate space",
        danger: deleting,
      });
      if (!approved) return;
    }
    setSpaceBusy(true); setDetailError("");
    try {
      const base = `/api/v1/collaboration-spaces/${space.id}`;
      if (action === "status") await api(`${base}/status`, { method: "POST", body: JSON.stringify({ status: space.status === "active" ? "inactive" : "active" }) });
      else if (action === "delete") await api(base, { method: "DELETE" });
      else await api(`${base}/restore`, { method: "POST", body: "{}" });
      await changed();
    } catch (cause) { setDetailError(cause instanceof Error ? cause.message : "The space lifecycle update failed."); }
    finally { setSpaceBusy(false); }
  }

  return <div className="collaboration-page">
    <div className="page-head page-head-actions"><div><div className="breadcrumb">Workspace / Collaboration</div><h1>Shared workspaces</h1><div className="sub">Bring teammates, existing work, and versioned rich-text notes together in one focused, recoverable workspace.</div></div><button onClick={() => setCreateOpen(true)}><Plus size={16} /> New space</button></div>
    {loadError && <div className="error-banner" role="alert"><span>{loadError}</span><button className="small ghost" onClick={() => void loadSpaces()}>Retry</button></div>}

    <div className="collaboration-layout">
      <aside className="space-directory" aria-label="Shared space directory">
        <div className="space-directory-head"><div><UsersRound size={17} /><strong>Your spaces</strong></div><span>{spaces.filter((space) => space.is_active).length}</span></div>
        <div className="space-directory-filter"><button className={spaceView === "current" ? "active" : ""} onClick={() => setSpaceView("current")}>Current</button><button className={spaceView === "deleted" ? "active" : ""} onClick={() => setSpaceView("deleted")}><Trash2 size={12} /> Trash <span>{spaces.filter((space) => !space.is_active).length}</span></button></div>
        <label className="space-search"><Search size={15} /><input type="search" aria-label="Search shared spaces" placeholder="Find a space…" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <div className="space-list">
          {loadingSpaces && <div className="space-list-state">Loading your spaces…</div>}
          {!loadingSpaces && visibleSpaces.map((space) => <button key={space.id} className={`space-list-item ${selectedID === space.id ? "selected" : ""}`} aria-pressed={selectedID === space.id} onClick={() => chooseSpace(space.id)}><span className="space-monogram">{space.name.slice(0, 2).toUpperCase()}</span><span><strong>{space.name}</strong><small>{!space.is_active ? "In Trash · recoverable" : space.status === "inactive" ? "Inactive · read-only" : `${space.open_task_count} open · ${space.note_count} notes`}</small></span><ChevronRight size={15} /></button>)}
          {!loadingSpaces && !visibleSpaces.length && <div className="space-list-state">{spaceView === "deleted" ? "Trash is empty. Deleted spaces remain recoverable here." : spaces.some((space) => space.is_active) ? "No spaces match your search." : "No shared spaces yet."}{spaceView === "current" && !spaces.some((space) => space.is_active) && <button className="link-button" onClick={() => setCreateOpen(true)}>Create your first space</button>}</div>}
        </div>
      </aside>

      <section className="space-workspace" aria-label="Selected shared workspace">
        {!selectedID && !loadingSpaces && <div className="space-empty"><UsersRound size={32} /><h2>Start a shared workspace</h2><p>Create a space for a customer launch, project team or recurring operational work. You can link existing tasks after creating it.</p><button onClick={() => setCreateOpen(true)}><Plus size={16} /> Create shared space</button></div>}
        {selectedID && detailError && !selected && <div className="space-empty" role="alert"><UsersRound size={30} /><h2>Space unavailable</h2><p>{detailError}</p><button className="ghost" onClick={() => void loadDetail(selectedID)}><RefreshCw size={15} /> Retry</button></div>}
        {selectedID && loadingDetail && !selected && <div className="space-empty"><RefreshCw className="spin" size={28} /><h2>Opening shared workspace…</h2></div>}

        {selected && <>
          <header className={`space-identity ${!selected.space.is_active ? "deleted" : ""}`}><div className="space-identity-main"><span className="space-logo">{selected.space.name.slice(0, 2).toUpperCase()}</span><div><div className="space-title-line"><h2>{selected.space.name}</h2><span className="space-role">{selected.space.my_role === "owner" ? "You own this space" : "Member"}</span><span className={`badge ${!selected.space.is_active ? "red" : selected.space.status === "active" ? "green" : "gray"}`}>{!selected.space.is_active ? "In Trash" : selected.space.status}</span></div><p>{selected.space.purpose || "A shared place for coordinated work and team decisions."}</p><small>Created by {selected.space.creator_name || "Former user"} · Last task activity {when(selected.space.last_task_activity_at)}</small></div></div><div className="space-header-actions">
            {selected.space.my_role === "owner" && selected.space.is_active && <button className="ghost" disabled={spaceBusy} onClick={() => setEditOpen(true)}><Edit3 size={15} /> Edit</button>}
            {selected.space.my_role === "owner" && writable && <button className="ghost" onClick={() => setMembersOpen(true)}><UsersRound size={15} /> Manage members</button>}
            {writable && <button onClick={() => setLinkOpen(true)}><Link2 size={15} /> Link existing task</button>}
            {selected.space.my_role === "owner" && selected.space.is_active && <button className="ghost" disabled={spaceBusy} onClick={() => void spaceAction("status")}>{selected.space.status === "active" ? <PauseCircle size={15} /> : <PlayCircle size={15} />}{selected.space.status === "active" ? "Deactivate" : "Activate"}</button>}
            {selected.space.my_role === "owner" && selected.space.is_active && <button className="ghost danger-text" disabled={spaceBusy} onClick={() => void spaceAction("delete")}><Trash2 size={15} /> Delete</button>}
            {selected.space.my_role === "owner" && !selected.space.is_active && <button disabled={spaceBusy} onClick={() => void spaceAction("restore")}><ArchiveRestore size={15} /> Restore space</button>}
          </div></header>
          {detailError && <div className="error-banner space-inline-error" role="alert">{detailError}</div>}
          {!writable && <div className="note-state-banner space-lifecycle-banner">{!selected.space.is_active ? <Trash2 size={16} /> : <PauseCircle size={16} />}<span>{!selected.space.is_active ? "This space is in Trash. Tasks, members, notes, and revisions are preserved and read-only. Restore it to return as inactive." : "This space is inactive. Content remains readable, but member, task, and note changes are paused."}</span></div>}

          <div className="space-kpis" aria-label="Shared workspace summary"><div><span>Open work</span><strong>{selected.space.open_task_count}</strong><small>Tasks needing action</small></div><div><span>Linked tasks</span><strong>{selected.tasks.length}</strong><small>Original Beat tasks</small></div><div><span>Shared notes</span><strong>{selected.space.note_count}</strong><small>{selected.space.open_note_count} currently active</small></div><div><span>Members</span><strong>{selected.members.length}</strong><small>{selected.members.filter((member) => member.is_active).length} active</small></div></div>

          <div className="space-tabs" role="tablist" aria-label="Shared space sections">{([{ id: "work", label: "Linked work", count: selected.tasks.length }, { id: "notes", label: "Notes", count: selected.space.note_count }, { id: "people", label: "Members", count: selected.members.length }, { id: "activity", label: "Recent activity", count: selected.activity.length }] as { id: Tab; label: string; count: number }[]).map((item) => <button key={item.id} role="tab" aria-selected={tab === item.id} className={tab === item.id ? "active" : ""} onClick={() => setTab(item.id)}>{item.label}<span>{item.count}</span></button>)}</div>

          <div className="space-tab-panel" role="tabpanel">
            {tab === "work" && <><div className="space-section-actions"><p>Open a task to work on its checklist, comments, mentions, files, reminders and time. Removing a link never deletes the task.</p>{writable && <button className="small ghost" onClick={() => setLinkOpen(true)}><Plus size={14} /> Link work</button>}</div><DataGrid label="Shared space tasks" rows={selected.tasks} rowKey={(row) => row.id} autoHeight compact showToolbar exportFileName={`${selected.space.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-tasks.csv`} empty="No tasks are linked yet. Link an existing task to begin collaborating." columns={[
              { key: "title", header: "Task", minWidth: 250, render: (row) => <Link className="table-primary" href={`/beat-plans?task=${row.id}`}><strong>{row.title}</strong><span className="cell-sub">{row.project_name ?? row.client_name ?? "Internal work"}</span></Link> },
              { key: "status", header: "Status", render: (row) => statusPill(row.status) },
              { key: "priority", header: "Priority", value: (row) => row.priority },
              { key: "assignees", header: "Team", minWidth: 180, value: (row) => row.assignees.map((person) => person.name).join(", "), render: (row) => row.assignees.map((person) => person.name).join(", ") || "—" },
              { key: "due_at", header: "Schedule", minWidth: 185, value: (row) => row.due_at ?? row.start_at ?? "", render: (row) => <>{formatDateTime(row.start_at)}<span className="cell-sub">Due {formatDateTime(row.due_at)}</span></> },
              { key: "checklist_total", header: "Progress", render: (row) => <div className="space-progress"><div><i style={{ width: `${taskProgress(row)}%` }} /></div><span>{row.checklist_done}/{row.checklist_total}</span></div> },
              { key: "actions", header: "", width: 60, sortable: false, filter: false, render: (row) => writable ? <button className="icon-button" title="Remove from this space" aria-label={`Unlink ${row.title}`} onClick={async () => { setDetailError(""); try { await api(`/api/v1/collaboration-spaces/${selected.space.id}/tasks/${row.id}`, { method: "DELETE" }); await changed(); } catch (cause) { setDetailError(cause instanceof Error ? cause.message : "Could not unlink task."); } }}><X size={15} /></button> : null },
            ]} /></>}

            {tab === "notes" && <NotesPanel space={selected.space} currentUserID={currentUserID} onSpaceChanged={changed} />}

            {tab === "people" && <><div className="space-section-actions"><p>Membership controls access to this space. Task ownership and organization roles remain unchanged.</p>{selected.space.my_role === "owner" && writable && <button className="small ghost" onClick={() => setMembersOpen(true)}><UserPlus size={14} /> Add or remove members</button>}</div><DataGrid label="Shared space members" rows={selected.members} rowKey={(row) => row.user_id} autoHeight compact showToolbar exportFileName="space-members.csv" empty="No members are assigned to this space." columns={[
              { key: "name", header: "Member", minWidth: 220, render: (row) => <div className="member-cell"><span className="member-avatar">{row.name.slice(0, 1).toUpperCase()}</span><span><strong>{row.name}</strong><small>{row.employee_code || "Workspace user"}</small></span></div> },
              { key: "role", header: "Space role", render: (row) => <span className={`badge ${row.role === "owner" ? "red" : "gray"}`}>{row.role === "owner" ? "Owner" : "Member"}</span> },
              { key: "is_active", header: "Account", render: (row) => row.is_active ? "Active" : "Inactive" },
              { key: "created_at", header: "Joined", value: (row) => row.created_at, render: (row) => when(row.created_at) },
            ]} /></>}

            {tab === "activity" && <section className="space-activity-card"><div className="space-card-title"><Activity size={17} /><div><h3>Task activity</h3><p>A chronological view of work happening across this space.</p></div></div>{selected.activity.length ? <div className="space-timeline">{selected.activity.map((item) => <Link key={item.id} href={`/beat-plans?task=${item.task_id}`}><span className="activity-marker" /><div><small>{when(item.created_at)}</small><p><strong>{item.actor_name}</strong> {activityLabel(item.action)}</p><span>{item.task_title}</span></div><ChevronRight size={15} /></Link>)}</div> : <div className="drawer-empty"><Activity size={26} /><strong>No task updates yet</strong><p>Task changes, checklist updates, comments and attachments will appear here.</p></div>}</section>}
          </div>
        </>}
      </section>
    </div>

    {createOpen && <CreateSpaceDrawer users={users} usersError={usersError} onClose={() => setCreateOpen(false)} onCreated={created} />}
    {editOpen && selected && <EditSpaceDrawer space={selected.space} onClose={() => setEditOpen(false)} onSaved={async () => { setEditOpen(false); await changed(); }} />}
    {linkOpen && selected && writable && <LinkTaskDrawer space={selected.space} linked={selected.tasks} onClose={() => setLinkOpen(false)} onChanged={changed} />}
    {membersOpen && selected && writable && <MembersDrawer detail={selected} users={users} onClose={() => setMembersOpen(false)} onChanged={changed} />}
  </div>;
}
