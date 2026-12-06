"use client";

import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import Drawer from "@/components/Drawer";
import { confirmDialog } from "@/components/Confirm";
import { displayDynamicValue, DynamicRecordFields } from "@/components/DynamicRecordFields";
import { api, download, getUser } from "@/lib/api";
import { shortDate, type DynamicData, type DynamicModule, type DynamicRecord, type UserOption } from "@/lib/operations";
import { toast } from "@/lib/toast";
import DataGrid from "@/components/grid/DataGrid";

export default function DynamicRecordsPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const slug = params.slug;
  const [module, setModule] = useState<DynamicModule | null>(null);
  const [records, setRecords] = useState<DynamicRecord[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [drawer, setDrawer] = useState(false);
  const [editing, setEditing] = useState<DynamicRecord | null>(null);
  const [data, setData] = useState<DynamicData>({});
  const [status, setStatus] = useState("active");
  const [owner, setOwner] = useState("");
  const [submissionKey, setSubmissionKey] = useState("");
  const [saving, setSaving] = useState(false);
  const canAssign = !["employee", "marketing_user"].includes(getUser()?.role ?? "");
  const statuses = useMemo(() => Array.from(new Set(records.map((r) => r.status))).sort(), [records]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const search = new URLSearchParams({ limit: "200" });
      if (query) search.set("q", query);
      if (statusFilter) search.set("status", statusFilter);
      const response = await api<{ data: DynamicRecord[]; module: DynamicModule }>(`/api/v1/modules/${encodeURIComponent(slug)}/records?${search}`);
      setRecords(response.data); setModule(response.module); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load records"); }
    finally { setLoading(false); }
  }, [slug, query, statusFilter]);

  useEffect(() => { const timer = setTimeout(load, 250); return () => clearTimeout(timer); }, [load]);
  useEffect(() => { api<{ data: UserOption[] }>("/api/v1/users?limit=500").then((r) => setUsers(r.data)).catch(() => {}); }, []);

  function openCreate() {
    const initial: DynamicData = {};
    module?.fields.forEach((field) => { if (field.type === "boolean") initial[field.name] = false; });
    setEditing(null); setData(initial); setStatus("active"); setOwner(""); setSubmissionKey(crypto.randomUUID()); setDrawer(true);
  }
  function openEdit(record: DynamicRecord) {
    setEditing(record); setData({ ...record.data }); setStatus(record.status); setOwner(record.owner_id ?? ""); setSubmissionKey(""); setDrawer(true);
  }
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!module) return; setSaving(true);
    try {
      await api(editing ? `/api/v1/records/${editing.id}` : `/api/v1/modules/${module.slug}/records`, {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify({ data, status, owner_id: canAssign && owner ? owner : undefined, idempotency_key: editing ? undefined : submissionKey }),
      });
      toast.success(`${module.singular_label} ${editing ? "updated" : "created"}.`); setDrawer(false); load();
    } catch { /* global error toast */ }
    finally { setSaving(false); }
  }
  async function remove(record: DynamicRecord) {
    if (!await confirmDialog({ title: `Delete this ${module?.singular_label.toLowerCase() ?? "record"}?`, message: "The record and its automation history will be permanently removed.", confirmLabel: "Delete record", danger: true })) return;
    try { await api(`/api/v1/records/${record.id}`, { method: "DELETE" }); toast.success("Record deleted."); load(); } catch { /* toast */ }
  }
  function exportCsv() {
    const search = new URLSearchParams(); if (query) search.set("q", query); if (statusFilter) search.set("status", statusFilter);
    download(`/api/v1/modules/${slug}/export?${search}`, `${slug}-records.csv`).then(() => toast.success("CSV export downloaded.")).catch(() => {});
  }

  if (loading && !module) return <><div className="page-head"><h1>Loading module…</h1></div><div className="panel table-empty">Reading fields and records…</div></>;
  if (error && !module) return <><div className="page-head"><h1>Module unavailable</h1></div><div className="error-banner">{error}<button className="small ghost" onClick={load}>Retry</button></div><button className="ghost" onClick={() => router.push("/modules")}>Back to modules</button></>;
  if (!module) return null;
  const visibleFields = module.fields.slice(0, 6);

  return (
    <>
      <div className="page-head page-head-actions"><div><h1>{module.plural_label}</h1><div className="sub">{module.description || `Dynamic ${module.singular_label.toLowerCase()} records with server-side field validation and ownership.`}</div></div><div className="page-actions"><button className="ghost" onClick={exportCsv}>Export CSV</button><button onClick={openCreate}>+ New {module.singular_label}</button></div></div>
      {!module.is_active && <div className="warning-banner">This module is inactive. Existing records remain visible, but new submissions are blocked.</div>}
      {error && <div className="error-banner">{error}<button className="small ghost" onClick={load}>Retry</button></div>}
      <div className="panel filter-panel"><div className="toolbar"><input className="search-input" placeholder={`Search ${module.plural_label.toLowerCase()}…`} value={query} onChange={(e) => setQuery(e.target.value)} /><input list="dynamic-statuses" placeholder="Any status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} /><datalist id="dynamic-statuses">{statuses.map((s) => <option key={s} value={s} />)}</datalist><button className="ghost" onClick={() => { setQuery(""); setStatusFilter(""); }}>Clear filters</button><span className="filter-count">{records.length} record{records.length === 1 ? "" : "s"}</span></div></div>
      <DataGrid label={module.plural_label} rows={records} rowKey={(record) => record.id} loading={loading} empty={`No records match. Clear the filters or create the first ${module.singular_label.toLowerCase()}.`} showToolbar enterpriseFeatures columns={[
        { key: "status", header: "Status", render: (record) => <span className="badge blue">{record.status.replaceAll("_", " ")}</span> },
        ...visibleFields.map((field) => ({ key: field.name, header: field.label, value: (record: DynamicRecord) => record.data[field.name], render: (record: DynamicRecord) => field.type === "url" && record.data[field.name] ? <a className="table-link" href={String(record.data[field.name])} target="_blank" rel="noreferrer">Open link</a> : displayDynamicValue(record.data[field.name], field, users) })),
        { key: "owner_name", header: "Owner", value: (record) => record.owner_name ?? "", render: (record) => record.owner_name ?? "—" },
        { key: "updated_at", header: "Updated", render: (record) => shortDate(record.updated_at) },
        { key: "actions", header: "Actions", render: (record) => <div className="row-actions"><button className="small ghost" onClick={() => openEdit(record)}>Edit</button><button className="small ghost" onClick={() => remove(record)}>Delete</button></div>, sortable: false, filter: false, minWidth: 150 },
      ]} />
      {module.fields.length > visibleFields.length && <p className="field-help table-note">Showing {visibleFields.length} of {module.fields.length} fields in the table. Open a record to view and edit every field.</p>}

      <Drawer open={drawer} title={`${editing ? "Edit" : "Create"} ${module.singular_label}`} onClose={() => setDrawer(false)}><form onSubmit={save}>
        <div className="drawer-section"><h3>Record information</h3><DynamicRecordFields fields={module.fields} value={data} onChange={setData} users={users} /></div>
        <div className="drawer-section"><h3>Ownership and workflow</h3><div className="dynamic-field-grid"><div className="field"><label>Status</label><input required maxLength={60} value={status} onChange={(e) => setStatus(e.target.value)} /><span className="field-help">Automation may change this after saving.</span></div>{canAssign && <div className="field"><label>Owner</label><select value={owner} onChange={(e) => setOwner(e.target.value)}><option value="">Current user</option>{users.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}</select></div>}</div></div>
        <div className="drawer-actions"><button type="button" className="ghost" onClick={() => setDrawer(false)}>Cancel</button><button disabled={saving} type="submit">{saving ? "Saving…" : editing ? "Save changes" : "Create record"}</button></div>
      </form></Drawer>
    </>
  );
}
