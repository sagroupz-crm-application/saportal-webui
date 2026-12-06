"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CalendarClock, Clock3, Flame, RotateCcw, Sparkles } from "lucide-react";
import { api } from "@/lib/api";

type Insights = {
  open_opportunities: number;
  pipeline_value: number;
  won_this_month: number;
  win_rate_90d: number;
  avg_days_in_stage: number;
  idle_opportunities: { id: string; name: string; target_value?: number; days_idle: number }[];
  closing_within_14d: { id: string; name: string; tentative_close_date?: string; stage_pct?: number }[];
  pending_stage_reqs: number;
  pending_claims: number;
  pending_leaves: number;
};

// Actionable live-data signals only. All-time KPI values stay in the dashboard
// cards and are not repeated here.
export default function AiDigest() {
  const [ins, setIns] = useState<Insights | null>(null);
  const [week, setWeek] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    Promise.all([
      api<{ data: Insights }>("/api/v1/ai/opportunity-insights", { signal: controller.signal }),
      api<{ data: { week: string[] } }>("/api/v1/ai/weekly-summary", { signal: controller.signal }),
    ]).then(([insights, summary]) => {
      setIns(insights.data);
      setWeek(summary.data.week ?? []);
    }).catch((e: unknown) => {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Live insights are unavailable.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [attempt]);

  if (loading) return null;
  if (error) return (
    <div className="ai-panel ai-compact" role="alert">
      <h4><Sparkles size={16} /> AI action brief</h4>
      <div className="ai-error-row"><span>{error}</span><button className="small ghost" onClick={() => setAttempt((n) => n + 1)}><RotateCcw size={13} /> Retry</button></div>
    </div>
  );
  if (!ins) return null;

  const pending = [
    ins.pending_stage_reqs > 0 ? `${ins.pending_stage_reqs} stage ${ins.pending_stage_reqs === 1 ? "approval" : "approvals"}` : "",
    ins.pending_claims > 0 ? `${ins.pending_claims} expense ${ins.pending_claims === 1 ? "claim" : "claims"}` : "",
    ins.pending_leaves > 0 ? `${ins.pending_leaves} leave ${ins.pending_leaves === 1 ? "request" : "requests"}` : "",
  ].filter(Boolean);
  const hasActions = pending.length > 0 || ins.idle_opportunities.length > 0 || ins.closing_within_14d.length > 0;
  if (!hasActions && week.length === 0) return null;

  return (
    <section className="ai-panel ai-compact" aria-labelledby="ai-digest-title">
      <div className="ai-section-head">
        <div><h4 id="ai-digest-title"><Sparkles size={16} /> AI action brief</h4><p>Prioritized from your live workspace activity.</p></div>
        <Link href="/ask-ai" className="ai-link">Ask AI</Link>
      </div>
      <div className="ai-action-list">
        {pending.length > 0 && <div><Clock3 size={16} /><span><strong>Approvals need attention:</strong> {pending.join(" · ")}.</span></div>}
        {ins.idle_opportunities.length > 0 && <div className="ai-risk"><Flame size={16} /><span><strong>{ins.idle_opportunities.length} idle {ins.idle_opportunities.length === 1 ? "opportunity" : "opportunities"}:</strong> {ins.idle_opportunities.slice(0, 3).map((o) => o.name).join(", ")}.</span></div>}
        {ins.closing_within_14d.length > 0 && <div><CalendarClock size={16} /><span><strong>Closing within 14 days:</strong> {ins.closing_within_14d.slice(0, 3).map((o) => o.name).join(", ")}.</span></div>}
      </div>
      {week.length > 0 && <div className="ai-week"><div className="muted">This week</div>{week.map((line) => <div key={line} className="ai-line">{line}</div>)}</div>}
    </section>
  );
}
