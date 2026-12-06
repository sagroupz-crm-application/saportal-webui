"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import Drawer from "./Drawer";
import DataGrid from "./grid/DataGrid";
import { api } from "@/lib/api";

export type DrillTarget = { title: string; path: string } | null;

export type DrillRow = {
  id: string; number: string; name: string;
  customer: string; stage: string; stage_pct: number;
  owner: string; target_value: number; closed_amount: number;
  outcome: string; created_at?: string | null; closed_at?: string | null;
};

function inr(v?: number | null): string {
  const n = Number(v ?? 0);
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(1)} L`;
  if (n >= 1e3) return `₹${(n / 1e3).toFixed(1)}k`;
  return `₹${n.toFixed(0)}`;
}

function day(v?: string | null): string {
  return v ? String(v).slice(0, 10) : "—";
}

const OUTCOME_BADGE: Record<string, string> = { won: "green", lost: "red" };

export default function DashboardDrillDrawer({ drill, onClose }: { drill: DrillTarget; onClose: () => void }) {
  const [rows, setRows] = useState<DrillRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!drill) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setRows([]);
    api<{ data: DrillRow[] }>(drill.path, { signal: controller.signal })
      .then((r) => setRows(r.data))
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Details are unavailable.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [drill, attempt]);

  return (
    <Drawer open={!!drill} title={drill?.title ?? "Details"} onClose={onClose}>
      {error && <div className="error-banner" role="alert"><span>{error}</span><button className="small ghost" onClick={() => setAttempt((n) => n + 1)}><RotateCcw size={13} /> Retry</button></div>}
      {loading && <div className="route-loading"><span className="loading-spinner" /><span>Loading records…</span></div>}
      {!loading && !error && rows.length === 0 && <div className="empty-state"><h2>No records</h2><p>Nothing matches this slice of the dashboard.</p></div>}
      {!loading && rows.length > 0 && <DataGrid<DrillRow> label={drill?.title ?? "Details"} rows={rows} rowKey={(r) => r.id} height="calc(100dvh - 170px)" compact columns={[
        { key: "number", header: "Number", width: 170, render: (r) => <Link className="table-link" href={`/opportunities?highlight=${r.id}`} onClick={onClose}>{r.number || "—"}</Link> },
        { key: "name", header: "Opportunity", render: (r) => <Link className="table-primary" href={`/opportunities?highlight=${r.id}`} onClick={onClose}><strong>{r.name}</strong></Link> },
        { key: "customer", header: "Customer", render: (r) => r.customer || "—" },
        { key: "stage", header: "Stage", render: (r) => r.stage_pct > 0 ? `${r.stage} · ${r.stage_pct}%` : r.stage },
        { key: "owner", header: "Owner" },
        { key: "target_value", header: "Target", render: (r) => inr(r.target_value) },
        { key: "closed_amount", header: "Closed", render: (r) => Number(r.closed_amount) > 0 ? <span className="positive strong">{inr(r.closed_amount)}</span> : "—" },
        { key: "outcome", header: "Outcome", render: (r) => r.outcome ? <span className={`badge ${OUTCOME_BADGE[r.outcome] ?? "grey"}`}>{r.outcome}</span> : "open" },
        { key: "created_at", header: "Created", render: (r) => day(r.created_at) },
        { key: "closed_at", header: "Closed on", render: (r) => day(r.closed_at) },
      ]} />}
    </Drawer>
  );
}
