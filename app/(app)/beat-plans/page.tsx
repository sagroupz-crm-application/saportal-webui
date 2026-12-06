"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarRange, CheckSquare, Clock3, ListTodo, Plus, RefreshCw, Route } from "lucide-react";
import { api } from "@/lib/api";
import type { BeatTask, Option } from "@/lib/beat";
import TaskWorkspace from "@/components/beat/TaskWorkspace";
import BeatPlans from "@/components/beat/BeatPlans";
import BeatTimesheet from "@/components/beat/BeatTimesheet";
import "./beat.css";

type Tab = "tasks" | "plans" | "time";

export default function BeatPlansPage() {
  const [tab, setTab] = useState<Tab>("tasks"); const [tasks, setTasks] = useState<BeatTask[]>([]);
  const [users, setUsers] = useState<Option[]>([]); const [clients, setClients] = useState<Option[]>([]); const [projects, setProjects] = useState<Option[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState(""); const [initialTaskId, setInitialTaskId] = useState("");
  const loadTasks = useCallback(async () => {
    try { const r = await api<{ data: BeatTask[] }>("/api/v1/beat-tasks"); setTasks(r.data.map((task) => ({ ...task, labels: Array.isArray(task.labels) ? task.labels : [], assignees: Array.isArray(task.assignees) ? task.assignees : [] }))); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load Beat tasks."); }
  }, []);
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("task"); if (requested) setInitialTaskId(requested);
    setLoading(true);
    void Promise.allSettled([
      api<{ data: Option[] }>("/api/v1/users/options"), api<{ data: Option[] }>("/api/v1/clients?limit=500"), api<{ data: Option[] }>("/api/v1/projects?limit=500"),
    ]).then(([u, c, p]) => {
      if (u.status === "fulfilled") setUsers(u.value.data); if (c.status === "fulfilled") setClients(c.value.data); if (p.status === "fulfilled") setProjects(p.value.data);
      void loadTasks().finally(() => setLoading(false));
    });
  }, [loadTasks]);
  const open = tasks.filter((t) => !["done", "cancelled"].includes(t.status)).length;
  return <div className="beat-page">
    <header className="beat-page-head"><div><div className="beat-title-icon"><Route size={22} /></div><div><h1>Beat & Task Workspace</h1><p>Plan field work, assign outcomes, collaborate, and account for every working minute.</p></div></div><button className="ghost" onClick={() => { setLoading(true); void loadTasks().finally(() => setLoading(false)); }}><RefreshCw size={15} className={loading ? "spin" : ""} /> Refresh</button></header>
    <nav className="beat-tabs" aria-label="Beat workspace views"><button className={tab === "tasks" ? "active" : ""} onClick={() => setTab("tasks")}><ListTodo size={17} /><span>Tasks</span><small>{open} open</small></button><button className={tab === "plans" ? "active" : ""} onClick={() => setTab("plans")}><CalendarRange size={17} /><span>Beat schedule</span><small>Timed customer visits</small></button><button className={tab === "time" ? "active" : ""} onClick={() => setTab("time")}><Clock3 size={17} /><span>Beat timesheet</span><small>{tasks.reduce((sum, t) => sum + t.actual_hours, 0).toFixed(1)} hours logged</small></button></nav>
    {error && <div className="beat-form-error page-error" role="alert">{error}</div>}
    {loading && !tasks.length ? <div className="beat-loading"><span /><p>Loading your work workspace…</p></div> : <>
      {tab === "tasks" && <TaskWorkspace tasks={tasks} users={users} clients={clients} projects={projects} onReload={() => void loadTasks()} initialTaskId={initialTaskId} />}
      {tab === "plans" && <BeatPlans clients={clients} onChanged={() => void loadTasks()} />}
      {tab === "time" && <BeatTimesheet tasks={tasks} projects={projects} onChanged={() => void loadTasks()} />}
    </>}
  </div>;
}
