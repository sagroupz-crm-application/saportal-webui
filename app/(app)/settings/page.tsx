"use client";

import { useEffect, useState } from "react";
import { api, getUser } from "@/lib/api";
import { DEFAULT_SETTINGS, loadSettings, invalidateSettings, type ModeEntry, type OrgSettings, type Shift } from "@/lib/settings";
import { toast } from "@/lib/toast";
import { confirmDialog } from "@/components/Confirm";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import { useUnsavedChanges } from "@/components/admin/useUnsavedChanges";
import TerminologyPanel from "@/components/admin/TerminologyPanel";
import SalesApprovalMatrix from "@/components/admin/SalesApprovalMatrix";
import NumberSeriesPanel from "@/components/admin/NumberSeriesPanel";
import NotificationProviders from "@/components/admin/NotificationProviders";
import AIProviderSettings from "@/components/admin/AIProviderSettings";

const LABEL_SECTIONS: { key: keyof OrgSettings; title: string; hint: string; approvable?: boolean }[] = [
  { key: "attendance_modes", title: "Attendance modes", hint: "Check-in modes; selected modes require lead and HR approval.", approvable: true },
  { key: "visit_modes", title: "Visit modes", hint: "How a customer visit is logged." },
  { key: "vehicle_types", title: "Vehicle types", hint: "Used for per-kilometer reimbursement rates." },
  { key: "expense_types", title: "Expense types", hint: "Categories for claims and bills." },
  { key: "leave_sessions", title: "Leave sessions", hint: "Half-day options on leave requests." },
];
const WEEKDAYS = [{ n: 1, label: "Mon" }, { n: 2, label: "Tue" }, { n: 3, label: "Wed" }, { n: 4, label: "Thu" }, { n: 5, label: "Fri" }, { n: 6, label: "Sat" }, { n: 7, label: "Sun" }];
const grid: React.CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12 };
type Tab = "sales" | "attendance" | "timesheets" | "labels" | "terminology" | "numberSeries" | "notifications" | "ai";

export default function SettingsPage() {
  const me = getUser();
  const canEdit = ["super_admin", "hr_admin", "md"].includes(me?.role ?? "");
  const [s, setS] = useState<OrgSettings>(DEFAULT_SETTINGS);
  const [stages, setStages] = useState<{ id: string; name: string }[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("sales");
  const [baseline, setBaseline] = useState("");
  const changedCount = baseline ? (Object.keys(s) as (keyof OrgSettings)[]).filter((key) => JSON.stringify(s[key]) !== JSON.stringify((JSON.parse(baseline) as OrgSettings)[key])).length : 0;
  const dirty = loaded && changedCount > 0;
  useUnsavedChanges(dirty, `You changed ${changedCount} business-rule settings. Leave without saving?`);

  useEffect(() => {
    loadSettings(true).then((v) => { const copy = JSON.parse(JSON.stringify(v)) as OrgSettings; setS(copy); setBaseline(JSON.stringify(copy)); setLoaded(true); }).catch((e) => setError(e instanceof Error ? e.message : "Unable to load settings"));
    api<{ data: { id: string; name: string }[] }>("/api/v1/stage-master").then((r) => setStages(r.data)).catch(() => {});
  }, []);

  function setMode(listKey: keyof OrgSettings, i: number, patch: Partial<ModeEntry>) { setS((p) => ({ ...p, [listKey]: (p[listKey] as ModeEntry[]).map((m, j) => j === i ? { ...m, ...patch } : m) })); }
  function setShift(i: number, patch: Partial<Shift>) { setS((p) => ({ ...p, shifts: p.shifts.map((shift, j) => j === i ? { ...shift, ...patch } : shift) })); }

  async function save() {
    setError(null);
    if (!dirty) return;
    if (!s.work_week.working_days.length) { setError("Select at least one working day."); setTab("attendance"); return; }
    if (s.timesheet_policy.min_hours_per_day > s.timesheet_policy.max_hours_per_day) { setError("Timesheet minimum hours cannot exceed maximum hours."); setTab("timesheets"); return; }
    if (!await confirmDialog({ title: "Save business-rule changes?", message: `You changed ${changedCount} setting${changedCount === 1 ? "" : "s"}. New transactions will use these policies.`, impact: "Existing approvals, attendance records and historical transactions keep their original snapshots.", confirmLabel: "Save all changes" })) return;
    setBusy(true);
    try {
      await api("/api/v1/settings", { method: "PUT", body: JSON.stringify({
        approval_matrix: s.approval_matrix, sla_window_hours: s.sla_window_hours,
        attendance_modes: s.attendance_modes, visit_modes: s.visit_modes, vehicle_types: s.vehicle_types,
        expense_types: s.expense_types, leave_sessions: s.leave_sessions, work_week: s.work_week,
        shifts: s.shifts, timesheet_policy: s.timesheet_policy, opportunity_defaults: s.opportunity_defaults,
      }) });
      invalidateSettings(); setBaseline(JSON.stringify(s));
      toast.success("Business rules saved. New transactions now use these policies.");
    } catch (e) { setError(e instanceof Error ? e.message : "Save failed"); }
    finally { setBusy(false); }
  }

  if (!canEdit) return <div><AdminPageHeader group="Workspace setup" title="Business Rules" subtitle="Client-specific calendars, policies, labels and approval behavior." /><div className="error-banner">Your role does not have permission to change organization settings.</div></div>;

  return <div>
    <AdminPageHeader group="Workspace setup" title="Business Rules" subtitle="Client-specific calendars, policies, labels and approval behavior." action={tab !== "notifications" && tab !== "ai" ? <div className="page-actions"><span className="change-count" aria-live="polite">{dirty ? `${changedCount} changed` : "All changes saved"}</span><button disabled={busy || !loaded || !dirty} onClick={save}>{busy ? "Saving…" : "Save all changes"}</button></div> : undefined} />
    {error && <div className="error-banner">{error}<button className="link-button" onClick={() => setError(null)}>Dismiss</button></div>}
    {!loaded && <div className="empty-state">Loading business rules…</div>}
    {loaded && <>
      <div className="settings-tabs" role="tablist" aria-label="Business rule sections">
        {([["sales", "Sales approvals"], ["attendance", "Attendance & shifts"], ["timesheets", "Timesheets"], ["labels", "Labels & modes"], ["terminology", "Terminology"], ["numberSeries", "Number series"], ["notifications", "Notifications"], ["ai", "AI drafting"]] as [Tab, string][]).map(([key, label]) => <button type="button" role="tab" aria-selected={tab === key} className={tab === key ? "active" : ""} key={key} onClick={() => setTab(key)}>{label}</button>)}
      </div>
      <div hidden={tab !== "terminology"}><TerminologyPanel /></div>
      {tab === "numberSeries" && <NumberSeriesPanel />}
      {tab === "notifications" && <NotificationProviders />}
      {tab === "ai" && <AIProviderSettings />}

      {tab === "sales" && <>
        <SalesApprovalMatrix value={s.approval_matrix} onChange={(approval_matrix) => setS((current) => ({ ...current, approval_matrix }))} />
        <section className="card">
          <div className="section-head"><div><h2>Opportunity defaults</h2><p>Default stage, currency and collaboration for new opportunities. Configure numbering in Number series.</p></div></div>
          <div style={grid}>
            <div className="field"><label>Default stage</label><select value={s.opportunity_defaults.default_stage} onChange={(e) => setS({ ...s, opportunity_defaults: { ...s.opportunity_defaults, default_stage: e.target.value } })}><option value="">System first stage</option>{stages.map((stage) => <option key={stage.id} value={stage.id}>{stage.name}</option>)}</select></div>
            <div className="field"><label>Currency</label><input maxLength={3} value={s.opportunity_defaults.currency} onChange={(e) => setS({ ...s, opportunity_defaults: { ...s.opportunity_defaults, currency: e.target.value.toUpperCase() } })} /></div>
          </div>
          <label className="dynamic-check"><input type="checkbox" checked={s.opportunity_defaults.allow_support_salespeople} onChange={(e) => setS({ ...s, opportunity_defaults: { ...s.opportunity_defaults, allow_support_salespeople: e.target.checked } })} />Allow additional salespeople</label>
        </section>
      </>}

      {tab === "attendance" && <>
        <section className="card">
          <div className="section-head"><div><h2>Work week</h2><p>Shared working-calendar defaults. Leave types can define their own working weekdays.</p></div></div>
          <div className="weekday-picker">{WEEKDAYS.map((d) => <label key={d.n}><input type="checkbox" checked={s.work_week.working_days.includes(d.n)} onChange={(e) => setS({ ...s, work_week: { ...s.work_week, working_days: e.target.checked ? [...s.work_week.working_days, d.n].sort() : s.work_week.working_days.filter((n) => n !== d.n) } })} />{d.label}</label>)}</div>
          <div style={grid}>
            <div className="field"><label>Timezone</label><input value={s.work_week.timezone} onChange={(e) => setS({ ...s, work_week: { ...s.work_week, timezone: e.target.value } })} /></div>
            <div className="field"><label>Week starts on</label><select value={s.work_week.week_starts_on} onChange={(e) => setS({ ...s, work_week: { ...s.work_week, week_starts_on: Number(e.target.value) } })}>{WEEKDAYS.map((d) => <option key={d.n} value={d.n}>{d.label}</option>)}</select></div>
            <div className="field"><label>Approval SLA hours</label><input type="number" min={1} value={s.sla_window_hours} onChange={(e) => setS({ ...s, sla_window_hours: Number(e.target.value) || 48 })} /></div>
          </div>
        </section>
        <section className="card">
          <div className="section-head"><div><h2>Shifts</h2><p>Check-in snapshots the assigned shift. Check-out calculates net hours and attendance outcomes.</p></div><button className="small ghost" onClick={() => setS({ ...s, shifts: [...s.shifts, { ...DEFAULT_SETTINGS.shifts[0], key: `shift_${Date.now()}`, label: "New shift" }] })}>+ Add shift</button></div>
          <div className="shift-list">{s.shifts.map((shift, i) => <div className="shift-editor" key={`${shift.key}-${i}`}>
            <div style={grid}>
              <div className="field"><label>Label</label><input value={shift.label} onChange={(e) => setShift(i, { label: e.target.value })} /></div>
              <div className="field"><label>Start</label><input type="time" value={shift.start} onChange={(e) => setShift(i, { start: e.target.value })} /></div>
              <div className="field"><label>End</label><input type="time" value={shift.end} onChange={(e) => setShift(i, { end: e.target.value })} /></div>
              <div className="field"><label>Grace minutes</label><input type="number" min={0} value={shift.grace_minutes} onChange={(e) => setShift(i, { grace_minutes: Number(e.target.value) })} /></div>
              <div className="field"><label>Break minutes</label><input type="number" min={0} value={shift.break_minutes} onChange={(e) => setShift(i, { break_minutes: Number(e.target.value) })} /></div>
              <div className="field"><label>Full-day hours</label><input type="number" min={0} step="0.5" value={shift.min_full_day_hours} onChange={(e) => setShift(i, { min_full_day_hours: Number(e.target.value) })} /></div>
              <div className="field"><label>Half-day hours</label><input type="number" min={0} step="0.5" value={shift.min_half_day_hours} onChange={(e) => setShift(i, { min_half_day_hours: Number(e.target.value) })} /></div>
            </div>
            <button className="small ghost danger" disabled={s.shifts.length <= 1} onClick={() => setS({ ...s, shifts: s.shifts.filter((_, j) => j !== i) })}>Remove shift</button>
          </div>)}</div>
        </section>
      </>}

      {tab === "timesheets" && <section className="card">
        <div className="section-head"><div><h2>Timesheet policy</h2><p>These rules are enforced when entries are created, edited and submitted.</p></div></div>
        <div style={grid}>
          <div className="field"><label>Minimum hours / day</label><input type="number" min={0} max={24} step="0.5" value={s.timesheet_policy.min_hours_per_day} onChange={(e) => setS({ ...s, timesheet_policy: { ...s.timesheet_policy, min_hours_per_day: Number(e.target.value) } })} /></div>
          <div className="field"><label>Maximum hours / day</label><input type="number" min={0.5} max={24} step="0.5" value={s.timesheet_policy.max_hours_per_day} onChange={(e) => setS({ ...s, timesheet_policy: { ...s.timesheet_policy, max_hours_per_day: Number(e.target.value) } })} /></div>
        </div>
        <div className="policy-grid">{([["allow_future", "Allow future-dated entries"], ["allow_overlap", "Allow overlapping project entries"], ["require_description", "Require work description"], ["approval_required", "Require timesheet approval"]] as const).map(([key, label]) => <label className="feature-toggle" key={key}><input type="checkbox" checked={s.timesheet_policy[key]} onChange={(e) => setS({ ...s, timesheet_policy: { ...s.timesheet_policy, [key]: e.target.checked } })} /><span><strong>{label}</strong></span></label>)}</div>
      </section>}

      {tab === "labels" && <div className="label-sections">{LABEL_SECTIONS.map((sec) => <section key={sec.key} className="card">
        <div className="section-head"><div><h2>{sec.title}</h2><p>{sec.hint}</p></div></div>
        {(s[sec.key] as ModeEntry[]).map((m, i) => <div className="label-rule" key={m.key}><code>{m.key}</code><input aria-label={`${m.key} label`} value={m.label} onChange={(e) => setMode(sec.key, i, { label: e.target.value })} />{sec.approvable && <label className="dynamic-check"><input type="checkbox" checked={!!m.needs_approval} onChange={(e) => setMode(sec.key, i, { needs_approval: e.target.checked })} />Needs approval</label>}</div>)}
      </section>)}</div>}
    </>}
  </div>;
}
