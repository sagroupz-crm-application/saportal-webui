"use client";

import { useEffect, useState } from "react";
import { RotateCcw, Sparkles } from "lucide-react";
import { api } from "@/lib/api";

type Factor = { label: string; impact: number; detail: string };
type Score = {
  opportunity_id: string;
  name: string;
  probability: number;
  grade: "Hot" | "Warm" | "Watch" | "Cold";
  factors: Factor[];
  recommended_actions?: string[];
  actions?: string[];
  scored_at: string;
};

const BAR_COLORS: Record<Score["grade"], string> = { Hot: "#dc2626", Warm: "#ea580c", Watch: "#ca8a04", Cold: "#64748b" };

export default function AiInsights({ opportunityId }: { opportunityId: string }) {
  const [score, setScore] = useState<Score | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setScore(null);
    api<{ data: Score }>(`/api/v1/ai/opportunities/${opportunityId}/score`, { signal: controller.signal })
      .then((r) => setScore(r.data))
      .catch((e: unknown) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Insights are unavailable."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [opportunityId, attempt]);

  return (
    <section className="ai-panel" aria-labelledby={`ai-score-${opportunityId}`}>
      <h4 id={`ai-score-${opportunityId}`}><Sparkles size={16} /> AI opportunity assessment</h4>
      {loading && <div className="route-loading ai-loading"><span className="loading-spinner" /><span>Analysing recorded pipeline signals…</span></div>}
      {error && <div className="ai-error-row" role="alert"><span>{error}</span><button className="small ghost" onClick={() => setAttempt((n) => n + 1)}><RotateCcw size={13} /> Retry</button></div>}
      {score && <>
        <div className="ai-prob">
          <span className="muted">Estimated win probability</span>
          <div className="bar" role="meter" aria-label="Estimated win probability" aria-valuenow={score.probability} aria-valuemin={0} aria-valuemax={100}><div style={{ width: `${score.probability}%`, background: BAR_COLORS[score.grade] }} /></div>
          <span className="pct">{score.probability}%</span><span className={`ai-grade ${score.grade}`}>{score.grade}</span>
        </div>
        <p className="ai-explain">Rule-based estimate from stage, engagement, value and aging. It is guidance, not a guaranteed outcome.</p>
        <ul className="ai-factors">{score.factors.map((factor) => <li key={factor.label}>
          <span>{factor.label} <span className="muted">— {factor.detail}</span></span>
          <span className={factor.impact >= 0 ? "pos" : "neg"}>{factor.impact >= 0 ? "+" : ""}{factor.impact}%</span>
        </li>)}</ul>
        {(score.recommended_actions ?? score.actions ?? []).length > 0 && <>
          <div className="ai-subhead">Recommended next actions</div>
          <ol className="ai-actions">{(score.recommended_actions ?? score.actions ?? []).map((action) => <li key={action}>{action}</li>)}</ol>
        </>}
      </>}
    </section>
  );
}
