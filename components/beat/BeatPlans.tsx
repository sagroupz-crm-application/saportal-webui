"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, MapPin, Plus, Send, Trash2, X } from "lucide-react";
import { api, badge, getUser } from "@/lib/api";
import Drawer from "@/components/Drawer";
import { addDays, formatDateTime, formatMinutes, fromLocalInput, isoDate, mondayDate, toLocalInput, type BeatPlan, type BeatPlanItem, type Option } from "@/lib/beat";

type PlanRow = { client_id: string; start_at: string; end_at: string; reminder_at: string; note: string; seq: number };

export default function BeatPlans({ clients, onChanged }: { clients: Option[]; onChanged: () => void }) {
  const me = getUser(); const canApprove = ["super_admin", "manager", "lead"].includes(me?.role ?? "");
  const [week, setWeek] = useState(mondayDate(new Date())); const [plans, setPlans] = useState<BeatPlan[]>([]);
  const [pending, setPending] = useState<BeatPlan[]>([]); const [editor, setEditor] = useState(false); const [rows, setRows] = useState<PlanRow[]>([]);
  const [remarks, setRemarks] = useState<Record<string, string>>({}); const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const weekStart = isoDate(week); const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(week, i)), [week]);
  const load = useCallback(async () => {
    try { const r = await api<{ data: BeatPlan[] }>(`/api/v1/beat-plans?week_start=${weekStart}&limit=200`); setPlans(r.data); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load Beat plans."); }
    if (canApprove) { try { const r = await api<{ data: BeatPlan[] }>("/api/v1/beat-plans/pending"); setPending(r.data); } catch { /* role-dependent */ } }
  }, [weekStart, canApprove]);
  useEffect(() => { void load(); }, [load]);
  const myPlan = plans.find((p) => p.user_id === me?.id);
  function openEditor() {
    const source = myPlan?.items ?? [];
    const start = new Date(days[0]); start.setHours(9, 0, 0, 0); const end = new Date(start); end.setHours(10);
    setRows(source.length ? source.map((item) => ({ client_id: item.client_id, start_at: toLocalInput(item.start_at ?? item.day), end_at: toLocalInput(item.end_at ?? new Date(new Date(item.start_at ?? item.day).getTime() + 3600000)), reminder_at: toLocalInput(item.reminder_at), note: item.note ?? "", seq: item.seq })) : [{ client_id: "", start_at: toLocalInput(start), end_at: toLocalInput(end), reminder_at: "", note: "", seq: 1 }]);
    setEditor(true); setError("");
  }
  function updateRow(index: number, patch: Partial<PlanRow>) { setRows((old) => old.map((row, i) => i === index ? { ...row, ...patch } : row)); }
  async function save() {
    const complete = rows.filter((r) => r.client_id && r.start_at && r.end_at);
    if (complete.length !== rows.length || !complete.length) return setError("Every visit needs a customer, start time, and end time.");
    if (complete.some((r) => new Date(r.end_at) <= new Date(r.start_at))) return setError("Every visit end time must be after its start time.");
    const items = complete.map((r, i) => ({ client_id: r.client_id, day: isoDate(new Date(r.start_at)), start_at: fromLocalInput(r.start_at), end_at: fromLocalInput(r.end_at), reminder_at: fromLocalInput(r.reminder_at) ?? null, note: r.note, seq: r.seq || i + 1 }));
    try { await api("/api/v1/beat-plans", { method: "POST", body: JSON.stringify({ week_start: weekStart, items }) }); setEditor(false); setNotice("Beat schedule saved as draft."); await load(); onChanged(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not save Beat schedule."); }
  }
  async function action(plan: BeatPlan, operation: "submit" | "approve" | "reject") {
    try {
      if (operation === "submit") await api(`/api/v1/beat-plans/${plan.id}/submit`, { method: "POST" });
      else await api(`/api/v1/beat-plans/${plan.id}/decision`, { method: "POST", body: JSON.stringify({ action: operation, remarks: remarks[plan.id] || null }) });
      setNotice(`Beat plan ${operation === "submit" ? "submitted" : operation === "approve" ? "approved" : "rejected"}.`); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Beat plan action failed."); }
  }
  function planCard(plan: BeatPlan, mine: boolean) {
    const progress = plan.total_items ? Math.round(plan.done_items / plan.total_items * 100) : 0;
    const minutes = plan.items.reduce((sum, item) => sum + item.planned_minutes, 0);
    return <article className="beat-plan-card" key={plan.id}><header><div><h3>{mine ? "My Beat schedule" : plan.user_name}</h3><p>{plan.total_items} customer visits · {formatMinutes(minutes)} planned</p></div><span className={`badge ${badge(plan.status)}`}>{plan.status}</span></header><div className="plan-progress"><div><i style={{ width: `${progress}%` }} /></div><span>{plan.done_items}/{plan.total_items} completed from approved visits</span></div><div className="plan-timeline">{plan.items.sort((a, b) => new Date(a.start_at ?? a.day).getTime() - new Date(b.start_at ?? b.day).getTime()).map((item) => <div key={item.id} className={item.done ? "done" : ""}><span className="timeline-dot">{item.done && <Check size={12} />}</span><div><strong>{item.client_name}</strong><p><CalendarDays size={12} />{formatDateTime(item.start_at)} {item.end_at && <>– {new Date(item.end_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</>}</p>{item.note && <small>{item.note}</small>}</div><span>{formatMinutes(item.planned_minutes)}</span></div>)}</div>{plan.remarks && <p className="plan-remarks">Approver remarks: {plan.remarks}</p>}<footer>{mine && ["draft", "rejected"].includes(plan.status) && <><button className="small ghost" onClick={openEditor}>Edit schedule</button>{plan.status === "draft" && <button className="small" onClick={() => action(plan, "submit")}><Send size={13} /> Submit for approval</button>}</>}{canApprove && plan.status === "submitted" && <div className="plan-approval"><input aria-label="Approval remarks" placeholder="Approval remarks…" value={remarks[plan.id] ?? ""} onChange={(e) => setRemarks({ ...remarks, [plan.id]: e.target.value })} /><button className="small" onClick={() => action(plan, "approve")}>Approve</button><button className="small ghost" onClick={() => action(plan, "reject")}>Reject</button></div>}</footer></article>;
  }
  return <div className="beat-plans-view">
    <div className="plan-toolbar"><div><button className="ghost" onClick={() => setWeek(addDays(week, -7))}><ChevronLeft size={15} /> Previous</button><strong>{days[0].toLocaleDateString("en-IN", { day: "2-digit", month: "short" })} – {days[6].toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</strong><button className="ghost" onClick={() => setWeek(addDays(week, 7))}>Next <ChevronRight size={15} /></button><button className="ghost" onClick={() => setWeek(mondayDate(new Date()))}>This week</button></div><button onClick={openEditor}><Plus size={15} /> {myPlan ? "Edit my schedule" : "Plan my week"}</button></div>
    {error && <div className="beat-form-error">{error}</div>}{notice && <div className="beat-notice" onClick={() => setNotice("")}>{notice}<X size={14} /></div>}
    {!myPlan && <div className="empty-plan"><CalendarDays size={28} /><h3>No Beat schedule for this week</h3><p>Plan customer visits with exact times, reminders, and expected duration.</p><button onClick={openEditor}>Create scheduled Beat</button></div>}
    {myPlan && planCard(myPlan, true)}
    {canApprove && <section className="team-plans"><h2>Team schedules {pending.length > 0 && <span className="badge amber">{pending.length} awaiting approval</span>}</h2>{plans.filter((p) => p.user_id !== me?.id).map((p) => planCard(p, false))}{!plans.some((p) => p.user_id !== me?.id) && <p className="muted">No team Beat schedules for this week.</p>}</section>}
    {editor && <Drawer open title={`Scheduled Beat · ${isoDate(week)}`} onClose={() => setEditor(false)}><div className="beat-plan-editor"><p className="muted">Add each customer visit with its exact time. Approved field visits automatically complete matching schedule items.</p>{rows.map((row, index) => <section className="plan-edit-row" key={index}><div className="plan-edit-head"><strong>Visit {index + 1}</strong><button className="icon-button" disabled={rows.length === 1} onClick={() => setRows(rows.filter((_, i) => i !== index))} aria-label={`Remove visit ${index + 1}`}><Trash2 size={15} /></button></div><div className="field"><label>Customer</label><select value={row.client_id} onChange={(e) => updateRow(index, { client_id: e.target.value })}><option value="">Select customer…</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div><div className="field-row"><div className="field"><label>Start</label><input type="datetime-local" value={row.start_at} onChange={(e) => updateRow(index, { start_at: e.target.value })} /></div><div className="field"><label>End</label><input type="datetime-local" value={row.end_at} onChange={(e) => updateRow(index, { end_at: e.target.value })} /></div></div><div className="schedule-duration"><Clock3 size={14} /> {formatMinutes(Math.max(0, Math.round((new Date(row.end_at).getTime() - new Date(row.start_at).getTime()) / 60000)))} planned</div><div className="field"><label>Reminder (optional)</label><input type="datetime-local" value={row.reminder_at} onChange={(e) => updateRow(index, { reminder_at: e.target.value })} /></div><div className="field"><label>Visit objective</label><textarea rows={2} placeholder="Follow up quotation, product demo, collection…" value={row.note} onChange={(e) => updateRow(index, { note: e.target.value })} /></div></section>)}<div className="plan-edit-actions"><button className="ghost" onClick={() => { const start = new Date(days[0]); start.setHours(9); const end = new Date(start); end.setHours(10); setRows([...rows, { client_id: "", start_at: toLocalInput(start), end_at: toLocalInput(end), reminder_at: "", note: "", seq: rows.length + 1 }]); }}><Plus size={14} /> Add visit</button><span /><button className="ghost" onClick={() => setEditor(false)}>Cancel</button><button onClick={save}>Save draft</button></div></div></Drawer>}
  </div>;
}
