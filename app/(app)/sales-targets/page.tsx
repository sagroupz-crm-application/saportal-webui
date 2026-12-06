"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ResponsiveContainer, BarChart, Bar, ComposedChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from "recharts";
import { api, getUser } from "@/lib/api";
import Drawer from "@/components/Drawer";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminTable from "@/components/admin/AdminTable";
import EmptyState from "@/components/admin/EmptyState";
import RowActions from "@/components/admin/RowActions";
import DrawerFooter from "@/components/admin/DrawerFooter";
import FieldHelp from "@/components/admin/FieldHelp";
import { confirmDialog } from "@/components/Confirm";
import { useUnsavedChanges } from "@/components/admin/useUnsavedChanges";

type Node = { id: string; level: number; name: string };
type Target = {
  id: string; user_id: string; user_name: string; fy_year: string;
  segment_id: string | null; segment_name: string; vertical_id: string | null; vertical_name: string;
  brand_id: string | null; brand_name: string; annual_amount: number;
  month_split: { month: number; pct: number }[]; created_at: string;
};
type UserOpt = { id: string; name?: string; first_name?: string; last_name?: string; employee_code?: string; role?: string };

// Targets are assigned to salespeople (business roles). Admin/support roles
// never carry a revenue target.
const NON_SALES_ROLES = ["super_admin", "hr_admin"];
type NodeDash = { id: string; name: string; target: number; achieved: number; attainment_pct: number };
type UserDash = { user_id: string; user_name: string; division: string; annual_target: number; monthly_target: number[]; monthly_achieved: number[]; cumulative_target: number[]; cumulative_achieved: number[]; achieved: number; attainment_pct: number };
type Dash = { fy_year: string; month_labels: string[]; users: UserDash[]; segments: NodeDash[]; verticals: NodeDash[]; brands: NodeDash[]; divisions: NodeDash[]; totals: { target: number; achieved: number; attainment_pct: number } };

const MANAGER_ROLES = ["super_admin", "manager", "hr_admin", "md", "lead"];
const CURRENT_FY = "2026-27";
const MONTH_LABELS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];
const inr = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);
const short = (n: number) => (n >= 10000000 ? `₹${(n / 10000000).toFixed(1)}Cr` : n >= 100000 ? `₹${(n / 100000).toFixed(1)}L` : `₹${Math.round(n)}`);
const tooltipStyle = { fontSize: 12, borderRadius: 8, border: "1px solid #e2e8f0" };

const EMPTY_FORM = { user_id: "", fy_year: CURRENT_FY, segment_id: "", vertical_id: "", brand_id: "", annual_amount: "" };

export default function SalesTargetsPage() {
  const user = getUser();
  const canEdit = !!user && MANAGER_ROLES.includes(user.role);

  const [targets, setTargets] = useState<Target[]>([]);
  const [nodes, setNodes] = useState<Node[]>([]);
  const [users, setUsers] = useState<UserOpt[]>([]);
  const [dash, setDash] = useState<Dash | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [fy, setFy] = useState(CURRENT_FY);
  const [chartUser, setChartUser] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM); const [initial, setInitial] = useState(EMPTY_FORM); const [busy, setBusy] = useState(false);
  const [split, setSplit] = useState<string[]>(Array(12).fill(""));
  const [splitTarget, setSplitTarget] = useState<Target | null>(null);
  const [splitVals, setSplitVals] = useState<string[]>(Array(12).fill(""));
  const [splitBusy, setSplitBusy] = useState(false);

  const dirty = showForm && JSON.stringify(form) !== JSON.stringify(initial);
  const guard = useUnsavedChanges(dirty);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ data: Target[] }>(`/api/v1/sales-targets?fy_year=${fy}`);
      setTargets(res.data);
      const d = await api<Dash>(`/api/v1/sales-targets/dashboard?fy_year=${fy}`);
      setDash(d);
      setChartUser((cu) => (d.users.some((u) => u.user_id === cu) ? cu : (d.users[0]?.user_id ?? "")));
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load targets"); } finally { setLoading(false); }
  }, [fy]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    api<{ data: Node[] }>("/api/v1/products").then((r) => setNodes(r.data)).catch(() => {});
    api<{ data: UserOpt[] }>("/api/v1/users?limit=500").then((r) => setUsers(r.data)).catch(() => {});
  }, []);

  const salesUsers = useMemo(() => users.filter((u) => !u.role || !NON_SALES_ROLES.includes(u.role)), [users]);
  const segments = useMemo(() => nodes.filter((n) => n.level === 1), [nodes]);
  const verticals = useMemo(() => nodes.filter((n) => n.level === 2), [nodes]);
  const brands = useMemo(() => nodes.filter((n) => n.level === 3), [nodes]);
  const userName = (u: UserOpt) => u.name || `${u.first_name ?? ""} ${u.last_name ?? ""}`.trim() || u.employee_code || "User";
  const nodeLabel = (list: Node[], id: string) => list.find((n) => n.id === id)?.name ?? "";

  const chartRows = useMemo(() => {
    if (!dash) return [];
    const u = dash.users.find((x) => x.user_id === chartUser);
    if (!u) return [];
    return dash.month_labels.map((label, i) => ({
      month: label,
      target: Math.round(u.monthly_target[i]),
      achieved: Math.round(u.monthly_achieved[i]),
      cumTarget: Math.round(u.cumulative_target[i]),
      cumAchieved: Math.round(u.cumulative_achieved[i]),
    }));
  }, [dash, chartUser]);

  function openForm() {
    setForm(EMPTY_FORM); setInitial(EMPTY_FORM); setSplit(Array(12).fill("")); setShowForm(true); setError(null);
  }
  async function closeForm() { if (await guard()) setShowForm(false); }

  const splitTotal = (vals: string[]) => vals.reduce((acc, v) => acc + (Number(v) || 0), 0);

  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const monthSplit = split.some((v) => v !== "")
        ? split.map((v, i) => ({ month: i + 1, pct: Number(v) || 0 })).filter((m) => m.pct > 0)
        : [];
      await api("/api/v1/sales-targets", { method: "POST", body: JSON.stringify({
        user_id: form.user_id, fy_year: form.fy_year, annual_amount: Number(form.annual_amount),
        segment_id: form.segment_id || null, vertical_id: form.vertical_id || null, brand_id: form.brand_id || null,
        month_split: monthSplit.length === 12 ? monthSplit : [],
      }) });
      setShowForm(false); setNotice("Sales target saved."); await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Save failed"); } finally { setBusy(false); }
  }

  async function remove(t: Target) {
    if (!await confirmDialog({ title: `Delete target for ${t.user_name}?`, message: `${inr(t.annual_amount)} for FY ${t.fy_year} will be removed from the dashboard.`, impact: "Historical closed business is not affected.", typedConfirmation: "DELETE", confirmLabel: "Delete target", danger: true })) return;
    try { await api(`/api/v1/sales-targets/${t.id}`, { method: "DELETE" }); setNotice("Target deleted."); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Delete failed"); }
  }

  function openSplit(t: Target) {
    setSplitTarget(t);
    const vals = Array(12).fill("8.33");
    for (const m of t.month_split) vals[m.month - 1] = String(m.pct);
    setSplitVals(vals);
  }

  async function saveSplit() {
    if (!splitTarget) return;
    setSplitBusy(true); setError(null);
    try {
      await api(`/api/v1/sales-targets/${splitTarget.id}/month-split`, { method: "PUT", body: JSON.stringify({ month_split: splitVals.map((v, i) => ({ month: i + 1, pct: Number(v) || 0 })) }) });
      setSplitTarget(null); setNotice("Monthly split updated."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Split save failed"); } finally { setSplitBusy(false); }
  }

  const columns = [
    { key: "user_name", header: "Salesperson", value: (t: Target) => t.user_name },
    { key: "node", header: "Segment / Vertical / Brand", value: (t: Target) => `${t.segment_name} ${t.vertical_name} ${t.brand_name}`, render: (t: Target) => <div className="bug-cell"><b>{t.segment_name || "All segments"}</b><small className="muted">{[t.vertical_name, t.brand_name].filter(Boolean).join(" · ") || "—"}</small></div>, minWidth: 220 },
    { key: "annual_amount", header: "Annual target", value: (t: Target) => t.annual_amount, render: (t: Target) => <b>{inr(t.annual_amount)}</b> },
    { key: "split", header: "Monthly split", value: (t: Target) => t.month_split.length, render: (t: Target) => t.month_split.length === 12 ? <button type="button" className="link-button" onClick={() => openSplit(t)}>Custom (%)</button> : <span className="muted">Even (1/12)</span> },
    { key: "actions", header: "", value: () => "", sortable: false, filter: false, render: (t: Target) => <RowActions label={t.user_name} actions={[{ key: "split", label: "Edit split", onClick: () => openSplit(t) }]} menuActions={canEdit ? [{ key: "delete", label: "Delete", danger: true, onClick: () => void remove(t) }] : []} />, width: 170 },
  ];

  const nodeChart = (title: string, rows: NodeDash[]) => rows.length === 0 ? null : (
    <section className="target-chart" key={title}>
      <h3>{title}</h3>
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={rows.map((r) => ({ name: r.name.length > 18 ? `${r.name.slice(0, 18)}…` : r.name, Target: Math.round(r.target), Achieved: Math.round(r.achieved) }))} margin={{ top: 8, right: 16, bottom: 4, left: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#eef1f5" />
          <XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} tickFormatter={(v: number) => short(v)} />
          <Tooltip formatter={(v: unknown) => inr(Number(v))} contentStyle={tooltipStyle} />
          <Legend /><Bar dataKey="Target" fill="#94a3b8" radius={[4, 4, 0, 0]} /><Bar dataKey="Achieved" fill="#16a34a" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </section>
  );

  return <>
    <AdminPageHeader group="Finance & governance" title="Sales Targets" subtitle="Management sets revenue targets for salespeople, mapped to segment, vertical and brand. Monthly split follows admin-set percentages; dashboards track target vs achieved and cumulative attainment. (Personal appraisal goals live under Goals & Appraisal — those are self-set by each individual.)" action={<div className="page-actions">{canEdit && <button onClick={openForm}>+ New target</button>}</div>} />
    {error && <div className="error-banner" role="alert">{error}<button className="link-button" onClick={() => setError(null)}>Dismiss</button></div>}
    {notice && <div className="success-banner" role="status">{notice}<button className="link-button" onClick={() => setNotice(null)}>Dismiss</button></div>}

    <div className="toolbar bug-toolbar">
      <select value={fy} onChange={(e) => setFy(e.target.value)} aria-label="Financial year">
        {[CURRENT_FY, "2027-28", "2025-26"].map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
    </div>

    {dash && <div className="target-kpis">
      <div className="target-kpi"><small>Total target</small><b>{inr(dash.totals.target)}</b></div>
      <div className="target-kpi"><small>Achieved</small><b>{inr(dash.totals.achieved)}</b></div>
      <div className="target-kpi"><small>Attainment</small><b className={dash.totals.attainment_pct >= 75 ? "kpi-green" : dash.totals.attainment_pct >= 40 ? "kpi-amber" : "kpi-red"}>{dash.totals.attainment_pct.toFixed(1)}%</b></div>
      <div className="target-kpi"><small>People with targets</small><b>{dash.users.length}</b></div>
    </div>}

    {dash && !!dash.users.length && <section className="target-chart">
      <h3>Monthly target vs achieved — cumulative
        <select className="target-chart-user" value={chartUser} onChange={(e) => setChartUser(e.target.value)} aria-label="Salesperson">
          {dash.users.map((u) => <option key={u.user_id} value={u.user_id}>{u.user_name} ({u.division || "no division"})</option>)}
        </select>
      </h3>
      <ResponsiveContainer width="100%" height={300}>
        <ComposedChart data={chartRows} margin={{ top: 8, right: 16, bottom: 4, left: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#eef1f5" />
          <XAxis dataKey="month" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} tickFormatter={(v: number) => short(v)} />
          <Tooltip formatter={(v: unknown) => inr(Number(v))} contentStyle={tooltipStyle} />
          <Legend />
          <Bar dataKey="target" name="Monthly target" fill="#94a3b8" radius={[4, 4, 0, 0]} />
          <Bar dataKey="achieved" name="Monthly achieved" fill="#16a34a" radius={[4, 4, 0, 0]} />
          <Line dataKey="cumTarget" name="Cumulative target" stroke="#64748b" strokeDasharray="4 4" dot={false} />
          <Line dataKey="cumAchieved" name="Cumulative achieved" stroke="#16a34a" dot={{ r: 3 }} />
        </ComposedChart>
      </ResponsiveContainer>
    </section>}

    <div className="target-charts-grid">
      {dash && nodeChart("Segment-wise", dash.segments)}
      {dash && nodeChart("Vertical-wise", dash.verticals)}
      {dash && nodeChart("Brand-wise", dash.brands)}
      {dash && nodeChart("Division-wise", dash.divisions)}
    </div>

    {!loading && !targets.length && <EmptyState icon="chart" title="No sales targets for " message="Set the first annual target for a salesperson." action={canEdit ? <button onClick={openForm}>+ New target</button> : undefined} />}
    {!!targets.length && <AdminTable label="Sales targets" rows={targets} rowKey={(t) => t.id} loading={loading} empty={<span />} columns={columns} />}

    <Drawer open={showForm} title="New sales target" dirty={dirty} onClose={() => void closeForm()}><form onSubmit={save}>
      <div className="field"><label>Salesperson<span className="required-mark">*</span></label><select required value={form.user_id} onChange={(e) => setForm({ ...form, user_id: e.target.value })}><option value="">Select salesperson</option>{salesUsers.map((u) => <option key={u.id} value={u.id}>{userName(u)}</option>)}</select></div>
      <div className="field-row">
        <div className="field"><label>Financial year<span className="required-mark">*</span></label><select value={form.fy_year} onChange={(e) => setForm({ ...form, fy_year: e.target.value })}>{[CURRENT_FY, "2027-28", "2025-26"].map((y) => <option key={y} value={y}>{y}</option>)}</select></div>
        <div className="field"><label>Annual target (₹)<span className="required-mark">*</span></label><input type="number" min="1" step="1000" required value={form.annual_amount} onChange={(e) => setForm({ ...form, annual_amount: e.target.value })} /></div>
      </div>
      <div className="field"><label>Segment</label><select value={form.segment_id} onChange={(e) => setForm({ ...form, segment_id: e.target.value })}><option value="">All segments</option>{segments.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
      <div className="field-row">
        <div className="field"><label>Vertical</label><select value={form.vertical_id} onChange={(e) => setForm({ ...form, vertical_id: e.target.value })}><option value="">All verticals</option>{verticals.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div className="field"><label>Brand</label><select value={form.brand_id} onChange={(e) => setForm({ ...form, brand_id: e.target.value })}><option value="">All brands</option>{brands.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
      </div>
      <div className="field">
        <label>Monthly split % (optional — leave all blank for an even 1/12 split)</label>
        <div className="split-grid">
          {MONTH_LABELS.map((m, i) => <div className="split-cell" key={m}><small>{m}</small><input type="number" min="0" max="100" step="0.1" value={split[i]} onChange={(e) => setSplit(split.map((v, j) => (j === i ? e.target.value : v)))} /></div>)}
        </div>
        <FieldHelp>Total: {splitTotal(split).toFixed(1)}% {split.some((v) => v !== "") && (Math.abs(splitTotal(split) - 100) > 0.11 ? "— must equal 100% for a custom split" : "— OK")}</FieldHelp>
      </div>
      <DrawerFooter onCancel={() => void closeForm()} submitLabel="Save target" busy={busy} />
    </form></Drawer>

    <Drawer open={!!splitTarget} title={splitTarget ? `Monthly split — ${splitTarget.user_name}` : ""} onClose={() => setSplitTarget(null)}>
      {splitTarget && <>
        <p className="muted">{inr(splitTarget.annual_amount)} annual target · FY {splitTarget.fy_year}</p>
        <div className="split-grid">
          {MONTH_LABELS.map((m, i) => <div className="split-cell" key={m}><small>{m}</small><input type="number" min="0" max="100" step="0.1" value={splitVals[i]} onChange={(e) => setSplitVals(splitVals.map((v, j) => (j === i ? e.target.value : v)))} /></div>)}
        </div>
        <FieldHelp>Total: {splitTotal(splitVals).toFixed(1)}% — must equal 100%.</FieldHelp>
        <div className="workflow-inline-actions" style={{ marginTop: 10 }}><button type="button" className="small" disabled={splitBusy || Math.abs(splitTotal(splitVals) - 100) > 0.11} onClick={() => void saveSplit()}>{splitBusy ? "Saving…" : "Save split"}</button></div>
      </>}
    </Drawer>
  </>;
}
