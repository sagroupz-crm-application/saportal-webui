"use client";

import { useEffect, useMemo, useState } from "react";
import { api, badge, getUser } from "@/lib/api";
import { useSettings } from "@/lib/settings";
import DataGrid from "@/components/grid/DataGrid";

type AttRow = {
  id: string;
  user_id: string;
  user_name: string;
  day: string;
  work_mode: string;
  approval: string;
  check_in_at?: string;
  check_out_at?: string;
  distance_from_office_m?: number;
  total_km: number;
  approval_remarks?: string;
  work_description?: string;
  check_in_lat?: number;
  check_in_lng?: number;
  check_out_lat?: number;
  check_out_lng?: number;
  lead_approver?: string;
  hr_approver?: string;
  shift_key?: string;
  scheduled_start_at?: string;
  scheduled_end_at?: string;
  late_minutes: number;
  early_exit_minutes: number;
  gross_hours?: number;
  net_hours?: number;
  attendance_status: string;
  is_working_day: boolean;
};

type Opt = { id: string; name: string };

const APPROVERS = ["super_admin", "hr_admin", "manager", "lead"];
// Fallback labels until org settings load; the page renders from
// settings.attendance_modes (Settings screen) whenever available.
const MODES: { key: string; label: string }[] = [
  { key: "office", label: "Office" },
  { key: "wfh", label: "Work from home" },
  { key: "site_visit", label: "Site visit" },
  { key: "od", label: "On duty (OD)" },
];
const modeBadge = (m: string) => (m === "office" ? "green" : m === "wfh" ? "blue" : m === "od" ? "gray" : "amber");
const fmtTime = (s?: string) => (s ? new Date(s).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—");
const fmtDay = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
const fmtCoord = (v?: number) => (v == null ? "—" : v.toFixed(5));

export default function AttendancePage() {
  const me = getUser();
  const settings = useSettings();
  const modes = settings.attendance_modes?.length ? settings.attendance_modes : MODES;
  const modeLabel = (m: string) => modes.find((x) => x.key === m)?.label ?? m.replace(/_/g, " ");
  const [rows, setRows] = useState<AttRow[]>([]);
  const [pending, setPending] = useState<AttRow[]>([]);
  const [stage, setStage] = useState("");
  const [users, setUsers] = useState<Opt[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [modeFilter, setModeFilter] = useState("");
  const [approvalFilter, setApprovalFilter] = useState("");
  const [userFilter, setUserFilter] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [remarks, setRemarks] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const canApprove = APPROVERS.includes(me?.role ?? "");

  async function load() {
    try {
      const params = new URLSearchParams();
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      if (modeFilter) params.set("work_mode", modeFilter);
      if (approvalFilter) params.set("approval", approvalFilter);
      if (userFilter) params.set("user_id", userFilter);
      const res = await api<{ data: AttRow[] }>(`/api/v1/attendance?${params}`);
      setRows(res.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed to load");
    }
  }

  async function loadPending() {
    if (!canApprove) return;
    try {
      const res = await api<{ data: AttRow[]; stage: string }>("/api/v1/attendance/pending");
      setPending(res.data);
      setStage(res.stage);
    } catch { /* no pending access */ }
  }

  useEffect(() => {
    load();
    loadPending();
    api<{ data: Opt[] }>("/api/v1/users?limit=500").then((r) => setUsers(r.data)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function decide(a: AttRow, action: "approve" | "reject") {
    setBusyId(a.id);
    try {
      const tier = stage === "pending_lead" ? "lead-decision" : "hr-decision";
      await api(`/api/v1/daily-logs/${a.id}/${tier}`, {
        method: "POST",
        body: JSON.stringify({ action, remarks: remarks[a.id] || null }),
      });
      setNotice(action === "approve" ? "Approved." : "Rejected.");
      setExpanded(null);
      loadPending();
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "decision failed");
    } finally {
      setBusyId(null);
    }
  }

  const kpis = useMemo(() => {
    const c = (m: string) => rows.filter((r) => r.work_mode === m).length;
    return [
      { label: "Records", value: rows.length },
      { label: "Office", value: c("office") },
      { label: "WFH", value: c("wfh") },
      { label: "Site visits", value: c("site_visit") },
      { label: "On duty", value: c("od") },
      { label: "Pending", value: rows.filter((r) => r.approval.startsWith("pending")).length },
    ];
  }, [rows]);

  const detail = (a: AttRow, actions: boolean) => (
    <div className="app-grid-detail-panel">
      <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
        <div>
          <div className="muted" style={{ fontSize: 11, textTransform: "uppercase", fontWeight: 700 }}>Work description</div>
          <div style={{ marginTop: 3 }}>{a.work_description ?? <span className="muted">—</span>}</div>
        </div>
        <div>
          <div className="muted" style={{ fontSize: 11, textTransform: "uppercase", fontWeight: 700 }}>Timeline</div>
          <div style={{ marginTop: 3 }}>In {fmtTime(a.check_in_at)} @ ({fmtCoord(a.check_in_lat)}, {fmtCoord(a.check_in_lng)})</div>
          <div>Out {fmtTime(a.check_out_at)} @ ({fmtCoord(a.check_out_lat)}, {fmtCoord(a.check_out_lng)})</div>
          <div className="muted">Total km: {a.total_km}</div>
        </div>
        <div>
          <div className="muted" style={{ fontSize: 11, textTransform: "uppercase", fontWeight: 700 }}>Approval trail</div>
          <div style={{ marginTop: 3 }}><span className={`badge ${badge(a.approval === "none" ? "approved" : a.approval)}`}>{a.approval.replace(/_/g, " ")}</span></div>
          {a.lead_approver && <div className="muted" style={{ marginTop: 3 }}>Lead: {a.lead_approver}</div>}
          {a.hr_approver && <div className="muted">HR: {a.hr_approver}</div>}
          {a.approval_remarks && <div className="muted" style={{ fontStyle: "italic" }}>“{a.approval_remarks}”</div>}
        </div>
        <div>
          <div className="muted" style={{ fontSize: 11, textTransform: "uppercase", fontWeight: 700 }}>Shift evaluation</div>
          <div style={{ marginTop: 3 }}><span className={`badge ${a.attendance_status === "present" ? "green" : a.attendance_status === "open" ? "blue" : "amber"}`}>{a.attendance_status.replaceAll("_", " ")}</span></div>
          <div className="muted" style={{ marginTop: 3 }}>Shift: {a.shift_key ?? "legacy record"}{!a.is_working_day ? " · non-working day" : ""}</div>
          <div className="muted">Late: {a.late_minutes} min · Early exit: {a.early_exit_minutes} min</div>
          <div className="muted">Gross: {a.gross_hours?.toFixed(2) ?? "—"} h · Net: {a.net_hours?.toFixed(2) ?? "—"} h</div>
          {a.scheduled_start_at && <div className="muted">Schedule: {fmtTime(a.scheduled_start_at)}–{fmtTime(a.scheduled_end_at)}</div>}
        </div>
      </div>
      {actions && <div style={{ marginTop: 12, display: "grid", gap: 10 }}>
        <textarea rows={2} aria-label="Approval remarks" placeholder={`Remarks for your ${stage === "pending_lead" ? "lead" : "HR"} decision (optional)`} value={remarks[a.id] ?? ""} onChange={(e) => setRemarks({ ...remarks, [a.id]: e.target.value })} />
        <div style={{ display: "flex", gap: 10 }}>
          <button className="small" disabled={busyId === a.id} onClick={() => decide(a, "approve")}>{busyId === a.id ? "Working…" : "Approve"}</button>
          <button className="small danger" disabled={busyId === a.id} onClick={() => decide(a, "reject")}>Reject</button>
        </div>
      </div>}
    </div>
  );

  const table = (list: AttRow[], actions: boolean) => {
    const selected = list.find((record) => record.id === expanded);
    return <>
      <DataGrid
        label={actions ? "Attendance awaiting approval" : "Attendance records"}
        rows={list}
        rowKey={(record) => record.id}
        empty="No records."
        height={360}
        compact
        showToolbar={!actions}
        onRowClick={(record) => setExpanded(expanded === record.id ? null : record.id)}
        columns={[
          { key: "day", header: "Date", render: (record) => fmtDay(record.day) },
          { key: "user_name", header: "Employee" },
          { key: "work_mode", header: "Mode", value: (record) => modeLabel(record.work_mode), render: (record) => <span className={`badge ${modeBadge(record.work_mode)}`}>{modeLabel(record.work_mode)}</span> },
          { key: "work_description", header: "Description", value: (record) => record.work_description ?? "", render: (record) => record.work_description ?? "—", minWidth: 200 },
          { key: "check_in_at", header: "In", render: (record) => fmtTime(record.check_in_at), width: 100 },
          { key: "check_out_at", header: "Out", render: (record) => fmtTime(record.check_out_at), width: 100 },
          { key: "total_km", header: "Km", width: 90 },
          { key: "approval", header: "Approval", render: (record) => <span className={`badge ${badge(record.approval === "none" ? "approved" : record.approval)}`}>{record.approval.replace(/_/g, " ")}</span> },
          { key: "actions", header: "", hide: !actions, render: (record) => <button className="small ghost" onClick={() => setExpanded(expanded === record.id ? null : record.id)}>{expanded === record.id ? "Close" : "Review"}</button>, sortable: false, filter: false, width: 100 },
        ]}
      />
      {selected && detail(selected, actions)}
    </>;
  };

  return (
    <>
      <div className="page-head">
        <h1>Attendance</h1>
        <div className="sub">
          Office days are geo-verified at check-in. WFH, site visits and on-duty (OD) days need a
          description and go through lead → HR approval.
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      {notice && <p className="badge green" style={{ marginBottom: 12 }}>{notice}</p>}

      <div className="stat-grid" style={{ marginBottom: 18 }}>
        {kpis.map((k) => (
          <div key={k.label} className="stat-card">
            <div className="value">{k.value}</div>
            <div className="label">{k.label}</div>
          </div>
        ))}
      </div>

      {canApprove && pending.length > 0 && (
        <>
          <h2>Pending your approval ({stage === "pending_lead" ? "lead review" : "HR review"}) — {pending.length}</h2>
          {table(pending, true)}
        </>
      )}

      <h2 style={{ marginTop: 24 }}>Records</h2>
      <div className="toolbar">
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} title="From date" />
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} title="To date" />
        <select value={modeFilter} onChange={(e) => setModeFilter(e.target.value)}>
          <option value="">All modes</option>
          {modes.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
        </select>
        <select value={approvalFilter} onChange={(e) => setApprovalFilter(e.target.value)}>
          <option value="">Any approval</option>
          <option value="pending_lead">Pending lead</option>
          <option value="pending_hr">Pending HR</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
        {canApprove && (
          <select value={userFilter} onChange={(e) => setUserFilter(e.target.value)}>
            <option value="">All employees</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        )}
        <button onClick={load}>Apply</button>
      </div>
      {table(rows, false)}
      <p className="muted" style={{ marginTop: 10 }}>Click a row to see the full description, GPS trail and approval chain.</p>
    </>
  );
}
