"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import Drawer from "@/components/Drawer";
import DrawerFooter from "@/components/admin/DrawerFooter";
import FieldHelp from "@/components/admin/FieldHelp";
import { useUnsavedChanges } from "@/components/admin/useUnsavedChanges";
import type { Approver, Condition, RoleOpt, UnitOpt, UserOpt } from "../workflows/workflow-types";
import { actionLabel, clone, type AutomationAction, type AutomationEvent, type AutomationRule } from "./automation-types";

const OPERATORS = ["=", "!=", ">", ">=", "<", "<=", "in", "not_in", "contains", "is_empty"];
const BASE_ROLES = ["md", "manager", "lead", "hr_admin", "super_admin"];
const text = (value: unknown) => String(value ?? "");
const valueText = (value: unknown) => Array.isArray(value) ? value.join(", ") : typeof value === "object" && value !== null ? JSON.stringify(value) : text(value);
function parseValue(raw: string, op = "="): unknown {
  if (op === "in" || op === "not_in") return raw.split(",").map((v) => v.trim()).filter(Boolean).map((v) => parseValue(v));
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (raw === "null") return null;
  if (raw !== "" && Number.isFinite(Number(raw))) return Number(raw);
  if (raw.startsWith("[") || raw.startsWith("{")) { try { return JSON.parse(raw); } catch { return raw; } }
  return raw;
}
function defaultAction(action: string): AutomationAction {
  if (action === "update_field") return { action, config: { field: "cf.automation_note", value: "" } };
  if (action === "create_task") return { action, config: { title: "Follow up", assignee: { type: "reporting_manager" }, due_hours: 24 } };
  if (action === "webhook") return { action, config: { url: "https://", secret_env: "SA_AUTOMATION_WEBHOOK_SECRET" } };
  if (action === "assign_user") return { action, config: { field: "cf.assigned_user", assignee: { type: "reporting_manager" } } };
  return { action: "notify", config: { title: "Automation notification", body: "" } };
}
function isFlatCondition(condition: Condition): boolean {
  const rootLeaf = !!(condition.field || condition.op || condition.value !== undefined);
  const rows = condition.all ?? condition.any ?? [];
  return !rootLeaf && !(condition.all && condition.any) && rows.every((row) => !row.all && !row.any && !!(row.field || row.op));
}

function ApproverFields({ value, onChange, users, roles, units, label }: { value: Approver; onChange: (value: Approver) => void; users: UserOpt[]; roles: RoleOpt[]; units: UnitOpt[]; label: string }) {
  const roleOptions = [...BASE_ROLES, ...roles.map((r) => r.name), value.ref ?? ""].filter((v, i, a) => v && a.findIndex((x) => x.toLowerCase() === v.toLowerCase()) === i);
  return <div className="automation-action-grid">
    <div className="field"><label>{label} type</label><select value={value.type} onChange={(e) => onChange({ type: e.target.value, ref: e.target.value === "role" ? "manager" : "" })}><option value="reporting_manager">Requester’s reporting manager</option><option value="role">Role holders</option><option value="person">Specific person</option><option value="org_unit_manager">Organization-unit manager</option><option value="hierarchy_level">Hierarchy-level members</option><option value="field_user">User in record/custom field</option></select></div>
    {value.type === "role" && <div className="field"><label>Role</label><select value={value.ref ?? "manager"} onChange={(e) => onChange({ ...value, ref: e.target.value })}>{roleOptions.map((role) => <option key={role} value={role}>{role.replaceAll("_", " ")}</option>)}</select></div>}
    {value.type === "person" && <div className="field"><label>Person *</label><select required value={value.ref ?? ""} onChange={(e) => onChange({ ...value, ref: e.target.value })}><option value="">Select a user</option>{users.map((user) => <option key={user.id} value={user.id}>{user.name}{user.employee_code ? ` · ${user.employee_code}` : ""}</option>)}</select></div>}
    {value.type === "org_unit_manager" && <div className="field"><label>Organization unit</label><select value={value.ref ?? ""} onChange={(e) => onChange({ ...value, ref: e.target.value })}><option value="">Requester’s active unit</option>{units.filter((unit) => unit.is_active).map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></div>}
    {value.type === "hierarchy_level" && <div className="field"><label>Hierarchy level code *</label><input required placeholder="e.g. L2" value={value.ref ?? ""} onChange={(e) => onChange({ ...value, ref: e.target.value })} /></div>}
    {value.type === "field_user" && <div className="field"><label>User field *</label><input required placeholder="salesperson_id or cf.approver" value={value.ref ?? ""} onChange={(e) => onChange({ ...value, ref: e.target.value })} /></div>}
  </div>;
}

function parseConditions(raw: string): Condition {
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Conditions must be a JSON object.");
  return parsed as Condition;
}

function Conditions({ value, onChange, onValidityChange }: { value: Condition; onChange: (value: Condition) => void; onValidityChange: (valid: boolean) => void }) {
  const [advanced, setAdvanced] = useState(() => !isFlatCondition(value));
  const [raw, setRaw] = useState(() => JSON.stringify(value ?? {}, null, 2));
  const [error, setError] = useState("");
  const mode = value.any ? "any" : "all";
  const rows = (value.all ?? value.any ?? []).filter((row) => !row.all && !row.any);
  function changeError(message: string) { setError(message); onValidityChange(!message); }
  function update(nextRows: Condition[], nextMode = mode) { onChange(nextRows.length ? { [nextMode]: nextRows } : {}); }
  function showBuilder() {
    try {
      const parsed = parseConditions(raw);
      if (!isFlatCondition(parsed)) throw new Error("Only one flat all/any group can be edited in the builder. Nested groups remain available in JSON mode.");
      changeError(""); onChange(parsed); setAdvanced(false);
    } catch (e) { changeError(e instanceof Error ? e.message : "Conditions must be valid JSON."); }
  }
  return <section className="automation-section"><div className="automation-section-head"><div><h3>Conditions</h3><p>Leave empty to run for every matching event.</p></div><button type="button" className="small ghost" onClick={() => { if (advanced) showBuilder(); else { setRaw(JSON.stringify(value ?? {}, null, 2)); changeError(""); setAdvanced(true); } }}>{advanced ? "Use condition builder" : "Edit as JSON"}</button></div>
    {error && <div className="error-banner" id="automation-condition-error" role="alert">{error}</div>}
    {advanced ? <><div className="field"><label>Condition JSON</label><textarea className="automation-json" spellCheck={false} value={raw} onChange={(e) => { setRaw(e.target.value); try { onChange(parseConditions(e.target.value)); changeError(""); } catch (e) { changeError(e instanceof SyntaxError ? "Conditions must be valid JSON before saving." : e instanceof Error ? e.message : "Conditions must be valid JSON before saving."); } }} aria-invalid={!!error} aria-describedby={error ? "automation-condition-error" : undefined} /></div><FieldHelp>Nested all/any groups are preserved here. Supported operators: =, !=, &gt;, &gt;=, &lt;, &lt;=, in, not_in, contains and is_empty.</FieldHelp></> : <>
      <div className="field"><label>Match</label><select value={mode} onChange={(e) => update(rows, e.target.value as "all" | "any")}><option value="all">All conditions (AND)</option><option value="any">Any condition (OR)</option></select></div>
      {rows.map((row, index) => <div className="automation-condition-row" key={index}><div className="field"><label>Field</label><input required placeholder="amount or cf.region" value={row.field ?? ""} onChange={(e) => update(rows.map((item, i) => i === index ? { ...item, field: e.target.value } : item))} /></div><div className="field"><label>Operator</label><select value={row.op ?? "="} onChange={(e) => update(rows.map((item, i) => i === index ? { ...item, op: e.target.value } : item))}>{OPERATORS.map((op) => <option key={op}>{op}</option>)}</select></div>{row.op !== "is_empty" && <div className="field"><label>Value</label><input required value={valueText(row.value)} onChange={(e) => update(rows.map((item, i) => i === index ? { ...item, value: parseValue(e.target.value, item.op) } : item))} /></div>}<button type="button" className="small ghost danger" aria-label={`Remove condition ${index + 1}`} onClick={() => update(rows.filter((_, i) => i !== index))}>×</button></div>)}
      <button type="button" className="small ghost" onClick={() => update([...rows, { field: "amount", op: ">=", value: 0 }])}><Plus size={14} /> Add condition</button>
      <FieldHelp>Use native record fields such as amount or department, or custom fields such as cf.region. Separate in / not_in values with commas.</FieldHelp>
    </>}
  </section>;
}

function ActionCard({ action, index, count, users, roles, units, onChange, onMove, onRemove }: { action: AutomationAction; index: number; count: number; users: UserOpt[]; roles: RoleOpt[]; units: UnitOpt[]; onChange: (action: AutomationAction) => void; onMove: (offset: number) => void; onRemove: () => void }) {
  const config = action.config ?? {};
  const update = (patch: Record<string, unknown>) => onChange({ ...action, config: { ...config, ...patch } });
  const approver = (config.recipient ?? config.assignee ?? { type: "reporting_manager" }) as Approver;
  return <article className="automation-action-card"><div className="automation-action-head"><span className="automation-action-order">{index + 1}</span><strong>{actionLabel(action.action)}</strong><div className="automation-action-buttons"><button type="button" className="small ghost" aria-label={`Move action ${index + 1} up`} disabled={index === 0} onClick={() => onMove(-1)}><ArrowUp size={14} /></button><button type="button" className="small ghost" aria-label={`Move action ${index + 1} down`} disabled={index === count - 1} onClick={() => onMove(1)}><ArrowDown size={14} /></button><button type="button" className="small ghost danger" aria-label={`Remove action ${index + 1}`} disabled={count === 1} onClick={onRemove}><Trash2 size={14} /></button></div></div>
    <div className="field"><label>Action</label><select value={action.action} onChange={(e) => onChange(defaultAction(e.target.value))}><option value="notify">Send notification</option><option value="update_field">Update record field</option><option value="create_task">Create task</option><option value="webhook">Call signed webhook</option><option value="assign_user">Assign user</option></select></div>
    {(action.action === "notify" || action.action === "create_task") && <div className="field"><label>Title *</label><input required maxLength={200} value={text(config.title)} onChange={(e) => update({ title: e.target.value })} /></div>}
    {action.action === "notify" && <><div className="field"><label>Message</label><textarea rows={3} maxLength={4000} value={text(config.body)} onChange={(e) => update({ body: e.target.value })} /></div><div className="field"><label>Recipient</label><select value={config.recipient ? "configured" : "requester"} onChange={(e) => { if (e.target.value === "requester") { const next = { ...config }; delete next.recipient; onChange({ ...action, config: next }); } else update({ recipient: { type: "reporting_manager" } }); }}><option value="requester">User who triggered the event</option><option value="configured">Dynamic user / role</option></select></div>{config.recipient && <ApproverFields label="Recipient" value={approver} onChange={(recipient) => update({ recipient })} users={users} roles={roles} units={units} />}</>}
    {action.action === "update_field" && <div className="automation-action-grid"><div className="field"><label>Target field *</label><input required placeholder="cf.follow_up_note" value={text(config.field)} onChange={(e) => update({ field: e.target.value })} /><FieldHelp>Identity, workspace, lifecycle and timestamp fields are protected.</FieldHelp></div><div className="field"><label>New value</label><input value={valueText(config.value)} onChange={(e) => update({ value: parseValue(e.target.value) })} /><FieldHelp>Numbers, true/false, null and JSON arrays/objects are typed automatically.</FieldHelp></div></div>}
    {action.action === "create_task" && <><ApproverFields label="Assignee" value={approver} onChange={(assignee) => update({ assignee })} users={users} roles={roles} units={units} /><div className="field"><label>Due in hours (0 = no due time)</label><input type="number" min={0} max={8760} value={Number(config.due_hours ?? 0)} onChange={(e) => update({ due_hours: Number(e.target.value) })} /></div></>}
    {action.action === "assign_user" && <><div className="field"><label>Assignment field *</label><input required placeholder="cf.assigned_user" value={text(config.field)} onChange={(e) => update({ field: e.target.value })} /><FieldHelp>The target stores the resolved user UUID. Exactly one active workspace user must resolve.</FieldHelp></div><ApproverFields label="Assignee" value={approver} onChange={(assignee) => update({ assignee })} users={users} roles={roles} units={units} /></>}
    {action.action === "webhook" && <><div className="automation-action-grid"><div className="field"><label>HTTPS endpoint *</label><input required type="url" pattern="https://.*" maxLength={2048} value={text(config.url)} onChange={(e) => update({ url: e.target.value })} /></div><div className="field"><label>Signing-secret environment variable *</label><input required pattern="[A-Za-z_][A-Za-z0-9_]{0,100}" value={text(config.secret_env)} onChange={(e) => update({ secret_env: e.target.value })} /></div></div><div className="automation-security-note">The host must be in this workspace’s webhook allowlist. The server adds an HMAC SHA-256 signature and uses a five-second timeout. Never paste the secret itself into this rule.</div></>}
  </article>;
}

export default function AutomationRuleEditor({ original, events, users, roles, units, busy, onSave, onClose }: { original: AutomationRule; events: AutomationEvent[]; users: UserOpt[]; roles: RoleOpt[]; units: UnitOpt[]; busy: boolean; onSave: (rule: AutomationRule) => void; onClose: () => void }) {
  const [rule, setRule] = useState(() => clone(original));
  const [conditionsValid, setConditionsValid] = useState(true);
  const dirty = JSON.stringify(rule) !== JSON.stringify(original);
  const guard = useUnsavedChanges(dirty);
  const close = () => void guard().then((ok) => { if (ok) onClose(); });
  const setActions = (actions: AutomationAction[]) => setRule((current) => ({ ...current, actions }));
  return <Drawer open title={original.id ? `Edit automation — ${original.name}` : "New automation rule"} dirty={dirty} onClose={close}><form onSubmit={(e) => { e.preventDefault(); if (conditionsValid) onSave(rule); }}>
    <div className="field"><label>Rule name *</label><input autoFocus required maxLength={200} placeholder="e.g. Notify manager when leave is approved" value={rule.name} onChange={(e) => setRule({ ...rule, name: e.target.value })} /></div>
    <div className="automation-action-grid"><div className="field"><label>Trigger event *</label><select value={rule.trigger_event} onChange={(e) => setRule({ ...rule, trigger_event: e.target.value })}>{events.map((event) => <option key={event.event} value={event.event}>{event.label} · {event.event}</option>)}</select><FieldHelp>{events.find((event) => event.event === rule.trigger_event)?.description}</FieldHelp></div><div className="field"><label>Maximum attempts</label><input type="number" min={1} max={10} value={rule.max_attempts} onChange={(e) => setRule({ ...rule, max_attempts: Number(e.target.value) })} /><FieldHelp>Failed actions retry with exponential backoff, capped at five minutes.</FieldHelp></div></div>
    <label className="dynamic-check"><input type="checkbox" checked={rule.is_active} onChange={(e) => setRule({ ...rule, is_active: e.target.checked })} />Rule enabled for new events</label>
    <Conditions value={rule.conditions ?? {}} onChange={(conditions) => setRule({ ...rule, conditions })} onValidityChange={setConditionsValid} />
    <section className="automation-section"><div className="automation-section-head"><div><h3>Actions</h3><p>Actions run in order. A failed action rolls back same-transaction database changes and retries the run.</p></div><button type="button" className="small secondary" disabled={rule.actions.length >= 20} onClick={() => setActions([...rule.actions, defaultAction("notify")])}><Plus size={14} /> Add action</button></div>
      {rule.actions.map((action, index) => <ActionCard key={index} action={action} index={index} count={rule.actions.length} users={users} roles={roles} units={units} onChange={(next) => setActions(rule.actions.map((item, i) => i === index ? next : item))} onMove={(offset) => { const next = [...rule.actions]; const [item] = next.splice(index, 1); next.splice(index + offset, 0, item); setActions(next); }} onRemove={() => setActions(rule.actions.filter((_, i) => i !== index))} />)}
    </section>
    <DrawerFooter onCancel={close} submitLabel={original.id ? "Save automation" : "Create automation"} busy={busy} disabled={!conditionsValid} />
  </form></Drawer>;
}
