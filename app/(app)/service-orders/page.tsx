"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Drawer from "@/components/Drawer";
import { confirmDialog } from "@/components/Confirm";
import { api, badge, getUser } from "@/lib/api";
import { shortDate, type OrgOption, type ServiceOrder, type Technician, type UserOption } from "@/lib/operations";
import { toast } from "@/lib/toast";
import DataGrid from "@/components/grid/DataGrid";

type Skill = { id: string; user_id: string; user_name: string; employee_code: string; skill: string; proficiency: number };
const emptyForm = () => ({ title: "", customer_org_id: "", description: "", priority: "normal", skills: "", scheduled_start: "", scheduled_end: "", location_text: "", latitude: "", longitude: "" });
const iso = (value: string) => value ? new Date(value).toISOString() : undefined;

export default function ServiceOrdersPage() {
  const [orders, setOrders] = useState<ServiceOrder[]>([]);
  const [orgs, setOrgs] = useState<OrgOption[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [priority, setPriority] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<ServiceOrder | null>(null);
  const [resolution, setResolution] = useState("");
  const [recommendFor, setRecommendFor] = useState<ServiceOrder | null>(null);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [recommendLoading, setRecommendLoading] = useState(false);
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [skillForm, setSkillForm] = useState({ user_id: "", skill: "", proficiency: 3 });
  const canManage = !["employee", "marketing_user"].includes(getUser()?.role ?? "");

  const load = useCallback(async () => {
    setLoading(true);
    try { const search = new URLSearchParams({ limit: "200" }); if (query) search.set("q", query); if (status) search.set("status", status); const response = await api<{ data: ServiceOrder[] }>(`/api/v1/service-orders?${search}`); setOrders(response.data); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to load service dispatch"); }
    finally { setLoading(false); }
  }, [query, status]);
  const loadSkills = useCallback(() => api<{ data: Skill[] }>("/api/v1/user-skills").then((r) => setSkills(r.data)).catch(() => {}), []);
  useEffect(() => { const timer = setTimeout(load, 250); return () => clearTimeout(timer); }, [load]);
  useEffect(() => { loadSkills(); api<{ data: OrgOption[] }>("/api/v1/organizations?kind=customer&limit=500").then((r) => setOrgs(r.data)).catch(() => {}); api<{ data: UserOption[] }>("/api/v1/users?limit=500").then((r) => setUsers(r.data)).catch(() => {}); }, [loadSkills]);
  const visible = useMemo(() => orders.filter((order) => !priority || order.priority === priority), [orders, priority]);

  async function createOrder(e: React.FormEvent) {
    e.preventDefault(); setSaving(true);
    try {
      const response = await api<{ data: { service_number: string } }>("/api/v1/service-orders", { method: "POST", body: JSON.stringify({ title: form.title, customer_org_id: form.customer_org_id || undefined, description: form.description, priority: form.priority, required_skills: form.skills.split(",").map((s) => s.trim()).filter(Boolean), scheduled_start: iso(form.scheduled_start), scheduled_end: iso(form.scheduled_end), location_text: form.location_text, latitude: form.latitude ? Number(form.latitude) : undefined, longitude: form.longitude ? Number(form.longitude) : undefined }) });
      toast.success(`Service order ${response.data.service_number} created.`); setCreateOpen(false); setForm(emptyForm()); load();
    } catch { /* toast */ }
    finally { setSaving(false); }
  }
  async function openRecommendations(order: ServiceOrder) {
    setDetail(null); setRecommendFor(order); setRecommendLoading(true);
    try { const response = await api<{ data: Technician[] }>(`/api/v1/technicians?service_id=${order.id}`); setTechnicians(response.data); }
    catch { setTechnicians([]); }
    finally { setRecommendLoading(false); }
  }
  async function assign(userId?: string) {
    if (!recommendFor) return; setSaving(true);
    try {
      if (userId) await api(`/api/v1/service-orders/${recommendFor.id}/assign`, { method: "POST", body: JSON.stringify({ assignee_id: userId }) });
      else await api(`/api/v1/service-orders/${recommendFor.id}/auto-assign`, { method: "POST", body: "{}" });
      toast.success("Technician assigned and service order scheduled."); setRecommendFor(null); load();
    } catch { /* toast */ }
    finally { setSaving(false); }
  }
  async function updateStatus(order: ServiceOrder, next: string) {
    if (next === "completed" && !resolution.trim()) { setDetail(order); setResolution(order.resolution); toast.error("Add a service resolution before completing this order."); return; }
    try { await api(`/api/v1/service-orders/${order.id}`, { method: "PATCH", body: JSON.stringify({ status: next, resolution }) }); toast.success("Service status updated."); setDetail(null); setResolution(""); load(); } catch { /* toast */ }
  }
  async function saveSkill(e: React.FormEvent) {
    e.preventDefault();
    try { await api("/api/v1/user-skills", { method: "POST", body: JSON.stringify(skillForm) }); setSkillForm({ user_id: "", skill: "", proficiency: 3 }); toast.success("Technician skill saved."); loadSkills(); } catch { /* toast */ }
  }
  async function removeSkill(skill: Skill) {
    if (!await confirmDialog({ title: `Remove ${skill.skill}?`, message: `${skill.user_name} will no longer match this skill in dispatch recommendations.`, confirmLabel: "Remove skill", danger: true })) return;
    try { await api(`/api/v1/user-skills/${skill.id}`, { method: "DELETE" }); loadSkills(); } catch { /* toast */ }
  }

  return <>
    <div className="page-head page-head-actions"><div><h1>Service Dispatch</h1><div className="sub">Match work to technician skills, proficiency and live workload; track execution through resolution.</div></div>{canManage && <div className="page-actions"><button className="ghost" onClick={() => setSkillsOpen(true)}>Technician skills</button><button onClick={() => { setForm(emptyForm()); setCreateOpen(true); }}>+ New service order</button></div>}</div>
    {error && <div className="error-banner">{error}<button className="small ghost" onClick={load}>Retry</button></div>}
    <div className="stat-grid operations-stats"><div className="stat-card"><div className="value">{orders.filter((o) => o.status === "unassigned").length}</div><div className="label">Awaiting dispatch</div></div><div className="stat-card"><div className="value">{orders.filter((o) => ["scheduled", "in_progress"].includes(o.status)).length}</div><div className="label">Active workload</div></div><div className="stat-card"><div className="value">{orders.filter((o) => ["urgent", "high"].includes(o.priority) && !["completed", "cancelled"].includes(o.status)).length}</div><div className="label">High priority</div></div><div className="stat-card"><div className="value">{orders.filter((o) => o.status === "completed").length}</div><div className="label">Completed</div></div></div>
    <div className="panel filter-panel"><div className="toolbar"><input className="search-input" placeholder="Search service number, title or customer…" value={query} onChange={(e) => setQuery(e.target.value)} /><select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{["unassigned", "scheduled", "in_progress", "on_hold", "completed", "cancelled"].map((s) => <option key={s}>{s.replaceAll("_", " ")}</option>)}</select><select value={priority} onChange={(e) => setPriority(e.target.value)}><option value="">All priorities</option>{["urgent", "high", "normal", "low"].map((p) => <option key={p}>{p}</option>)}</select><button className="ghost" onClick={() => { setQuery(""); setStatus(""); setPriority(""); }}>Clear filters</button></div></div>
    <DataGrid label="Service dispatch" rows={visible} rowKey={(order) => order.id} loading={loading} empty="No service orders match this view." showToolbar columns={[
      { key: "service_number", header: "Service", render: (order) => <><button className="link-button" onClick={() => { setDetail(order); setResolution(order.resolution); }}>{order.service_number}</button><div className="cell-sub">{order.title}</div></> },
      { key: "customer_name", header: "Customer / location", render: (order) => <>{order.customer_name ?? "—"}<div className="cell-sub">{order.location_text || "No location"}</div></> },
      { key: "priority", header: "Priority", render: (order) => <span className={`badge ${["urgent", "high"].includes(order.priority) ? "red" : order.priority === "normal" ? "blue" : "gray"}`}>{order.priority}</span> },
      { key: "required_skills", header: "Required skills", value: (order) => order.required_skills.join(", "), render: (order) => order.required_skills.length ? <div className="tag-list">{order.required_skills.map((skill) => <span className="badge gray" key={skill}>{skill}</span>)}</div> : "Any skill" },
      { key: "scheduled_start", header: "Schedule", render: (order) => shortDate(order.scheduled_start) },
      { key: "assignee_name", header: "Technician", value: (order) => order.assignee_name ?? "", render: (order) => order.assignee_name ?? <span className="muted">Unassigned</span> },
      { key: "status", header: "Status", render: (order) => <span className={`badge ${badge(order.status)}`}>{order.status.replaceAll("_", " ")}</span> },
      { key: "actions", header: "Actions", render: (order) => <div className="row-actions"><button className="small ghost" onClick={() => { setDetail(order); setResolution(order.resolution); }}>Open</button>{canManage && !["completed", "cancelled"].includes(order.status) && <button className="small" onClick={() => openRecommendations(order)}>{order.assignee_id ? "Reassign" : "Dispatch"}</button>}</div>, sortable: false, filter: false, minWidth: 170 },
    ]} />

    <Drawer open={createOpen} title="Create service order" onClose={() => setCreateOpen(false)}><form onSubmit={createOrder}><div className="drawer-section"><h3>Work request</h3><div className="field"><label>Title *</label><input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Preventive maintenance / installation / breakdown" /></div><div className="dynamic-field-grid"><div className="field"><label>Customer</label><select value={form.customer_org_id} onChange={(e) => setForm({ ...form, customer_org_id: e.target.value })}><option value="">No customer selected</option>{orgs.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}</select></div><div className="field"><label>Priority</label><select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>{["low", "normal", "high", "urgent"].map((p) => <option key={p}>{p}</option>)}</select></div></div><div className="field"><label>Problem / scope *</label><textarea required rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div></div>
      <div className="drawer-section"><h3>Dispatch requirements</h3><div className="field"><label>Required skills (comma separated)</label><input value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} placeholder="electrical, hvac, installation" /><span className="field-help">Auto-assignment only chooses technicians who have every listed skill.</span></div><div className="dynamic-field-grid"><div className="field"><label>Scheduled start</label><input type="datetime-local" value={form.scheduled_start} onChange={(e) => setForm({ ...form, scheduled_start: e.target.value })} /></div><div className="field"><label>Scheduled end</label><input type="datetime-local" min={form.scheduled_start} value={form.scheduled_end} onChange={(e) => setForm({ ...form, scheduled_end: e.target.value })} /></div></div></div>
      <div className="drawer-section"><h3>Location</h3><div className="field"><label>Site address</label><textarea rows={2} value={form.location_text} onChange={(e) => setForm({ ...form, location_text: e.target.value })} /></div><div className="dynamic-field-grid"><div className="field"><label>Latitude</label><input type="number" step="any" min="-90" max="90" value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })} /></div><div className="field"><label>Longitude</label><input type="number" step="any" min="-180" max="180" value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })} /></div></div></div><div className="drawer-actions"><button type="button" className="ghost" onClick={() => setCreateOpen(false)}>Cancel</button><button disabled={saving} type="submit">{saving ? "Creating…" : "Create service order"}</button></div></form></Drawer>

    <Drawer open={Boolean(detail)} title={detail?.service_number ?? "Service details"} onClose={() => setDetail(null)}>{detail && <div className="detail-stack"><div className="drawer-section"><div className="section-head"><div><h3>{detail.title}</h3><p>{detail.description}</p></div><span className={`badge ${badge(detail.status)}`}>{detail.status.replaceAll("_", " ")}</span></div><dl className="detail-list"><div><dt>Customer</dt><dd>{detail.customer_name ?? "—"}</dd></div><div><dt>Technician</dt><dd>{detail.assignee_name ?? "Unassigned"}</dd></div><div><dt>Schedule</dt><dd>{shortDate(detail.scheduled_start)} → {shortDate(detail.scheduled_end)}</dd></div><div><dt>Skills</dt><dd>{detail.required_skills.join(", ") || "Any"}</dd></div><div><dt>Location</dt><dd>{detail.location_text || "—"}{detail.latitude != null && detail.longitude != null ? ` (${detail.latitude}, ${detail.longitude})` : ""}</dd></div></dl></div><div className="field"><label>Service resolution / work notes</label><textarea rows={4} value={resolution} onChange={(e) => setResolution(e.target.value)} placeholder="Work performed, parts used, customer confirmation…" /></div><div className="field"><label>Execution status</label><select value={detail.status} onChange={(e) => updateStatus(detail, e.target.value)}>{["unassigned", "scheduled", "in_progress", "on_hold", "completed", "cancelled"].map((s) => <option key={s} value={s}>{s.replaceAll("_", " ")}</option>)}</select></div>{detail.status !== "completed" && <button disabled={!resolution.trim()} onClick={() => updateStatus(detail, "completed")}>Complete with resolution</button>}{canManage && !["completed", "cancelled"].includes(detail.status) && <button className="ghost" onClick={() => openRecommendations(detail)}>Find technician</button>}</div>}</Drawer>

    <Drawer open={Boolean(recommendFor)} title={`Technician recommendations${recommendFor ? ` · ${recommendFor.service_number}` : ""}`} onClose={() => setRecommendFor(null)}>{recommendFor && <div className="detail-stack"><div className="balance-callout"><span>Required skills</span><strong>{recommendFor.required_skills.join(", ") || "Any skill"}</strong></div>{canManage && <button disabled={saving || recommendLoading || technicians.length === 0} onClick={() => assign()}>{saving ? "Assigning…" : "Auto-assign best match"}</button>}{recommendLoading ? <div className="table-empty">Scoring skills, proficiency and current workload…</div> : technicians.length === 0 ? <div className="table-empty">No technician skills are configured yet. Add skills before dispatching.</div> : technicians.map((tech, index) => <div className={`technician-card ${tech.matched_skills === recommendFor.required_skills.length ? "eligible" : ""}`} key={tech.user_id}><div className="technician-rank">#{index + 1}</div><div className="technician-info"><strong>{tech.name}</strong><span>{tech.employee_code || "No employee code"} · {tech.open_jobs} open job{tech.open_jobs === 1 ? "" : "s"}</span><div className="tag-list">{tech.skills.map((s) => <span className="badge gray" key={s}>{s}</span>)}</div></div><div className="technician-score"><strong>{tech.score}</strong><span>{tech.matched_skills}/{recommendFor.required_skills.length} skills</span><small>{tech.proficiency.toFixed(1)}/5 proficiency</small></div><button className="small ghost" disabled={saving || tech.matched_skills !== recommendFor.required_skills.length} onClick={() => assign(tech.user_id)}>Assign</button></div>)}</div>}</Drawer>

    <Drawer open={skillsOpen} title="Technician skill matrix" onClose={() => setSkillsOpen(false)}><form onSubmit={saveSkill}><div className="drawer-section"><h3>Add or update a skill</h3><div className="field"><label>Technician *</label><select required value={skillForm.user_id} onChange={(e) => setSkillForm({ ...skillForm, user_id: e.target.value })}><option value="">Select user</option>{users.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}</select></div><div className="dynamic-field-grid"><div className="field"><label>Skill *</label><input required value={skillForm.skill} onChange={(e) => setSkillForm({ ...skillForm, skill: e.target.value })} placeholder="HVAC" /></div><div className="field"><label>Proficiency (1–5)</label><input required type="number" min="1" max="5" value={skillForm.proficiency} onChange={(e) => setSkillForm({ ...skillForm, proficiency: Number(e.target.value) })} /></div></div><button type="submit">Save skill</button></div></form><div className="drawer-section"><h3>Current matrix</h3>{skills.length === 0 ? <p className="muted">No skills configured.</p> : skills.map((skill) => <div className="detail-item" key={skill.id}><div><strong>{skill.user_name} · {skill.skill}</strong><span>Proficiency {skill.proficiency}/5</span></div><button className="small ghost" onClick={() => removeSkill(skill)}>Remove</button></div>)}</div></Drawer>
  </>;
}
