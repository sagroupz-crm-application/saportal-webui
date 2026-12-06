"use client";

import { useEffect, useMemo, useState } from "react";
import { api, getUser } from "@/lib/api";
import Drawer from "@/components/Drawer";
import LocationPicker, { emptyLocation, fromSettings, toSettings, type LocationValue } from "@/components/LocationPicker";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminTable from "@/components/admin/AdminTable";
import EmptyState from "@/components/admin/EmptyState";
import StatusBadge from "@/components/admin/StatusBadge";
import DrawerFooter from "@/components/admin/DrawerFooter";
import FieldHelp from "@/components/admin/FieldHelp";
import { useUnsavedChanges } from "@/components/admin/useUnsavedChanges";
import { useLabel } from "@/lib/labels";
import BulkImportAction from "@/components/BulkImportAction";
import { divisionsImport } from "@/lib/bulk-import-configs";

type Division = {
  id: string;
  name: string;
  kind: "internal";
  parent_id: string | null;
  status: string;
  is_workspace_root: boolean;
  settings: Record<string, unknown>;
  created_at: string;
};
type UserOption = { id: string; org_id: string; is_active: boolean };
type DivisionForm = { name: string; parent_id: string; status: string };
type DivisionRow = { division: Division; depth: number };
const EMPTY_FORM: DivisionForm = { name: "", parent_id: "", status: "active" };

function fmtCoord(value: unknown): string {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(5) : "—";
}

export default function InternalOrganizationsPage() {
  const divisionLabel = useLabel("internal_division", false);
  const divisionsLabel = useLabel("internal_division");
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Division | null>(null);
  const [form, setForm] = useState<DivisionForm>(EMPTY_FORM);
  const [location, setLocation] = useState<LocationValue>(emptyLocation);
  const [initial, setInitial] = useState("");
  const [saving, setSaving] = useState(false);
  const isSuper = getUser()?.role === "super_admin";
  const snapshot = () => JSON.stringify({ form, location });
  const dirty = showForm && snapshot() !== initial;
  const guard = useUnsavedChanges(dirty);

  async function load() {
    setLoading(true);
    try {
      const [orgResult, userResult] = await Promise.all([
        api<{ data: Division[] }>("/api/v1/organizations?kind=internal&limit=500"),
        api<{ data: UserOption[] }>("/api/v1/users?limit=500"),
      ]);
      setDivisions(orgResult.data);
      setUsers(userResult.data);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load internal divisions");
    } finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  const tree = useMemo(() => {
    const byParent = new Map<string | null, Division[]>();
    for (const division of divisions) byParent.set(division.parent_id ?? null, [...(byParent.get(division.parent_id ?? null) ?? []), division]);
    const rows: DivisionRow[] = [];
    const visited = new Set<string>();
    const walk = (parent: string | null, depth: number) => {
      for (const division of byParent.get(parent) ?? []) {
        if (visited.has(division.id)) continue;
        visited.add(division.id);
        rows.push({ division, depth });
        walk(division.id, depth + 1);
      }
    };
    walk(null, 0);
    for (const division of divisions) if (!visited.has(division.id)) rows.push({ division, depth: 0 });
    return rows;
  }, [divisions]);

  const userCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const user of users) counts.set(user.org_id, (counts.get(user.org_id) ?? 0) + 1);
    return counts;
  }, [users]);

  function open(nextForm: DivisionForm, nextLocation: LocationValue, division: Division | null) {
    setEditing(division); setForm(nextForm); setLocation(nextLocation);
    setInitial(JSON.stringify({ form: nextForm, location: nextLocation }));
    setError(null); setNotice(""); setShowForm(true);
  }
  function openCreate() {
    const root = divisions.find((division) => division.is_workspace_root) ?? divisions[0];
    open({ ...EMPTY_FORM, parent_id: root?.id ?? "" }, emptyLocation, null);
  }
  function openEdit(division: Division) {
    open({ name: division.name, parent_id: division.parent_id ?? "", status: division.status }, fromSettings(division.settings), division);
  }
  async function close() { if (await guard()) { setShowForm(false); setEditing(null); } }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      const payload = {
        name: form.name.trim(),
        parent_id: editing?.is_workspace_root ? undefined : form.parent_id,
        status: form.status,
        settings: toSettings(location, editing?.settings ?? {}),
        ...(editing ? {} : { kind: "internal" }),
      };
      await api(editing ? `/api/v1/organizations/${editing.id}` : "/api/v1/organizations", {
        method: editing ? "PATCH" : "POST", body: JSON.stringify(payload),
      });
      setShowForm(false); setEditing(null); setNotice(editing ? "Division updated." : "Division created.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save internal division");
    } finally { setSaving(false); }
  }

  const descendants = useMemo(() => {
    const result = new Set<string>();
    if (!editing) return result;
    const walk = (id: string) => {
      for (const division of divisions.filter((item) => item.parent_id === id)) {
        if (result.has(division.id)) continue;
        result.add(division.id); walk(division.id);
      }
    };
    walk(editing.id); return result;
  }, [divisions, editing]);

  return <>
    <AdminPageHeader group="Workspace setup" title={divisionsLabel} subtitle="Manage your company structure, employee reporting scope and office attendance boundaries. Customer companies remain separate." action={isSuper ? <div className="page-actions"><BulkImportAction config={divisionsImport(divisions)} onComplete={load} disabled={!divisions.length} /><button onClick={openCreate} disabled={!divisions.length}>+ New {divisionLabel.toLowerCase()}</button></div> : undefined} />
    {error && <div className="error-banner" role="alert">{error}<button className="link-button" onClick={() => setError(null)}>Dismiss</button></div>}
    {notice && <div className="success-banner" role="status">{notice}</div>}
    <div className="toolbar"><span className="muted">{divisions.length} {divisionsLabel.toLowerCase()} · {users.length} assigned users</span></div>
    <AdminTable label={divisionsLabel} rows={tree} rowKey={(row) => row.division.id} loading={loading}
      empty={<EmptyState icon="org" title={`No ${divisionsLabel.toLowerCase()}`} message="Create your company root and divisions before assigning employees." action={isSuper ? <button onClick={openCreate}>+ New {divisionLabel.toLowerCase()}</button> : undefined} />}
      columns={[
        { key: "division", header: "Division", render: ({ division, depth }: DivisionRow) => <div style={{ paddingLeft: depth * 20 }}><b>{depth > 0 && <span className="muted">└ </span>}{division.name}</b>{division.is_workspace_root && <div className="cell-sub">Workspace root</div>}</div> },
        { key: "level", header: "Level", render: ({ depth }: DivisionRow) => <span className={`badge ${depth === 0 ? "blue" : "gray"}`}>{depth === 0 ? "Company" : `Division L${depth}`}</span> },
        { key: "people", header: "People", render: ({ division }: DivisionRow) => userCounts.get(division.id) ?? 0 },
        { key: "status", header: "Status", render: ({ division }: DivisionRow) => <StatusBadge active={division.status === "active"} /> },
        { key: "office", header: "Office & attendance boundary", render: ({ division }: DivisionRow) => <>{typeof division.settings?.address === "string" && division.settings.address ? <div>{String(division.settings.address)}</div> : <span className="muted">No office address</span>}{typeof division.settings?.geofence_radius_m === "number" ? <div className="cell-sub">{fmtCoord(division.settings.office_lat)}, {fmtCoord(division.settings.office_lng)} · {String(division.settings.geofence_radius_m)} m</div> : <div className="cell-sub">No geofence configured</div>}</> },
        { key: "actions", header: "", render: ({ division }: DivisionRow) => isSuper ? <button className="small ghost" onClick={() => openEdit(division)}>Edit</button> : null },
      ]} />
    <Drawer open={showForm} title={editing ? `Edit division — ${editing.name}` : "New internal division"} dirty={dirty} onClose={() => void close()}>
      <form onSubmit={save} noValidate>
        <div className="drawer-section"><h3>Division details</h3><p className="muted">Divisions segregate employees and internal analytics. They never appear as Sales customers.</p>
          <div className="field"><label>Division name<span className="required-mark">*</span></label><input autoFocus required maxLength={200} placeholder="e.g. SA Sales" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /><FieldHelp>Use a name employees recognize in reports and approvals.</FieldHelp></div>
          {!editing?.is_workspace_root && <div className="field"><label>Parent division<span className="required-mark">*</span></label><select required value={form.parent_id} onChange={(e) => setForm({ ...form, parent_id: e.target.value })}><option value="">Select parent division…</option>{tree.filter(({ division }) => division.id !== editing?.id && !descendants.has(division.id)).map(({ division, depth }) => <option key={division.id} value={division.id}>{`${" ".repeat(depth * 3)}${depth ? "└ " : ""}${division.name}`}</option>)}</select><FieldHelp>Descendants are excluded to prevent hierarchy cycles.</FieldHelp></div>}
          <div className="field"><label>Status</label><select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="active">Active</option><option value="inactive">Inactive</option></select><FieldHelp>Deactivation preserves historical assignments and transactions.</FieldHelp></div>
        </div>
        <div className="drawer-section"><h3>Office location & attendance geofence</h3><p className="muted">Optional for each division. Office check-in uses this address, map pin and radius.</p><LocationPicker value={location} onChange={setLocation} /></div>
        <DrawerFooter onCancel={() => void close()} submitLabel={editing ? "Save changes" : "Create division"} busy={saving} />
      </form>
    </Drawer>
  </>;
}
