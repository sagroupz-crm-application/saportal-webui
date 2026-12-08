"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, getUser } from "@/lib/api";
import { useSettings, vehicleLabel, type OrgSettings } from "@/lib/settings";
import { CustomFieldsInput, type CustomFieldValues } from "@/components/CustomFields";
import Drawer from "@/components/Drawer";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminTable from "@/components/admin/AdminTable";
import EmptyState from "@/components/admin/EmptyState";
import StatusBadge from "@/components/admin/StatusBadge";
import FieldHelp from "@/components/admin/FieldHelp";
import DrawerFooter from "@/components/admin/DrawerFooter";
import RowActions from "@/components/admin/RowActions";
import { confirmDialog } from "@/components/Confirm";
import { useUnsavedChanges } from "@/components/admin/useUnsavedChanges";
import { generateSecurePassword, passwordStrength } from "@/lib/password";
import UserAnalytics from "@/components/grid/UserAnalytics";
import BulkImportAction from "@/components/BulkImportAction";
import { usersImport } from "@/lib/bulk-import-configs";

const FALLBACK_VEHICLES = ["two_wheeler", "car"];
const PAGE_SIZE = 25;
const MAP_ROLES = ["manager", "lead", "employee"];

type User = {
  id: string; name: string; first_name?: string; last_name?: string; username?: string; email: string;
  phone?: string; mobile?: string; role: string; role_id?: string; role_name?: string; manager_id?: string;
  org_id: string; org_name: string; vehicle_type?: string; employee_code?: string; shift_key?: string;
  date_of_birth?: string; date_of_joining?: string;
  product_mappings?: { node_id: string; name: string; level: number }[]; custom_fields?: CustomFieldValues;
  is_active: boolean; last_login_at?: string; locked_until?: string; must_change_password?: boolean;
};
type Org = { id: string; name: string; parent_id: string | null; is_workspace_root: boolean; status: string };
type RoleOpt = { id: string; name: string; base_role: string };
type ProductNode = { id: string; name: string; level: number; parent_id: string | null };
type MappingForm = { segment_id: string; vertical_ids: string[]; segment_ids: string[] };
type FormState = MappingForm & {
  first_name: string; last_name: string; email: string; username: string; password: string;
  mobile: string; employee_code: string; role_id: string; org_id: string; vehicle_type: string;
  manager_id: string; shift_key: string; must_change_password: boolean; onboarding: boolean;
  date_of_birth: string; date_of_joining: string;
  custom_fields: CustomFieldValues;
};
const EMPTY_CREATE: FormState = {
  first_name: "", last_name: "", email: "", username: "", password: "", mobile: "", employee_code: "",
  role_id: "", org_id: "", vehicle_type: "two_wheeler", manager_id: "", shift_key: "", must_change_password: true, onboarding: false,
  date_of_birth: "", date_of_joining: "",
  segment_id: "", vertical_ids: [], segment_ids: [], custom_fields: {},
};

function MappingPickers({ baseRole, value, onChange, segments, verticals }: {
  baseRole?: string; value: MappingForm; onChange: (v: MappingForm) => void; segments: ProductNode[]; verticals: ProductNode[];
}) {
  if (!baseRole || !MAP_ROLES.includes(baseRole)) return null;
  const toggle = (list: string[], id: string) => list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  return <div className="drawer-section"><h3>Segment & vertical mapping</h3>
    {(baseRole === "manager" || baseRole === "employee") && <div className="field">
      <label>{baseRole === "manager" ? "Segments headed" : "Segment"}</label>
      {baseRole === "employee" ? <select value={value.segment_id} onChange={(e) => onChange({ ...value, segment_id: e.target.value })}><option value="">Select segment…</option>{segments.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select> : <div className="choice-chip-list">{segments.map((s) => <button type="button" className={value.segment_ids.includes(s.id) ? "selected" : ""} key={s.id} onClick={() => onChange({ ...value, segment_ids: toggle(value.segment_ids, s.id) })}>{s.name}</button>)}{!segments.length && <span className="muted">No segments configured.</span>}</div>}
    </div>}
    <div className="field"><label>{baseRole === "employee" ? "Vertical" : "Verticals"}</label>
      {baseRole === "employee" ? <select value={value.vertical_ids[0] ?? ""} onChange={(e) => onChange({ ...value, vertical_ids: e.target.value ? [e.target.value] : [] })}><option value="">Select vertical…</option>{verticals.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select> : <div className="choice-chip-list">{verticals.map((v) => <button type="button" className={value.vertical_ids.includes(v.id) ? "selected" : ""} key={v.id} onClick={() => onChange({ ...value, vertical_ids: toggle(value.vertical_ids, v.id) })}>{v.name}</button>)}{!verticals.length && <span className="muted">No verticals configured.</span>}</div>}
      <FieldHelp>{baseRole === "manager" ? "Managers may head multiple segments and verticals." : baseRole === "lead" ? "A lead may cover multiple verticals; verticals may have multiple leads." : "Select the employee's primary segment and vertical."}</FieldHelp>
    </div>
  </div>;
}

function useUniqueness(field: "email" | "username" | "employee_code", value: string, excludeId = "") {
  const [error, setError] = useState("");
  useEffect(() => {
    setError("");
    if (!value.trim()) return;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ field, value: value.trim() });
      if (excludeId) params.set("exclude_id", excludeId);
      api<{ available: boolean }>(`/api/v1/users/uniqueness?${params}`).then((r) => setError(r.available ? "" : `${field.replaceAll("_", " ")} is already in use`)).catch(() => setError(""));
    }, 450);
    return () => window.clearTimeout(timer);
  }, [field, value, excludeId]);
  return error;
}

export default function UsersPage() {
  const settings = useSettings();
  const currentUser = getUser();
  const isSuper = currentUser?.role === "super_admin";
  const vehicles = settings.vehicle_types?.length ? settings.vehicle_types.map((t) => t.key) : FALLBACK_VEHICLES;
  const [users, setUsers] = useState<User[]>([]);
  const [allPeople, setAllPeople] = useState<User[]>([]);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [roles, setRoles] = useState<RoleOpt[]>([]);
  const [productNodes, setProductNodes] = useState<ProductNode[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [orgFilter, setOrgFilter] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [managerFilter, setManagerFilter] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_CREATE);
  const [createInitial, setCreateInitial] = useState<FormState>(EMPTY_CREATE);
  const [editing, setEditing] = useState<User | null>(null);
  const [editForm, setEditForm] = useState<FormState>(EMPTY_CREATE);
  const [editInitial, setEditInitial] = useState<FormState>(EMPTY_CREATE);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [showPassword, setShowPassword] = useState(false);
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [busy, setBusy] = useState(false);

  const createDirty = showForm && JSON.stringify(form) !== JSON.stringify(createInitial);
  const editDirty = !!editing && JSON.stringify(editForm) !== JSON.stringify(editInitial);
  const guardCreate = useUnsavedChanges(createDirty);
  const guardEdit = useUnsavedChanges(editDirty);
  const emailUnique = useUniqueness("email", form.email);
  const usernameUnique = useUniqueness("username", form.username);
  const employeeUnique = useUniqueness("employee_code", form.employee_code);
  const editUsernameUnique = useUniqueness("username", editForm.username, editing?.id);
  const editEmployeeUnique = useUniqueness("employee_code", editForm.employee_code, editing?.id);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String((page - 1) * PAGE_SIZE) });
      if (q) params.set("q", q); if (orgFilter) params.set("org_id", orgFilter); if (roleFilter) params.set("role_id", roleFilter);
      if (statusFilter) params.set("status", statusFilter); if (managerFilter) params.set("manager_id", managerFilter);
      const res = await api<{ data: User[]; total: number }>(`/api/v1/users?${params}`);
      setUsers(res.data); setTotal(res.total ?? res.data.length);
    } catch (e) { setError(e instanceof Error ? e.message : "failed to load"); }
    finally { setLoading(false); }
  }, [page, q, orgFilter, roleFilter, statusFilter, managerFilter]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    api<{ data: Org[] }>("/api/v1/organizations?kind=internal&limit=500").then((r) => setOrgs(r.data)).catch(() => {});
    api<{ data: RoleOpt[] }>("/api/v1/roles?limit=200").then((r) => setRoles(r.data)).catch(() => {});
    api<{ data: ProductNode[] }>("/api/v1/products").then((r) => setProductNodes(r.data)).catch(() => {});
    api<{ data: User[] }>("/api/v1/users?limit=200").then((r) => setAllPeople(r.data)).catch(() => {});
  }, []);

  const assignableRoles = useMemo(() => roles.filter((r) => r.base_role !== "super_admin"), [roles]);
  const segments = useMemo(() => productNodes.filter((n) => n.level === 1), [productNodes]);
  const verticals = useMemo(() => productNodes.filter((n) => n.level === 2), [productNodes]);
  const selectedBaseRole = roles.find((r) => r.id === form.role_id)?.base_role;
  const editBaseRole = roles.find((r) => r.id === editForm.role_id)?.base_role ?? editing?.role;
  const userNames = useMemo(() => new Map([...allPeople, ...users].map((u) => [u.id, u.name])), [allPeople, users]);
  const managerOptions = useMemo(() => allPeople.filter((u) => u.is_active && ["md", "manager", "lead", "hr_admin", "super_admin"].includes(u.role) && u.id !== editing?.id), [allPeople, editing]);
  const orgOptions = useMemo(() => {
    const byParent = new Map<string | null, Org[]>();
    for (const o of orgs) byParent.set(o.parent_id ?? null, [...(byParent.get(o.parent_id ?? null) ?? []), o]);
    const out: { id: string; label: string }[] = [];
    const walk = (parent: string | null, depth: number) => { for (const o of byParent.get(parent) ?? []) { out.push({ id: o.id, label: `${" ".repeat(depth * 3)}${depth ? "└ " : ""}${o.name}` }); walk(o.id, depth + 1); } };
    walk(null, 0); return out;
  }, [orgs]);

  function mappingPayload(baseRole: string | undefined, f: MappingForm): string[] | undefined {
    if (!baseRole || !MAP_ROLES.includes(baseRole)) return undefined;
    return (baseRole === "employee" ? [f.segment_id, ...f.vertical_ids] : [...f.segment_ids, ...f.vertical_ids]).filter(Boolean);
  }
  function openCreate() {
    const root = orgs.find((org) => org.is_workspace_root) ?? orgs[0];
    const initial = { ...EMPTY_CREATE, custom_fields: {}, vertical_ids: [], segment_ids: [], org_id: isSuper ? root?.id ?? "" : currentUser?.org_id ?? "" };
    setForm(initial); setCreateInitial(initial); setTouched({}); setShowPassword(false); setShowForm(true);
  }
  function openEdit(u: User) {
    const segs = (u.product_mappings ?? []).filter((m) => m.level === 1);
    const verts = (u.product_mappings ?? []).filter((m) => m.level === 2);
    const next: FormState = { ...EMPTY_CREATE, first_name: u.first_name ?? u.name, last_name: u.last_name ?? "", email: u.email,
      username: u.username ?? "", mobile: u.mobile ?? u.phone ?? "", employee_code: u.employee_code ?? "", role_id: u.role_id ?? "",
      org_id: u.org_id, vehicle_type: u.vehicle_type ?? "two_wheeler", manager_id: u.manager_id ?? "", shift_key: u.shift_key ?? "",
      date_of_birth: u.date_of_birth ?? "", date_of_joining: u.date_of_joining ?? "",
      segment_id: u.role === "employee" ? segs[0]?.node_id ?? "" : "", vertical_ids: u.role === "employee" ? (verts[0] ? [verts[0].node_id] : []) : verts.map((v) => v.node_id),
      segment_ids: segs.map((s) => s.node_id), custom_fields: u.custom_fields ?? {}, must_change_password: u.must_change_password ?? false };
    setEditing(u); setEditForm(next); setEditInitial(next); setTouched({}); setShowPassword(false);
  }
  async function closeCreate() { if (await guardCreate()) setShowForm(false); }
  async function closeEdit() { if (await guardEdit()) setEditing(null); }

  function validation(field: string, value: string, unique = "") {
    if (["first_name", "username", "role_id", "org_id"].includes(field) && !value.trim()) return "This field is required.";
    if (field === "email" && !value.trim()) return "Email is required.";
    if (field === "email" && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return "Enter a valid email address.";
    if (field === "username" && value && !/^[a-zA-Z0-9._-]{3,64}$/.test(value)) return "Use 3–64 letters, digits, dots, underscores or hyphens.";
    if (field === "password" && value && value.length < 12) return "Use at least 12 characters or generate a password.";
    return unique;
  }
  function validateSubmit(f: FormState, create: boolean) {
    const errors = [validation("first_name", f.first_name), validation("email", f.email, create ? emailUnique : ""),
      validation("username", f.username, create ? usernameUnique : editUsernameUnique), validation("role_id", f.role_id), validation("org_id", f.org_id),
      validation("employee_code", f.employee_code, create ? employeeUnique : editEmployeeUnique), validation("password", f.password)].filter(Boolean);
    if (errors.length) { setTouched({ first_name: true, email: true, username: true, role_id: true, org_id: true, employee_code: true, password: true }); setError(errors[0]); return false; }
    return true;
  }

  async function create(e: React.FormEvent) {
    e.preventDefault(); if (!validateSubmit(form, true)) return;
    setBusy(true); setError(null);
    try {
      const res = await api<{ id: string; temporary_password?: string }>("/api/v1/users", { method: "POST", body: JSON.stringify({
        first_name: form.first_name, last_name: form.last_name || undefined, email: form.email, username: form.username,
        password: form.password || undefined, must_change_password: form.must_change_password,
        mobile: form.mobile || undefined, employee_code: form.employee_code || undefined, role_id: form.role_id, org_id: form.org_id,
        manager_id: form.manager_id || undefined, shift_key: form.shift_key || undefined, product_nodes: mappingPayload(selectedBaseRole, form),
        date_of_birth: form.date_of_birth || undefined, date_of_joining: form.date_of_joining || undefined,
        vehicle_type: ["marketing_user", "employee"].includes(selectedBaseRole ?? "") ? form.vehicle_type : undefined,
        custom_fields: Object.keys(form.custom_fields).length ? form.custom_fields : undefined,
        onboarding: form.onboarding || undefined,
      }) });
      setNotice(res.temporary_password ? `User created. One-time temporary password: ${res.temporary_password}` : "User created.");
      setShowForm(false);
      await Promise.all([
        load(),
        api<{ data: User[] }>("/api/v1/users?limit=200").then((r) => setAllPeople(r.data)),
      ]);
    } catch (e) { setError(e instanceof Error ? e.message : "create failed"); } finally { setBusy(false); }
  }
  async function saveEdit(e: React.FormEvent) {
    e.preventDefault(); if (!editing || !validateSubmit(editForm, false)) return;
    setBusy(true); setError(null);
    try {
      await api(`/api/v1/users/${editing.id}`, { method: "PATCH", body: JSON.stringify({
        first_name: editForm.first_name || undefined, last_name: editForm.last_name || undefined, username: editForm.username || undefined,
        mobile: editForm.mobile || undefined, employee_code: editForm.employee_code || undefined,
        role_id: editing.role === "super_admin" ? undefined : editForm.role_id || undefined, org_id: editForm.org_id,
        vehicle_type: ["marketing_user", "employee"].includes(editBaseRole ?? "") ? editForm.vehicle_type : undefined,
        manager_id: editForm.manager_id || undefined, shift_key: editForm.shift_key, product_nodes: mappingPayload(editBaseRole, editForm),
        date_of_birth: editForm.date_of_birth, date_of_joining: editForm.date_of_joining,
        custom_fields: Object.keys(editForm.custom_fields).length ? editForm.custom_fields : undefined,
      }) });
      setEditing(null); setNotice("User and division assignment updated.");
      await Promise.all([
        load(),
        api<{ data: User[] }>("/api/v1/users?limit=200").then((r) => setAllPeople(r.data)),
      ]);
    } catch (e) { setError(e instanceof Error ? e.message : "update failed"); } finally { setBusy(false); }
  }
  async function toggleActive(u: User) {
    const ok = await confirmDialog({ title: `${u.is_active ? "Deactivate" : "Activate"} ${u.name}?`, message: u.is_active ? "The user will lose access until reactivated. Historical records remain unchanged." : "The user will be able to sign in with their existing credentials.", confirmLabel: u.is_active ? "Deactivate" : "Activate", danger: u.is_active });
    if (!ok) return;
    try { await api(`/api/v1/users/${u.id}`, { method: "PATCH", body: JSON.stringify({ is_active: !u.is_active }) }); await load(); } catch (e) { setError(e instanceof Error ? e.message : "update failed"); }
  }
  async function resetPassword(u: User) {
    if (!await confirmDialog({ title: `Reset password for ${u.name}?`, message: "The existing password stops working. A one-time temporary password will be shown only once.", typedConfirmation: "RESET", confirmLabel: "Reset password", danger: true })) return;
    try { const r = await api<{ temporary_password: string }>(`/api/v1/users/${u.id}/reset-password`, { method: "POST", body: "{}" }); setNotice(`One-time temporary password for ${u.name}: ${r.temporary_password}`); await load(); } catch (e) { setError(e instanceof Error ? e.message : "reset failed"); }
  }
  async function unlock(u: User) {
    try { await api(`/api/v1/users/${u.id}/unlock`, { method: "POST", body: "{}" }); setNotice(`${u.name} is unlocked.`); await load(); } catch (e) { setError(e instanceof Error ? e.message : "unlock failed"); }
  }

  function renderFields(f: FormState, set: (next: FormState) => void, create: boolean) {
    const baseRole = create ? selectedBaseRole : editBaseRole;
    const unique: Record<string, string> = create ? { email: emailUnique, username: usernameUnique, employee_code: employeeUnique } : { username: editUsernameUnique, employee_code: editEmployeeUnique };
    const err = (name: string) => touched[name] ? validation(name, name === "role_id" ? f.role_id : name === "org_id" ? f.org_id : String(f[name as keyof FormState] ?? ""), unique[name] ?? "") : "";
    const blur = (name: string) => setTouched((old) => ({ ...old, [name]: true }));
    const inputProps = (name: string) => ({ onBlur: () => blur(name), "aria-invalid": !!err(name), "aria-describedby": `${create ? "create" : "edit"}-${name}-help` });
    const strength = passwordStrength(f.password);
    return <>
      <div className="drawer-section"><h3>Identity</h3><div className="field-row">
        <div className="field"><label>First name<span className="required-mark">*</span></label><input {...inputProps("first_name")} value={f.first_name} onChange={(e) => set({ ...f, first_name: e.target.value })} /><FieldHelp id={`${create ? "create" : "edit"}-first_name-help`} error={err("first_name")} /></div>
        <div className="field"><label>Last name</label><input value={f.last_name} onChange={(e) => set({ ...f, last_name: e.target.value })} /></div>
      </div>
      <div className="field"><label>Email<span className="required-mark">*</span></label><input {...inputProps("email")} type="email" disabled={!create} placeholder="name@company.com" value={f.email} onChange={(e) => set({ ...f, email: e.target.value })} /><FieldHelp id={`${create ? "create" : "edit"}-email-help`} error={err("email")}>{create ? "Used for notifications and sign-in. Availability is checked automatically." : "Email is stable after creation; contact a platform administrator for corrections."}</FieldHelp></div>
      <div className="field-row"><div className="field"><label>Username<span className="required-mark">*</span></label><input {...inputProps("username")} autoComplete="off" value={f.username} onChange={(e) => set({ ...f, username: e.target.value })} /><FieldHelp id={`${create ? "create" : "edit"}-username-help`} error={err("username")}>Unique within this client workspace.</FieldHelp></div>
      <div className="field"><label>Mobile number</label><input type="tel" value={f.mobile} onChange={(e) => set({ ...f, mobile: e.target.value })} /></div></div>
      <div className="field"><label>Employee code</label><input {...inputProps("employee_code")} value={f.employee_code} onChange={(e) => set({ ...f, employee_code: e.target.value })} /><FieldHelp id={`${create ? "create" : "edit"}-employee_code-help`} error={err("employee_code")}>{create ? "Leave blank to use the configured employee-code series, or enter a unique HR code." : "Unique HR code used in reports and document numbering."}</FieldHelp></div>
      {create && <div className="field"><label>Password</label><div className="password-control"><input {...inputProps("password")} type={showPassword ? "text" : "password"} autoComplete="new-password" placeholder="Leave blank to auto-generate" value={f.password} onChange={(e) => set({ ...f, password: e.target.value })} /><button type="button" className="ghost" onClick={() => setShowPassword((v) => !v)}>{showPassword ? "Hide" : "Show"}</button><button type="button" className="ghost" onClick={() => set({ ...f, password: generateSecurePassword(), must_change_password: true })}>Generate</button></div><div className="password-strength" aria-hidden="true"><span style={{ width: `${strength.score * 25}%` }} /></div><FieldHelp id="create-password-help" error={err("password")}>{strength.label} · {strength.hint}</FieldHelp></div>}
      {create && <label className="dynamic-check"><input type="checkbox" checked={f.must_change_password} onChange={(e) => set({ ...f, must_change_password: e.target.checked })} />Require password change at first login</label>}
      {create && <label className="dynamic-check"><input type="checkbox" checked={f.onboarding} onChange={(e) => set({ ...f, onboarding: e.target.checked })} />Provisional onboarding hire — joins as employee, real role activates after HR validates the onboarding form</label>}</div>

      <div className="drawer-section"><h3>Access & assignment</h3><div className="field"><label>Internal division<span className="required-mark">*</span></label><select {...inputProps("org_id")} disabled={!isSuper} value={f.org_id} onChange={(e) => set({ ...f, org_id: e.target.value })}><option value="">Select internal division…</option>{orgOptions.map((org) => <option key={org.id} value={org.id}>{org.label}</option>)}</select><FieldHelp id={`${create ? "create" : "edit"}-org_id-help`} error={err("org_id")}>Customer companies are intentionally excluded.</FieldHelp></div>
      <div className="field-row"><div className="field"><label>Role<span className="required-mark">*</span></label><select {...inputProps("role_id")} disabled={!create && editing?.role === "super_admin"} value={f.role_id} onChange={(e) => set({ ...f, role_id: e.target.value })}><option value="">{!create && editing?.role === "super_admin" ? "Super Admin (protected)" : "Select role…"}</option>{assignableRoles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select><FieldHelp id={`${create ? "create" : "edit"}-role_id-help`} error={err("role_id")}>Menu and action permissions come from the selected role.</FieldHelp></div>
      {["marketing_user", "employee"].includes(baseRole ?? "") && <div className="field"><label>Vehicle</label><select value={f.vehicle_type} onChange={(e) => set({ ...f, vehicle_type: e.target.value })}>{vehicles.map((v) => <option key={v} value={v}>{vehicleLabel(settings, v)}</option>)}</select></div>}</div>
      <MappingPickers baseRole={baseRole} value={f} onChange={(v) => set({ ...f, ...v })} segments={segments} verticals={verticals} />
      <div className="field"><label>Reports to</label><select value={f.manager_id} onChange={(e) => set({ ...f, manager_id: e.target.value })}><option value="">No manager</option>{managerOptions.map((u) => <option key={u.id} value={u.id}>{u.name} — {(u.role_name ?? u.role).replaceAll("_", " ")}</option>)}</select><FieldHelp>Used for reporting-manager approvals and team visibility.</FieldHelp></div>
      <div className="field"><label>Attendance shift</label><select value={f.shift_key} onChange={(e) => set({ ...f, shift_key: e.target.value })}><option value="">Client default shift</option>{settings.shifts.map((shift) => <option key={shift.key} value={shift.key}>{shift.label} · {shift.start}–{shift.end}</option>)}</select><FieldHelp>Future check-ins use this shift; existing attendance keeps its original snapshot.</FieldHelp></div></div>

      <div className="drawer-section"><h3>Celebrations</h3>
        <div className="field-row"><div className="field"><label>Date of birth</label><input type="date" value={f.date_of_birth} onChange={(e) => set({ ...f, date_of_birth: e.target.value })} /><FieldHelp>Shown on the Announcements page on the day.</FieldHelp></div>
        </div>
        <div className="field"><label>Date of joining</label><input type="date" value={f.date_of_joining} onChange={(e) => set({ ...f, date_of_joining: e.target.value })} /><FieldHelp>Work-anniversary reminders count years from this date.</FieldHelp></div>
      </div>
      <CustomFieldsInput entity="user" value={f.custom_fields} onChange={(v) => set({ ...f, custom_fields: v })} />
    </>;
  }

  return <>
    <AdminPageHeader group="People & access" title="Users" subtitle="Manage employee identities, access, reporting lines, security and division assignments." action={<div className="page-actions"><button className="ghost" onClick={() => setShowAnalytics((visible) => !visible)}>{showAnalytics ? "Hide analytics" : "User analytics"}</button><BulkImportAction config={usersImport({ roles, orgs, users: allPeople, vehicles: vehicles.map((key) => ({ key, label: vehicleLabel(settings, key) })) })} onComplete={load} disabled={!orgs.length || !roles.length} /><button onClick={openCreate} disabled={!orgs.length}>+ New user</button></div>} />
    {showAnalytics && <UserAnalytics users={allPeople} />}
    {error && <div className="error-banner">{error}<button className="link-button" onClick={() => setError(null)}>Dismiss</button></div>}
    {notice && <div className="success-banner" role="status">{notice}</div>}
    <div className="toolbar"><input aria-label="Search users" placeholder="Search name, username, email or employee code…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
      <select aria-label="Filter by division" value={orgFilter} onChange={(e) => { setOrgFilter(e.target.value); setPage(1); }}><option value="">All divisions</option>{orgOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
      <select aria-label="Filter by role" value={roleFilter} onChange={(e) => { setRoleFilter(e.target.value); setPage(1); }}><option value="">All roles</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
      <select aria-label="Filter by status" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}><option value="">Any status</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
      <select aria-label="Filter by manager" value={managerFilter} onChange={(e) => { setManagerFilter(e.target.value); setPage(1); }}><option value="">All managers</option>{managerOptions.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
      <button className="ghost" onClick={() => { setQ(""); setOrgFilter(""); setRoleFilter(""); setStatusFilter(""); setManagerFilter(""); setPage(1); }}>Clear</button>
    </div>
    <AdminTable label="Users" rows={users} rowKey={(u) => u.id} loading={loading} page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} showToolbar enterpriseFeatures enableCharts
      empty={<EmptyState icon="users" title={q || roleFilter || statusFilter || managerFilter || orgFilter ? "No matching users" : "No users yet"} message={q || roleFilter || statusFilter || managerFilter || orgFilter ? "Clear or adjust the filters to see other users." : "Create the first employee account for this workspace."} action={!q && !roleFilter && !statusFilter && !managerFilter && !orgFilter ? <button onClick={openCreate}>+ New user</button> : undefined} />}
      columns={[
        { key: "name", header: "Name", render: (u: User) => <><b>{u.name}</b><div className="muted">{u.employee_code ?? "No employee code"}</div></> },
        { key: "login", header: "Sign-in", render: (u: User) => <><div>{u.email}</div><span className="muted">{u.username ? `@${u.username}` : "—"}</span></> },
        { key: "role", header: "Role", render: (u: User) => <span className="badge blue">{(u.role_name ?? u.role).replaceAll("_", " ")}</span> },
        { key: "reports", header: "Reports to", render: (u: User) => u.manager_id ? userNames.get(u.manager_id) ?? "—" : "—" },
        { key: "division", header: "Division", render: (u: User) => u.org_name },
        { key: "last", header: "Last login", render: (u: User) => u.last_login_at ? new Date(u.last_login_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "Never" },
        { key: "status", header: "Status", render: (u: User) => <><StatusBadge active={u.is_active} />{u.locked_until && new Date(u.locked_until) > new Date() && <span className="badge red">Locked</span>}</> },
        { key: "actions", header: "", width: 200, minWidth: 190, flex: 0, sortable: false, filter: false, render: (u: User) => <RowActions label={u.name} actions={[{ key: "edit", label: "Edit", onClick: () => openEdit(u) }, ...(u.id !== currentUser?.id ? [{ key: "active", label: u.is_active ? "Deactivate" : "Activate", onClick: () => void toggleActive(u) }] : [])]} menuActions={[{ key: "reset", label: "Reset password", onClick: () => void resetPassword(u), danger: true }, { key: "unlock", label: "Unlock account", onClick: () => void unlock(u) }]} /> },
      ]} />
    <Drawer open={showForm} title="New user" dirty={createDirty} onClose={() => void closeCreate()}><form onSubmit={create} noValidate>{renderFields(form, setForm, true)}<DrawerFooter onCancel={() => void closeCreate()} submitLabel="Create user" busy={busy} /></form></Drawer>
    <Drawer open={!!editing} title={`Edit user${editing ? ` — ${editing.name}` : ""}`} dirty={editDirty} onClose={() => void closeEdit()}>{editing && <form onSubmit={saveEdit} noValidate>{renderFields(editForm, setEditForm, false)}<DrawerFooter onCancel={() => void closeEdit()} submitLabel="Save changes" busy={busy} /></form>}</Drawer>
  </>;
}
