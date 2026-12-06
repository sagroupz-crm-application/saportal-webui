"use client";

import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { toast } from "@/lib/toast";
import { confirmDialog } from "@/components/Confirm";
import Drawer from "@/components/Drawer";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import DataGrid from "@/components/grid/DataGrid";
import HierarchyTree from "@/components/admin/HierarchyTree";
import { useUnsavedChanges } from "@/components/admin/useUnsavedChanges";

type Settings = Record<string, any>;
type Workspace = {
  id: string; code: string; name: string; status: string;
  settings: Settings; is_platform_admin: boolean;
};
type WorkspaceSummary = {
  id: string; code: string; name: string; status: string;
  user_count: number; created_at: string; settings: Settings;
};
type Level = { id: string; name: string; code: string; rank: number; is_active: boolean };
type Unit = {
  id: string; name: string; code: string; parent_id?: string; level_id?: string;
  level_name?: string; manager_id?: string; manager_name?: string;
  member_count: number; is_active: boolean;
};
type Membership = {
  id: string; user_id: string; user_name: string; employee_code?: string;
  unit_id: string; unit_name: string; level_id?: string; level_name?: string;
  is_primary: boolean; valid_from?: string; valid_to?: string;
};
type Opt = { id: string; name: string; employee_code?: string };
const FEATURES = [
  ["sales", "Sales & opportunities"], ["attendance", "Attendance"],
  ["leaves", "Leave management"], ["payroll", "Payroll"],
  ["claims", "Expense claims"], ["timesheets", "Timesheets"],
  ["field_tracking", "Field tracking"], ["operations", "Orders & service"],
  ["module_builder", "Module Builder"], ["reports", "Reports & exports"], ["ai", "AI insights"],
  ["notifications", "Notifications"],
] as const;
const FEATURE_HELP: Record<string, string> = {
  sales: "Pipeline, customers, products and quotations", attendance: "Shifts, check-in and regularization",
  leaves: "Policies, balances and holiday calendars", payroll: "Salary structures and payslips",
  claims: "Travel bills, rates and reimbursements", timesheets: "Project hours and weekly approval",
  field_tracking: "Visits, beat plans, location and distance", operations: "Orders, payments and service dispatch",
  module_builder: "Custom modules, dynamic records and automation rules",
  reports: "Report builder, saved views and exports", ai: "AI assistant and opportunity insights",
  notifications: "In-app alerts, mentions and updates",
};
const ACCENTS = ["#c81e32", "#2563eb", "#0f766e", "#6d28d9", "#b45309"];
const day = (value?: string) => value ? new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
const grid: React.CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12 };

export default function ClientSetupPage() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [levels, setLevels] = useState<Level[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [users, setUsers] = useState<Opt[]>([]);
  const [tab, setTab] = useState<"profile" | "appearance" | "hierarchy" | "members" | "clients">("profile");
  const [drawer, setDrawer] = useState<"level" | "unit" | "member" | "client" | null>(null);
  const [editingLevel, setEditingLevel] = useState<Level | null>(null);
  const [editingUnit, setEditingUnit] = useState<Unit | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [levelForm, setLevelForm] = useState({ name: "", code: "", rank: "1", is_active: true });
  const [unitForm, setUnitForm] = useState({ name: "", code: "", parent_id: "", level_id: "", manager_id: "", is_active: true });
  const [memberForm, setMemberForm] = useState({ user_id: "", unit_id: "", level_id: "", is_primary: true, valid_from: "", valid_to: "" });
  const [clientForm, setClientForm] = useState({ code: "", name: "", admin_name: "", admin_email: "", password: "", timezone: "Asia/Kolkata", locale: "en-IN", currency: "INR" });
  const [workspaceSnapshot, setWorkspaceSnapshot] = useState("");
  const [drawerInitial, setDrawerInitial] = useState("");
  const workspaceDirty = !!workspace && JSON.stringify(workspace) !== workspaceSnapshot;
  const drawerDirty = !!drawer && JSON.stringify(drawer === "level" ? levelForm : drawer === "unit" ? unitForm : drawer === "member" ? memberForm : clientForm) !== drawerInitial;
  useUnsavedChanges(workspaceDirty || drawerDirty);
  async function closeDrawer() {
    if (!drawerDirty || await confirmDialog({ title: "Discard unsaved changes?", message: "Your changes in this drawer have not been saved.", confirmLabel: "Discard changes", danger: true })) setDrawer(null);
  }

  async function loadWorkspace() {
    const r = await api<{ data: Workspace }>("/api/v1/workspace");
    setWorkspace(r.data); setWorkspaceSnapshot(JSON.stringify(r.data));
    if (r.data.is_platform_admin) {
      const list = await api<{ data: WorkspaceSummary[] }>("/api/v1/workspaces");
      setWorkspaces(list.data);
    }
  }
  async function loadHierarchy() {
    const [l, u, m, people] = await Promise.all([
      api<{ data: Level[] }>("/api/v1/hierarchy/levels"),
      api<{ data: Unit[] }>("/api/v1/hierarchy/units"),
      api<{ data: Membership[] }>("/api/v1/hierarchy/memberships"),
      api<{ data: Opt[] }>("/api/v1/users?limit=500"),
    ]);
    setLevels(l.data); setUnits(u.data); setMemberships(m.data); setUsers(people.data);
  }
  useEffect(() => {
    Promise.all([loadWorkspace(), loadHierarchy()]).catch((e) => setError(e instanceof Error ? e.message : "Unable to load client setup"));
  }, []);

  const unitName = useMemo(() => Object.fromEntries(units.map((u) => [u.id, u.name])), [units]);
  const features = {
    sales: true, attendance: true, leaves: true, payroll: true, claims: true,
    timesheets: true, field_tracking: true, operations: false, module_builder: true, reports: true,
    ai: true, notifications: true, ...(workspace?.settings?.features ?? {}),
  };
  const appearance = { accent: "#c81e32", density: "comfortable", navigation: "expanded", ...(workspace?.settings?.appearance ?? {}) };

  async function saveProfile(e: React.FormEvent, successMessage = "Client profile saved.") {
    e.preventDefault(); if (!workspace) return;
    setBusy(true); setError("");
    try {
      await api("/api/v1/workspace", { method: "PATCH", body: JSON.stringify({ name: workspace.name, settings: workspace.settings }) });
      await loadWorkspace();
      window.dispatchEvent(new Event("workspace-features-changed"));
      toast.success(successMessage);
    } catch (e) { setError(e instanceof Error ? e.message : "Save failed"); }
    finally { setBusy(false); }
  }
  function openLevel(level?: Level) {
    const next = level ? { name: level.name, code: level.code, rank: String(level.rank), is_active: level.is_active } : { name: "", code: "", rank: String(levels.length + 1), is_active: true };
    setEditingLevel(level ?? null); setLevelForm(next); setDrawerInitial(JSON.stringify(next)); setDrawer("level");
  }
  function openUnit(unit?: Unit) {
    const next = unit ? { name: unit.name, code: unit.code, parent_id: unit.parent_id ?? "", level_id: unit.level_id ?? "", manager_id: unit.manager_id ?? "", is_active: unit.is_active } : { name: "", code: "", parent_id: "", level_id: "", manager_id: "", is_active: true };
    setEditingUnit(unit ?? null); setUnitForm(next); setDrawerInitial(JSON.stringify(next)); setDrawer("unit");
  }
  async function saveLevel(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    try {
      await api(editingLevel ? `/api/v1/hierarchy/levels/${editingLevel.id}` : "/api/v1/hierarchy/levels", {
        method: editingLevel ? "PATCH" : "POST",
        body: JSON.stringify({ name: levelForm.name, code: levelForm.code, rank: Number(levelForm.rank), is_active: levelForm.is_active }),
      });
      setDrawer(null); await loadHierarchy(); toast.success(editingLevel ? "Level updated." : "Level created.");
    } catch { /* global error toast */ } finally { setBusy(false); }
  }
  async function saveUnit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    try {
      await api(editingUnit ? `/api/v1/hierarchy/units/${editingUnit.id}` : "/api/v1/hierarchy/units", {
        method: editingUnit ? "PATCH" : "POST",
        body: JSON.stringify({
          name: unitForm.name, code: unitForm.code, parent_id: unitForm.parent_id || undefined,
          level_id: unitForm.level_id || undefined, manager_id: unitForm.manager_id || undefined, is_active: unitForm.is_active,
        }),
      });
      setDrawer(null); await loadHierarchy(); toast.success(editingUnit ? "Unit updated." : "Unit created.");
    } catch { /* global error toast */ } finally { setBusy(false); }
  }
  async function moveUnit(unit: Unit, parentID: string | null) {
    const parentName = parentID ? units.find((item) => item.id === parentID)?.name : "the hierarchy root";
    if (!await confirmDialog({ title: `Move ${unit.name}?`, message: `The unit and all of its descendants will move under ${parentName}.`, impact: "Historical records are unchanged. Future hierarchy-manager approval resolution uses the new tree.", confirmLabel: "Move unit" })) return;
    try { await api(`/api/v1/hierarchy/units/${unit.id}/parent`, { method: "PUT", body: JSON.stringify({ parent_id: parentID }) }); await loadHierarchy(); toast.success("Hierarchy parent updated."); }
    catch (e) { setError(e instanceof Error ? e.message : "Hierarchy move failed"); }
  }
  async function saveMember(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    try {
      await api("/api/v1/hierarchy/memberships", { method: "POST", body: JSON.stringify({
        user_id: memberForm.user_id, unit_id: memberForm.unit_id, level_id: memberForm.level_id || undefined,
        is_primary: memberForm.is_primary, valid_from: memberForm.valid_from || undefined, valid_to: memberForm.valid_to || undefined,
      }) });
      setDrawer(null); await loadHierarchy(); toast.success("User added to the hierarchy.");
    } catch { /* global error toast */ } finally { setBusy(false); }
  }
  async function remove(path: string, title: string) {
    if (!await confirmDialog({ title, message: "This configuration will no longer be available to new transactions.", confirmLabel: "Delete", danger: true })) return;
    try { await api(path, { method: "DELETE" }); await loadHierarchy(); toast.success("Configuration removed."); } catch { /* global toast */ }
  }
  async function onboardClient(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const r = await api<{ data: { code?: string; org_id?: string } }>("/api/v1/workspaces", { method: "POST", body: JSON.stringify({
        code: clientForm.code, name: clientForm.name, admin_name: clientForm.admin_name,
        admin_email: clientForm.admin_email, password: clientForm.password,
        settings: { timezone: clientForm.timezone, locale: clientForm.locale, currency: clientForm.currency },
      }) });
      toast.success(`Client ${r.data.code ?? clientForm.code.toUpperCase()} onboarded.`);
      setDrawer(null); setClientForm({ code: "", name: "", admin_name: "", admin_email: "", password: "", timezone: "Asia/Kolkata", locale: "en-IN", currency: "INR" });
      await loadWorkspace();
    } catch (e) { setError(e instanceof Error ? e.message : "Client onboarding failed"); }
    finally { setBusy(false); }
  }

  if (!workspace) return <><div className="page-head"><h1>Client Setup</h1><div className="sub">Loading workspace configuration…</div></div>{error && <p className="error">{error}</p>}</>;

  return <>
    <AdminPageHeader group="Workspace setup" title="Workspace & Hierarchy" subtitle={<>Configure {workspace.name} without code changes. Workspace: <b>{workspace.code}</b>.</>} action={workspaceDirty ? <span className="change-count">Unsaved workspace changes</span> : undefined} />
    {error && <div className="error-banner">{error}</div>}
    <div className="settings-tabs" role="tablist" aria-label="Workspace setup sections">
      <button type="button" role="tab" aria-selected={tab === "profile"} className={tab === "profile" ? "active" : ""} onClick={() => setTab("profile")}>Profile & modules</button>
      <button type="button" role="tab" aria-selected={tab === "appearance"} className={tab === "appearance" ? "active" : ""} onClick={() => setTab("appearance")}>Appearance</button>
      <button type="button" role="tab" aria-selected={tab === "hierarchy"} className={tab === "hierarchy" ? "active" : ""} onClick={() => setTab("hierarchy")}>Hierarchy</button>
      <button type="button" role="tab" aria-selected={tab === "members"} className={tab === "members" ? "active" : ""} onClick={() => setTab("members")}>User assignments</button>
      {workspace.is_platform_admin && <button type="button" role="tab" aria-selected={tab === "clients"} className={tab === "clients" ? "active" : ""} onClick={() => setTab("clients")}>Client workspaces</button>}
    </div>

    {tab === "profile" && <>
      <form className="card" onSubmit={saveProfile}>
        <div className="section-head"><div><h2>Workspace profile</h2><p>Identity, regional defaults and licensed capabilities for this client.</p></div></div>
        <div style={grid}>
          <div className="field"><label>Client name</label><input required value={workspace.name} onChange={(e) => setWorkspace({ ...workspace, name: e.target.value })} /></div>
          <div className="field"><label>Workspace code</label><input value={workspace.code} disabled /></div>
          <div className="field"><label>Timezone</label><input value={workspace.settings.timezone ?? "Asia/Kolkata"} onChange={(e) => setWorkspace({ ...workspace, settings: { ...workspace.settings, timezone: e.target.value } })} /></div>
          <div className="field"><label>Locale</label><input value={workspace.settings.locale ?? "en-IN"} onChange={(e) => setWorkspace({ ...workspace, settings: { ...workspace.settings, locale: e.target.value } })} /></div>
          <div className="field"><label>Currency</label><input maxLength={3} value={workspace.settings.currency ?? "INR"} onChange={(e) => setWorkspace({ ...workspace, settings: { ...workspace.settings, currency: e.target.value.toUpperCase() } })} /></div>
        </div>
        <h3>Module entitlements</h3>
        <p className="muted">Disabled modules disappear from navigation and their APIs reject new requests immediately. Existing data is preserved when a module is re-enabled.</p>
        <div className="feature-grid">
          {FEATURES.map(([key, label]) => <label className="feature-toggle" key={key}><input type="checkbox" checked={features[key] !== false} onChange={(e) => setWorkspace({ ...workspace, settings: { ...workspace.settings, features: { ...features, [key]: e.target.checked } } })} /><span><strong>{label}</strong><small>{FEATURE_HELP[key]}</small>{features[key] === false && <span className="workspace-lock">🔒 Disabled by workspace · dependent navigation and new requests are locked</span>}</span></label>)}
        </div>
        <button disabled={busy}>{busy ? "Saving…" : "Save profile & modules"}</button>
      </form>
    </>}

    {tab === "appearance" && <form className="card" onSubmit={(e) => saveProfile(e, "Appearance saved.")}>
      <div className="section-head"><div><h2>Workspace appearance</h2><p>Apply a consistent interface preference for every user in this client workspace.</p></div></div>
      <div className="field" style={{ marginBottom: 20 }}><label>Accent color</label><div className="swatch-options">{ACCENTS.map((color) => <button type="button" key={color} className={`swatch${appearance.accent === color ? " selected" : ""}`} style={{ background: color }} aria-label={`Use accent ${color}`} aria-pressed={appearance.accent === color} onClick={() => setWorkspace({ ...workspace, settings: { ...workspace.settings, appearance: { ...appearance, accent: color } } })} />)}</div></div>
      <div className="appearance-options">
        <div className="field"><label>Information density</label><div className="segmented-control">{["comfortable", "compact"].map((value) => <button type="button" key={value} className={appearance.density === value ? "active" : ""} onClick={() => setWorkspace({ ...workspace, settings: { ...workspace.settings, appearance: { ...appearance, density: value } } })}>{value === "comfortable" ? "Comfortable" : "Compact"}</button>)}</div><small className="muted">Controls table, form and page spacing.</small></div>
        <div className="field"><label>Desktop navigation</label><div className="segmented-control">{["expanded", "collapsed"].map((value) => <button type="button" key={value} className={appearance.navigation === value ? "active" : ""} onClick={() => setWorkspace({ ...workspace, settings: { ...workspace.settings, appearance: { ...appearance, navigation: value } } })}>{value === "expanded" ? "Full labels" : "Icon rail"}</button>)}</div><small className="muted">Mobile always uses the full navigation drawer.</small></div>
      </div>
      <div><button disabled={busy} style={{ marginTop: 20 }}>{busy ? "Saving…" : "Save appearance"}</button></div>
    </form>}

    {tab === "hierarchy" && <>
      <div className="page-head" style={{ marginTop: 0 }}><h1 style={{ fontSize: 18 }}>Hierarchy levels</h1><button onClick={() => openLevel()}>+ Add level</button></div>
      <p className="muted">Define any structure—MD, regional head, vertical head, manager, lead, employee—or a completely different model. Lower rank numbers sit higher in the structure.</p>
      <DataGrid label="Hierarchy levels" rows={levels} rowKey={(l) => l.id} showToolbar enterpriseFeatures empty="No levels configured." columns={[
        { key: "rank", header: "Rank" }, { key: "name", header: "Level", render: (l) => <b>{l.name}</b> },
        { key: "code", header: "Code", render: (l) => <code>{l.code}</code> },
        { key: "is_active", header: "Status", value: (l) => l.is_active ? "Active" : "Inactive", render: (l) => <span className={`badge ${l.is_active ? "green" : "gray"}`}>{l.is_active ? "Active" : "Inactive"}</span> },
        { key: "actions", header: "Actions", sortable: false, filter: false, minWidth: 170, render: (l) => <><button className="small ghost" onClick={() => openLevel(l)}>Edit</button> <button className="small ghost danger" onClick={() => remove(`/api/v1/hierarchy/levels/${l.id}`, `Delete ${l.name}?`)}>Delete</button></> },
      ]} />
      <div className="page-head" style={{ marginTop: 28 }}><h1 style={{ fontSize: 18 }}>Organization units</h1><button onClick={() => openUnit()}>+ Add unit</button></div>
      <HierarchyTree units={units} onEdit={openUnit} onDelete={(unit) => void remove(`/api/v1/hierarchy/units/${unit.id}`, `Delete ${unit.name}?`)} onMove={moveUnit} onAdd={() => openUnit()} />
    </>}

    {tab === "members" && <>
      <div className="page-head" style={{ marginTop: 0 }}><div><h1 style={{ fontSize: 18 }}>User assignments</h1><div className="sub">A user may belong to multiple units with different levels and effective dates.</div></div><button onClick={() => { const next = { user_id: users[0]?.id ?? "", unit_id: units[0]?.id ?? "", level_id: "", is_primary: true, valid_from: "", valid_to: "" }; setMemberForm(next); setDrawerInitial(JSON.stringify(next)); setDrawer("member"); }} disabled={!users.length || !units.length}>+ Assign user</button></div>
      <DataGrid label="Hierarchy user assignments" rows={memberships} rowKey={(m) => m.id} showToolbar enterpriseFeatures enableCharts pagination={memberships.length > 25} empty="No user assignments yet." columns={[
        { key: "user_name", header: "Employee", minWidth: 200, render: (m) => <><b>{m.user_name}</b><div className="muted" style={{ fontSize: 12 }}>{m.employee_code ?? "No employee code"}</div></> },
        { key: "unit_name", header: "Unit" }, { key: "level_name", header: "Level", render: (m) => m.level_name ?? "Unit default" },
        { key: "is_primary", header: "Primary", value: (m) => m.is_primary ? "Yes" : "No" },
        { key: "valid_from", header: "Effective", minWidth: 230, value: (m) => m.valid_from, render: (m) => `${day(m.valid_from)} → ${m.valid_to ? day(m.valid_to) : "Open"}` },
        { key: "actions", header: "Actions", sortable: false, filter: false, render: (m) => <button className="small ghost danger" onClick={() => remove(`/api/v1/hierarchy/memberships/${m.id}`, `Remove ${m.user_name} from ${m.unit_name}?`)}>Remove</button> },
      ]} />
    </>}

    {tab === "clients" && workspace.is_platform_admin && <>
      <div className="page-head" style={{ marginTop: 0 }}><div><h1 style={{ fontSize: 18 }}>Client workspaces</h1><div className="sub">Platform-only onboarding. Each client receives isolated configuration, users and business data.</div></div><button onClick={() => { setDrawerInitial(JSON.stringify(clientForm)); setDrawer("client"); }}>+ Onboard client</button></div>
      <DataGrid label="Client workspaces" rows={workspaces} rowKey={(w) => w.id} showToolbar enterpriseFeatures enableCharts empty="No client workspaces." columns={[
        { key: "name", header: "Client", minWidth: 230, render: (w) => <b>{w.name}</b> }, { key: "code", header: "Workspace code", render: (w) => <code>{w.code}</code> },
        { key: "status", header: "Status", render: (w) => <span className={`badge ${w.status === "active" ? "green" : "gray"}`}>{w.status}</span> },
        { key: "user_count", header: "Users", aggFunc: "sum" }, { key: "created_at", header: "Created", minWidth: 160, render: (w) => day(w.created_at) },
      ]} />
    </>}

    <Drawer dirty={drawerDirty} open={drawer === "level"} title={editingLevel ? "Edit hierarchy level" : "Add hierarchy level"} onClose={() => void closeDrawer()}><form onSubmit={saveLevel}>
      <div className="field"><label>Level name</label><input required autoFocus value={levelForm.name} onChange={(e) => setLevelForm({ ...levelForm, name: e.target.value })} placeholder="e.g. Regional Head" /></div>
      <div className="field"><label>Unique code</label><input required disabled={!!editingLevel} value={levelForm.code} onChange={(e) => setLevelForm({ ...levelForm, code: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_") })} placeholder="regional_head" /></div>
      <div className="field"><label>Rank</label><input required type="number" min={1} value={levelForm.rank} onChange={(e) => setLevelForm({ ...levelForm, rank: e.target.value })} /></div>
      <label style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 16 }}><input type="checkbox" checked={levelForm.is_active} onChange={(e) => setLevelForm({ ...levelForm, is_active: e.target.checked })} />Active</label>
      <div className="drawer-actions"><button type="button" className="ghost" onClick={() => void closeDrawer()}>Cancel</button><button disabled={busy}>Save level</button></div>
    </form></Drawer>

    <Drawer dirty={drawerDirty} open={drawer === "unit"} title={editingUnit ? "Edit organization unit" : "Add organization unit"} onClose={() => void closeDrawer()}><form onSubmit={saveUnit}>
      <div className="field"><label>Unit name</label><input required autoFocus value={unitForm.name} onChange={(e) => setUnitForm({ ...unitForm, name: e.target.value })} placeholder="e.g. South Region" /></div>
      <div className="field"><label>Unique code</label><input required disabled={!!editingUnit} value={unitForm.code} onChange={(e) => setUnitForm({ ...unitForm, code: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_") })} /></div>
      <div className="field"><label>Parent unit</label><select value={unitForm.parent_id} onChange={(e) => setUnitForm({ ...unitForm, parent_id: e.target.value })}><option value="">Root unit</option>{units.filter((u) => u.id !== editingUnit?.id).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></div>
      <div className="field"><label>Hierarchy level</label><select value={unitForm.level_id} onChange={(e) => setUnitForm({ ...unitForm, level_id: e.target.value })}><option value="">No default level</option>{levels.filter((l) => l.is_active).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div>
      <div className="field"><label>Unit manager</label><select value={unitForm.manager_id} onChange={(e) => setUnitForm({ ...unitForm, manager_id: e.target.value })}><option value="">No manager assigned</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}{u.employee_code ? ` · ${u.employee_code}` : ""}</option>)}</select></div>
      <label style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 16 }}><input type="checkbox" checked={unitForm.is_active} onChange={(e) => setUnitForm({ ...unitForm, is_active: e.target.checked })} />Active</label>
      <div className="drawer-actions"><button type="button" className="ghost" onClick={() => void closeDrawer()}>Cancel</button><button disabled={busy}>Save unit</button></div>
    </form></Drawer>

    <Drawer dirty={drawerDirty} open={drawer === "member"} title="Assign user to hierarchy" onClose={() => void closeDrawer()}><form onSubmit={saveMember}>
      <div className="field"><label>User</label><select required value={memberForm.user_id} onChange={(e) => setMemberForm({ ...memberForm, user_id: e.target.value })}>{users.map((u) => <option key={u.id} value={u.id}>{u.name}{u.employee_code ? ` · ${u.employee_code}` : ""}</option>)}</select></div>
      <div className="field"><label>Organization unit</label><select required value={memberForm.unit_id} onChange={(e) => setMemberForm({ ...memberForm, unit_id: e.target.value })}>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></div>
      <div className="field"><label>Level in this unit</label><select value={memberForm.level_id} onChange={(e) => setMemberForm({ ...memberForm, level_id: e.target.value })}><option value="">Use unit default</option>{levels.filter((l) => l.is_active).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div>
      <div style={grid}><div className="field"><label>Valid from</label><input type="date" value={memberForm.valid_from} onChange={(e) => setMemberForm({ ...memberForm, valid_from: e.target.value })} /></div><div className="field"><label>Valid to</label><input type="date" min={memberForm.valid_from} value={memberForm.valid_to} onChange={(e) => setMemberForm({ ...memberForm, valid_to: e.target.value })} /></div></div>
      <label style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 16 }}><input type="checkbox" checked={memberForm.is_primary} onChange={(e) => setMemberForm({ ...memberForm, is_primary: e.target.checked })} />Primary unit for this user</label>
      <div className="drawer-actions"><button type="button" className="ghost" onClick={() => void closeDrawer()}>Cancel</button><button disabled={busy}>Assign user</button></div>
    </form></Drawer>

    <Drawer dirty={drawerDirty} open={drawer === "client"} title="Onboard a new client" onClose={() => void closeDrawer()}><form onSubmit={onboardClient}>
      <p className="muted">Creates a clean workspace and its first super administrator. The temporary password is never returned by this screen.</p>
      <div style={grid}><div className="field"><label>Client name</label><input required value={clientForm.name} onChange={(e) => setClientForm({ ...clientForm, name: e.target.value })} /></div><div className="field"><label>Workspace code</label><input required minLength={2} maxLength={24} value={clientForm.code} onChange={(e) => setClientForm({ ...clientForm, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "") })} /></div></div>
      <div className="field"><label>Administrator name</label><input required value={clientForm.admin_name} onChange={(e) => setClientForm({ ...clientForm, admin_name: e.target.value })} /></div>
      <div className="field"><label>Administrator email</label><input required type="email" value={clientForm.admin_email} onChange={(e) => setClientForm({ ...clientForm, admin_email: e.target.value })} /></div>
      <div className="field"><label>Temporary password</label><input required minLength={8} type="password" autoComplete="new-password" value={clientForm.password} onChange={(e) => setClientForm({ ...clientForm, password: e.target.value })} /></div>
      <div style={grid}><div className="field"><label>Timezone</label><input value={clientForm.timezone} onChange={(e) => setClientForm({ ...clientForm, timezone: e.target.value })} /></div><div className="field"><label>Locale</label><input value={clientForm.locale} onChange={(e) => setClientForm({ ...clientForm, locale: e.target.value })} /></div><div className="field"><label>Currency</label><input maxLength={3} value={clientForm.currency} onChange={(e) => setClientForm({ ...clientForm, currency: e.target.value.toUpperCase() })} /></div></div>
      <div className="drawer-actions"><button type="button" className="ghost" onClick={() => void closeDrawer()}>Cancel</button><button disabled={busy}>{busy ? "Creating…" : "Create client"}</button></div>
    </form></Drawer>
  </>;
}
