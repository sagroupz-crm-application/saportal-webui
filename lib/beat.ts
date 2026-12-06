export type Option = { id: string; name: string; email?: string; employee_code?: string };

export type Assignee = { user_id: string; name: string; assigned_by?: string; assigned_at: string };
export type BeatTask = {
  id: string;
  org_id: string;
  plan_item_id?: string;
  client_id?: string;
  client_name?: string;
  project_id?: string;
  project_name?: string;
  title: string;
  description?: string;
  status: "todo" | "in_progress" | "blocked" | "done" | "cancelled";
  priority: "low" | "normal" | "high" | "urgent";
  labels: string[];
  start_at?: string;
  due_at?: string;
  estimated_minutes: number;
  actual_hours: number;
  reminder_at?: string;
  recurrence: "none" | "daily" | "weekly" | "monthly";
  created_by?: string;
  creator_name: string;
  completed_at?: string;
  created_at: string;
  updated_at: string;
  assignees: Assignee[];
  checklist_total: number;
  checklist_done: number;
  comment_count: number;
  attachment_count: number;
  can_manage: boolean;
};

export type ChecklistItem = { id: string; title: string; position: number; completed_at?: string; completed_by?: string; name?: string };
export type TaskComment = { id: string; author_id?: string; name?: string; body: string; mentioned: string[]; created_at: string; reactions?: { reaction: string; user_id: string; name: string }[] };
export type TaskAttachment = { id: string; filename: string; content_type: string; external_url?: string; created_at: string; name?: string };
export type TaskActivity = { id: number; actor_id?: string; name?: string; action: string; details: Record<string, unknown> | string; created_at: string };
export type TaskDetail = { task: BeatTask; checklist: ChecklistItem[]; comments: TaskComment[]; attachments: TaskAttachment[]; activity: TaskActivity[] };

export type BeatPlanItem = {
  id: string; client_id: string; client_name: string; day: string; note?: string; seq: number; done: boolean;
  start_at?: string; end_at?: string; reminder_at?: string; planned_minutes: number;
};
export type BeatPlan = {
  id: string; user_id: string; user_name: string; week_start: string;
  status: "draft" | "submitted" | "approved" | "rejected"; approved_by?: string; approved_at?: string;
  remarks?: string; total_items: number; done_items: number; items: BeatPlanItem[];
};

export type TimesheetEntry = {
  id: string; user_id: string; user_name: string; project_id: string; project_name: string;
  beat_task_id?: string; task_title?: string; work_date: string; hours: number; description?: string;
  status: string; started_at?: string; ended_at?: string; break_minutes: number; duration_minutes: number;
  submission_id?: string; workflow_step: number; can_approve: boolean;
};

export const TASK_COLUMNS: { id: BeatTask["status"]; label: string; hint: string }[] = [
  { id: "todo", label: "To do", hint: "Ready to start" },
  { id: "in_progress", label: "In progress", hint: "Work underway" },
  { id: "blocked", label: "Blocked", hint: "Needs attention" },
  { id: "done", label: "Completed", hint: "Finished work" },
];

export function toLocalInput(value?: string | Date) {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

export function fromLocalInput(value: string) {
  return value ? new Date(value).toISOString() : undefined;
}

export function isoDate(date: Date) {
  const copy = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return copy.toISOString().slice(0, 10);
}

export function mondayDate(value: Date | string) {
  const date = new Date(value);
  const day = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - day);
  date.setHours(0, 0, 0, 0);
  return date;
}

export function addDays(date: Date, days: number) {
  const next = new Date(date); next.setDate(next.getDate() + days); return next;
}

export function formatDateTime(value?: string) {
  if (!value) return "Not scheduled";
  const date = new Date(value);
  return date.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function formatMinutes(minutes: number) {
  const value = Math.max(0, Math.round(minutes));
  return `${Math.floor(value / 60)}h ${String(value % 60).padStart(2, "0")}m`;
}

export function durationBetween(start?: string, end?: string, breakMinutes = 0) {
  if (!start || !end) return 0;
  return Math.max(0, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60000) - breakMinutes);
}

export function isOverdue(task: BeatTask) {
  return Boolean(task.due_at && new Date(task.due_at).getTime() < Date.now() && !["done", "cancelled"].includes(task.status));
}

export function isDueToday(task: BeatTask) {
  return Boolean(task.due_at && isoDate(new Date(task.due_at)) === isoDate(new Date()) && !["done", "cancelled"].includes(task.status));
}

export function taskProgress(task: BeatTask) {
  if (task.status === "done") return 100;
  return task.checklist_total ? Math.round((task.checklist_done / task.checklist_total) * 100) : 0;
}
