"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { api, download, getUser } from "@/lib/api";
import { toast } from "@/lib/toast";
import { confirmDialog } from "@/components/Confirm";
import DataGrid from "@/components/grid/DataGrid";

type RBColumn = { key: string; label: string; groupable: boolean; sum: boolean };
type RBFilter = { key: string; label: string; type: string };
type RBDataset = { key: string; label: string; date_label: string; columns: RBColumn[]; filters: RBFilter[] };
type SavedReport = {
  id: string; name: string; description?: string; dataset: string;
  config: { columns: string[]; group: string; filters: Record<string, string> };
  updated_at: string;
};
type TrackerRow = { user_id: string; user_name: string; org_name: string; visits: number; km: number; expenses_approved: number; hours_approved: number; target_total: number; achieved_total: number; achievement_pct: number };
type Opt = { id: string; name: string };
type StageOpt = { id: string; name: string; progress_pct?: number };
type ProductOpt = { id: string; name: string; level: number };

export default function ReportsPage() {
  const [meta, setMeta] = useState<RBDataset[]>([]);
  const [dsKey, setDsKey] = useState("opportunities");
  const [cols, setCols] = useState<string[]>([]);
  const [fvals, setFvals] = useState<Record<string, string>>({});
  const [group, setGroup] = useState("");
  const [rows, setRows] = useState<Record<string, any>[] | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [expBusy, setExpBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [users, setUsers] = useState<Opt[]>([]);
  const [orgs, setOrgs] = useState<Opt[]>([]);
  const [customerOrgs, setCustomerOrgs] = useState<Opt[]>([]);
  const [stages, setStages] = useState<StageOpt[]>([]);
  const [segments, setSegments] = useState<Opt[]>([]);
  const [units, setUnits] = useState<Opt[]>([]);
  const [levels, setLevels] = useState<Opt[]>([]);
  const [saved, setSaved] = useState<SavedReport[]>([]);
  const [activeSaved, setActiveSaved] = useState<SavedReport | null>(null);
  const [saveName, setSaveName] = useState("");
  const [saveDescription, setSaveDescription] = useState("");
  const [saveBusy, setSaveBusy] = useState(false);
  const skipReset = useRef(false);
  const role = getUser()?.role ?? "marketing_user";
  const canFilter = role !== "marketing_user";
  const ds = useMemo(() => meta.find((d) => d.key === dsKey), [meta, dsKey]);

  function loadSaved() { api<{ data: SavedReport[] }>("/api/v1/reports/saved").then((r) => setSaved(r.data)).catch(() => {}); }
  useEffect(() => {
    api<{ data: RBDataset[] }>("/api/v1/reports/builder/meta").then((r) => {
      setMeta(r.data);
      const selected = r.data.find((d) => d.key === dsKey) ?? r.data[0];
      if (selected) { setDsKey(selected.key); setCols(selected.columns.map((c) => c.key)); }
    }).catch(() => {});
    api<{ data: Opt[] }>("/api/v1/users?limit=500").then((r) => setUsers(r.data)).catch(() => {});
    api<{ data: Opt[] }>("/api/v1/organizations?kind=internal&limit=500").then((r) => setOrgs(r.data)).catch(() => {});
    api<{ data: Opt[] }>("/api/v1/organizations?kind=customer&limit=500").then((r) => setCustomerOrgs(r.data)).catch(() => {});
    api<{ data: StageOpt[] }>("/api/v1/stage-master").then((r) => setStages(r.data)).catch(() => {});
    api<{ data: ProductOpt[] }>("/api/v1/products").then((r) => setSegments(r.data.filter((p) => p.level === 1).map((p) => ({ id: p.id, name: p.name })))).catch(() => {});
    api<{ data: Opt[] }>("/api/v1/hierarchy/units").then((r) => setUnits(r.data)).catch(() => {});
    api<{ data: Opt[] }>("/api/v1/hierarchy/levels").then((r) => setLevels(r.data)).catch(() => {});
    loadSaved();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!ds) return;
    if (skipReset.current) { skipReset.current = false; return; }
    setCols(ds.columns.map((c) => c.key)); setFvals({}); setGroup(""); setRows(null); setHeaders([]);
  }, [ds]);

  function qs(extra?: Record<string, string>) {
    const p = new URLSearchParams(); p.set("dataset", dsKey);
    if (!group) {
      const chosen = ds?.columns.filter((c) => cols.includes(c.key)) ?? [];
      p.set("columns", (chosen.length ? chosen : (ds?.columns ?? [])).map((c) => c.key).join(","));
    }
    if (group) p.set("group", group);
    for (const f of ds?.filters ?? []) { const v = fvals[f.key]; if (v) p.set(f.key, v); }
    for (const [k, v] of Object.entries(extra ?? {})) p.set(k, v);
    return p.toString();
  }
  async function run() {
    setError(null); setBusy(true);
    try { const r = await api<{ data: Record<string, any>[]; columns: string[] }>(`/api/v1/reports/builder/run?${qs()}`); setRows(r.data); setHeaders(r.columns); }
    catch (e) { setError(e instanceof Error ? e.message : "failed to load"); }
    finally { setBusy(false); }
  }
  async function exportCsv() {
    setError(null); setExpBusy(true);
    try { await download(`/api/v1/reports/builder/run?${qs({ format: "csv" })}`, `saportal-${dsKey}-report.csv`); }
    catch (e) { setError(e instanceof Error ? e.message : "export failed"); }
    finally { setExpBusy(false); }
  }
  function selectSaved(r: SavedReport) {
    skipReset.current = true; setActiveSaved(r); setDsKey(r.dataset);
    const definition = meta.find((d) => d.key === r.dataset);
    setCols(r.config.columns?.length ? r.config.columns : (definition?.columns.map((c) => c.key) ?? []));
    setGroup(r.config.group ?? ""); setFvals(r.config.filters ?? {}); setSaveName(r.name); setSaveDescription(r.description ?? "");
    setRows(null); setHeaders([]);
  }
  async function saveReport(e: React.FormEvent) {
    e.preventDefault(); if (!ds) return;
    setSaveBusy(true); setError(null);
    const payload = { name: saveName, description: saveDescription || undefined, dataset: dsKey, config: { columns: group ? [] : cols, group, filters: Object.fromEntries(Object.entries(fvals).filter(([, v]) => v)) } };
    try {
      if (activeSaved) await api(`/api/v1/reports/saved/${activeSaved.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      else { const r = await api<{ id: string }>("/api/v1/reports/saved", { method: "POST", body: JSON.stringify(payload) }); setActiveSaved({ ...payload, id: r.id, updated_at: new Date().toISOString() }); }
      toast.success(activeSaved ? "Saved report updated." : "Report saved for reuse."); loadSaved();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save report"); }
    finally { setSaveBusy(false); }
  }
  async function runSaved(r: SavedReport, csv = false) {
    selectSaved(r); setError(null); csv ? setExpBusy(true) : setBusy(true);
    try {
      if (csv) await download(`/api/v1/reports/builder/run?saved_id=${r.id}&format=csv`, `${r.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`);
      else { const result = await api<{ data: Record<string, any>[]; columns: string[] }>(`/api/v1/reports/builder/run?saved_id=${r.id}`); setRows(result.data); setHeaders(result.columns); }
    } catch (e) { setError(e instanceof Error ? e.message : "Saved report failed"); }
    finally { setBusy(false); setExpBusy(false); }
  }
  async function deleteSaved(r: SavedReport) {
    if (!await confirmDialog({ title: `Delete "${r.name}"?`, message: "Only the reusable definition is deleted; source data is unchanged.", confirmLabel: "Delete", danger: true })) return;
    try { await api(`/api/v1/reports/saved/${r.id}`, { method: "DELETE" }); if (activeSaved?.id === r.id) { setActiveSaved(null); setSaveName(""); setSaveDescription(""); } loadSaved(); toast.success("Saved report deleted."); } catch { /* global toast */ }
  }

  const [tFrom, setTFrom] = useState(""); const [tTo, setTTo] = useState(""); const [tOrg, setTOrg] = useState(""); const [tUser, setTUser] = useState("");
  const [tracker, setTracker] = useState<TrackerRow[] | null>(null); const [tBusy, setTBusy] = useState(false);
  async function loadTracker() {
    setError(null); setTBusy(true);
    try { const p = new URLSearchParams(); if (tFrom) p.set("from", tFrom); if (tTo) p.set("to", tTo); if (tOrg) p.set("org_id", tOrg); if (tUser) p.set("user_id", tUser); const s = p.toString(); const r = await api<{ data: TrackerRow[] }>(`/api/v1/reports/tracker${s ? `?${s}` : ""}`); setTracker(r.data); }
    catch (e) { setError(e instanceof Error ? e.message : "failed to load"); } finally { setTBusy(false); }
  }
  useEffect(() => { loadTracker(); /* eslint-disable-line react-hooks/exhaustive-deps */ }, []);
  const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 2 });
  const fmtCell = (v: any) => typeof v === "number" ? v.toLocaleString(undefined, { maximumFractionDigits: 2 }) : v == null ? "" : String(v);

  return <>
    <div className="page-head"><h1>Reports</h1><div className="sub">Build, save and reuse client-specific reports. Filter and group by your configurable hierarchy; export every result to CSV.</div></div>
    {error && <p className="error">{error}</p>}

    <section className="card" style={{ marginBottom: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}><div><h2 style={{ fontSize: 16, margin: 0 }}>Saved reports</h2><p className="muted" style={{ margin: "4px 0 0", fontSize: 12 }}>Load a definition to edit it, or run/export the stored version directly.</p></div><button className="small ghost" onClick={() => { setActiveSaved(null); setSaveName(""); setSaveDescription(""); }}>New report</button></div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 10, marginTop: 12 }}>
        {saved.map((r) => <div key={r.id} style={{ border: activeSaved?.id === r.id ? "1px solid #4f46e5" : "1px solid #e2e8f0", borderRadius: 10, padding: 12 }}>
          <b>{r.name}</b><div className="muted" style={{ fontSize: 12, minHeight: 32 }}>{r.description || `${meta.find((d) => d.key === r.dataset)?.label ?? r.dataset} report`}</div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}><button className="small ghost" onClick={() => selectSaved(r)}>Edit</button><button className="small" onClick={() => runSaved(r)} disabled={busy}>Run</button><button className="small ghost" onClick={() => runSaved(r, true)} disabled={expBusy}>CSV</button><button className="small ghost danger" onClick={() => deleteSaved(r)}>Delete</button></div>
        </div>)}
        {!saved.length && <p className="muted">No saved reports yet. Configure the report below and save it for reuse.</p>}
      </div>
    </section>

    <div className="card">
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
        <label className="field" style={{ minWidth: 220 }}><span>Dataset</span><select value={dsKey} onChange={(e) => { setActiveSaved(null); setDsKey(e.target.value); }}>{meta.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}</select></label>
        <label className="field" style={{ minWidth: 220 }}><span>Group by</span><select value={group} onChange={(e) => setGroup(e.target.value)}><option value="">No grouping (row details)</option>{(ds?.columns ?? []).filter((c) => c.groupable).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select></label>
        <button onClick={run} disabled={busy || !ds}>{busy ? "Running…" : "Run report"}</button><button className="ghost" onClick={exportCsv} disabled={expBusy || !ds}>{expBusy ? "Exporting…" : "Export CSV"}</button>
      </div>
      {ds && <>
        {!group && <div style={{ marginTop: 14 }}><div className="muted" style={{ marginBottom: 6, fontSize: 13 }}>Columns</div><div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>{ds.columns.map((c) => <label key={c.key} style={{ display: "flex", gap: 5, alignItems: "center", minHeight: 32, fontSize: 13 }}><input type="checkbox" checked={cols.includes(c.key)} onChange={(e) => setCols(e.target.checked ? [...cols, c.key] : cols.filter((k) => k !== c.key))} />{c.label}</label>)}</div></div>}
        {ds.filters.length > 0 && <div style={{ marginTop: 14, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>{ds.filters.map((f) => {
          if ((f.type === "user" || f.type === "org") && !canFilter) return null;
          let control: React.ReactNode;
          if (f.type === "date") control = <input type="date" value={fvals[f.key] ?? ""} onChange={(e) => setFvals({ ...fvals, [f.key]: e.target.value })} />;
          else {
            const options = f.type === "user" ? users : f.type === "org" ? (dsKey === "opportunities" ? customerOrgs : orgs) : f.type === "segment" ? segments : f.type === "stage" ? stages : f.type === "unit" ? units : f.type === "hierarchy_level" ? levels : null;
            control = options ? <select value={fvals[f.key] ?? ""} onChange={(e) => setFvals({ ...fvals, [f.key]: e.target.value })}><option value="">All</option>{options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select> : <input placeholder={f.label} value={fvals[f.key] ?? ""} onChange={(e) => setFvals({ ...fvals, [f.key]: e.target.value })} />;
          }
          return <label key={f.key} className="field" style={{ minWidth: 170 }}><span>{f.label}</span>{control}</label>;
        })}</div>}
        <form onSubmit={saveReport} style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap", borderTop: "1px solid #e2e8f0", marginTop: 16, paddingTop: 14 }}>
          <label className="field" style={{ minWidth: 200, margin: 0 }}><span>Report name</span><input required value={saveName} onChange={(e) => setSaveName(e.target.value)} placeholder="e.g. South team pipeline" /></label>
          <label className="field" style={{ minWidth: 240, flex: 1, margin: 0 }}><span>Description</span><input value={saveDescription} onChange={(e) => setSaveDescription(e.target.value)} placeholder="Optional purpose or audience" /></label>
          <button className="ghost" disabled={saveBusy}>{saveBusy ? "Saving…" : activeSaved ? "Update saved report" : "Save for reuse"}</button>
        </form>
      </>}
    </div>

    {rows && <DataGrid label={`${ds?.label ?? dsKey} report`} rows={rows} rowKey={(row) => JSON.stringify(row)} loading={busy} empty="No data for these filters." showToolbar enterpriseFeatures enableCharts pagination={rows.length > 25} columns={headers.map((header) => ({ key: header, header, value: (row: Record<string, any>) => row[header], render: (row: Record<string, any>) => fmtCell(row[header]) }))} />}

    <div className="page-head" style={{ marginTop: 28 }}><h1 style={{ fontSize: 18 }}>Team tracker</h1><div className="sub">Per-user activity summary for the selected period—scoped to your internal division subtree.</div></div>
    <div className="card" style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}><input type="date" value={tFrom} onChange={(e) => setTFrom(e.target.value)} /><input type="date" value={tTo} onChange={(e) => setTTo(e.target.value)} />{canFilter && <><select value={tOrg} onChange={(e) => setTOrg(e.target.value)}><option value="">All internal divisions</option>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select><select value={tUser} onChange={(e) => setTUser(e.target.value)}><option value="">All users</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></>}<button onClick={loadTracker} disabled={tBusy}>{tBusy ? "Loading…" : "Apply"}</button></div>
    {tracker && <DataGrid label="Team tracker" rows={tracker} rowKey={(row) => row.user_id} loading={tBusy} empty="No data for this period." showToolbar enterpriseFeatures enableCharts pagination={tracker.length > 25} columns={[
      { key: "user_name", header: "User" },
      { key: "org_name", header: "Internal Division" },
      { key: "visits", header: "Visits" },
      { key: "km", header: "Km", render: (row) => fmt(row.km) },
      { key: "expenses_approved", header: "Expenses ✓", render: (row) => fmt(row.expenses_approved) },
      { key: "hours_approved", header: "Hours ✓", render: (row) => fmt(row.hours_approved) },
      { key: "target_total", header: "Target", render: (row) => fmt(row.target_total) },
      { key: "achieved_total", header: "Achieved", render: (row) => fmt(row.achieved_total) },
      { key: "achievement_pct", header: "Progress", render: (row) => <><div className="progress"><div className={row.achievement_pct >= 100 ? "done" : ""} style={{ width: `${Math.min(100, row.achievement_pct)}%` }} /></div><span className="muted">{row.achievement_pct.toFixed(1)}%</span></>, minWidth: 150 },
    ]} />}
  </>;
}
