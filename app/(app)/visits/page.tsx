"use client";

import { useEffect, useState } from "react";
import { api, badge, getUser } from "@/lib/api";
import { useSettings } from "@/lib/settings";
import { CustomFieldsView, type CustomFieldValues } from "@/components/CustomFields";
import DataGrid from "@/components/grid/DataGrid";
import { customerDirectionsUrl } from "@/lib/customer-locations";

const FALLBACK_MODES = [
  { key: "direct", label: "Direct visit" },
  { key: "in_house", label: "In house" },
  { key: "call", label: "Call" },
  { key: "mail", label: "Mail" },
];

type Visit = {
  id: string;
  user_name: string;
  mode: string;
  purpose?: string;
  outcome?: string;
  km: number;
  status: string;
  created_at: string;
  next_plan_date?: string;
  customer_name?: string | null;
  client_name?: string | null;
  project_name?: string | null;
  destination_name?: string | null;
  destination_address?: string | null;
  destination_lat?: number | null;
  destination_lng?: number | null;
  remaining_km?: number | null;
  custom_fields?: CustomFieldValues;
};

const APPROVERS = ["super_admin", "manager", "lead"];

export default function VisitsPage() {
  const [visits, setVisits] = useState<Visit[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [mode, setMode] = useState("");
  const canApprove = APPROVERS.includes(getUser()?.role ?? "");
  const settings = useSettings();
  const modes = settings.visit_modes?.length ? settings.visit_modes : FALLBACK_MODES;
  const modeLabel = (m: string) => modes.find((x) => x.key === m)?.label ?? m.replace(/_/g, " ");

  async function load() {
    try {
      const params = new URLSearchParams();
      if (status) params.set("status", status);
      if (mode) params.set("mode", mode);
      const res = await api<{ data: Visit[] }>(`/api/v1/visits?${params}`);
      setVisits(res.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed to load");
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function decide(v: Visit, approve: boolean) {
    const remarks = window.prompt(
      approve ? "Approval remarks (optional):" : "Rejection reason:",
    );
    if (remarks === null) return;
    try {
      await api(`/api/v1/visits/${v.id}/${approve ? "approve" : "reject"}`, {
        method: "POST",
        body: JSON.stringify({ remarks: remarks || undefined }),
      });
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "decision failed");
    }
  }

  return (
    <>
      <h1>Visits &amp; Approvals</h1>
      {error && <p className="error">{error}</p>}
      <div className="toolbar">
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {["planned", "in_transit", "arrived", "pending_approval", "approved", "rejected"].map((s) => (
            <option key={s} value={s}>{s.replace("_", " ")}</option>
          ))}
        </select>
        <select value={mode} onChange={(e) => setMode(e.target.value)}>
          <option value="">All modes</option>
          {modes.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
        </select>
        <button className="ghost" onClick={load}>Apply</button>
        {canApprove && (
          <button onClick={() => { setStatus("pending_approval"); setTimeout(load, 0); }}>
            Approval queue
          </button>
        )}
      </div>
      <DataGrid
        label="Visits and approvals"
        rows={visits}
        rowKey={(visit) => visit.id}
        empty="No visits found for the selected filters."
        showToolbar
        columns={[
          { key: "user_name", header: "User" },
          { key: "mode", header: "Mode", value: (visit) => modeLabel(visit.mode) },
          { key: "destination", header: "Customer / destination", value: (visit) => `${visit.customer_name ?? visit.client_name ?? ""} ${visit.destination_name ?? ""} ${visit.destination_address ?? ""}`, render: (visit) => {
            const directions = customerDirectionsUrl(visit.destination_lat, visit.destination_lng);
            return visit.destination_name ? <div className="visit-destination"><b>{visit.customer_name ?? visit.client_name ?? "Customer"}</b><span>{visit.destination_name}</span><small className="muted">{visit.destination_address}</small>{directions && <a href={directions} target="_blank" rel="noreferrer">Open directions →</a>}</div> : <span className="muted">{visit.project_name ?? visit.client_name ?? "—"}</span>;
          }, minWidth: 230 },
          { key: "purpose", header: "Purpose", value: (visit) => visit.purpose ?? "", render: (visit) => <>{visit.purpose ?? "—"}<CustomFieldsView entity="visit" values={visit.custom_fields} /></> },
          { key: "km", header: "GPS km", width: 90 },
          { key: "remaining_km", header: "Remaining (straight)", render: (visit) => visit.remaining_km == null ? "—" : `${Number(visit.remaining_km).toFixed(2)} km`, width: 145 },
          { key: "status", header: "Status", render: (visit) => <span className={`badge ${badge(visit.status)}`}>{visit.status.replace("_", " ")}</span> },
          { key: "created_at", header: "Date", render: (visit) => new Date(visit.created_at).toLocaleString() },
          { key: "actions", header: "Approval", value: () => "", render: (visit) => canApprove && visit.status === "pending_approval" ? <div className="workflow-inline-actions"><button className="small" onClick={() => decide(visit, true)}>Approve</button><button className="small danger" onClick={() => decide(visit, false)}>Reject</button></div> : null, sortable: false, filter: false, width: 180 },
        ]}
      />
    </>
  );
}
