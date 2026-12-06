"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import Drawer from "@/components/Drawer";
import { confirmDialog } from "@/components/Confirm";
import { api, getUser } from "@/lib/api";
import { shortDate, type AutomationLog, type AutomationRule, type DynamicModule, type FieldDefinition } from "@/lib/operations";
import { toast } from "@/lib/toast";
import DataGrid from "@/components/grid/DataGrid";

const TYPES: FieldDefinition["type"][] = ["text", "textarea", "number", "date", "select", "boolean", "url", "user"];
const blankField = (order = 0): FieldDefinition => ({ name: "", label: "", type: "text", required: false, options: [], sort_order: order });
const blankModule = () => ({ slug: "", singular_label: "", plural_label: "", description: "", icon: "layers", fields: [blankField(1)], is_active: true });
const blankRule = (moduleId = "") => ({ module_id: moduleId, name: "", event: "create", condition_field: "", condition_operator: "always", condition_value: "", action: "set_status", action_value: "", priority: 100 });

export default function ModulesPage() {
  const [modules, setModules] = useState<DynamicModule[]>([]);
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [logs, setLogs] = useState<AutomationLog[]>([]);
  const [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [moduleDrawer, setModuleDrawer] = useState(false);
  const [editing, setEditing] = useState<DynamicModule | null>(null);
  const [form, setForm] = useState(blankModule());
  const [ruleDrawer, setRuleDrawer] = useState(false);
  const [ruleForm, setRuleForm] = useState(blankRule());
  const [saving, setSaving] = useState(false);
  const canAdmin = ["super_admin", "hr_admin"].includes(getUser()?.role ?? "");
  const activeModule = useMemo(() => modules.find((m) => m.id === selected), [modules, selected]);
  const visibleRules = rules.filter((rule) => !selected || rule.module_id === selected);

  async function load() {
    setLoading(true);
    try {
      const [moduleResult, ruleResult, logResult] = await Promise.all([
        api<{ data: DynamicModule[] }>("/api/v1/modules?limit=200"),
        api<{ data: AutomationRule[] }>("/api/v1/automation-rules?limit=200"),
        api<{ data: AutomationLog[] }>("/api/v1/automation-logs?limit=30"),
      ]);
      setModules(moduleResult.data);
      setRules(ruleResult.data);
      setLogs(logResult.data);
      if (!selected && moduleResult.data[0]) setSelected(moduleResult.data[0].id);
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load modules"); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  function openCreate() { setEditing(null); setForm(blankModule()); setModuleDrawer(true); }
  function openEdit(module: DynamicModule) {
    setEditing(module);
    setForm({ slug: module.slug, singular_label: module.singular_label, plural_label: module.plural_label, description: module.description, icon: module.icon, fields: module.fields.map((f) => ({ ...f, options: [...(f.options ?? [])] })), is_active: module.is_active });
    setModuleDrawer(true);
  }
  function updateField(index: number, patch: Partial<FieldDefinition>) {
    setForm((current) => ({ ...current, fields: current.fields.map((field, i) => i === index ? { ...field, ...patch } : field) }));
  }
  async function saveModule(e: React.FormEvent) {
    e.preventDefault(); setSaving(true);
    try {
      const payload = { ...form, fields: form.fields.map((field, i) => ({ ...field, sort_order: field.sort_order || i + 1, options: field.type === "select" ? field.options : [] })) };
      await api(editing ? `/api/v1/modules/${editing.id}` : "/api/v1/modules", { method: editing ? "PATCH" : "POST", body: JSON.stringify(payload) });
      toast.success(editing ? "Module updated." : "Module created. You can now add records and automation.");
      setModuleDrawer(false); await load();
    } catch { /* global error toast */ }
    finally { setSaving(false); }
  }
  async function removeModule(module: DynamicModule) {
    if (!await confirmDialog({ title: `Delete ${module.plural_label}?`, message: `This permanently deletes ${module.record_count} records, automation rules and their logs.`, confirmLabel: "Delete module", danger: true })) return;
    try { await api(`/api/v1/modules/${module.id}`, { method: "DELETE" }); toast.success("Module deleted."); if (selected === module.id) setSelected(""); load(); } catch { /* toast */ }
  }
  async function saveRule(e: React.FormEvent) {
    e.preventDefault(); setSaving(true);
    try {
      await api("/api/v1/automation-rules", { method: "POST", body: JSON.stringify({ ...ruleForm, module_id: selected || ruleForm.module_id, priority: Number(ruleForm.priority) }) });
      toast.success("Automation is active and will run synchronously on matching records."); setRuleDrawer(false); setRuleForm(blankRule(selected)); load();
    } catch { /* toast */ }
    finally { setSaving(false); }
  }
  async function toggleRule(rule: AutomationRule) { try { await api(`/api/v1/automation-rules/${rule.id}`, { method: "PATCH", body: JSON.stringify({ is_active: !rule.is_active }) }); load(); } catch { /* toast */ } }
  async function deleteRule(rule: AutomationRule) {
    if (!await confirmDialog({ title: `Delete "${rule.name}"?`, message: "Existing execution logs remain available with a detached rule reference.", confirmLabel: "Delete rule", danger: true })) return;
    try { await api(`/api/v1/automation-rules/${rule.id}`, { method: "DELETE" }); load(); } catch { /* toast */ }
  }

  return (
    <>
      <div className="page-head page-head-actions">
        <div><h1>Module Builder</h1><div className="sub">Create organization-specific data models, records and auditable automation without a database migration.</div></div>
        {canAdmin && <button onClick={openCreate}>+ New module</button>}
      </div>
      {error && <div className="error-banner" role="alert">{error}<button className="small ghost" onClick={load}>Retry</button></div>}
      <div className="stat-grid operations-stats">
        <div className="stat-card"><div className="value">{modules.length}</div><div className="label">Custom modules</div></div>
        <div className="stat-card"><div className="value">{modules.reduce((n, m) => n + m.record_count, 0)}</div><div className="label">Dynamic records</div></div>
        <div className="stat-card"><div className="value">{rules.filter((r) => r.is_active).length}</div><div className="label">Active automations</div></div>
        <div className="stat-card"><div className="value">{logs.filter((l) => l.result === "applied").length}</div><div className="label">Recent actions applied</div></div>
      </div>

      <div className="panel">
        <div className="section-head"><div><h2>Data models</h2><p>Each module becomes a working screen with validation, ownership, filtering and CSV export.</p></div></div>
        <DataGrid label="Dynamic data models" rows={modules} rowKey={(module) => module.id} loading={loading} empty="No custom modules yet. Create your first module to define its fields." height={360} compact columns={[
          { key: "plural_label", header: "Module", render: (module) => <><Link className="table-primary" href={`/modules/${module.slug}`}>{module.plural_label}</Link><div className="cell-sub">{module.slug} · {module.description || "No description"}</div></> },
          { key: "fields", header: "Fields", value: (module) => module.fields.length, render: (module) => <>{module.fields.length}<div className="cell-sub">{module.fields.slice(0, 3).map((field) => field.label).join(", ")}{module.fields.length > 3 ? "…" : ""}</div></> },
          { key: "record_count", header: "Records" },
          { key: "is_active", header: "Status", value: (module) => module.is_active ? "active" : "inactive", render: (module) => <span className={`badge ${module.is_active ? "green" : "gray"}`}>{module.is_active ? "active" : "inactive"}</span> },
          { key: "updated_at", header: "Updated", render: (module) => shortDate(module.updated_at) },
          { key: "actions", header: "Actions", render: (module) => <div className="row-actions"><Link className="button small ghost" href={`/modules/${module.slug}`}>Open records</Link>{canAdmin && <><button className="small ghost" onClick={() => openEdit(module)}>Edit</button><button className="small ghost" onClick={() => removeModule(module)}>Delete</button></>}</div>, sortable: false, filter: false, minWidth: 220 },
        ]} />
      </div>

      <div className="panel">
        <div className="section-head"><div><h2>Automation</h2><p>Rules run inside the record transaction; every applied or skipped condition is written to the execution log.</p></div>
          {canAdmin && modules.length > 0 && <button onClick={() => { setRuleForm(blankRule(selected)); setRuleDrawer(true); }}>+ New rule</button>}</div>
        <div className="toolbar"><select value={selected} onChange={(e) => setSelected(e.target.value)}><option value="">All modules</option>{modules.map((m) => <option key={m.id} value={m.id}>{m.plural_label}</option>)}</select></div>
        <DataGrid label="Automation rules" rows={visibleRules} rowKey={(rule) => rule.id} empty="No automation for this selection." height={360} compact columns={[
          { key: "name", header: "Rule", render: (rule) => <><span className="table-primary">{rule.name}</span><div className="cell-sub">{rule.module_name}</div></> },
          { key: "event", header: "When", render: (rule) => `On ${rule.event}` },
          { key: "condition", header: "Condition", value: (rule) => rule.condition_operator === "always" ? "Always" : `${rule.condition_field} ${rule.condition_operator} ${rule.condition_value}` },
          { key: "action", header: "Action", value: (rule) => rule.action === "set_status" ? `Set status → ${rule.action_value}` : `Notify owner${rule.action_value ? `: ${rule.action_value}` : ""}` },
          { key: "priority", header: "Priority", width: 100 },
          { key: "is_active", header: "Status", value: (rule) => rule.is_active ? "active" : "paused", render: (rule) => <span className={`badge ${rule.is_active ? "green" : "gray"}`}>{rule.is_active ? "active" : "paused"}</span> },
          { key: "actions", header: "", hide: !canAdmin, render: (rule) => <div className="row-actions"><button className="small ghost" onClick={() => toggleRule(rule)}>{rule.is_active ? "Pause" : "Activate"}</button><button className="small ghost" onClick={() => deleteRule(rule)}>Delete</button></div>, sortable: false, filter: false, minWidth: 150 },
        ]} />
      </div>

      <div className="panel"><div className="section-head"><div><h2>Execution history</h2><p>Latest rule evaluations, including conditions that did not match.</p></div></div>
        {logs.length === 0 ? <div className="table-empty">Automation has not run yet.</div> : <div className="timeline">{logs.map((log) => <div className="timeline-row" key={log.id}><span className={`timeline-dot ${log.result}`} /><div><strong>{log.rule_name ?? "Deleted rule"}</strong><div>{log.message}</div><div className="cell-sub">{log.module} · {log.event} · {shortDate(log.created_at)}</div></div><span className={`badge ${log.result === "applied" ? "green" : "gray"}`}>{log.result}</span></div>)}</div>}
      </div>

      <Drawer open={moduleDrawer} title={editing ? `Edit ${editing.plural_label}` : "Create dynamic module"} onClose={() => setModuleDrawer(false)}>
        <form onSubmit={saveModule}>
          <div className="drawer-section"><h3>Module identity</h3><div className="dynamic-field-grid"><div className="field"><label>Plural label *</label><input required placeholder="Assets" value={form.plural_label} onChange={(e) => setForm({ ...form, plural_label: e.target.value })} /></div><div className="field"><label>Singular label *</label><input required placeholder="Asset" value={form.singular_label} onChange={(e) => setForm({ ...form, singular_label: e.target.value })} /></div><div className="field"><label>URL key *</label><input required pattern="[a-z][a-z0-9_]{1,62}" placeholder="assets" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_") })} /></div><div className="field"><label>Description</label><input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div></div></div>
          <div className="drawer-section"><div className="section-head"><div><h3>Fields</h3><p>Use stable snake_case names. Required values and field types are validated by the API.</p></div><button type="button" className="small ghost" onClick={() => setForm({ ...form, fields: [...form.fields, blankField(form.fields.length + 1)] })}>+ Add field</button></div>
            {form.fields.map((field, index) => <div className="field-builder" key={index}><div className="field-builder-head"><strong>Field {index + 1}</strong>{form.fields.length > 1 && <button type="button" className="small ghost" onClick={() => setForm({ ...form, fields: form.fields.filter((_, i) => i !== index) })}>Remove</button>}</div><div className="dynamic-field-grid"><div className="field"><label>Label</label><input required value={field.label} onChange={(e) => updateField(index, { label: e.target.value, name: field.name || e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_/, "") })} /></div><div className="field"><label>Storage name</label><input required pattern="[a-z][a-z0-9_]{0,62}" value={field.name} onChange={(e) => updateField(index, { name: e.target.value })} /></div><div className="field"><label>Type</label><select value={field.type} onChange={(e) => updateField(index, { type: e.target.value as FieldDefinition["type"] })}>{TYPES.map((type) => <option key={type}>{type}</option>)}</select></div><div className="field"><label>Order</label><input type="number" value={field.sort_order} onChange={(e) => updateField(index, { sort_order: Number(e.target.value) })} /></div></div>{field.type === "select" && <div className="field"><label>Options (comma separated) *</label><input required value={(field.options ?? []).join(", ")} onChange={(e) => updateField(index, { options: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} /></div>}<label className="dynamic-check"><input type="checkbox" checked={field.required} onChange={(e) => updateField(index, { required: e.target.checked })} /><span>Mandatory field</span></label></div>)}
          </div>
          <label className="dynamic-check"><input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} /><span>Module is active</span></label>
          <div className="drawer-actions"><button type="button" className="ghost" onClick={() => setModuleDrawer(false)}>Cancel</button><button disabled={saving} type="submit">{saving ? "Saving…" : editing ? "Save changes" : "Create module"}</button></div>
        </form>
      </Drawer>

      <Drawer open={ruleDrawer} title="Create automation rule" onClose={() => setRuleDrawer(false)}><form onSubmit={saveRule}>
        <div className="field"><label>Module *</label><select required value={selected || ruleForm.module_id} onChange={(e) => { setSelected(e.target.value); setRuleForm({ ...ruleForm, module_id: e.target.value }); }}><option value="">Select module</option>{modules.map((m) => <option key={m.id} value={m.id}>{m.plural_label}</option>)}</select></div>
        <div className="field"><label>Rule name *</label><input required placeholder="Qualify high-value records" value={ruleForm.name} onChange={(e) => setRuleForm({ ...ruleForm, name: e.target.value })} /></div>
        <div className="field"><label>Trigger *</label><select value={ruleForm.event} onChange={(e) => setRuleForm({ ...ruleForm, event: e.target.value })}><option value="create">When a record is created</option><option value="update">When a record is updated</option></select></div>
        <div className="field"><label>Condition</label><select value={ruleForm.condition_operator} onChange={(e) => setRuleForm({ ...ruleForm, condition_operator: e.target.value })}>{["always", "eq", "neq", "gt", "gte", "lt", "lte", "contains"].map((op) => <option key={op}>{op}</option>)}</select></div>
        {ruleForm.condition_operator !== "always" && <div className="dynamic-field-grid"><div className="field"><label>Field *</label><select required value={ruleForm.condition_field} onChange={(e) => setRuleForm({ ...ruleForm, condition_field: e.target.value })}><option value="">Select field</option><option value="status">Record status</option>{activeModule?.fields.map((f) => <option key={f.name} value={f.name}>{f.label}</option>)}</select></div><div className="field"><label>Comparison value *</label><input required value={ruleForm.condition_value} onChange={(e) => setRuleForm({ ...ruleForm, condition_value: e.target.value })} /></div></div>}
        <div className="field"><label>Action *</label><select value={ruleForm.action} onChange={(e) => setRuleForm({ ...ruleForm, action: e.target.value, action_value: "" })}><option value="set_status">Set record status</option><option value="notify_owner">Notify record owner</option></select></div>
        <div className="field"><label>{ruleForm.action === "set_status" ? "New status *" : "Notification title (optional)"}</label><input required={ruleForm.action === "set_status"} value={ruleForm.action_value} onChange={(e) => setRuleForm({ ...ruleForm, action_value: e.target.value })} /></div>
        <div className="field"><label>Priority</label><input type="number" min="1" value={ruleForm.priority} onChange={(e) => setRuleForm({ ...ruleForm, priority: Number(e.target.value) })} /><span className="field-help">Lower numbers run first.</span></div>
        <div className="drawer-actions"><button type="button" className="ghost" onClick={() => setRuleDrawer(false)}>Cancel</button><button disabled={saving} type="submit">{saving ? "Creating…" : "Create and activate"}</button></div>
      </form></Drawer>
    </>
  );
}
