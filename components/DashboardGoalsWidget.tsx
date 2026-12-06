"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from "recharts";
import { api, getUser } from "@/lib/api";

type GoalSummary = { user_id: string; user_name: string; goals_total: number; goals_active: number; avg_score: number | null; quarter_marks: (number | null)[] };
type UserDash = { user_id: string; user_name: string; division: string; annual_target: number; monthly_target: number[]; monthly_achieved: number[]; achieved: number; attainment_pct: number };
type TargetDash = { fy_year: string; month_labels: string[]; users: UserDash[] };

function currentFY(): string {
  const now = new Date();
  const y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
}

const inr = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);
const short = (n: number) => (n >= 10000000 ? `₹${(n / 10000000).toFixed(1)}Cr` : n >= 100000 ? `₹${(n / 100000).toFixed(1)}L` : `₹${Math.round(n)}`);
const tooltipStyle = { fontSize: 12, borderRadius: 8, border: "1px solid #e2e8f0" };
const scoreClass = (m: number | null | undefined) => (m == null ? "" : m >= 75 ? "kpi-green" : m >= 50 ? "kpi-amber" : "kpi-red");

// DashboardGoalsWidget shows the signed-in user's sales-target attainment and
// goal review scores for the running financial year, plus a compact team view
// for managers. It renders nothing when neither feature has data.
export default function DashboardGoalsWidget() {
  const user = getUser();
  const fy = currentFY();
  const [goals, setGoals] = useState<GoalSummary[] | null>(null);
  const [dash, setDash] = useState<TargetDash | null>(null);

  useEffect(() => {
    let live = true;
    api<{ data: GoalSummary[] }>(`/api/v1/goals/summary?fy_year=${fy}`).then((r) => { if (live) setGoals(r.data); }).catch(() => {});
    api<TargetDash>(`/api/v1/sales-targets/dashboard?fy_year=${fy}`).then((r) => { if (live) setDash(r); }).catch(() => {});
    return () => { live = false; };
  }, [fy]);

  const myGoals = useMemo(() => goals?.find((g) => g.user_id === user?.id) ?? null, [goals, user]);
  const myTarget = useMemo(() => dash?.users.find((u) => u.user_id === user?.id) ?? null, [dash, user]);
  const teamGoals = useMemo(() => (goals ?? []).filter((g) => g.user_id !== user?.id), [goals, user]);
  const teamTargets = useMemo(() => (dash?.users ?? []).filter((u) => u.user_id !== user?.id), [dash, user]);
  const isManager = !!user && ["super_admin", "manager", "hr_admin", "md", "lead"].includes(user.role);

  const monthly = useMemo(() => {
    if (!dash || !myTarget) return [];
    return dash.month_labels.map((label, i) => ({ month: label, target: Math.round(myTarget.monthly_target[i]), achieved: Math.round(myTarget.monthly_achieved[i]) }));
  }, [dash, myTarget]);

  if (!goals && !dash) return null;
  if (!myGoals && !myTarget && teamGoals.length === 0 && teamTargets.length === 0) return null;

  const attainmentClass = myTarget ? (myTarget.attainment_pct >= 75 ? "kpi-green" : myTarget.attainment_pct >= 40 ? "kpi-amber" : "kpi-red") : "";

  return <div className="panel-grid dashboard-goal-grid">
    {(myTarget || myGoals) && <section className="panel goal-widget">
      <h2>My performance <span>FY {fy}</span></h2>
      <div className="goal-widget-body">
        {myTarget && <div className="goal-widget-kpis">
          <div className="target-kpi"><small>Annual target</small><b>{inr(myTarget.annual_target)}</b></div>
          <div className="target-kpi"><small>Achieved</small><b>{inr(myTarget.achieved)}</b></div>
          <div className="target-kpi"><small>Attainment</small><b className={attainmentClass}>{myTarget.attainment_pct.toFixed(1)}%</b></div>
        </div>}
        {myTarget && monthly.some((m) => m.target > 0 || m.achieved > 0) && <ResponsiveContainer width="100%" height={170}>
          <BarChart data={monthly} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
            <XAxis dataKey="month" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} tickFormatter={(v: number) => short(v)} width={54} />
            <Tooltip formatter={(v: unknown) => inr(Number(v))} contentStyle={tooltipStyle} />
            <Bar dataKey="target" name="Target" fill="#94a3b8" radius={[3, 3, 0, 0]} />
            <Bar dataKey="achieved" name="Achieved" fill="#16a34a" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>}
        {myGoals && <div className="goal-widget-scores">
          <span className="goal-widget-score"><small>Goals active</small><b>{myGoals.goals_active}/{myGoals.goals_total}</b></span>
          {[0, 1, 2, 3].map((i) => {
            const m = myGoals.quarter_marks[i];
            return <span className="goal-widget-score" key={i}><small>Q{i + 1}</small><b className={scoreClass(m)}>{m == null ? "—" : m.toFixed(0)}</b></span>;
          })}
          <span className="goal-widget-score"><small>Avg</small><b className={scoreClass(myGoals.avg_score)}>{myGoals.avg_score == null ? "—" : myGoals.avg_score.toFixed(1)}</b></span>
        </div>}
        <div className="goal-widget-links">
          {myTarget && <Link href="/sales-targets">Sales targets →</Link>}
          {myGoals && <Link href="/goals">Goals & appraisal →</Link>}
        </div>
      </div>
    </section>}

    {isManager && (teamGoals.length > 0 || teamTargets.length > 0) && <section className="panel goal-widget">
      <h2>Team goals & targets <span>FY {fy}</span></h2>
      <table className="goal-team-table">
        <thead><tr><th>Employee</th><th>Target</th><th>Achieved</th><th>Attainment</th><th>Goals</th><th>Avg score</th></tr></thead>
        <tbody>
          {(teamTargets.length ? teamTargets : teamGoals).map((row) => {
            const t = "annual_target" in row ? row as UserDash : null;
            const g = goals?.find((x) => x.user_id === row.user_id) ?? null;
            return <tr key={row.user_id}>
              <td>{row.user_name}</td>
              <td>{t ? short(t.annual_target) : "—"}</td>
              <td>{t ? short(t.achieved) : "—"}</td>
              <td>{t ? <b className={t.attainment_pct >= 75 ? "kpi-green" : t.attainment_pct >= 40 ? "kpi-amber" : "kpi-red"}>{t.attainment_pct.toFixed(0)}%</b> : "—"}</td>
              <td>{g ? `${g.goals_active}/${g.goals_total}` : "—"}</td>
              <td>{g?.avg_score != null ? <b className={scoreClass(g.avg_score)}>{g.avg_score.toFixed(1)}</b> : "—"}</td>
            </tr>;
          })}
        </tbody>
      </table>
      <div className="goal-widget-links"><Link href="/goals">Open Goals & Appraisal →</Link><Link href="/sales-targets">Open Sales Targets →</Link></div>
    </section>}
  </div>;
}
