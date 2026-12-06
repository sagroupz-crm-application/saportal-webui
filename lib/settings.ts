// Dynamic client settings—stored values override these built-in defaults.
import { useEffect, useState } from "react";
import { api } from "./api";

export type ApproverType = "auto_approve" | "role" | "person" | "reporting_manager" | "org_unit_manager" | "hierarchy_level";
export type ApprovalBand = { max_amount: number | null; approver_type: ApproverType; approver_ref?: string; label?: string; level?: string };
export type ModeEntry = { key: string; label: string; needs_approval?: boolean };
export type WorkWeek = { working_days: number[]; timezone: string; week_starts_on: number };
export type Shift = { key: string; label: string; start: string; end: string; grace_minutes: number; break_minutes: number; min_full_day_hours: number; min_half_day_hours: number };
export type TimesheetPolicy = { min_hours_per_day: number; max_hours_per_day: number; allow_future: boolean; allow_overlap: boolean; require_description: boolean; approval_required: boolean };
export type OpportunityDefaults = { prefix: string; company_code: string; default_stage: string; currency: string; allow_support_salespeople: boolean };
export type OrgSettings = {
  approval_matrix: ApprovalBand[]; sla_window_hours: number;
  attendance_modes: ModeEntry[]; visit_modes: ModeEntry[]; vehicle_types: ModeEntry[];
  expense_types: ModeEntry[]; leave_sessions: ModeEntry[];
  work_week: WorkWeek; shifts: Shift[]; timesheet_policy: TimesheetPolicy;
  opportunity_defaults: OpportunityDefaults;
};

export const DEFAULT_SETTINGS: OrgSettings = {
  approval_matrix: [
    { max_amount: 300000, approver_type: "auto_approve", label: "Auto approve" },
    { max_amount: 500000, approver_type: "hierarchy_level", approver_ref: "manager", label: "Vertical head" },
    { max_amount: null, approver_type: "hierarchy_level", approver_ref: "director", label: "Business head" },
  ],
  sla_window_hours: 48,
  attendance_modes: [
    { key: "office", label: "Office", needs_approval: false },
    { key: "wfh", label: "Work from home", needs_approval: true },
    { key: "site_visit", label: "Site visit", needs_approval: true },
    { key: "od", label: "On duty (OD)", needs_approval: true },
  ],
  visit_modes: [{ key: "direct", label: "Direct visit" }, { key: "in_house", label: "In house" }, { key: "call", label: "Call" }, { key: "mail", label: "Mail" }],
  vehicle_types: [{ key: "two_wheeler", label: "Two wheeler" }, { key: "car", label: "Car" }],
  expense_types: [
    { key: "travel", label: "Local travel" }, { key: "toll", label: "Toll" }, { key: "parking", label: "Parking" },
    { key: "meal", label: "Meal" }, { key: "flight", label: "Flight" }, { key: "train", label: "Train" },
    { key: "bus", label: "Bus" }, { key: "hotel", label: "Hotel" }, { key: "food", label: "Food" }, { key: "other", label: "Other" },
  ],
  leave_sessions: [{ key: "full", label: "Full day" }, { key: "first_half", label: "First half" }, { key: "second_half", label: "Second half" }],
  work_week: { working_days: [1, 2, 3, 4, 5, 6], timezone: "Asia/Kolkata", week_starts_on: 1 },
  shifts: [{ key: "general", label: "General", start: "09:00", end: "18:00", grace_minutes: 15, break_minutes: 60, min_full_day_hours: 8, min_half_day_hours: 4 }],
  timesheet_policy: { min_hours_per_day: 0, max_hours_per_day: 24, allow_future: false, allow_overlap: false, require_description: true, approval_required: true },
  opportunity_defaults: { prefix: "O", company_code: "SA", default_stage: "", currency: "INR", allow_support_salespeople: true },
};

export function normalizeApprovalBand(band: ApprovalBand): ApprovalBand {
  const legacy = band.level ?? "";
  let type: string = band.approver_type ?? legacy;
  let ref = band.approver_ref ?? "";
  if (type === "auto" || !type) type = "auto_approve";
  if (legacy === "vertical_head") { type = "hierarchy_level"; ref = "manager"; }
  if (legacy === "business_head") { type = "hierarchy_level"; ref = "director"; }
  return { max_amount: band.max_amount, approver_type: type as ApproverType, approver_ref: ref, label: band.label };
}

let cached: OrgSettings | null = null;
export async function loadSettings(force = false): Promise<OrgSettings> {
  if (cached && !force) return cached;
  try {
    const r = await api<{ data: Partial<OrgSettings> }>("/api/v1/settings");
    cached = {
      ...DEFAULT_SETTINGS, ...r.data,
      approval_matrix: (r.data.approval_matrix ?? DEFAULT_SETTINGS.approval_matrix).map(normalizeApprovalBand),
      work_week: { ...DEFAULT_SETTINGS.work_week, ...r.data.work_week },
      timesheet_policy: { ...DEFAULT_SETTINGS.timesheet_policy, ...r.data.timesheet_policy },
      opportunity_defaults: { ...DEFAULT_SETTINGS.opportunity_defaults, ...r.data.opportunity_defaults },
    };
  } catch { cached = DEFAULT_SETTINGS; }
  return cached;
}
export function invalidateSettings() { cached = null; }
export function useSettings(): OrgSettings {
  const [s, setS] = useState<OrgSettings>(cached ?? DEFAULT_SETTINGS);
  useEffect(() => { let live = true; loadSettings().then((v) => live && setS(v)); return () => { live = false; }; }, []);
  return s;
}
export function modeLabel(list: ModeEntry[], key: string): string { return list.find((m) => m.key === key)?.label ?? key; }
export const attendanceLabel = (s: OrgSettings, key: string) => modeLabel(s.attendance_modes, key);
export const visitModeLabel = (s: OrgSettings, key: string) => modeLabel(s.visit_modes, key);
export const vehicleLabel = (s: OrgSettings, key: string) => modeLabel(s.vehicle_types, key);
export const expenseTypeLabel = (s: OrgSettings, key: string) => modeLabel(s.expense_types, key);
export const sessionLabel = (s: OrgSettings, key: string) => modeLabel(s.leave_sessions, key);
