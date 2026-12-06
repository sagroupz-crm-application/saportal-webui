"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { confirmDialog } from "@/components/Confirm";
import Drawer from "@/components/Drawer";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminTable from "@/components/admin/AdminTable";
import EmptyState from "@/components/admin/EmptyState";
import RowActions from "@/components/admin/RowActions";
import StatusBadge from "@/components/admin/StatusBadge";
import DrawerFooter from "@/components/admin/DrawerFooter";
import FieldHelp from "@/components/admin/FieldHelp";
import { useUnsavedChanges } from "@/components/admin/useUnsavedChanges";
import { useLabel } from "@/lib/labels";
import { type FieldDef } from "@/components/CustomFields";
import BulkImportAction from "@/components/BulkImportAction";
import { stagesImport } from "@/lib/bulk-import-configs";

type StageRow = {
  id: string; name: string; percentage: number; sort_order: number; outcome: string;
  colour: string; is_terminal: boolean; required_fields: string[]; allowed_roles: string[];
  is_active: boolean; used_count: number;
};
type Role = { id: string; name: string; base_role: string };
type FormState = {
  name: string; percentage: string; sort_order: string; outcome: string; colour: string;
  is_terminal: boolean; required_fields: string[]; allowed_roles: string[];
};
const EMPTY: FormState = { name: "", percentage: "", sort_order: "", outcome: "open", colour: "#2563eb", is_terminal: false, required_fields: [], allowed_roles: [] };
const OUTCOMES = [
  { value: "open", label: "Open — active pipeline", terminal: false },
  { value: "won", label: "Won — closed successfully", terminal: true },
  { value: "lost", label: "Lost — closed without success", terminal: true },
  { value: "on_hold", label: "On hold — temporarily paused", terminal: false },
  { value: "cancelled", label: "Cancelled — no longer pursued", terminal: true },
];
const BASE_FIELDS = [
  ["name", "Opportunity name"], ["description", "Description"], ["target_value", "Target value"],
  ["customer_org_id", "Customer"], ["salesperson_id", "Main salesperson"], ["tentative_close_date", "Tentative close date"],
  ["closed_amount", "Closed amount"], ["segment_id", "Segment"], ["vertical_id", "Vertical"],
] as const;
function outcomeBadge(outcome: string) { return outcome === "won" ? "green" : ["lost", "cancelled"].includes(outcome) ? "red" : outcome === "on_hold" ? "amber" : "blue"; }
function toggleValue(values: string[], value: string, checked: boolean) { return checked ? [...values, value] : values.filter((item) => item !== value); }

export default function StagesPage() {
  const opportunityLabel = useLabel("opportunity", false);
  const opportunitiesLabel = useLabel("opportunity");
  const [stages, setStages] = useState<StageRow[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [customFields, setCustomFields] = useState<FieldDef[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reordering, setReordering] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [initial, setInitial] = useState<FormState>(EMPTY);
  const [editing, setEditing] = useState<StageRow | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = showForm && JSON.stringify(form) !== JSON.stringify(initial);
  const guard = useUnsavedChanges(dirty);

  const load = useCallback(async () => {
    setLoading(true);
    try { const res = await api<{ data: StageRow[] }>("/api/v1/stage-master?limit=200"); setStages(res.data); }
    catch (e) { setError(e instanceof Error ? e.message : "Failed to load stages"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    void load();
    void api<{ data: Role[] }>("/api/v1/roles?limit=200").then((result) => setRoles(result.data)).catch(() => {});
    void api<{ data: FieldDef[] }>("/api/v1/custom-fields?entity=opportunity").then((result) => setCustomFields(result.data.filter((field) => field.is_active))).catch(() => {});
  }, [load]);

  function open(stage?: StageRow) {
    const nextOrder = String((stages.reduce((maximum, item) => Math.max(maximum, item.sort_order), 0) || 0) + 1);
    const next = stage ? {
      name: stage.name, percentage: String(stage.percentage), sort_order: String(stage.sort_order), outcome: stage.outcome,
      colour: stage.colour || "#2563eb", is_terminal: stage.is_terminal,
      required_fields: stage.required_fields ?? [], allowed_roles: stage.allowed_roles ?? [],
    } : { ...EMPTY, sort_order: nextOrder };
    setEditing(stage ?? null); setForm(next); setInitial(next); setShowForm(true); setError(null);
  }
  async function close() { if (await guard()) setShowForm(false); }

  async function save(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(null);
    try {
      await api(editing ? `/api/v1/stage-master/${editing.id}` : "/api/v1/stage-master", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify({
          name: form.name.trim(), percentage: Number(form.percentage), sort_order: Number(form.sort_order), outcome: form.outcome,
          colour: form.colour, is_terminal: form.is_terminal, required_fields: form.required_fields, allowed_roles: form.allowed_roles,
        }),
      });
      setShowForm(false); setNotice(editing ? "Stage updated. Rules apply to new stage transitions." : "Stage created and added to the opportunity stage dropdown."); await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Stage save failed"); }
    finally { setBusy(false); }
  }
  async function toggle(stage: StageRow) {
    try { await api(`/api/v1/stage-master/${stage.id}`, { method: "PATCH", body: JSON.stringify({ is_active: !stage.is_active }) }); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : "Status update failed"); }
  }
  async function remove(stage: StageRow) {
    if (!await confirmDialog({ title: `Delete stage “${stage.name}”?`, message: "This removes the unused stage from the master list.", impact: "Deletion is available only while no opportunity uses this stage.", typedConfirmation: "DELETE", confirmLabel: "Delete stage", danger: true })) return;
    try { await api(`/api/v1/stage-master/${stage.id}`, { method: "DELETE" }); setNotice("Stage deleted."); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : "Delete failed"); }
  }
  async function applyOrder(next: StageRow[]) {
    if (reordering || next.map((item) => item.id).join() === stages.map((item) => item.id).join()) return;
    const previous = stages;
    setStages(next.map((item, index) => ({ ...item, sort_order: index + 1 }))); setReordering(true); setError(null);
    try { await api("/api/v1/stage-master/reorder", { method: "PUT", body: JSON.stringify({ ids: next.map((item) => item.id) }) }); setNotice("Stage order saved."); }
    catch (err) { setStages(previous); setError(err instanceof Error ? err.message : "Could not save stage order"); }
    finally { setReordering(false); }
  }
  function move(id: string, targetId: string) {
    if (id === targetId) return;
    const next = [...stages]; const from = next.findIndex((item) => item.id === id); const to = next.findIndex((item) => item.id === targetId);
    if (from < 0 || to < 0) return;
    const [item] = next.splice(from, 1); next.splice(to, 0, item); void applyOrder(next);
  }
  function moveBy(id: string, delta: number) {
    const index = stages.findIndex((item) => item.id === id); const target = stages[index + delta];
    if (target) move(id, target.id);
  }
  function roleName(id: string) { return roles.find((role) => role.id === id)?.name ?? id; }

  const fields = <>
    <div className="field"><label>Stage name<span className="required-mark">*</span></label><input required maxLength={100} placeholder="e.g. Client Visit" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></div>
    <div className="field-row"><div className="field"><label>Default probability %<span className="required-mark">*</span></label><input type="number" min={0} max={100} step="0.01" required value={form.percentage} onChange={(event) => setForm({ ...form, percentage: event.target.value })} /></div><div className="field"><label>Initial order</label><input type="number" min={1} value={form.sort_order} onChange={(event) => setForm({ ...form, sort_order: event.target.value })} /></div></div>
    <div className="field-row"><div className="field"><label>Outcome</label><select value={form.outcome} onChange={(event) => { const outcome = OUTCOMES.find((item) => item.value === event.target.value)!; setForm({ ...form, outcome: outcome.value, is_terminal: outcome.terminal }); }}>{OUTCOMES.map((outcome) => <option key={outcome.value} value={outcome.value}>{outcome.label}</option>)}</select></div><div className="field"><label>Stage colour</label><input type="color" aria-label="Stage colour" value={form.colour} onChange={(event) => setForm({ ...form, colour: event.target.value })} /></div></div>
    <label className="dynamic-check"><input type="checkbox" checked={form.is_terminal} onChange={(event) => setForm({ ...form, is_terminal: event.target.checked })} />Terminal stage — record a close timestamp and clear it when reopened</label>
    <div className="field"><label>Required before entering this stage</label><div className="policy-grid">{[...BASE_FIELDS.map(([value, label]) => ({ value, label })), ...customFields.map((field) => ({ value: field.name, label: `${field.label} (custom)` }))].map((field) => <label className="feature-toggle" key={field.value}><input type="checkbox" checked={form.required_fields.includes(field.value)} onChange={(event) => setForm({ ...form, required_fields: toggleValue(form.required_fields, field.value, event.target.checked) })} /><span><strong>{field.label}</strong></span></label>)}</div><FieldHelp>Validated on request, approval and direct backend edits. Zero and false count as filled values.</FieldHelp></div>
    <div className="field"><label>Roles allowed to move opportunities into this stage</label><div className="policy-grid">{roles.map((role) => <label className="feature-toggle" key={role.id}><input type="checkbox" checked={form.allowed_roles.includes(role.id)} onChange={(event) => setForm({ ...form, allowed_roles: toggleValue(form.allowed_roles, role.id, event.target.checked) })} /><span><strong>{role.name}</strong><small className="muted">{role.base_role.replaceAll("_", " ")}</small></span></label>)}</div><FieldHelp>Leave all roles unselected to allow every active workspace user. Existing stage assignments are not rewritten.</FieldHelp></div>
    <FieldHelp>Drag rows or use Move up/down in the row menu to change pipeline order.</FieldHelp>
  </>;

  return <>
    <AdminPageHeader group="Workspace setup" title={`${opportunitiesLabel} Stages`} subtitle={`Define probability, outcomes, entry requirements, role access and order for every ${opportunityLabel.toLowerCase()}.`} action={<div className="page-actions"><BulkImportAction config={stagesImport(stages)} onComplete={load} /><button onClick={() => open()}>+ New stage</button></div>} />
    {error && <div className="error-banner" role="alert">{error}<button className="link-button" onClick={() => setError(null)}>Dismiss</button></div>}
    {notice && <div className="success-banner" role="status">{notice}<button className="link-button" onClick={() => setNotice(null)}>Dismiss</button></div>}
    <div className="toolbar"><span className="muted">Drag a row to reorder. Keyboard users can use Move up/down in the row menu.</span><span className="stage-reorder-status muted" aria-live="polite">{reordering ? "Saving order…" : `${stages.length} stages`}</span></div>
    <AdminTable label="Opportunity stages" rows={stages} rowKey={(stage) => stage.id} loading={loading} onRowDrop={(source, target) => { if (target && !reordering) move(source.id, target.id); }} empty={<EmptyState icon="flag" title="No opportunity stages" message="Create the first stage to start a configurable sales pipeline." action={<button onClick={() => open()}>+ New stage</button>} />} columns={[
      { key: "order", header: "Order", render: (stage: StageRow) => <span className="stage-chip"><span className="stage-drag" aria-hidden="true">⠿</span>{stage.sort_order}</span> },
      { key: "name", header: "Stage", render: (stage: StageRow) => <span className="stage-chip"><span className="stage-colour" style={{ background: stage.colour }} aria-hidden="true" /><b>{stage.name}</b></span> },
      { key: "progress", header: "Probability", render: (stage: StageRow) => <div className="stage-chip"><div style={{ width: 90, height: 6, background: "#e2e8f0", borderRadius: 3 }}><div style={{ width: `${stage.percentage}%`, height: 6, background: stage.colour, borderRadius: 3 }} /></div><span>{stage.percentage}%</span></div> },
      { key: "outcome", header: "Outcome", render: (stage: StageRow) => <><span className={`badge ${outcomeBadge(stage.outcome)}`}>{stage.outcome.replaceAll("_", " ")}</span>{stage.is_terminal && <div className="muted">Terminal</div>}</> },
      { key: "policy", header: "Entry policy", render: (stage: StageRow) => <><span>{stage.required_fields.length} required field{stage.required_fields.length === 1 ? "" : "s"}</span><div className="muted">{stage.allowed_roles.length ? stage.allowed_roles.map(roleName).join(", ") : "All active roles"}</div></> },
      { key: "used", header: "Used by", render: (stage: StageRow) => `${stage.used_count} opportunit${stage.used_count === 1 ? "y" : "ies"}` },
      { key: "status", header: "Status", render: (stage: StageRow) => <StatusBadge active={stage.is_active} /> },
      { key: "actions", header: "", render: (stage: StageRow) => { const index = stages.findIndex((item) => item.id === stage.id); return <RowActions label={stage.name} actions={[{ key: "edit", label: "Edit", onClick: () => open(stage) }, { key: "active", label: stage.is_active ? "Deactivate" : "Activate", onClick: () => void toggle(stage) }]} menuActions={[{ key: "up", label: "Move up", disabled: index === 0 || reordering, onClick: () => moveBy(stage.id, -1) }, { key: "down", label: "Move down", disabled: index === stages.length - 1 || reordering, onClick: () => moveBy(stage.id, 1) }, ...(stage.used_count === 0 ? [{ key: "delete", label: "Delete", danger: true, onClick: () => void remove(stage) }] : [])]} />; } },
    ]} />
    <Drawer open={showForm} title={editing ? `Edit stage — ${editing.name}` : "New stage"} dirty={dirty} onClose={() => void close()}><form onSubmit={save}>{fields}<DrawerFooter onCancel={() => void close()} submitLabel={editing ? "Save changes" : "Create stage"} busy={busy} /></form></Drawer>
  </>;
}
