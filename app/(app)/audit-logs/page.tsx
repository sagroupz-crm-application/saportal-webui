"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, getUser } from "@/lib/api";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminTable from "@/components/admin/AdminTable";
import EmptyState from "@/components/admin/EmptyState";

type AuditRow = { id: number; at: string; entity: string; entity_id: string | null; action: string; actor_id: string | null; actor_name: string; old_val: string | null; new_val: string | null; ip_address: string | null };
type UserOpt = { id: string; name: string; email: string };
const ENTITIES = ["user", "role", "opportunity", "stage_request", "stage_master", "claim", "attendance", "beat_plan", "visit", "expense_rate", "field_definition", "number_series", "workspace_labels", "workflow_definition", "workflow_instance", "approval_delegation", "automation_rule", "organization_unit"];
const SENSITIVE = /password|token|secret|credential|authorization|api[_-]?key/i;
const FIELD_LABELS: Record<string, string> = { role_changed: "Role", division_changed: "Internal division", active_set: "Active status", must_change_password: "Password change required", name: "Name", email: "Email" };
const label = (value: string) => FIELD_LABELS[value] ?? value.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
function parse(value: string | null): Record<string, unknown> { if (!value) return {}; try { const parsed = JSON.parse(value); return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : { value: parsed }; } catch { return { value }; } }
function safeObject(value: string | null) { return Object.fromEntries(Object.entries(parse(value)).filter(([key]) => !SENSITIVE.test(key))); }
function printable(value: unknown) { if (value == null || value === "") return "Not set"; if (typeof value === "boolean") return value ? "Yes" : "No"; if (typeof value === "object") return JSON.stringify(value); return String(value); }
function summary(row: AuditRow): string {
  const oldValues = safeObject(row.old_val); const newValues = safeObject(row.new_val); const keys = [...new Set([...Object.keys(oldValues), ...Object.keys(newValues)])];
  const changed = keys.filter((key) => JSON.stringify(oldValues[key]) !== JSON.stringify(newValues[key]));
  if (changed.length) return changed.slice(0, 3).map((key) => `${label(key)} changed from ${printable(oldValues[key])} to ${printable(newValues[key])}`).join(". ") + (changed.length > 3 ? `. +${changed.length - 3} more` : "");
  const known: Record<string, string> = { role_changed: "Role assignment changed", division_changed: "Internal division changed", active_set: "Active status changed", must_change_password: "A password change is now required" };
  for (const [key, text] of Object.entries(known)) if (newValues[key] === true) return text;
  return `${label(row.action)} · ${label(row.entity)}`;
}
function csvCell(value: unknown) { return `"${String(value ?? "").replaceAll('"', '""')}"`; }

export default function AuditLogsPage() {
  const me = getUser(); const isViewer = ["super_admin", "hr_admin", "md", "manager"].includes(me?.role ?? "");
  const [rows, setRows] = useState<AuditRow[]>([]); const [users, setUsers] = useState<UserOpt[]>([]);
  const [entity, setEntity] = useState(""); const [action, setAction] = useState(""); const [actor, setActor] = useState(""); const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const [locale, setLocale] = useState("en-IN"); const [error, setError] = useState<string | null>(null); const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try { const p = new URLSearchParams({ limit: "200" }); if (entity) p.set("entity", entity); if (action) p.set("action", action); if (actor) p.set("actor_id", actor); if (from) p.set("from", from); if (to) p.set("to", to); const r = await api<{ data: AuditRow[] }>(`/api/v1/audit-logs?${p}`); setRows(r.data); }
    catch (e) { setError(e instanceof Error ? e.message : "Failed to load audit logs"); }
    finally { setLoading(false); }
  }, [entity, action, actor, from, to]);
  useEffect(() => { if (isViewer) void load(); }, [load, isViewer]);
  useEffect(() => {
    if (!isViewer) return;
    void api<{ data: UserOpt[] }>("/api/v1/users?limit=200").then((r) => setUsers(r.data)).catch(() => {});
    void api<{ data: { settings?: { locale?: string } } }>("/api/v1/workspace").then((r) => setLocale(r.data.settings?.locale || "en-IN")).catch(() => {});
  }, [isViewer]);
  const actorNames = useMemo(() => new Map(users.map((u) => [u.id, u.name])), [users]);
  const fmtDT = (value: string) => new Date(value).toLocaleString(locale, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  function exportCSV() {
    const header = ["Timestamp", "Actor", "Actor ID", "Action", "Entity", "Entity ID", "Source IP", "Summary", "Old values", "New values"];
    const lines = rows.map((row) => [fmtDT(row.at), row.actor_name || actorNames.get(row.actor_id ?? "") || "System", row.actor_id, row.action, row.entity, row.entity_id, row.ip_address || "Not recorded", summary(row), JSON.stringify(safeObject(row.old_val)), JSON.stringify(safeObject(row.new_val))].map(csvCell).join(","));
    const blob = new Blob(["﻿" + [header.map(csvCell).join(","), ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = `sa-portal-audit-${new Date().toISOString().slice(0, 10)}.csv`; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  if (!isViewer) return <><AdminPageHeader group="Finance & governance" title="Audit Logs" subtitle="Review sensitive administration and business activity." /><div className="error-banner">Your role does not have access to the audit trail.</div></>;
  return <>
    <AdminPageHeader group="Finance & governance" title="Audit Logs" subtitle="See who changed what, when and from which validated source IP, with redacted values and an exportable audit trail." action={<button className="ghost" disabled={!rows.length} onClick={exportCSV}>Export CSV</button>} />
    {error && <div className="error-banner" role="alert">{error}<button className="link-button" onClick={() => setError(null)}>Dismiss</button></div>}
    <div className="toolbar"><select aria-label="Filter audit entity" value={entity} onChange={(e) => setEntity(e.target.value)}><option value="">All entities</option>{ENTITIES.map((value) => <option key={value} value={value}>{label(value)}</option>)}</select><input aria-label="Filter audit action" value={action} onChange={(e) => setAction(e.target.value)} placeholder="Action contains…" /><select aria-label="Filter audit actor" value={actor} onChange={(e) => setActor(e.target.value)}><option value="">All actors</option>{users.map((user) => <option key={user.id} value={user.id}>{user.name} — {user.email}</option>)}</select><input aria-label="Audit from date" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /><input aria-label="Audit to date" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /><button className="ghost" onClick={() => { setEntity(""); setAction(""); setActor(""); setFrom(""); setTo(""); }}>Clear</button></div>
    <AdminTable label="Audit logs" rows={rows} rowKey={(r) => String(r.id)} loading={loading} empty={<EmptyState icon="history" title="No matching audit entries" message="Adjust the filters or wait for administration and business activity to be recorded." />} columns={[
      { key: "when", header: "When", render: (r: AuditRow) => fmtDT(r.at) },
      { key: "actor", header: "Actor", render: (r: AuditRow) => <><b>{r.actor_name || actorNames.get(r.actor_id ?? "") || "System"}</b>{r.actor_id && <div className="muted">{r.actor_id.slice(0, 8)}…</div>}</> },
      { key: "action", header: "Action", render: (r: AuditRow) => <span className={`badge ${r.action.includes("reject") || r.action.includes("delete") ? "red" : r.action.includes("approv") ? "green" : "gray"}`}>{label(r.action)}</span> },
      { key: "entity", header: "Entity", render: (r: AuditRow) => <>{label(r.entity)}{r.entity_id && <div className="muted">{r.entity_id.slice(0, 8)}…</div>}</> },
      { key: "source", header: "Source IP", render: (r: AuditRow) => <code>{r.ip_address || "Not recorded"}</code> },
      { key: "details", header: "Change", render: (r: AuditRow) => <><span className="audit-summary">{summary(r)}</span>{(r.old_val || r.new_val) && <details className="audit-diff"><summary>View old / new values</summary><div className="audit-diff-grid"><pre>{JSON.stringify(safeObject(r.old_val), null, 2)}</pre><pre>{JSON.stringify(safeObject(r.new_val), null, 2)}</pre></div></details>}</> },
    ]} />
  </>;
}
