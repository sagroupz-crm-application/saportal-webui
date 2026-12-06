"use client";

import { useEffect, useState } from "react";
import { ClipboardList } from "lucide-react";
import { api } from "@/lib/api";

type Brief = { opportunity_id: string; name: string; brief: string[]; gaps: string[] };

export default function DealBrief({ opportunityId }: { opportunityId: string }) {
  const [data, setData] = useState<Brief | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError(null);
    api<{ data: Brief }>(`/api/v1/ai/opportunities/${opportunityId}/brief`, { signal: controller.signal })
      .then((r) => setData(r.data))
      .catch((e: unknown) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Brief unavailable"); });
    return () => controller.abort();
  }, [opportunityId]);

  if (error || !data) return null; // The assessment panel reports request errors.

  return (
    <section className="ai-panel ai-brief" aria-labelledby={`deal-brief-${opportunityId}`}>
      <h4 id={`deal-brief-${opportunityId}`}><ClipboardList size={16} /> Deal brief</h4>
      {data.brief.map((line) => <div key={line} className="ai-line">{line}</div>)}
      {data.gaps.length > 0 && <>
        <div className="ai-subhead">Gaps to close</div>
        <ol className="ai-actions">{data.gaps.map((gap) => <li key={gap}>{gap}</li>)}</ol>
      </>}
    </section>
  );
}
