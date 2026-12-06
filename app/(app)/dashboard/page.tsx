"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, LayoutDashboard, Sparkles } from "lucide-react";
import { api, getUser, type SessionUser } from "@/lib/api";
import AiDigest from "@/components/AiDigest";
import DashboardGoalsWidget from "@/components/DashboardGoalsWidget";
import PersonalDashboards from "@/components/personal/PersonalDashboards";

type SlaModule = { module: string; pending: number; overdue: number; oldest_hours: number };
type SlaData = { data: SlaModule[]; window_hours: number; total_pending: number; total_overdue: number };

const SLA_LABELS: Record<string, string> = { attendance: "Attendance", leaves: "Leaves", claims: "Claims", visits: "Visits", beat_plans: "Beat plans" };
const GREETING = ["Good morning", "Good afternoon", "Good evening"];

type Tab = "overview" | "mine" | "customize";

export default function OverviewPage() {
  const [me, setMe] = useState<SessionUser | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [sla, setSla] = useState<SlaData | null>(null);

  useEffect(() => {
    const u = getUser();
    setMe(u);
  }, []);

  useEffect(() => {
    if (!me || !["super_admin", "hr_admin", "md", "manager", "lead"].includes(me.role)) return;
    const controller = new AbortController();
    api<SlaData>("/api/v1/analytics/approval-sla", { signal: controller.signal })
      .then(setSla)
      .catch(() => {});
    return () => controller.abort();
  }, [me]);

  const greeting = GREETING[Math.min(2, Math.floor(new Date().getHours() / 8))];
  const firstName = me?.name?.split(" ")[0] ?? "";

  return (
    <div>
      <div className="dashboard-head">
        <div>
          <h1>{greeting}{firstName ? `, ${firstName}` : ""}</h1>
          <div className="sub">Your daily overview — AI brief, goals, approvals and the dashboards you care about.</div>
        </div>
        <Link className="button ghost" href="/sales-dashboard">Open full sales dashboard <ArrowRight size={14} /></Link>
      </div>

      <div className="account-tabs overview-tabs" role="tablist" aria-label="Overview sections">
        <button role="tab" aria-selected={tab === "overview"} className={tab === "overview" ? "active" : ""} onClick={() => setTab("overview")}>Overview</button>
        <button role="tab" aria-selected={tab === "mine"} className={tab === "mine" ? "active" : ""} onClick={() => setTab("mine")}><LayoutDashboard size={14} /> My dashboards</button>
        <button role="tab" aria-selected={tab === "customize"} className={tab === "customize" ? "active" : ""} onClick={() => setTab("customize")}><Sparkles size={14} /> Customize</button>
      </div>

      {tab === "overview" && <>
        <AiDigest />

        <DashboardGoalsWidget />

        {sla && sla.total_pending > 0 && <section className="panel sla-panel">
          <h2>Approvals awaiting action {sla.total_overdue > 0 && <span className="badge red">{sla.total_overdue} overdue · {sla.window_hours}h SLA</span>}</h2>
          <div className="sla-grid">{sla.data.filter((m) => m.pending > 0).map((m) => <div key={m.module}>
            <span>{SLA_LABELS[m.module] ?? m.module}</span><strong>{m.pending}</strong>
            <small>{m.overdue > 0 ? `${m.overdue} overdue` : "Within SLA"} · oldest {Math.round(m.oldest_hours)}h</small>
          </div>)}</div>
        </section>}
      </>}

      {tab !== "overview" && <PersonalDashboards mode={tab} onOpenMine={() => setTab("mine")} />}
    </div>
  );
}
