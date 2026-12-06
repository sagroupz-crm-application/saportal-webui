"use client";

import { useEffect, useMemo, useState } from "react";
import { api, badge, getUser } from "@/lib/api";
import { useSettings, attendanceLabel } from "@/lib/settings";
import Drawer from "@/components/Drawer";
import DataGrid from "@/components/grid/DataGrid";
import { CustomFieldsInput, CustomFieldsView, type CustomFieldValues } from "@/components/CustomFields";
import BulkImportAction from "@/components/BulkImportAction";
import { holidaysImport, leavePoliciesImport } from "@/lib/bulk-import-configs";

type Balance = { type_id: string; name: string; code: string; accrued: number; carried: number; used: number; reserved: number; available: number };
type LeaveType = {
  id: string; name: string; code: string; accrual_per_year: number;
  carry_forward: boolean; max_carry: number; is_active: boolean;
  accrual_mode: "monthly" | "annual"; notice_days: number; min_days: number;
  max_consecutive_days?: number | null; allow_negative: boolean;
  working_days: number[]; session_options: string[];
};
type Holiday = { id: string; day: string; name: string; is_optional: boolean };
type Request = {
  id: string; user_id: string; user_name: string; employee_code?: string;
  leave_type_id: string; leave_type: string; type_code: string; from_day: string; to_day: string;
  session: string; days: number; reason?: string; status: string;
  lead_approver?: string; hr_approver?: string; remarks?: string; workflow_step: number;
  custom_fields?: CustomFieldValues; workflow_instance_id?: string; workflow_state?: string;
};
type Regularization = {
  id: string; user_id: string; user_name: string; employee_code?: string;
  day: string; check_in_at?: string; check_out_at?: string; work_mode: string;
  reason?: string; status: string; lead_approver?: string; hr_approver?: string; remarks?: string;
};
type Opt = { id: string; name: string };
type PolicyForm = {
  name: string; code: string; accrual_per_year: string; carry_forward: boolean;
  max_carry: string; accrual_mode: "monthly" | "annual"; notice_days: string;
  min_days: string; max_consecutive_days: string; allow_negative: boolean;
  working_days: number[]; session_options: string[];
};

const APPROVERS = ["super_admin", "hr_admin", "manager", "lead"];
const MASTER_ROLES = ["super_admin", "hr_admin", "manager"];
const SESSIONS = [{ key: "full", label: "Full day" }, { key: "first_half", label: "First half" }, { key: "second_half", label: "Second half" }];
const WEEKDAYS = [{ n: 1, label: "Mon" }, { n: 2, label: "Tue" }, { n: 3, label: "Wed" }, { n: 4, label: "Thu" }, { n: 5, label: "Fri" }, { n: 6, label: "Sat" }, { n: 7, label: "Sun" }];
const FALLBACK_MODES = [{ key: "office", label: "Office" }, { key: "wfh", label: "Work from home" }, { key: "site_visit", label: "Site visit" }, { key: "od", label: "On duty (OD)" }];
const EMPTY_POLICY: PolicyForm = { name: "", code: "", accrual_per_year: "12", carry_forward: false, max_carry: "0", accrual_mode: "monthly", notice_days: "0", min_days: "0.5", max_consecutive_days: "", allow_negative: false, working_days: [1, 2, 3, 4, 5, 6], session_options: ["full", "first_half", "second_half"] };
const fmtDay = (s?: string) => s ? new Date(s).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
const fmtDT = (s?: string) => s ? new Date(s).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
const today = () => new Date().toISOString().slice(0, 10);

export default function LeavesPage() {
  const settings = useSettings();
  const sessions = settings.leave_sessions?.length ? settings.leave_sessions : SESSIONS;
  const modes = settings.attendance_modes?.length ? settings.attendance_modes : FALLBACK_MODES;
  const me = getUser();
  const canApprove = APPROVERS.includes(me?.role ?? "");
  const canManage = MASTER_ROLES.includes(me?.role ?? "");

  const [tab, setTab] = useState<"requests" | "holidays" | "types">("requests");
  const [balances, setBalances] = useState<Balance[]>([]);
  const [types, setTypes] = useState<LeaveType[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [rows, setRows] = useState<Request[]>([]);
  const [regs, setRegs] = useState<Regularization[]>([]);
  const [pendingReqs, setPendingReqs] = useState<Request[]>([]);
  const [pendingRegs, setPendingRegs] = useState<Regularization[]>([]);
  const [pendingStage, setPendingStage] = useState("");
  const [users, setUsers] = useState<Opt[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // filters
  const [statusFilter, setStatusFilter] = useState("");
  const [userFilter, setUserFilter] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [year, setYear] = useState(new Date().getFullYear().toString());

  // drawers
  const [drawer, setDrawer] = useState<"leave" | "reg" | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [remarks, setRemarks] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  // leave form
  const [fType, setFType] = useState("");
  const [fFrom, setFFrom] = useState(today());
  const [fTo, setFTo] = useState(today());
  const [fSession, setFSession] = useState("full");
  const [fReason, setFReason] = useState("");
  const [fCustomFields, setFCustomFields] = useState<CustomFieldValues>({});
  const [editingRequest, setEditingRequest] = useState<Request | null>(null);

  // regularization form
  const [gDay, setGDay] = useState(today());
  const [gIn, setGIn] = useState("");
  const [gOut, setGOut] = useState("");
  const [gMode, setGMode] = useState("office");
  const [gReason, setGReason] = useState("");

  // Full leave-policy editor (create or update).
  const [policyForm, setPolicyForm] = useState<PolicyForm>(EMPTY_POLICY);
  const [editingType, setEditingType] = useState<LeaveType | null>(null);
  const [typeDrawer, setTypeDrawer] = useState(false);

  // holiday form (HR)
  const [hDay, setHDay] = useState(today());
  const [hName, setHName] = useState("");
  const [hOptional, setHOptional] = useState(false);

  async function loadBalances() {
    const uid = canApprove && userFilter ? `?user_id=${userFilter}` : "";
    const r = await api<{ data: Balance[] }>(`/api/v1/leaves/balances${uid}`);
    setBalances(r.data);
  }
  async function loadTypes() {
    const r = await api<{ data: LeaveType[] }>(`/api/v1/leaves/types${canManage ? "?all=1" : ""}`);
    setTypes(r.data);
    if (!fType && r.data.length) setFType(r.data[0].id);
  }
  async function loadHolidays() {
    const r = await api<{ data: Holiday[] }>(`/api/v1/leaves/holidays?year=${year}`);
    setHolidays(r.data);
  }
  async function load() {
    try {
      const p = new URLSearchParams();
      if (statusFilter) p.set("status", statusFilter);
      if (userFilter) p.set("user_id", userFilter);
      if (from) p.set("from", from);
      if (to) p.set("to", to);
      const r = await api<{ data: Request[] }>(`/api/v1/leaves/requests?${p}`);
      setRows(r.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed to load");
    }
  }
  async function loadRegs() {
    try {
      const r = await api<{ data: Regularization[] }>("/api/v1/leaves/regularizations");
      setRegs(r.data);
    } catch { /* older token scopes */ }
  }
  async function loadPending() {
    try {
      const r = await api<{ stage: string; requests: Request[]; regularizations: Regularization[] }>(
        "/api/v1/leaves/pending");
      setPendingReqs(r.requests);
      setPendingRegs(r.regularizations);
      setPendingStage(r.stage);
    } catch { /* no inbox access */ }
  }

  useEffect(() => {
    load();
    loadRegs();
    loadPending();
    loadTypes();
    loadHolidays();
    api<{ data: Opt[] }>("/api/v1/users?limit=500").then((r) => setUsers(r.data)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadBalances().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userFilter]);

  useEffect(() => {
    loadHolidays().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year]);

  function openSentBackRequest(request: Request) {
    if (request.user_id !== me?.id || request.workflow_state !== "sent_back") return;
    setEditingRequest(request);
    setFType(request.leave_type_id);
    setFFrom(request.from_day.slice(0, 10));
    setFTo(request.to_day.slice(0, 10));
    setFSession(request.session);
    setFReason(request.reason ?? "");
    setFCustomFields(request.custom_fields ?? {});
    setDrawer("leave");
  }

  function openNewLeave() {
    setEditingRequest(null);
    setFFrom(today()); setFTo(today()); setFSession("full"); setFReason(""); setFCustomFields({});
    setDrawer("leave");
  }

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("edit");
    if (!id || !rows.length) return;
    window.history.replaceState({}, "", window.location.pathname);
    const request = rows.find((row) => row.id === id && row.workflow_state === "sent_back");
    if (request) openSentBackRequest(request);
    else setError("The sent-back leave request was not found or is no longer editable.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);

  async function submitLeave() {
    setError(null);
    setBusyId("leave-form");
    try {
      const r = await api<{ days: number }>(editingRequest ? `/api/v1/leaves/requests/${editingRequest.id}` : "/api/v1/leaves/requests", {
        method: editingRequest ? "PATCH" : "POST",
        body: JSON.stringify({
          leave_type_id: fType, from_day: fFrom, to_day: fTo,
          session: fSession, reason: fReason, custom_fields: fCustomFields,
        }),
      });
      setNotice(editingRequest
        ? `Changes saved — ${r.days} day(s). Resubmit from Workflows → My requests when ready.`
        : `Leave applied — ${r.days} day(s), sent for approval.`);
      setDrawer(null);
      setEditingRequest(null);
      setFReason("");
      setFCustomFields({});
      load();
      loadPending();
      loadBalances();
    } catch (e) {
      setError(e instanceof Error ? e.message : editingRequest ? "update failed" : "apply failed");
    } finally {
      setBusyId(null);
    }
  }

  async function submitReg() {
    setError(null);
    try {
      const iso = (s: string, day: string) => (s ? `${day}T${s}:00` : null);
      await api("/api/v1/leaves/regularizations", {
        method: "POST",
        body: JSON.stringify({
          day: gDay,
          check_in_at: iso(gIn, gDay),
          check_out_at: iso(gOut, gDay),
          work_mode: gMode,
          reason: gReason,
        }),
      });
      setNotice("Regularization filed — sent for approval.");
      setDrawer(null);
      setGReason("");
      loadRegs();
      loadPending();
    } catch (e) {
      setError(e instanceof Error ? e.message : "submit failed");
    }
  }

  async function cancelRequest(id: string) {
    try {
      await api(`/api/v1/leaves/requests/${id}/cancel`, { method: "POST" });
      setNotice("Request cancelled.");
      load();
      loadBalances();
    } catch (e) {
      setError(e instanceof Error ? e.message : "cancel failed");
    }
  }

  async function decide(kind: "requests" | "regularizations", id: string, action: "approve" | "reject", workflowStep = 0) {
    setBusyId(id);
    try {
      const tier = pendingStage === "pending_lead" ? "lead" : "hr";
      const path = kind === "requests" && workflowStep > 0
        ? `/api/v1/leaves/requests/${id}/workflow`
        : `/api/v1/leaves/${kind}/${id}/${tier}`;
      await api(path, { method: "POST", body: JSON.stringify({ action, remarks: remarks[id] || null }) });
      setNotice(action === "approve" ? "Approved and routed to the next step, if configured." : "Rejected.");
      setExpanded(null); loadPending(); load(); loadRegs();
    } catch (e) { setError(e instanceof Error ? e.message : "decision failed"); }
    finally { setBusyId(null); }
  }

  function openType(t?: LeaveType) {
    setEditingType(t ?? null);
    setPolicyForm(t ? {
      name: t.name, code: t.code, accrual_per_year: String(t.accrual_per_year),
      carry_forward: t.carry_forward, max_carry: String(t.max_carry), accrual_mode: t.accrual_mode,
      notice_days: String(t.notice_days), min_days: String(t.min_days),
      max_consecutive_days: t.max_consecutive_days == null ? "" : String(t.max_consecutive_days),
      allow_negative: t.allow_negative, working_days: t.working_days ?? [1, 2, 3, 4, 5, 6],
      session_options: t.session_options ?? ["full", "first_half", "second_half"],
    } : EMPTY_POLICY);
    setTypeDrawer(true);
  }
  async function saveType(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api(editingType ? `/api/v1/leaves/types/${editingType.id}` : "/api/v1/leaves/types", {
        method: editingType ? "PATCH" : "POST",
        body: JSON.stringify({
          name: policyForm.name, code: policyForm.code,
          accrual_per_year: Number(policyForm.accrual_per_year) || 0,
          carry_forward: policyForm.carry_forward, max_carry: Number(policyForm.max_carry) || 0,
          accrual_mode: policyForm.accrual_mode, notice_days: Number(policyForm.notice_days) || 0,
          min_days: Number(policyForm.min_days) || 0,
          max_consecutive_days: policyForm.max_consecutive_days ? Number(policyForm.max_consecutive_days) : null,
          clear_max_consecutive_days: editingType !== null && !policyForm.max_consecutive_days,
          allow_negative: policyForm.allow_negative, working_days: policyForm.working_days,
          session_options: policyForm.session_options,
        }),
      });
      setNotice(editingType ? "Leave policy updated." : "Leave policy created.");
      setTypeDrawer(false); loadTypes();
    } catch (e) { setError(e instanceof Error ? e.message : "save failed"); }
  }

  async function toggleType(t: LeaveType) {
    try {
      await api(`/api/v1/leaves/types/${t.id}/toggle`, { method: "POST" });
      loadTypes();
    } catch (e) {
      setError(e instanceof Error ? e.message : "toggle failed");
    }
  }

  async function createHoliday() {
    try {
      await api("/api/v1/leaves/holidays", {
        method: "POST",
        body: JSON.stringify({ day: hDay, name: hName, is_optional: hOptional }),
      });
      setNotice("Holiday added.");
      setHName("");
      loadHolidays();
    } catch (e) {
      setError(e instanceof Error ? e.message : "add failed");
    }
  }

  async function deleteHoliday(id: string) {
    try {
      await api(`/api/v1/leaves/holidays/${id}`, { method: "DELETE" });
      loadHolidays();
    } catch (e) {
      setError(e instanceof Error ? e.message : "delete failed");
    }
  }

  const kpis = useMemo(
    () => [
      { label: "Current-year accrual", value: balances.reduce((s, b) => s + b.accrued, 0).toFixed(1) },
      { label: "Carried forward", value: balances.reduce((s, b) => s + (b.carried || 0), 0).toFixed(1) },
      { label: "Used", value: balances.reduce((s, b) => s + b.used, 0).toFixed(1) },
      { label: "Reserved", value: balances.reduce((s, b) => s + (b.reserved || 0), 0).toFixed(1) },
      { label: "Available", value: balances.reduce((s, b) => s + b.available, 0).toFixed(1) },
      { label: "Pending requests", value: rows.filter((r) => r.status.startsWith("pending")).length },
    ],
    [balances, rows],
  );

  const pendingTotal = pendingReqs.length + pendingRegs.length;

  const reviewBox = (kind: "requests" | "regularizations", id: string, workflowStep = 0) => (
    <div style={{ marginTop: 12, display: "grid", gap: 10 }}>
      <textarea rows={2} placeholder={workflowStep ? `Remarks for workflow step ${workflowStep} (optional)` : "Decision remarks (optional)"} value={remarks[id] ?? ""} onChange={(e) => setRemarks({ ...remarks, [id]: e.target.value })} />
      <div style={{ display: "flex", gap: 10 }}>
        <button className="small" disabled={busyId === id} onClick={() => decide(kind, id, "approve", workflowStep)}>{busyId === id ? "Working…" : "Approve"}</button>
        <button className="small danger" disabled={busyId === id} onClick={() => decide(kind, id, "reject", workflowStep)}>Reject</button>
      </div>
    </div>
  );

  const drawerPanel = (
    <div
      style={{
        position: "fixed", top: 0, right: 0, bottom: 0, width: "min(560px, 50vw)",
        background: "#fff", boxShadow: "-8px 0 24px rgba(15,23,42,.15)",
        zIndex: 60, padding: 24, overflowY: "auto",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>{drawer === "leave" ? editingRequest ? "Revise sent-back leave" : "Apply for leave" : "Attendance regularization"}</h2>
        <button className="small ghost" onClick={() => { setDrawer(null); setEditingRequest(null); }}>Close</button>
      </div>

      {drawer === "leave" && (
        <div style={{ display: "grid", gap: 12 }}>
          <label>
            <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Leave type</div>
            <select value={fType} onChange={(e) => setFType(e.target.value)} style={{ width: "100%" }}>
              {types.filter((t) => t.is_active).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.code}) — {t.accrual_per_year}/yr
                </option>
              ))}
            </select>
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <label>
              <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>From</div>
              <input type="date" value={fFrom} onChange={(e) => setFFrom(e.target.value)} style={{ width: "100%" }} />
            </label>
            <label>
              <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>To</div>
              <input type="date" value={fTo} onChange={(e) => setFTo(e.target.value)} style={{ width: "100%" }} />
            </label>
          </div>
          <label>
            <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Session</div>
            <select value={fSession} onChange={(e) => setFSession(e.target.value)} style={{ width: "100%" }}>
              {sessions.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </label>
          <label>
            <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Reason</div>
            <textarea rows={3} value={fReason} onChange={(e) => setFReason(e.target.value)}
              placeholder="Why do you need this leave?" style={{ width: "100%" }} />
          </label>
          <CustomFieldsInput entity="leave_request" value={fCustomFields} onChange={setFCustomFields} />
          <p className="muted" style={{ margin: 0, fontSize: 12 }}>
            Days are calculated from the selected policy&apos;s working weekdays and sessions;
            company holidays are excluded. Approval follows your workspace workflow.
            {editingRequest && " Saving does not resubmit automatically; review the approver's comment, save, then use Workflows → My requests → Resubmit."}
          </p>
          <button onClick={submitLeave} disabled={busyId === "leave-form" || !fType || !fFrom || !fTo}>{busyId === "leave-form" ? "Saving…" : editingRequest ? "Save changes" : "Submit for approval"}</button>
        </div>
      )}

      {drawer === "reg" && (
        <div style={{ display: "grid", gap: 12 }}>
          <label>
            <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Date to fix</div>
            <input type="date" value={gDay} onChange={(e) => setGDay(e.target.value)} style={{ width: "100%" }} />
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <label>
              <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Check-in time</div>
              <input type="time" value={gIn} onChange={(e) => setGIn(e.target.value)} style={{ width: "100%" }} />
            </label>
            <label>
              <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Check-out time</div>
              <input type="time" value={gOut} onChange={(e) => setGOut(e.target.value)} style={{ width: "100%" }} />
            </label>
          </div>
          <label>
            <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Work mode</div>
            <select value={gMode} onChange={(e) => setGMode(e.target.value)} style={{ width: "100%" }}>
              {modes.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
            </select>
          </label>
          <label>
            <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Reason</div>
            <textarea rows={3} value={gReason} onChange={(e) => setGReason(e.target.value)}
              placeholder="e.g. Forgot to check in — was at the client site" style={{ width: "100%" }} />
          </label>
          <button onClick={submitReg} disabled={!gDay || !gReason}>Submit for approval</button>
        </div>
      )}
    </div>
  );

  return (
    <>
      <div className="page-head">
        <h1>Leaves & Holidays</h1>
        <div className="sub">
          Balances and request validation follow each leave policy. Approval routing uses the
          workspace workflow; attendance fixes use the regularization process.
        </div>
        <div style={{ marginTop: 12, display: "flex", gap: 10 }}>
          <button onClick={openNewLeave}>Apply leave</button>
          <button className="ghost" onClick={() => setDrawer("reg")}>Regularize attendance</button>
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

      <div style={{ display: "flex", gap: 18, flexWrap: "wrap", marginBottom: 18 }}>
        {balances.map((b) => (
          <div key={b.type_id} className="stat-card" style={{ minWidth: 180, flex: "1 1 180px" }}>
            <div className="label">{b.name} ({b.code})</div>
            <div className="value" style={{ fontSize: 22 }}>{b.available}</div>
            <div className="muted" style={{ fontSize: 12 }}>
              {b.used} used · {b.accrued} current-year{(b.carried || 0) > 0 ? ` + ${b.carried} carried` : ""}{(b.reserved || 0) > 0 ? ` · ${b.reserved} reserved` : ""}
            </div>
            <div style={{ marginTop: 6, height: 6, background: "#e2e8f0", borderRadius: 3 }}>
              <div style={{
                height: 6, borderRadius: 3,
                width: `${b.accrued + (b.carried || 0) > 0 ? Math.min(100, (b.used / (b.accrued + (b.carried || 0))) * 100) : 0}%`,
                background: b.used / Math.max(b.accrued + (b.carried || 0), 1) > 0.8 ? "#dc2626" : "#2563eb",
              }} />
            </div>
          </div>
        ))}
      </div>

      {pendingTotal > 0 && (
        <>
          <h2>Pending your approval — {pendingTotal}</h2>
          {pendingReqs.length > 0 && <>
            <h3>Leave requests</h3>
            <DataGrid label="Leave requests awaiting approval" rows={pendingReqs} rowKey={(a) => a.id} showToolbar enterpriseFeatures onRowClick={(a) => setExpanded(expanded === a.id ? null : a.id)} columns={[
              { key: "user_name", header: "Employee", minWidth: 190, render: (a) => <>{a.user_name}{a.employee_code ? <span className="muted"> · {a.employee_code}</span> : null}</> },
              { key: "leave_type", header: "Kind", render: (a) => <span className="badge blue">{a.leave_type}</span> },
              { key: "from_day", header: "Dates", minWidth: 245, value: (a) => a.from_day, render: (a) => <>{fmtDay(a.from_day)} → {fmtDay(a.to_day)} <span className="muted">({a.session.replace(/_/g, " ")})</span></> },
              { key: "days", header: "Days", aggFunc: "sum" },
              { key: "reason", header: "Reason", minWidth: 230, render: (a) => <><span className="muted">{a.reason ?? "—"}</span><CustomFieldsView entity="leave_request" values={a.custom_fields} /></> },
              { key: "actions", header: "Actions", sortable: false, filter: false, render: (a) => <button className="small ghost" onClick={() => setExpanded(expanded === a.id ? null : a.id)}>{expanded === a.id ? "Close" : "Review"}</button> },
            ]} />
            {pendingReqs.filter((a) => expanded === a.id).map((a) => <section className="app-grid-detail-panel" key={a.id}><div className="muted">{a.user_name} requests {a.leave_type} from {fmtDay(a.from_day)} to {fmtDay(a.to_day)} ({a.days} day(s)). Reason: {a.reason ?? "—"}</div>{reviewBox("requests", a.id, a.workflow_step)}</section>)}
          </>}
          {pendingRegs.length > 0 && <>
            <h3>Attendance regularizations</h3>
            <DataGrid label="Regularizations awaiting approval" rows={pendingRegs} rowKey={(g) => g.id} showToolbar enterpriseFeatures onRowClick={(g) => setExpanded(expanded === g.id ? null : g.id)} columns={[
              { key: "user_name", header: "Employee", minWidth: 190, render: (g) => <>{g.user_name}{g.employee_code ? <span className="muted"> · {g.employee_code}</span> : null}</> },
              { key: "work_mode", header: "Kind", minWidth: 210, value: (g) => attendanceLabel(settings, g.work_mode), render: (g) => <span className="badge gray">Regularization · {attendanceLabel(settings, g.work_mode)}</span> },
              { key: "day", header: "Date", value: (g) => g.day, render: (g) => fmtDay(g.day) },
              { key: "reason", header: "Reason", minWidth: 230, render: (g) => <span className="muted">{g.reason ?? "—"}</span> },
              { key: "actions", header: "Actions", sortable: false, filter: false, render: (g) => <button className="small ghost" onClick={() => setExpanded(expanded === g.id ? null : g.id)}>{expanded === g.id ? "Close" : "Review"}</button> },
            ]} />
            {pendingRegs.filter((g) => expanded === g.id).map((g) => <section className="app-grid-detail-panel" key={g.id}><div className="muted">{g.user_name} regularizes {fmtDay(g.day)} as {attendanceLabel(settings, g.work_mode)}: in {fmtDT(g.check_in_at)}, out {fmtDT(g.check_out_at)}. Reason: {g.reason ?? "—"}</div>{reviewBox("regularizations", g.id)}</section>)}
          </>}
        </>
      )}

      <div className="toolbar" style={{ marginTop: 24 }}>
        <button className={tab === "requests" ? "" : "ghost"} onClick={() => setTab("requests")}>Requests</button>
        <button className={tab === "holidays" ? "" : "ghost"} onClick={() => setTab("holidays")}>Holidays {year}</button>
        {canManage && (
          <button className={tab === "types" ? "" : "ghost"} onClick={() => setTab("types")}>Leave types</button>
        )}
      </div>

      {tab === "requests" && (
        <>
          <div className="toolbar">
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} title="From date" />
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} title="To date" />
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">Any status</option>
              <option value="pending_lead">Pending lead</option>
              <option value="pending_hr">Pending HR</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="cancelled">Cancelled</option>
            </select>
            {canApprove && (
              <select value={userFilter} onChange={(e) => setUserFilter(e.target.value)}>
                <option value="">All employees</option>
                {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            )}
            <button onClick={load}>Apply</button>
          </div>
          <DataGrid label="Leave requests" rows={rows} rowKey={(a) => a.id} showToolbar enterpriseFeatures enableCharts pagination={rows.length > 25} empty="No requests." columns={[
            { key: "user_name", header: "Employee", minWidth: 170 }, { key: "leave_type", header: "Type" },
            { key: "from_day", header: "Dates", minWidth: 250, value: (a) => a.from_day, render: (a) => <>{fmtDay(a.from_day)} → {fmtDay(a.to_day)} <span className="muted">({a.session.replace(/_/g, " ")})</span></> },
            { key: "days", header: "Days", aggFunc: "sum" },
            { key: "reason", header: "Reason", minWidth: 230, render: (a) => <><span className="muted">{a.reason ?? "—"}</span><CustomFieldsView entity="leave_request" values={a.custom_fields} /></> },
            { key: "status", header: "Status", minWidth: 160, value: (a) => a.workflow_state ?? a.status, render: (a) => <><span className={`badge ${badge(a.workflow_state ?? a.status)}`}>{(a.workflow_state ?? a.status).replace(/_/g, " ")}</span>{a.status === "rejected" && a.remarks && <div className="muted" style={{ fontSize: 11 }}>{a.remarks}</div>}</> },
            { key: "actions", header: "Actions", sortable: false, filter: false, minWidth: 140, render: (a) => <>{a.workflow_state === "sent_back" && a.user_id === me?.id && <button className="small" onClick={() => openSentBackRequest(a)}>Revise</button>}{(a.status === "pending_lead" || a.status === "pending_hr") && !a.workflow_state && a.user_id === me?.id && <button className="small ghost danger" onClick={() => cancelRequest(a.id)}>Cancel</button>}</> },
          ]} />

          <h2 style={{ marginTop: 24 }}>Attendance regularizations</h2>
          <DataGrid label="Attendance regularizations" rows={regs} rowKey={(g) => g.id} showToolbar enterpriseFeatures pagination={regs.length > 25} empty="No regularizations." columns={[
            { key: "user_name", header: "Employee", minWidth: 170 },
            { key: "day", header: "Date", value: (g) => g.day, render: (g) => fmtDay(g.day) },
            { key: "work_mode", header: "Mode", value: (g) => attendanceLabel(settings, g.work_mode), render: (g) => attendanceLabel(settings, g.work_mode) },
            { key: "check_in_at", header: "In", minWidth: 150, render: (g) => fmtDT(g.check_in_at) },
            { key: "check_out_at", header: "Out", minWidth: 150, render: (g) => fmtDT(g.check_out_at) },
            { key: "reason", header: "Reason", minWidth: 230, render: (g) => <span className="muted">{g.reason ?? "—"}</span> },
            { key: "status", header: "Status", render: (g) => <span className={`badge ${badge(g.status)}`}>{g.status.replace(/_/g, " ")}</span> },
          ]} />
        </>
      )}

      {tab === "holidays" && (
        <>
          {canManage && (
            <div className="toolbar">
              <input type="date" value={hDay} onChange={(e) => setHDay(e.target.value)} />
              <input type="text" placeholder="Holiday name" value={hName} onChange={(e) => setHName(e.target.value)} style={{ minWidth: 220 }} />
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input type="checkbox" checked={hOptional} onChange={(e) => setHOptional(e.target.checked)} />
                Optional
              </label>
              <button onClick={createHoliday} disabled={!hDay || !hName}>Add holiday</button>
              <BulkImportAction config={holidaysImport(holidays)} onComplete={loadHolidays} />
              <select value={year} onChange={(e) => setYear(e.target.value)}>
                {["2025", "2026", "2027"].map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
          )}
          <DataGrid label={`Holidays ${year}`} rows={holidays} rowKey={(h) => h.id} showToolbar enterpriseFeatures empty={`No holidays in ${year}.`} columns={[
            { key: "day", header: "Date", value: (h) => h.day, render: (h) => fmtDay(h.day) },
            { key: "name", header: "Holiday", minWidth: 250 },
            { key: "is_optional", header: "Type", value: (h) => h.is_optional ? "Optional" : "Company holiday", render: (h) => <span className={`badge ${h.is_optional ? "blue" : "green"}`}>{h.is_optional ? "Optional" : "Company holiday"}</span> },
            { key: "actions", header: "Actions", sortable: false, filter: false, hide: !canManage, render: (h) => <button className="small ghost danger" onClick={() => deleteHoliday(h.id)}>Remove</button> },
          ]} />
        </>
      )}

      {tab === "types" && canManage && (
        <>
          <div className="toolbar">
            <span className="muted">Each policy controls accrual, eligibility rules, working days and allowed sessions.</span>
            <BulkImportAction config={leavePoliciesImport(types)} onComplete={loadTypes} />
            <button onClick={() => openType()}>+ Add leave policy</button>
          </div>
          <DataGrid label="Leave policies" rows={types} rowKey={(t) => t.id} showToolbar enterpriseFeatures enableCharts empty="No leave policies configured." columns={[
            { key: "code", header: "Code", render: (t) => <b>{t.code}</b> },
            { key: "name", header: "Name", minWidth: 220, render: (t) => <>{t.name}{t.carry_forward ? <div className="muted" style={{ fontSize: 11 }}>Carry forward up to {t.max_carry} days</div> : null}</> },
            { key: "accrual_per_year", header: "Accrual", minWidth: 165, aggFunc: "sum", render: (t) => <>{t.accrual_per_year} days / year<div className="muted" style={{ fontSize: 11 }}>{t.accrual_mode} credit</div></> },
            { key: "notice_days", header: "Notice", render: (t) => `${t.notice_days} day(s)` },
            { key: "min_days", header: "Duration", minWidth: 200, value: (t) => t.min_days, render: (t) => <>Min {t.min_days}<div className="muted" style={{ fontSize: 11 }}>{t.max_consecutive_days ? `Max ${t.max_consecutive_days} consecutive` : "No consecutive limit"}</div></> },
            { key: "working_days", header: "Working days", minWidth: 210, value: (t) => WEEKDAYS.filter((d) => t.working_days?.includes(d.n)).map((d) => d.label).join(", "), render: (t) => WEEKDAYS.filter((d) => t.working_days?.includes(d.n)).map((d) => d.label).join(", ") || "—" },
            { key: "session_options", header: "Sessions", minWidth: 230, value: (t) => sessions.filter((s) => t.session_options?.includes(s.key)).map((s) => s.label).join(", "), render: (t) => sessions.filter((s) => t.session_options?.includes(s.key)).map((s) => s.label).join(", ") || "—" },
            { key: "is_active", header: "Status", value: (t) => t.is_active ? "Active" : "Inactive", render: (t) => <span className={`badge ${t.is_active ? "green" : "gray"}`}>{t.is_active ? "Active" : "Inactive"}</span> },
            { key: "actions", header: "Actions", sortable: false, filter: false, minWidth: 210, render: (t) => <><button className="small ghost" onClick={() => openType(t)}>Configure</button> <button className="small ghost" onClick={() => toggleType(t)}>{t.is_active ? "Deactivate" : "Activate"}</button></> },
          ]} />
        </>
      )}

      <Drawer open={typeDrawer} title={editingType ? `Configure ${editingType.name}` : "Add leave policy"} onClose={() => setTypeDrawer(false)}>
        <form onSubmit={saveType}>
          <div className="field-row">
            <div className="field">
              <label>Policy name</label>
              <input required value={policyForm.name} onChange={(e) => setPolicyForm({ ...policyForm, name: e.target.value })} placeholder="e.g. Earned leave" />
            </div>
            <div className="field">
              <label>Unique code</label>
              <input required value={policyForm.code} onChange={(e) => setPolicyForm({ ...policyForm, code: e.target.value.toUpperCase() })} placeholder="EL" />
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label>Annual entitlement (days)</label>
              <input type="number" min="0" step="0.5" required value={policyForm.accrual_per_year} onChange={(e) => setPolicyForm({ ...policyForm, accrual_per_year: e.target.value })} />
            </div>
            <div className="field">
              <label>Credit frequency</label>
              <select value={policyForm.accrual_mode} onChange={(e) => setPolicyForm({ ...policyForm, accrual_mode: e.target.value as "monthly" | "annual" })}>
                <option value="monthly">Monthly</option>
                <option value="annual">Annual</option>
              </select>
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label>Advance notice (days)</label>
              <input type="number" min="0" required value={policyForm.notice_days} onChange={(e) => setPolicyForm({ ...policyForm, notice_days: e.target.value })} />
            </div>
            <div className="field">
              <label>Minimum request (days)</label>
              <input type="number" min="0" step="0.5" required value={policyForm.min_days} onChange={(e) => setPolicyForm({ ...policyForm, min_days: e.target.value })} />
            </div>
          </div>
          <div className="field">
            <label>Maximum consecutive days (optional)</label>
            <input type="number" min="1" step="1" value={policyForm.max_consecutive_days} onChange={(e) => setPolicyForm({ ...policyForm, max_consecutive_days: e.target.value })} placeholder="Leave blank for no limit" />
          </div>
          <div className="field">
            <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input type="checkbox" checked={policyForm.carry_forward} onChange={(e) => setPolicyForm({ ...policyForm, carry_forward: e.target.checked })} />
              Allow unused days to carry forward
            </label>
          </div>
          {policyForm.carry_forward && (
            <div className="field">
              <label>Maximum carry-forward days</label>
              <input type="number" min="0" step="0.5" required value={policyForm.max_carry} onChange={(e) => setPolicyForm({ ...policyForm, max_carry: e.target.value })} />
            </div>
          )}
          <div className="field">
            <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input type="checkbox" checked={policyForm.allow_negative} onChange={(e) => setPolicyForm({ ...policyForm, allow_negative: e.target.checked })} />
              Allow a negative leave balance
            </label>
          </div>
          <div className="field">
            <label>Working weekdays used to calculate leave</label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              {WEEKDAYS.map((d) => (
                <label key={d.n} style={{ display: "flex", gap: 5, alignItems: "center", minHeight: 36 }}>
                  <input type="checkbox" checked={policyForm.working_days.includes(d.n)} onChange={() => setPolicyForm({ ...policyForm, working_days: policyForm.working_days.includes(d.n) ? policyForm.working_days.filter((n) => n !== d.n) : [...policyForm.working_days, d.n].sort() })} />
                  {d.label}
                </label>
              ))}
            </div>
          </div>
          <div className="field">
            <label>Sessions employees may request</label>
            <div style={{ display: "grid", gap: 8 }}>
              {SESSIONS.map((s) => (
                <label key={s.key} style={{ display: "flex", gap: 8, alignItems: "center", minHeight: 36 }}>
                  <input type="checkbox" checked={policyForm.session_options.includes(s.key)} onChange={() => setPolicyForm({ ...policyForm, session_options: policyForm.session_options.includes(s.key) ? policyForm.session_options.filter((key) => key !== s.key) : [...policyForm.session_options, s.key] })} />
                  {s.label}
                </label>
              ))}
            </div>
          </div>
          <p className="muted">Holidays are excluded separately. Approval routing comes from the client&apos;s leave workflow configuration.</p>
          <div className="drawer-actions">
            <button type="button" className="ghost" onClick={() => setTypeDrawer(false)}>Cancel</button>
            <button type="submit" disabled={!policyForm.name.trim() || !policyForm.code.trim() || policyForm.working_days.length === 0 || policyForm.session_options.length === 0}>Save policy</button>
          </div>
        </form>
      </Drawer>

      {drawer && drawerPanel}
    </>
  );
}
