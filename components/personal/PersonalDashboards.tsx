"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, LayoutDashboard, Pencil, Plus, Save, Sparkles, Trash2, Wand2 } from "lucide-react";
import {
  ResponsiveContainer, BarChart, Bar, Line, ComposedChart, XAxis, YAxis,
  CartesianGrid, Tooltip, Legend, PieChart, Pie, Cell,
} from "recharts";
import { api } from "@/lib/api";
import { confirmDialog } from "@/components/Confirm";

// ---------------------------------------------------------------------------
// Catalog — mirrors the whitelist baked into the ai service so tiles render
// for every widget id the generator can emit. Titles shown are the catalog
// defaults; a saved tile may override its title.
// ---------------------------------------------------------------------------

type Tile = { id: string; title?: string; size?: string; params?: Record<string, string> };

type CatalogEntry = { id: string; title: string; perspective: string };
const CATALOG: CatalogEntry[] = [
  { id: "sales_kpis", title: "Sales KPIs", perspective: "sales" },
  { id: "sales_created_trend", title: "New opportunities trend", perspective: "sales" },
  { id: "sales_closed_trend", title: "Closed won trend", perspective: "sales" },
  { id: "sales_funnel", title: "Pipeline by stage", perspective: "sales" },
  { id: "sales_outcomes", title: "Outcomes split", perspective: "sales" },
  { id: "sales_by_user", title: "Top performers", perspective: "sales" },
  { id: "sales_targets", title: "Sales targets & attainment", perspective: "sales" },
  { id: "goals_progress", title: "My goals & appraisal", perspective: "people" },
  { id: "attendance_summary", title: "My attendance this month", perspective: "people" },
  { id: "visits_week", title: "My visits & distance", perspective: "people" },
  { id: "timesheet_week", title: "My timesheet", perspective: "people" },
  { id: "leaves_balance", title: "My leave balances", perspective: "people" },
  { id: "payroll_status", title: "My payslips", perspective: "people" },
  { id: "claims_status", title: "Expense claims status", perspective: "finance" },
  { id: "order_collections", title: "Orders & collections", perspective: "operations" },
  { id: "service_work", title: "Service dispatch board", perspective: "operations" },
  { id: "beat_tasks", title: "My beat & tasks", perspective: "operations" },
  { id: "approvals_sla", title: "Approvals & SLA", perspective: "cross" },
  { id: "weekly_digest", title: "AI weekly digest", perspective: "cross" },
];
const CATALOG_TITLE: Record<string, string> = Object.fromEntries(CATALOG.map((c) => [c.id, c.title]));
const PIE_COLORS = ["#4f46e5", "#16a34a", "#dc2626", "#d97706", "#0891b2", "#7c3aed", "#db2777"];

const tooltipStyle = { fontSize: 12, borderRadius: 8, border: "1px solid #e2e8f0" };

function inr(v?: number | null): string {
  const n = Number(v ?? 0);
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(1)} L`;
  if (n >= 1e3) return `₹${(n / 1e3).toFixed(1)}k`;
  return `₹${n.toFixed(0)}`;
}

function bucketLabel(iso: string, period: string): string {
  const d = new Date(iso);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  if (period === "year") return String(d.getFullYear());
  if (period === "quarter") return `Q${Math.floor(d.getMonth() / 3) + 1} '${String(d.getFullYear()).slice(2)}`;
  if (period === "month") return `${months[d.getMonth()]} '${String(d.getFullYear()).slice(2)}`;
  return `${d.getDate()} ${months[d.getMonth()]}`;
}

function currentFY(): string {
  const now = new Date();
  const start = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

function daysAgoISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function rowsOf(payload: unknown): Record<string, unknown>[] {
  if (!payload || typeof payload !== "object") return [];
  const p = payload as Record<string, unknown>;
  const arr = (p.data ?? p.rows ?? p.items) as unknown;
  if (!Array.isArray(arr)) return [];
  return arr.filter((r): r is Record<string, unknown> => !!r && typeof r === "object") as Record<string, unknown>[];
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

// ---------------------------------------------------------------------------
// Data hook — one fetch per tile, graceful states.
// ---------------------------------------------------------------------------

function useWidgetData(url: string | null) {
  const [state, setState] = useState<{ loading: boolean; error: string | null; data: unknown }>({ loading: !!url, error: null, data: null });
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    setState({ loading: true, error: null, data: null });
    api<unknown>(url, { signal: controller.signal })
      .then((data) => setState({ loading: false, error: null, data }))
      .catch((err) => {
        if ((err as Error)?.name === "AbortError") return;
        setState({ loading: false, error: (err as Error)?.message ?? "unavailable", data: null });
      });
    return () => controller.abort();
  }, [url]);
  return state;
}

// ---------------------------------------------------------------------------
// Tile renderers
// ---------------------------------------------------------------------------

function TileFrame({ title, loading, error, children }: { title: string; loading: boolean; error: string | null; children: React.ReactNode }) {
  return (
    <section className="panel pd-tile">
      <h3>{title}</h3>
      {loading && <div className="pd-state">Loading…</div>}
      {!loading && error && <div className="pd-state pd-error">Not available — {error}</div>}
      {!loading && !error && children}
    </section>
  );
}

function KpiCards({ items }: { items: { label: string; value: string }[] }) {
  return <div className="pd-kpis">{items.map((k) => <div key={k.label} className="pd-kpi"><span>{k.label}</span><strong>{k.value}</strong></div>)}</div>;
}

function SimpleTable({ rows, columns, limit }: { rows: Record<string, unknown>[]; columns: { key: string; label: string; format?: (v: unknown) => string }[]; limit: number }) {
  const shown = rows.slice(0, limit);
  if (shown.length === 0) return <div className="pd-state">No records in this period.</div>;
  return (
    <div className="pd-table-wrap"><table className="pd-table">
      <thead><tr>{columns.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
      <tbody>{shown.map((r, i) => (
        <tr key={i}>{columns.map((c) => <td key={c.key}>{c.format ? c.format(r[c.key]) : String(r[c.key] ?? "—")}</td>)}</tr>
      ))}</tbody>
    </table></div>
  );
}

function WidgetBody({ tile }: { tile: Tile }) {
  const period = tile.params?.period === "week" || tile.params?.period === "quarter" || tile.params?.period === "year" ? tile.params.period : "month";
  const days = Math.min(90, Math.max(1, num(tile.params?.days) || 7));
  const limit = Math.min(25, Math.max(3, num(tile.params?.limit) || 8));

  const url = useMemo(() => {
    switch (tile.id) {
      case "sales_kpis":
      case "sales_created_trend":
      case "sales_closed_trend":
      case "sales_funnel":
      case "sales_outcomes":
      case "sales_by_user":
        return `/api/v1/analytics/sales?period=${period}`;
      case "sales_targets":
        return `/api/v1/sales-targets/dashboard?fy_year=${currentFY()}`;
      case "goals_progress":
        return `/api/v1/goals/summary?fy_year=${currentFY()}`;
      case "attendance_summary":
        return `/api/v1/attendance?from=${daysAgoISO(0).slice(0, 8)}01&to=${daysAgoISO(0)}&limit=100`;
      case "visits_week":
        return `/api/v1/visits?from=${daysAgoISO(days)}&to=${daysAgoISO(0)}`;
      case "timesheet_week":
        return `/api/v1/timesheets?from=${daysAgoISO(days)}&to=${daysAgoISO(0)}&limit=50`;
      case "leaves_balance":
        return "/api/v1/leave-balances";
      case "payroll_status":
        return "/api/v1/payroll/runs?limit=6";
      case "claims_status":
        return `/api/v1/expenses?from=${daysAgoISO(days)}&to=${daysAgoISO(0)}&limit=100`;
      case "order_collections":
        return "/api/v1/orders?limit=50";
      case "service_work":
        return "/api/v1/service-orders?limit=50";
      case "beat_tasks":
        return "/api/v1/beat-tasks?status=pending&limit=50";
      case "approvals_sla":
        return "/api/v1/analytics/approval-sla";
      case "weekly_digest":
        return "/api/v1/ai/weekly-summary";
      default:
        return null;
    }
  }, [tile.id, period, days]);

  const { loading, error, data } = useWidgetData(url);
  const title = tile.title || CATALOG_TITLE[tile.id] || tile.id;

  const body = useMemo(() => {
    if (!data) return null;
    switch (tile.id) {
      case "sales_kpis": {
        const s = (data as { summary?: Record<string, unknown> }).summary ?? {};
        const won = num(s.won_count);
        const decided = won + num(s.lost_count);
        const winRate = decided > 0 ? `${((won / decided) * 100).toFixed(0)}%` : "—";
        return <KpiCards items={[
          { label: "Opportunities", value: String(num(s.opportunities)) },
          { label: "Target value", value: inr(num(s.target_amount)) },
          { label: "Closed won", value: inr(num(s.closed_amount)) },
          { label: "Open pipeline", value: inr(num(s.open_pipeline)) },
          { label: "Win rate", value: winRate },
        ]} />;
      }
      case "sales_created_trend": {
        const d = data as { created_series?: { bucket: string; created?: number; target?: number }[] };
        const rows = (d.created_series ?? []).map((r) => ({ label: bucketLabel(r.bucket, period), created: num(r.created), target: num(r.target) }));
        if (rows.length === 0) return <div className="pd-state">No data in this period.</div>;
        return (
          <ResponsiveContainer width="100%" height={220}>
            <ComposedChart data={rows}><CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" /><XAxis dataKey="label" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} width={48} /><Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="created" name="New" fill="#4f46e5" radius={[4, 4, 0, 0]} /><Line dataKey="target" name="Target value" stroke="#d97706" strokeWidth={2} dot={false} /></ComposedChart>
          </ResponsiveContainer>
        );
      }
      case "sales_closed_trend": {
        const d = data as { closed_series?: { bucket: string; closed?: number; wins?: number }[] };
        const rows = (d.closed_series ?? []).map((r) => ({ label: bucketLabel(r.bucket, period), closed: num(r.closed), wins: num(r.wins) }));
        if (rows.length === 0) return <div className="pd-state">No data in this period.</div>;
        return (
          <ResponsiveContainer width="100%" height={220}>
            <ComposedChart data={rows}><CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" /><XAxis dataKey="label" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} width={56} /><Tooltip contentStyle={tooltipStyle} formatter={(v) => inr(Number(v))} />
              <Bar dataKey="closed" name="Closed won" fill="#16a34a" radius={[4, 4, 0, 0]} /><Line dataKey="wins" name="Wins" stroke="#4f46e5" strokeWidth={2} dot={false} /></ComposedChart>
          </ResponsiveContainer>
        );
      }
      case "sales_funnel": {
        const d = data as { funnel?: { stage: string; value: number; count: number }[] };
        const rows = (d.funnel ?? []).map((r) => ({ stage: String(r.stage ?? ""), value: num(r.value), count: num(r.count) })).filter((r) => r.value > 0 || r.count > 0);
        if (rows.length === 0) return <div className="pd-state">No open pipeline in this period.</div>;
        return (
          <ResponsiveContainer width="100%" height={Math.max(160, rows.length * 34)}>
            <BarChart data={rows} layout="vertical"><CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} /><XAxis type="number" tick={{ fontSize: 11 }} tickFormatter={(v: number) => inr(v)} /><YAxis type="category" dataKey="stage" tick={{ fontSize: 11 }} width={110} /><Tooltip contentStyle={tooltipStyle} formatter={(v) => inr(Number(v))} />
              <Bar dataKey="value" name="Pipeline value" fill="#4f46e5" radius={[0, 4, 4, 0]} /></BarChart>
          </ResponsiveContainer>
        );
      }
      case "sales_outcomes": {
        const s = (data as { summary?: Record<string, unknown> }).summary ?? {};
        const won = num(s.won_count);
        const lost = num(s.lost_count);
        const open = Math.max(0, num(s.opportunities) - won - lost);
        const rows = [{ name: "Open", value: open }, { name: "Won", value: won }, { name: "Lost", value: lost }].filter((r) => r.value > 0);
        if (rows.length === 0) return <div className="pd-state">No outcomes in this period.</div>;
        return (
          <ResponsiveContainer width="100%" height={220}>
            <PieChart><Pie data={rows} dataKey="value" nameKey="name" innerRadius={52} outerRadius={80} paddingAngle={3}>
              {rows.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
            </Pie><Tooltip contentStyle={tooltipStyle} /><Legend /></PieChart>
          </ResponsiveContainer>
        );
      }
      case "sales_by_user": {
        const d = data as { by_user?: Record<string, unknown>[] };
        return <SimpleTable rows={rowsOf({ data: d.by_user })} limit={limit} columns={[
          { key: "name", label: "Person" },
          { key: "opportunities", label: "Deals" },
          { key: "wins", label: "Wins" },
          { key: "closed", label: "Closed value", format: (v) => inr(num(v)) },
        ]} />;
      }
      case "sales_targets": {
        const rows = rowsOf(data);
        if (rows.length === 0) return <div className="pd-state">No targets set for FY {currentFY()}.</div>;
        return <SimpleTable rows={rows} limit={limit} columns={[
          { key: "user_name", label: "Person" },
          { key: "fy_target", label: "FY target", format: (v) => inr(num(v)) },
          { key: "achieved", label: "Achieved", format: (v) => inr(num(v)) },
          { key: "attainment_pct", label: "%", format: (v) => `${num(v).toFixed(0)}%` },
        ]} />;
      }
      case "goals_progress": {
        const rows = rowsOf(data);
        if (rows.length === 0) return <div className="pd-state">No active goals this fiscal year.</div>;
        return <SimpleTable rows={rows} limit={limit} columns={[
          { key: "title", label: "Goal" },
          { key: "category", label: "Category" },
          { key: "status", label: "Status" },
          { key: "avg_mark", label: "Avg mark", format: (v) => (v == null || v === "" ? "—" : String(v)) },
        ]} />;
      }
      case "attendance_summary": {
        const rows = rowsOf(data);
        if (rows.length === 0) return <div className="pd-state">No attendance logged this month yet.</div>;
        const byMode = new Map<string, number>();
        rows.forEach((r) => {
          const mode = String(r.work_mode ?? r.mode ?? "office").toLowerCase();
          byMode.set(mode, (byMode.get(mode) ?? 0) + 1);
        });
        const labels: Record<string, string> = { office: "Office", wfh: "WFH", site_visit: "Site visit", od: "On duty", leave: "Leave" };
        const chart = Array.from(byMode.entries()).map(([mode, count]) => ({ name: labels[mode] ?? mode, value: count }));
        return (
          <div className="pd-split">
            <KpiCards items={[{ label: "Days logged", value: String(rows.length) }, { label: "Modes", value: String(chart.length) }]} />
            <ResponsiveContainer width="100%" height={180}>
              <PieChart><Pie data={chart} dataKey="value" nameKey="name" innerRadius={40} outerRadius={70} paddingAngle={3}>
                {chart.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
              </Pie><Tooltip contentStyle={tooltipStyle} /><Legend /></PieChart>
            </ResponsiveContainer>
          </div>
        );
      }
      case "visits_week": {
        const rows = rowsOf(data);
        if (rows.length === 0) return <div className="pd-state">No visits in the last {days} days.</div>;
        const km = rows.reduce((sum, r) => sum + num(r.distance_km ?? r.km), 0);
        return <KpiCards items={[{ label: "Visits", value: String(rows.length) }, { label: "Distance", value: `${km.toFixed(1)} km` }, { label: "Pending", value: String(rows.filter((r) => String(r.status ?? "") === "pending").length) }]} />;
      }
      case "timesheet_week": {
        const rows = rowsOf(data);
        if (rows.length === 0) return <div className="pd-state">No timesheet entries in the last {days} days.</div>;
        const hours = rows.reduce((sum, r) => sum + num(r.hours ?? r.total_hours), 0);
        return (
          <div className="pd-split">
            <KpiCards items={[{ label: "Entries", value: String(rows.length) }, { label: "Hours", value: hours.toFixed(1) }]} />
            <SimpleTable rows={rows} limit={Math.min(limit, 6)} columns={[
              { key: "date", label: "Date", format: (v) => String(v ?? "").slice(0, 10) },
              { key: "project_name", label: "Project" },
              { key: "hours", label: "Hrs", format: (v) => String(num(v)) },
              { key: "status", label: "Status" },
            ]} />
          </div>
        );
      }
      case "leaves_balance": {
        const rows = rowsOf(data);
        if (rows.length === 0) return <div className="pd-state">No leave balances configured.</div>;
        return <KpiCards items={rows.slice(0, 6).map((r) => ({ label: String(r.leave_type_name ?? r.type ?? "Leave"), value: `${num(r.balance ?? r.remaining ?? r.available)} d` }))} />;
      }
      case "payroll_status": {
        const rows = rowsOf(data);
        if (rows.length === 0) return <div className="pd-state">No payroll runs yet.</div>;
        return <SimpleTable rows={rows} limit={6} columns={[
          { key: "month", label: "Month" },
          { key: "status", label: "Status" },
          { key: "net_pay", label: "Net pay", format: (v) => inr(num(v)) },
        ]} />;
      }
      case "claims_status": {
        const rows = rowsOf(data);
        if (rows.length === 0) return <div className="pd-state">No claims in the last {days} days.</div>;
        const byStatus = new Map<string, number>();
        let total = 0;
        rows.forEach((r) => {
          const st = String(r.status ?? "unknown");
          byStatus.set(st, (byStatus.get(st) ?? 0) + 1);
          total += num(r.amount ?? r.claimed_amount);
        });
        const chart = Array.from(byStatus.entries()).map(([name, value]) => ({ name, value }));
        return (
          <div className="pd-split">
            <KpiCards items={[{ label: "Claims", value: String(rows.length) }, { label: "Amount", value: inr(total) }]} />
            <ResponsiveContainer width="100%" height={170}>
              <PieChart><Pie data={chart} dataKey="value" nameKey="name" innerRadius={36} outerRadius={64} paddingAngle={3}>
                {chart.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
              </Pie><Tooltip contentStyle={tooltipStyle} /><Legend /></PieChart>
            </ResponsiveContainer>
          </div>
        );
      }
      case "order_collections": {
        const rows = rowsOf(data);
        if (rows.length === 0) return <div className="pd-state">No orders yet.</div>;
        const paid = rows.filter((r) => String(r.payment_status ?? "") === "paid").length;
        return (
          <div className="pd-split">
            <KpiCards items={[{ label: "Orders", value: String(rows.length) }, { label: "Collected", value: String(paid) }, { label: "Order value", value: inr(rows.reduce((s, r) => s + num(r.total ?? r.amount), 0)) }]} />
            <SimpleTable rows={rows} limit={Math.min(limit, 6)} columns={[
              { key: "order_no", label: "Order #" },
              { key: "customer_name", label: "Customer" },
              { key: "total", label: "Total", format: (v) => inr(num(v)) },
              { key: "status", label: "Status" },
              { key: "payment_status", label: "Payment" },
            ]} />
          </div>
        );
      }
      case "service_work": {
        const rows = rowsOf(data);
        if (rows.length === 0) return <div className="pd-state">No service orders yet.</div>;
        const open = rows.filter((r) => !["closed", "completed", "cancelled"].includes(String(r.status ?? ""))).length;
        return (
          <div className="pd-split">
            <KpiCards items={[{ label: "Service orders", value: String(rows.length) }, { label: "Open", value: String(open) }]} />
            <SimpleTable rows={rows} limit={Math.min(limit, 6)} columns={[
              { key: "service_no", label: "Order #" },
              { key: "customer_name", label: "Customer" },
              { key: "technician_name", label: "Technician" },
              { key: "status", label: "Status" },
            ]} />
          </div>
        );
      }
      case "beat_tasks": {
        const rows = rowsOf(data);
        if (rows.length === 0) return <div className="pd-state">No upcoming beats or open tasks.</div>;
        return <SimpleTable rows={rows} limit={Math.min(limit, 8)} columns={[
          { key: "date", label: "Date", format: (v) => String(v ?? "").slice(0, 10) },
          { key: "title", label: "Beat / task" },
          { key: "status", label: "Status" },
        ]} />;
      }
      case "approvals_sla": {
        const d = data as { data?: { module: string; pending: number; overdue: number }[]; total_pending?: number; total_overdue?: number };
        const rows = (d.data ?? []).filter((m) => num(m.pending) > 0);
        if (rows.length === 0) return <div className="pd-state">Nothing awaiting approval — inbox zero.</div>;
        return (
          <div className="pd-split">
            <KpiCards items={[{ label: "Pending", value: String(num(d.total_pending)) }, { label: "Overdue", value: String(num(d.total_overdue)) }]} />
            <ResponsiveContainer width="100%" height={Math.max(140, rows.length * 32)}>
              <BarChart data={rows.map((m) => ({ name: m.module, pending: num(m.pending), overdue: num(m.overdue) }))} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} /><XAxis type="number" tick={{ fontSize: 11 }} /><YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={96} /><Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="pending" name="Pending" fill="#d97706" radius={[0, 4, 4, 0]} /><Bar dataKey="overdue" name="Overdue" fill="#dc2626" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        );
      }
      case "weekly_digest": {
        const d = data as { data?: { week?: string[] } };
        const lines = d.data?.week ?? [];
        if (lines.length === 0) return <div className="pd-state">Nothing to summarize yet this week.</div>;
        return <ul className="pd-digest">{lines.slice(0, 6).map((l, i) => <li key={i}>{l}</li>)}</ul>;
      }
      default:
        return <div className="pd-state">Unknown widget “{tile.id}”.</div>;
    }
  }, [data, tile.id, period, days, limit]);

  return <TileFrame title={title} loading={loading} error={error}>{body}</TileFrame>;
}

// ---------------------------------------------------------------------------
// Renderer — a saved or generated dashboard config.
// ---------------------------------------------------------------------------

export function PersonalDashboard({ name, description, widgets }: { name?: string; description?: string; widgets: Tile[] }) {
  if (widgets.length === 0) return <div className="pd-state">This dashboard has no widgets yet.</div>;
  return (
    <div>
      {name && <div className="pd-heading"><h2>{name}</h2>{description && <p>{description}</p>}</div>}
      <div className="pd-grid">
        {widgets.map((tile, i) => (
          <div key={`${tile.id}-${i}`} className={tile.size === "full" ? "pd-cell pd-cell-full" : "pd-cell"}>
            <WidgetBody tile={tile} />
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Container — "mine" lists saved dashboards; "customize" builds a new one.
// ---------------------------------------------------------------------------

type SavedDashboard = { id: string; name: string; description: string; config: { widgets?: Tile[] } | null; updated_at: string };

const EXAMPLES = [
  "my sales pipeline and pending approvals this month",
  "team attendance and leaves this week",
  "expense claims status and my visits",
  "orders, collections and service dispatch overview",
];

export default function PersonalDashboards({ mode, onOpenMine }: { mode: "mine" | "customize"; onOpenMine: () => void }) {
  const [list, setList] = useState<SavedDashboard[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ name: string; description: string; widgets: Tile[]; source: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    api<{ data: SavedDashboard[] }>("/api/v1/dashboards").then((r) => setList(r.data ?? [])).catch(() => setList([]));
  }, []);

  useEffect(() => { if (mode === "mine") { setOpenId(null); setDraft(null); load(); } }, [mode, load]);

  async function generate() {
    if (prompt.trim().length < 4 || generating) return;
    setGenerating(true);
    setGenError(null);
    try {
      const r = await api<{ data: { name: string; description: string; source: string; widgets: Tile[] } }>(
        "/api/v1/ai/dashboards/generate",
        { method: "POST", body: JSON.stringify({ prompt: prompt.trim() }) },
      );
      setDraft({ name: r.data?.name ?? "My dashboard", description: r.data?.description ?? "", widgets: r.data?.widgets ?? [], source: r.data?.source ?? "keywords" });
    } catch (err) {
      setGenError((err as Error)?.message ?? "Generation failed");
    } finally {
      setGenerating(false);
    }
  }

  async function save() {
    if (!draft || saving) return;
    setSaving(true);
    try {
      await api("/api/v1/dashboards", {
        method: "POST",
        body: JSON.stringify({ name: draft.name, description: draft.description, widgets: draft.widgets }),
      });
      setDraft(null);
      setPrompt("");
      onOpenMine();
    } catch (err) {
      setGenError((err as Error)?.message ?? "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function remove(d: SavedDashboard) {
    if (!(await confirmDialog({ title: `Delete "${d.name}"?`, message: "The dashboard is deactivated. You can generate a fresh one anytime.", danger: true, confirmLabel: "Delete" }))) return;
    await api(`/api/v1/dashboards/${d.id}`, { method: "DELETE" }).catch(() => {});
    load();
  }

  if (mode === "customize") {
    return (
      <div className="pd-customize">
        {!draft ? (
          <section className="panel">
            <h2><Wand2 size={16} /> Describe the dashboard you need</h2>
            <p className="pd-hint">Type what you want to see in plain words — for example “my sales pipeline and pending approvals this month”. The AI picks the right widgets; you preview, name and save it, or just use it once.</p>
            <div className="field">
              <label htmlFor="pd-prompt">What should this dashboard show?</label>
              <textarea id="pd-prompt" rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)}
                placeholder="e.g. sales funnel, top performers, expense claims and team attendance for this month" />
            </div>
            <div className="pd-examples">
              {EXAMPLES.map((ex) => <button key={ex} type="button" className="button ghost sm" onClick={() => setPrompt(ex)}>{ex}</button>)}
            </div>
            <div className="pd-actions">
              <button type="button" className="button primary" disabled={prompt.trim().length < 4 || generating} onClick={generate}>
                <Sparkles size={14} /> {generating ? "Generating…" : "Generate dashboard"}
              </button>
            </div>
            {genError && <p className="pd-error-text">{genError}</p>}
          </section>
        ) : (
          <section className="panel">
            <div className="pd-draft-head">
              <div className="field pd-name-field">
                <label htmlFor="pd-name">Dashboard name</label>
                <input id="pd-name" value={draft.name} maxLength={120} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </div>
              <span className={`badge ${draft.source === "ai" ? "green" : "blue"}`}>{draft.source === "ai" ? "AI generated" : "Smart match"}</span>
              <span className="pd-spacer" />
              <button type="button" className="button ghost sm" onClick={() => setDraft(null)}><ArrowLeft size={14} /> Start over</button>
            </div>
            <PersonalDashboard widgets={draft.widgets} />
            <div className="pd-actions">
              <button type="button" className="button primary" disabled={saving || draft.name.trim().length < 2} onClick={save}>
                <Save size={14} /> {saving ? "Saving…" : "Save dashboard"}
              </button>
              <button type="button" className="button ghost" disabled={saving} onClick={() => { setDraft(null); setPrompt(""); }}>
                Use once &amp; discard
              </button>
            </div>
            {genError && <p className="pd-error-text">{genError}</p>}
          </section>
        )}
      </div>
    );
  }

  // mode === "mine"
  const open = list?.find((d) => d.id === openId);
  return (
    <div>
      <div className="pd-mine-head">
        <h2><LayoutDashboard size={16} /> My dashboards</h2>
      </div>
      {list === null && <div className="pd-state">Loading…</div>}
      {list !== null && !open && list.length === 0 && (
        <section className="panel pd-empty">
          <LayoutDashboard size={28} />
          <h3>No saved dashboards yet</h3>
          <p>Generate one from a prompt in the <strong>Customize</strong> tab — sales, people, finance, operations, all perspectives covered.</p>
        </section>
      )}
      {list !== null && !open && (
        <div className="pd-saved-grid">
          {list.map((d) => (
            <section key={d.id} className="panel pd-saved-card">
              <div className="pd-saved-top">
                <h3>{d.name}</h3>
                <span className="badge">{d.config?.widgets?.length ?? 0} widgets</span>
              </div>
              {d.description && <p>{d.description}</p>}
              <small>Updated {new Date(d.updated_at).toLocaleString()}</small>
              <div className="pd-card-actions">
                <button type="button" className="button primary sm" onClick={() => setOpenId(d.id)}>Open</button>
                <button type="button" className="button ghost sm" title="Delete" onClick={() => remove(d)}><Trash2 size={13} /></button>
              </div>
            </section>
          ))}
        </div>
      )}
      {open && (
        <div>
          <div className="pd-mine-head">
            <button type="button" className="button ghost sm" onClick={() => setOpenId(null)}><ArrowLeft size={14} /> All dashboards</button>
            <h2>{open.name}</h2>
          </div>
          <PersonalDashboard widgets={open.config?.widgets ?? []} />
        </div>
      )}
    </div>
  );
}
