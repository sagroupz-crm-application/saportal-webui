"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, RefreshCw, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import Drawer from "@/components/Drawer";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminTable from "@/components/admin/AdminTable";
import EmptyState from "@/components/admin/EmptyState";
import RowActions from "@/components/admin/RowActions";
import StatusBadge from "@/components/admin/StatusBadge";
import type { RoleOpt, UnitOpt, UserOpt } from "../workflows/workflow-types";
import AutomationRuleEditor from "./AutomationRuleEditor";
import WebhookSecurityEditor from "./WebhookSecurityEditor";
import { clone, formatDate, statusClass, type AutomationEvent, type AutomationRule, type AutomationRun } from "./automation-types";
import "./automations.css";

const emptyRule = (trigger = "opportunity.won"): AutomationRule => ({ id: "", name: "", trigger_event: trigger, conditions: {}, actions: [{ action: "notify", config: { title: "Automation notification", body: "" } }], is_active: true, max_attempts: 5 });

export default function AutomationsPage() {
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [events, setEvents] = useState<AutomationEvent[]>([]);
  const [users, setUsers] = useState<UserOpt[]>([]);
  const [roles, setRoles] = useState<RoleOpt[]>([]);
  const [units, setUnits] = useState<UnitOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [eventFilter, setEventFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [editing, setEditing] = useState<AutomationRule | null>(null);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [historyRule, setHistoryRule] = useState<AutomationRule | null>(null);
  const [runs, setRuns] = useState<AutomationRun[]>([]);
  const [runsLoading, setRunsLoading] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    try { const response = await api<{ data: AutomationRule[] }>("/api/v1/admin/automations/rules"); setRules(response.data); setError(null); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load automation rules"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    void reload();
    void api<{ data: AutomationEvent[] }>("/api/v1/automation-events").then((r) => setEvents(r.data)).catch((e) => setError(e instanceof Error ? e.message : "Could not load event catalog"));
    void api<{ data: UserOpt[] }>("/api/v1/users/options").then((r) => setUsers(r.data)).catch(() => {});
    void api<{ data: RoleOpt[] }>("/api/v1/roles?limit=200").then((r) => setRoles(r.data)).catch(() => {});
    void api<{ data: UnitOpt[] }>("/api/v1/hierarchy/units").then((r) => setUnits(r.data)).catch(() => {});
  }, [reload]);

  const filtered = useMemo(() => rules.filter((rule) => {
    const needle = query.trim().toLowerCase();
    return (!needle || `${rule.name} ${rule.trigger_event}`.toLowerCase().includes(needle)) && (eventFilter === "all" || rule.trigger_event === eventFilter) && (statusFilter === "all" || (statusFilter === "active" ? rule.is_active : !rule.is_active));
  }), [rules, query, eventFilter, statusFilter]);
  const activeCount = rules.filter((rule) => rule.is_active).length;
  const failedCount = rules.filter((rule) => rule.last_status === "failed").length;

  async function save(rule: AutomationRule) {
    setBusy(true); setError(null);
    try {
      const body = { name: rule.name, trigger_event: rule.trigger_event, conditions: rule.conditions ?? {}, actions: rule.actions, is_active: rule.is_active, max_attempts: rule.max_attempts };
      await api(rule.id ? `/api/v1/admin/automations/rules/${rule.id}` : "/api/v1/admin/automations/rules", { method: rule.id ? "PUT" : "POST", body: JSON.stringify(body) });
      setEditing(null); setNotice(rule.id ? "Automation rule updated. Queued retries retain their original retry cap." : "Automation rule created and enabled for matching new events."); await reload();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save automation rule"); }
    finally { setBusy(false); }
  }
  async function toggle(rule: AutomationRule) {
    setError(null);
    try { await api(`/api/v1/admin/automations/rules/${rule.id}`, { method: "PATCH", body: JSON.stringify({ is_active: !rule.is_active }) }); setNotice(`“${rule.name}” ${rule.is_active ? "disabled" : "enabled"}.`); await reload(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not change rule status"); }
  }
  const loadRuns = useCallback(async (rule: AutomationRule) => {
    setRunsLoading(true);
    try { const response = await api<{ data: AutomationRun[] }>(`/api/v1/admin/automations/rules/${rule.id}/runs?limit=100`); setRuns(response.data); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load run history"); }
    finally { setRunsLoading(false); }
  }, []);
  function openRuns(rule: AutomationRule) { setHistoryRule(rule); setRuns([]); void loadRuns(rule); }

  return <>
    <AdminPageHeader group="Automation & customization" title="Automation Rules" subtitle="React to business events with validated actions, asynchronous retries and a complete delivery history." action={<div className="automation-header-actions"><button type="button" className="secondary" onClick={() => setSecurityOpen(true)}><ShieldCheck size={16} /> Webhook security</button><button onClick={() => setEditing(emptyRule(events[0]?.event))}><Plus size={16} /> New rule</button></div>} />
    {error && <div className="error-banner" role="alert">{error}<button className="link-button" onClick={() => setError(null)}>Dismiss</button></div>}
    {notice && <div className="success-banner" role="status">{notice}<button className="link-button" onClick={() => setNotice(null)}>Dismiss</button></div>}
    <div className="automation-summary"><div><strong>{rules.length}</strong><span>Configured rules</span></div><div><strong>{activeCount}</strong><span>Enabled for new events</span></div><div><strong>{failedCount}</strong><span>Rules with a terminally failed latest run</span></div></div>
    <div className="automation-toolbar"><div className="field automation-search"><label>Search rules</label><input type="search" placeholder="Search by name or event" value={query} onChange={(e) => setQuery(e.target.value)} /></div><div className="field"><label>Trigger</label><select value={eventFilter} onChange={(e) => setEventFilter(e.target.value)}><option value="all">All events</option>{events.map((event) => <option key={event.event} value={event.event}>{event.label}</option>)}</select></div><div className="field"><label>Status</label><select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}><option value="all">All statuses</option><option value="active">Enabled</option><option value="inactive">Disabled</option></select></div><span className="automation-toolbar-meta">{filtered.length} shown</span></div>
    <AdminTable label="Automation rules" rows={filtered} rowKey={(rule) => rule.id} loading={loading} empty={<EmptyState icon="workflow" title={rules.length ? "No rules match these filters" : "No automation rules yet"} message={rules.length ? "Clear or change the search and filters." : "Create a rule to respond automatically when a business event occurs."} action={!rules.length ? <button onClick={() => setEditing(emptyRule(events[0]?.event))}><Plus size={15} /> Create first rule</button> : undefined} />} columns={[
      { key: "name", header: "Rule", render: (rule: AutomationRule) => <div className="automation-rule-name"><div><b>{rule.name}</b><div className="muted">{rule.actions.length} action{rule.actions.length === 1 ? "" : "s"} · up to {rule.max_attempts} attempts</div></div></div> },
      { key: "trigger", header: "Trigger", render: (rule: AutomationRule) => <><span className="badge blue">{events.find((event) => event.event === rule.trigger_event)?.label ?? rule.trigger_event}</span><div className="muted"><code>{rule.trigger_event}</code></div></> },
      { key: "enabled", header: "Configuration", render: (rule: AutomationRule) => <StatusBadge active={rule.is_active} /> },
      { key: "last", header: "Last run", render: (rule: AutomationRule) => rule.last_status ? <><span className={`badge ${statusClass(rule.last_status)}`}>{rule.last_status}</span><div className="muted">{formatDate(rule.last_run_at)}</div>{rule.last_error && <span className="automation-last-error">{rule.last_error}</span>}</> : <span className="muted">Never run</span> },
      { key: "runs", header: "Deliveries", render: (rule: AutomationRule) => <button type="button" className="automation-inline-link" onClick={() => openRuns(rule)}>{rule.run_count ?? 0} run{rule.run_count === 1 ? "" : "s"}</button> },
      { key: "actions", header: "", render: (rule: AutomationRule) => <RowActions label={rule.name} actions={[{ key: "edit", label: "Edit", onClick: () => setEditing(clone(rule)) }, { key: "history", label: "Run log", onClick: () => openRuns(rule) }]} menuActions={[{ key: "toggle", label: rule.is_active ? "Disable" : "Enable", onClick: () => void toggle(rule) }]} /> },
    ]} />
    {editing && <AutomationRuleEditor original={editing} events={events.length ? events : [{ event: editing.trigger_event, subject: "", label: editing.trigger_event, description: "" }]} users={users} roles={roles} units={units} busy={busy} onSave={(rule) => void save(rule)} onClose={() => setEditing(null)} />}
    {securityOpen && <WebhookSecurityEditor onClose={() => setSecurityOpen(false)} onSaved={(count) => { setSecurityOpen(false); setNotice(`Webhook security saved. ${count} hostname${count === 1 ? " is" : "s are"} now allowed.`); }} />}
    <Drawer open={!!historyRule} title={`Run history — ${historyRule?.name ?? ""}`} onClose={() => setHistoryRule(null)}><div className="automation-section-head"><div><h3>Delivery attempts</h3><p>Latest 100 runs, including skipped conditions and terminal failures.</p></div><button type="button" className="small ghost" disabled={runsLoading || !historyRule} onClick={() => { if (historyRule) void loadRuns(historyRule); }}><RefreshCw size={14} /> Refresh</button></div>
      {runsLoading && <p className="muted">Loading run history…</p>}
      {!runsLoading && runs.length === 0 && <EmptyState icon="history" title="No runs recorded" message="A run appears after this rule receives its trigger event. Rules disabled before the event do not create a delivery." />}
      {!runsLoading && <div className="automation-run-list">{runs.map((run) => <article className="automation-run" key={run.id}><div className="automation-run-head"><div><strong>{run.event_name}</strong><div className="muted"><code>{run.id}</code></div></div><span className={`badge ${statusClass(run.status)}`}>{run.status}</span></div><div className="automation-run-meta"><span>Attempts: {run.attempt_count} / {run.max_attempts}</span><span>Created: {formatDate(run.created_at)}</span><span>Last attempted: {formatDate(run.last_run_at)}</span>{(run.status === "queued" || run.status === "retrying") && <span>Next attempt: {formatDate(run.next_run_at)}</span>}<span>Record: <code>{run.record_id}</code></span></div>{run.last_error && <pre className="automation-run-error">{run.last_error}</pre>}</article>)}</div>}
    </Drawer>
  </>;
}
