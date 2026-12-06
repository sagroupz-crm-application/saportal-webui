"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, MousePointerClick, RotateCcw, Sparkles } from "lucide-react";
import {
  ResponsiveContainer, BarChart, Bar, ComposedChart, Line, AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, PieChart, Pie, Cell,
} from "recharts";
import { api, getUser, type SessionUser } from "@/lib/api";
import AiDigest from "@/components/AiDigest";
import DashboardGoalsWidget from "@/components/DashboardGoalsWidget";
import DashboardDrillDrawer from "@/components/DashboardDrillDrawer";
import type { DrillTarget } from "@/components/DashboardDrillDrawer";
import DataGrid from "@/components/grid/DataGrid";

type Summary = {
  opportunities?: number; target_amount?: number; closed_amount?: number;
  won_count?: number; lost_count?: number; open_pipeline?: number;
};
type Bucket = { bucket: string; created?: number; target?: number; closed?: number; wins?: number };
type CumBucket = { bucket: string; cum_target: number; cum_closed: number; cum_created: number; cum_wins: number };
type FunnelRow = { stage: string; pct: number; count: number; value: number };
type UserRow = { name: string; opportunities: number; target: number; closed: number; wins: number };
type SalesData = {
  summary: Summary; created_series: Bucket[]; closed_series: Bucket[];
  cumulative_series?: CumBucket[]; funnel: FunnelRow[]; by_user: UserRow[];
};
type UserOpt = { id: string; name: string; role: string; role_name?: string; manager_id?: string | null };
type SlaModule = { module: string; pending: number; overdue: number; oldest_hours: number };
type SlaData = { data: SlaModule[]; window_hours: number; total_pending: number; total_overdue: number };
type SeriesRow = { label: string; bucket: string; created: number; target: number; closed: number; wins: number };

const SLA_LABELS: Record<string, string> = { attendance: "Attendance", leaves: "Leaves", claims: "Claims", visits: "Visits", beat_plans: "Beat plans" };
const PERIODS = [{ key: "week", label: "Week" }, { key: "month", label: "Month" }, { key: "quarter", label: "Quarter" }, { key: "year", label: "Year" }];
const SCOPES_ADMIN = [{ key: "all", label: "Everyone" }, { key: "user", label: "User wise" }, { key: "lead", label: "Lead's team" }, { key: "manager", label: "Manager's teams" }];
const SCOPES_MANAGER = [{ key: "manager", label: "My teams" }, { key: "lead", label: "Lead wise" }, { key: "user", label: "User wise" }];
const SCOPES_LEAD = [{ key: "lead", label: "My team" }, { key: "user", label: "Team member" }];
const GREETING = ["Good morning", "Good afternoon", "Good evening"];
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

// recharts v3 only wires per-element click dispatch on Bar and Pie (Line and
// Area ignore onClick), and chart-level onClick carries no payload — so all
// drill-downs attach to Bar/Pie elements and read the datum they receive.
function entryRow(entry: unknown): SeriesRow | undefined {
  const e = entry as { payload?: SeriesRow } | null;
  return (e?.payload ?? (entry as SeriesRow | undefined)) as SeriesRow | undefined;
}

export default function DashboardPage() {
  const [name, setName] = useState("");
  const [data, setData] = useState<SalesData | null>(null);
  const [users, setUsers] = useState<UserOpt[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [period, setPeriod] = useState("month");
  const [me, setMe] = useState<SessionUser | null>(null);
  const [scope, setScope] = useState("all");
  const [person, setPerson] = useState("");
  const [sla, setSla] = useState<SlaData | null>(null);
  const [cumulative, setCumulative] = useState(false);
  const [drill, setDrill] = useState<DrillTarget>(null);

  const scopeOptions = useMemo(() => {
    if (!me) return [];
    if (me.role === "super_admin" || me.role === "hr_admin") return SCOPES_ADMIN;
    if (me.role === "manager") return SCOPES_MANAGER;
    if (me.role === "lead") return SCOPES_LEAD;
    return [];
  }, [me]);

  useEffect(() => {
    const u = getUser();
    setMe(u);
    setName(u?.name ?? "");
    if (u) {
      if (u.role === "lead") { setScope("lead"); setPerson(u.id); }
      else if (u.role === "manager") { setScope("manager"); setPerson(u.id); }
      else if (u.role !== "super_admin" && u.role !== "hr_admin") { setScope("user"); setPerson(u.id); }
    }
    const controller = new AbortController();
    api<{ data: UserOpt[] }>("/api/v1/users?limit=500", { signal: controller.signal })
      .then((r) => setUsers(r.data))
      .catch(() => {});
    return () => controller.abort();
  }, []);

  function onScopeChange(next: string) {
    setScope(next);
    if (me && ((next === "lead" && me.role === "lead") || (next === "manager" && me.role === "manager"))) setPerson(me.id);
    else setPerson("");
  }

  // Scope + period params shared by the analytics fetch and every drill-down,
  // so a detail view always matches the dashboard selection.
  const scopeParams = useMemo(() => {
    const params = new URLSearchParams({ period });
    if (scope === "user" && person) params.set("user_id", person);
    if (scope === "lead" && person) params.set("lead_id", person);
    if (scope === "manager" && person) params.set("manager_id", person);
    return params;
  }, [period, scope, person]);

  function openDrill(title: string, extra: Record<string, string>) {
    const params = new URLSearchParams(scopeParams);
    for (const [k, v] of Object.entries(extra)) params.set(k, v);
    setDrill({ title, path: `/api/v1/analytics/sales/details?${params.toString()}` });
  }

  // Click handlers for chart elements (see entryRow note above).
  const drillBucket = (entry: unknown, view: "created" | "closed") => {
    const row = entryRow(entry);
    if (row?.bucket) openDrill(`${view === "created" ? "Created in" : "Closed won in"} ${row.label}`, { view, bucket: row.bucket });
  };
  const drillStage = (entry: unknown) => {
    const row = entryRow(entry) as { raw?: string } | undefined;
    if (row?.raw != null) openDrill(`Stage: ${row.raw}`, { view: "stage", stage: row.raw });
  };
  const drillOutcome = (entry: unknown) => {
    const e = entry as { outcome?: string; name?: string } | null;
    if (e?.outcome) openDrill(`${e.name} deals`, { view: "outcome", outcome: e.outcome });
  };

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    setLoading(true);
    api<SalesData>(`/api/v1/analytics/sales?${scopeParams.toString()}`, { signal: controller.signal })
      .then((response) => setData(response))
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Sales analytics are unavailable.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [scopeParams, attempt]);

  useEffect(() => {
    if (!me || !["super_admin", "hr_admin", "md", "manager", "lead"].includes(me.role)) return;
    const controller = new AbortController();
    api<SlaData>("/api/v1/analytics/approval-sla", { signal: controller.signal })
      .then(setSla)
      .catch(() => {});
    return () => controller.abort();
  }, [me]);

  const personOptions = useMemo(() => {
    if (!me) return [];
    if (scope === "lead") {
      if (me.role === "manager") return users.filter((u) => u.role === "lead" && u.manager_id === me.id);
      return users.filter((u) => u.role === "lead");
    }
    if (scope === "manager") return users.filter((u) => ["manager", "hr_admin", "super_admin"].includes(u.role));
    if (me.role === "lead") return users.filter((u) => u.id === me.id || u.manager_id === me.id);
    if (me.role === "manager") {
      const myLeads = new Set(users.filter((u) => u.role === "lead" && u.manager_id === me.id).map((u) => u.id));
      return users.filter((u) => u.id === me.id || u.manager_id === me.id || (u.manager_id != null && myLeads.has(u.manager_id)));
    }
    return users;
  }, [users, scope, me]);

  const personPinned = !!me && ((scope === "lead" && me.role === "lead") || (scope === "manager" && me.role === "manager"));
  const series = useMemo<SeriesRow[]>(() => {
    const map = new Map<string, SeriesRow>();
    for (const r of data?.created_series ?? []) {
      map.set(r.bucket, { label: bucketLabel(r.bucket, period), bucket: r.bucket, created: Number(r.created ?? 0), target: Number(r.target ?? 0), closed: 0, wins: 0 });
    }
    for (const r of data?.closed_series ?? []) {
      const row = map.get(r.bucket) ?? { label: bucketLabel(r.bucket, period), bucket: r.bucket, created: 0, target: 0, closed: 0, wins: 0 };
      row.closed = Number(r.closed ?? 0);
      row.wins = Number(r.wins ?? 0);
      map.set(r.bucket, row);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v);
  }, [data, period]);

  // Cumulative (running total) twin of the same series, same shape so the
  // trend charts only swap their data source.
  const cumSeries = useMemo<SeriesRow[]>(() => (data?.cumulative_series ?? []).map((r) => ({
    label: bucketLabel(r.bucket, period), bucket: r.bucket,
    created: Number(r.cum_created ?? 0), target: Number(r.cum_target ?? 0),
    closed: Number(r.cum_closed ?? 0), wins: Number(r.cum_wins ?? 0),
  })), [data, period]);
  const trend = cumulative ? cumSeries : series;

  const s = data?.summary ?? {};
  const won = Number(s.won_count ?? 0);
  const lost = Number(s.lost_count ?? 0);
  const openCount = Math.max(0, Number(s.opportunities ?? 0) - won - lost);
  const winRate = won + lost > 0 ? Math.round((won / (won + lost)) * 100) : 0;
  const hasActivity = Number(s.opportunities ?? 0) > 0;
  const hasCreated = series.some((r) => r.created > 0 || r.target > 0);
  const hasClosed = series.some((r) => r.closed > 0 || r.wins > 0);
  const funnel = (data?.funnel ?? []).filter((f) => Number(f.count) > 0);
  const funnelData = useMemo(() => funnel.map((f) => ({ stage: `${f.stage} · ${f.pct}%`, raw: f.stage, count: Number(f.count), value: Number(f.value) })), [funnel]);
  const performers = (data?.by_user ?? []).filter((u) => Number(u.opportunities) > 0);
  const donut = [
    { name: "Open", value: openCount, color: "#94a3b8", outcome: "open" },
    { name: "Won", value: won, color: "#16a34a", outcome: "won" },
    { name: "Lost", value: lost, color: "#dc1e2e", outcome: "lost" },
  ].filter((d) => d.value > 0);
  const greeting = GREETING[Math.min(2, Math.floor(new Date().getHours() / 8))];
  const periodLabel = PERIODS.find((p) => p.key === period)?.label ?? "";
  const drillable = { cursor: "pointer" } as const;

  return (
    <div aria-busy={loading}>
      <div className="dashboard-head">
        <div>
          <h1>{greeting}{name ? `, ${name.split(" ")[0]}` : ""}</h1>
          <div className="sub">{scopeOptions.length === 0 ? "My performance — opportunities, targets and closures." : "Sales at a glance — opportunities, targets and closures."}</div>
        </div>
        {scopeOptions.length > 0 && <div className="dashboard-scope">
          <select aria-label="Analytics scope" value={scope} onChange={(e) => onScopeChange(e.target.value)}>
            {scopeOptions.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
          </select>
          {scope !== "all" && !personPinned && <select aria-label="Analytics person" value={person} onChange={(e) => setPerson(e.target.value)}>
            <option value="">Select person…</option>
            {personOptions.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>}
        </div>}
      </div>

      {error && <div className="error-banner" role="alert"><span>{error}</span><button className="small ghost" onClick={() => setAttempt((n) => n + 1)}><RotateCcw size={13} /> Retry</button></div>}
      {loading && !data && <div className="route-loading"><span className="loading-spinner" /><span>Loading current sales metrics…</span></div>}

      {data && <>
        <AiDigest />
        {/* All-time KPI cards intentionally do not change with the chart period. Click a card to preview its records. */}
        <div className="stat-grid dashboard-kpis">
          <button type="button" className="stat-card" style={{ textAlign: "left" }} onClick={() => openDrill("All opportunities in scope", {})} title="Preview records">
            <div className="value">{Number(s.opportunities ?? 0)}</div><div className="label">Opportunities · all time</div>
          </button>
          <button type="button" className="stat-card" style={{ textAlign: "left" }} onClick={() => openDrill("All opportunities in scope", {})} title="Preview records">
            <div className="value">{inr(s.target_amount)}</div><div className="label">Target value · all time</div>
          </button>
          <button type="button" className="stat-card" style={{ textAlign: "left" }} onClick={() => openDrill("Closed won deals", { view: "outcome", outcome: "won" })} title="Preview records">
            <div className="value positive">{inr(s.closed_amount)}</div><div className="label">Closed won · all time</div>
          </button>
          <button type="button" className="stat-card" style={{ textAlign: "left" }} onClick={() => openDrill("Open pipeline deals", { view: "outcome", outcome: "open" })} title="Preview records">
            <div className="value">{inr(s.open_pipeline)}</div><div className="label">Open pipeline</div>
          </button>
          <button type="button" className="stat-card" style={{ textAlign: "left" }} onClick={() => openDrill("Decided deals (won + lost)", { view: "outcome", outcome: "won" })} title="Preview records">
            <div className="value">{winRate}%</div><div className="label">Win rate · {won} won / {lost} lost</div>
          </button>
        </div>

        <DashboardGoalsWidget />

        {sla && sla.total_pending > 0 && <section className="panel sla-panel">
          <h2>Approvals awaiting action {sla.total_overdue > 0 && <span className="badge red">{sla.total_overdue} overdue · {sla.window_hours}h SLA</span>}</h2>
          <div className="sla-grid">{sla.data.filter((m) => m.pending > 0).map((m) => <div key={m.module}>
            <span>{SLA_LABELS[m.module] ?? m.module}</span><strong>{m.pending}</strong>
            <small>{m.overdue > 0 ? `${m.overdue} overdue` : "Within SLA"} · oldest {Math.round(m.oldest_hours)}h</small>
          </div>)}</div>
        </section>}

        {!hasActivity ? <section className="empty-state dashboard-empty">
          <Sparkles size={25} />
          <h2>{scope === "all" ? "Start your sales pipeline" : "No opportunities in this view"}</h2>
          <p>{scope === "all" ? "Create an opportunity to unlock pipeline trends, stage analysis and live AI action briefs." : "Try another user or team. The cards above show the confirmed totals for this selection."}</p>
          <div className="page-actions"><Link className="button" href="/opportunities">Open opportunities <ArrowRight size={14} /></Link><Link className="button ghost" href="/ask-ai">Ask AI</Link></div>
        </section> : <>
          <div className="chart-filter">
            <span>Charts grouped by</span><div className="segmented-control" aria-label="Chart period">{PERIODS.map((p) => <button key={p.key} className={period === p.key ? "active" : ""} aria-pressed={period === p.key} onClick={() => setPeriod(p.key)}>{p.label}</button>)}</div>
            <div className="segmented-control" aria-label="Chart values">
              <button className={!cumulative ? "active" : ""} aria-pressed={!cumulative} onClick={() => setCumulative(false)}>Per period</button>
              <button className={cumulative ? "active" : ""} aria-pressed={cumulative} onClick={() => setCumulative(true)}>Cumulative</button>
            </div>
            <span className="muted drill-hint"><MousePointerClick size={13} /> Click any chart or KPI card to preview the records behind it.</span>
          </div>

          {(hasCreated || hasClosed) && <div className={`panel-grid dashboard-chart-grid${hasCreated && hasClosed ? "" : " single"}`}>
            {hasCreated && <section className="panel"><h2>{cumulative ? "Cumulative funnel additions" : "Funnel additions"} <span>by created date</span></h2><ResponsiveContainer width="100%" height={230}>
              <ComposedChart data={trend} margin={{ top: 6, right: 4, left: 0, bottom: 0 }} {...drillable}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" /><XAxis dataKey="label" fontSize={11} tickLine={false} axisLine={false} /><YAxis yAxisId="amt" fontSize={11} tickLine={false} axisLine={false} width={52} tickFormatter={(v: number) => inr(v)} /><YAxis yAxisId="cnt" orientation="right" allowDecimals={false} fontSize={11} tickLine={false} axisLine={false} width={28} /><Tooltip contentStyle={tooltipStyle} formatter={(v, name2) => (name2 === "Target value" || name2 === "Cumulative target" ? inr(Number(v)) : Number(v))} /><Legend wrapperStyle={{ fontSize: 12 }} /><Bar onClick={(e) => drillBucket(e, "created")} yAxisId="amt" dataKey="target" name={cumulative ? "Cumulative target value" : "Target value"} fill="#dc1e2e" radius={[5, 5, 0, 0]} maxBarSize={30} /><Line yAxisId="cnt" type="monotone" dataKey="created" name={cumulative ? "Cumulative opportunities" : "Opportunities"} stroke="#0f172a" strokeWidth={2} dot={{ r: 3 }} /></ComposedChart>
            </ResponsiveContainer></section>}
            {hasClosed && <section className="panel"><h2>{cumulative ? "Cumulative closed won" : "Closed won"} <span>by close date</span></h2><ResponsiveContainer width="100%" height={230}>
              <ComposedChart data={trend} margin={{ top: 6, right: 4, left: 0, bottom: 0 }} {...drillable}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" /><XAxis dataKey="label" fontSize={11} tickLine={false} axisLine={false} /><YAxis yAxisId="amt" fontSize={11} tickLine={false} axisLine={false} width={52} tickFormatter={(v: number) => inr(v)} /><YAxis yAxisId="cnt" orientation="right" allowDecimals={false} fontSize={11} tickLine={false} axisLine={false} width={28} /><Tooltip contentStyle={tooltipStyle} formatter={(v, name2) => (name2 === "Closed value" || name2 === "Cumulative closed" ? inr(Number(v)) : Number(v))} /><Legend wrapperStyle={{ fontSize: 12 }} /><Bar onClick={(e) => drillBucket(e, "closed")} yAxisId="amt" dataKey="closed" name={cumulative ? "Cumulative closed value" : "Closed value"} fill="#16a34a" radius={[5, 5, 0, 0]} maxBarSize={30} /><Line yAxisId="cnt" type="monotone" dataKey="wins" name={cumulative ? "Cumulative wins" : "Opportunities"} stroke="#0f172a" strokeWidth={2} dot={{ r: 3 }} /></ComposedChart>
            </ResponsiveContainer></section>}
          </div>}

          {(hasCreated || hasClosed) && <div className={`panel-grid dashboard-trend-grid${hasCreated && hasClosed ? "" : " single"}`}>
            <section className="panel"><h2>{cumulative ? "Cumulative target vs closed" : "Target vs closed"} <span>{cumulative ? "running total" : `per ${periodLabel.toLowerCase()}`}</span></h2><ResponsiveContainer width="100%" height={220}>
              <AreaChart data={trend} margin={{ top: 6, right: 8, left: 0, bottom: 0 }} {...drillable}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" /><XAxis dataKey="label" fontSize={11} tickLine={false} axisLine={false} /><YAxis fontSize={11} tickLine={false} axisLine={false} width={52} tickFormatter={(v: number) => inr(v)} /><Tooltip contentStyle={tooltipStyle} formatter={(v) => inr(Number(v))} /><Legend wrapperStyle={{ fontSize: 12 }} /><Area type="monotone" dataKey="target" name="Target" stroke="#64748b" fill="#cbd5e1" fillOpacity={0.45} strokeWidth={2} /><Area type="monotone" dataKey="closed" name="Closed" stroke="#16a34a" fill="#86efac" fillOpacity={0.55} strokeWidth={2} />{/* transparent click-capture layer (Line/Area ignore onClick in recharts v3) */}<Bar onClick={(e) => drillBucket(e, "closed")} dataKey="target" fill="transparent" stroke="none" tooltipType="none" legendType="none" isAnimationActive={false} /></AreaChart>
            </ResponsiveContainer></section>
            {hasCreated && <section className="panel"><h2>{cumulative ? "Cumulative opportunities" : "New opportunities"} <span>{cumulative ? "running total" : `per ${periodLabel.toLowerCase()}`}</span></h2><ResponsiveContainer width="100%" height={220}>
              <BarChart data={trend} margin={{ top: 6, right: 8, left: 0, bottom: 0 }} {...drillable}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" /><XAxis dataKey="label" fontSize={11} tickLine={false} axisLine={false} /><YAxis allowDecimals={false} fontSize={11} tickLine={false} axisLine={false} width={32} /><Tooltip contentStyle={tooltipStyle} /><Bar onClick={(e) => drillBucket(e, "created")} dataKey="created" name={cumulative ? "Cumulative created" : "Created"} fill="#dc1e2e" radius={[5, 5, 0, 0]} maxBarSize={34} /></BarChart>
            </ResponsiveContainer></section>}
          </div>}

          {!hasCreated && !hasClosed && <p className="muted chart-no-data">No created or closed activity in this chart period. Try a different grouping.</p>}

          {(funnel.length > 0 || donut.length > 0) && <div className={`panel-grid dashboard-funnel-grid${funnel.length > 0 && donut.length > 0 ? "" : " single"}`}>
            {funnel.length > 0 && <section className="panel"><h2>Pipeline by stage</h2><ResponsiveContainer width="100%" height={220}>
              <BarChart data={funnelData} layout="vertical" margin={{ top: 6, right: 8, left: 0, bottom: 0 }}  {...drillable}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" /><XAxis type="number" allowDecimals={false} fontSize={11} tickLine={false} axisLine={false} /><YAxis type="category" dataKey="stage" width={128} fontSize={11} tickLine={false} axisLine={false} /><Tooltip contentStyle={tooltipStyle} formatter={(v, _name, item) => [`${v} deals · ${inr(item?.payload?.value)}`, "Stage"]} /><Bar onClick={(e) => drillStage(e)} dataKey="count" name="Deals" fill="#334155" radius={[0, 5, 5, 0]} maxBarSize={18} /></BarChart>
            </ResponsiveContainer></section>}
            {donut.length > 0 && <section className="panel"><h2>Outcomes</h2><ResponsiveContainer width="100%" height={220}>
              <PieChart><Pie data={donut} dataKey="value" nameKey="name" innerRadius={52} outerRadius={78} paddingAngle={3} strokeWidth={0} onClick={(entry) => drillOutcome(entry)} style={{ cursor: "pointer" }}>{donut.map((d) => <Cell key={d.name} fill={d.color} />)}</Pie><Tooltip contentStyle={tooltipStyle} /><Legend wrapperStyle={{ fontSize: 12 }} /><text x="50%" y="48%" textAnchor="middle" dominantBaseline="middle" style={{ fontSize: 20, fontWeight: 700, fill: "#0f172a" }}>{winRate}%</text><text x="50%" y="60%" textAnchor="middle" dominantBaseline="middle" style={{ fontSize: 11, fill: "#64748b" }}>win rate</text></PieChart>
            </ResponsiveContainer></section>}
          </div>}

          {performers.length > 0 && <section className="panel performers-panel"><h2>Top performers <span>all time</span></h2><DataGrid label="Top performers" rows={performers.slice(0, 6)} rowKey={(user) => user.name} height={320} compact columns={[
            { key: "name", header: "User" },
            { key: "opportunities", header: "Deals" },
            { key: "target", header: "Target", render: (user) => inr(user.target) },
            { key: "closed", header: "Closed", render: (user) => <span className="positive strong">{inr(user.closed)}</span> },
            { key: "wins", header: "Wins" },
          ]} /></section>}
        </>}
      </>}

      <DashboardDrillDrawer drill={drill} onClose={() => setDrill(null)} />
    </div>
  );
}
