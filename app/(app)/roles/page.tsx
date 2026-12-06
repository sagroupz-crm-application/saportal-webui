"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { confirmDialog } from "@/components/Confirm";
import Drawer from "@/components/Drawer";
import { MENU_REGISTRY, MENU_GROUPS } from "@/lib/menus";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminTable from "@/components/admin/AdminTable";
import EmptyState from "@/components/admin/EmptyState";
import RowActions from "@/components/admin/RowActions";
import DrawerFooter from "@/components/admin/DrawerFooter";
import FieldHelp from "@/components/admin/FieldHelp";
import PermissionMatrix, { type PermissionDefinition } from "@/components/admin/PermissionMatrix";
import { useUnsavedChanges } from "@/components/admin/useUnsavedChanges";
import BulkImportAction from "@/components/BulkImportAction";
import { rolesImport } from "@/lib/bulk-import-configs";

type RoleRow = { id: string; name: string; description?: string; base_role: string; menus: string[]; permissions: string[]; is_system: boolean; user_count: number };
type AssignedUser = { id: string; name: string; email: string; is_active: boolean };
type FormState = { name: string; description: string; base_role: string; menus: string[]; permissions: string[] };
const BASE_ROLES = [
  { value: "hr_admin", label: "HR Admin" }, { value: "md", label: "MD" },
  { value: "manager", label: "Manager" }, { value: "lead", label: "Lead" },
  { value: "marketing_user", label: "Marketing User" }, { value: "employee", label: "Employee" },
];
const EMPTY: FormState = { name: "", description: "", base_role: "marketing_user", menus: ["dashboard"], permissions: [] };

export default function RolesPage() {
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [assigned, setAssigned] = useState<AssignedUser[]>([]);
  const [registry, setRegistry] = useState<PermissionDefinition[]>([]);
  const [templates, setTemplates] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [initial, setInitial] = useState<FormState>(EMPTY);
  const [editing, setEditing] = useState<RoleRow | null>(null);
  const [menuSearch, setMenuSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const dirty = showForm && JSON.stringify(form) !== JSON.stringify(initial);
  const guard = useUnsavedChanges(dirty);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [roleResponse, permissionResponse] = await Promise.all([
        api<{ data: RoleRow[] }>("/api/v1/roles?limit=200"),
        api<{ data: PermissionDefinition[]; templates: Record<string, string[]> }>("/api/v1/permissions"),
      ]);
      setRoles(roleResponse.data); setRegistry(permissionResponse.data); setTemplates(permissionResponse.templates);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load roles"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  function open(role?: RoleRow) {
    const next = role ? { name: role.name, description: role.description ?? "", base_role: role.base_role, menus: [...role.menus], permissions: [...role.permissions] } : { ...EMPTY, menus: [...EMPTY.menus], permissions: [...(templates[EMPTY.base_role] ?? [])] };
    setEditing(role ?? null); setForm(next); setInitial(next); setAssigned([]); setMenuSearch(""); setShowForm(true); setError(null);
    if (role) void api<{ data: AssignedUser[] }>(`/api/v1/users?role_id=${role.id}&limit=200`).then((r) => setAssigned(r.data)).catch(() => {});
  }
  async function close() { if (await guard()) setShowForm(false); }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) { setError("Role name is required."); return; }
    setBusy(true); setError(null);
    try {
      await api(editing ? `/api/v1/roles/${editing.id}` : "/api/v1/roles", { method: editing ? "PATCH" : "POST", body: JSON.stringify({ name: form.name.trim(), description: form.description || undefined, base_role: form.base_role, menus: form.menus, permissions: form.permissions }) });
      setShowForm(false); setNotice(editing ? "Role updated. Action permissions apply immediately; menu changes apply on the next sign-in." : "Role created from the selected base-role template."); await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Role save failed"); }
    finally { setBusy(false); }
  }

  async function duplicate(role: RoleRow) {
    setBusy(true); setError(null);
    try {
      await api("/api/v1/roles", { method: "POST", body: JSON.stringify({ name: `${role.name} copy`, description: role.description || undefined, base_role: role.base_role, menus: role.menus, permissions: role.permissions }) });
      setNotice(`${role.name} was duplicated, including its action permissions. Edit the copy to refine access.`); await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Duplicate failed"); }
    finally { setBusy(false); }
  }

  async function remove(role: RoleRow) {
    if (!await confirmDialog({ title: `Delete role “${role.name}”?`, message: "This permanently removes the custom role definition and its permission grants.", impact: "Only unassigned, non-system roles can be deleted. Existing audit entries are retained.", typedConfirmation: "DELETE", confirmLabel: "Delete role", danger: true })) return;
    try { await api(`/api/v1/roles/${role.id}`, { method: "DELETE" }); setNotice("Role deleted."); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : "Delete failed"); }
  }

  function setGroup(keys: string[], selected: boolean) {
    const next = new Set(form.menus);
    for (const key of keys) { if (selected) next.add(key); else next.delete(key); }
    setForm({ ...form, menus: [...next] });
  }

  const filtered = useMemo(() => MENU_REGISTRY.filter((m) => `${m.label} ${m.description}`.toLowerCase().includes(menuSearch.toLowerCase())), [menuSearch]);
  const menuPicker = <div className="field">
    <label>Menu access</label>
    <div className="menu-picker-toolbar"><input aria-label="Search menus" placeholder="Search menus…" value={menuSearch} onChange={(e) => setMenuSearch(e.target.value)} /><span className="menu-selection-count" aria-live="polite">{form.menus.length} menu{form.menus.length === 1 ? "" : "s"} selected</span></div>
    <div className="menu-picker-list">
      {MENU_GROUPS.map((group) => {
        const items = filtered.filter((m) => m.group === group);
        if (!items.length) return null;
        const groupAll = MENU_REGISTRY.filter((m) => m.group === group).map((m) => m.key);
        return <section key={group}><div className="menu-group-head"><strong>{group}</strong><div className="menu-group-actions"><button type="button" className="link-button" onClick={() => setGroup(groupAll, true)}>Select all</button><button type="button" className="link-button" onClick={() => setGroup(groupAll, false)}>Clear</button></div></div>
          {items.map((menu) => <label className="dynamic-check" key={menu.key}><input type="checkbox" checked={form.menus.includes(menu.key)} onChange={() => setForm({ ...form, menus: form.menus.includes(menu.key) ? form.menus.filter((key) => key !== menu.key) : [...form.menus, menu.key] })} /><span>{menu.label}<small className="muted"> — {menu.description}</small></span></label>)}
        </section>;
      })}
      {!filtered.length && <div className="menu-picker-empty">No menus match “{menuSearch}”.</div>}
    </div>
    <FieldHelp>Menu visibility is configured here. Backend action permissions are enforced independently below.</FieldHelp>
  </div>;

  return <>
    <AdminPageHeader group="People & access" title="Roles & Access" subtitle="Create client-specific roles with independent screen and backend action permissions." action={<div className="page-actions"><BulkImportAction config={rolesImport(roles)} onComplete={load} /><button onClick={() => open()}>+ New role</button></div>} />
    {error && <div className="error-banner" role="alert">{error}<button className="link-button" onClick={() => setError(null)}>Dismiss</button></div>}
    {notice && <div className="success-banner" role="status">{notice}<button className="link-button" onClick={() => setNotice(null)}>Dismiss</button></div>}
    <AdminTable label="Roles" rows={roles} rowKey={(r) => r.id} loading={loading} empty={<EmptyState icon="shield" title="No roles configured" message="Create a role to give users a consistent set of menus and action permissions." action={<button onClick={() => open()}>+ New role</button>} />} columns={[
      { key: "role", header: "Role", render: (r: RoleRow) => <><b>{r.name}</b>{r.description && <div className="muted">{r.description}</div>}</> },
      { key: "base", header: "Base role", render: (r: RoleRow) => r.base_role.replaceAll("_", " ") },
      { key: "menus", header: "Menu access", render: (r: RoleRow) => `${r.menus.length} selected` },
      { key: "permissions", header: "Actions", render: (r: RoleRow) => `${r.permissions.length} granted` },
      { key: "users", header: "Assigned users", render: (r: RoleRow) => r.user_count },
      { key: "type", header: "Type", render: (r: RoleRow) => <span className={`badge ${r.is_system ? "blue" : "gray"}`}>{r.is_system ? "System" : "Custom"}</span> },
      { key: "actions", header: "", render: (r: RoleRow) => <RowActions label={r.name} actions={[{ key: "edit", label: "Edit", onClick: () => open(r) }]} menuActions={[{ key: "duplicate", label: "Duplicate role", onClick: () => void duplicate(r) }, ...(!r.is_system && r.user_count === 0 ? [{ key: "delete", label: "Delete", danger: true, onClick: () => void remove(r) }] : [])]} /> },
    ]} />
    <Drawer open={showForm} title={editing ? `Edit role — ${editing.name}` : "New role"} dirty={dirty} onClose={() => void close()}><form onSubmit={save}>
      <div className="field"><label>Role name<span className="required-mark">*</span></label><input required maxLength={100} placeholder="e.g. Field Sales Executive" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
      <div className="field"><label>Description</label><textarea rows={2} placeholder="What this role is responsible for" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
      <div className="field"><label>Base role (legacy data-access template)</label><select value={form.base_role} onChange={(e) => { const baseRole = e.target.value; setForm({ ...form, base_role: baseRole, ...(!editing ? { permissions: [...(templates[baseRole] ?? [])] } : {}) }); }}>{BASE_ROLES.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}</select><FieldHelp>The base role pre-fills permissions for new roles and preserves existing record-level data rules.</FieldHelp></div>
      {menuPicker}
      <PermissionMatrix registry={registry} value={form.permissions} onChange={(permissions) => setForm({ ...form, permissions })} />
      {editing && <div className="drawer-section"><h3>Assigned users ({assigned.length})</h3>{assigned.length ? <div className="assigned-user-list">{assigned.map((user) => <div key={user.id}><span><b>{user.name}</b><br /><span className="muted">{user.email}</span></span><span className={`badge ${user.is_active ? "green" : "gray"}`}>{user.is_active ? "Active" : "Inactive"}</span></div>)}</div> : <p className="muted">No users currently have this role.</p>}</div>}
      <DrawerFooter onCancel={() => void close()} submitLabel={editing ? "Save changes" : "Create role"} busy={busy} />
    </form></Drawer>
  </>;
}
