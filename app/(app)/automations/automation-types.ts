import type { Condition } from "../workflows/workflow-types";

export type AutomationAction = { action: string; config: Record<string, any> };
export type AutomationEvent = { event: string; subject: string; label: string; description: string };
export type AutomationRule = {
  id: string;
  name: string;
  trigger_event: string;
  conditions: Condition;
  actions: AutomationAction[];
  is_active: boolean;
  max_attempts: number;
  created_at?: string;
  updated_at?: string;
  run_count?: number;
  last_status?: string | null;
  last_run_at?: string | null;
  last_error?: string | null;
};
export type AutomationRun = {
  id: string;
  event_id: string;
  event_name: string;
  subject: string;
  record_id: string;
  requester_id?: string | null;
  status: string;
  attempt_count: number;
  max_attempts: number;
  next_run_at: string;
  last_run_at?: string | null;
  completed_at?: string | null;
  last_error?: string | null;
  created_at: string;
};
export const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
export const formatDate = (value?: string | null) => value ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "—";
export const actionLabel = (action: string) => ({ notify: "Send notification", update_field: "Update record field", create_task: "Create task", webhook: "Call signed webhook", assign_user: "Assign user" } as Record<string, string>)[action] ?? action.replaceAll("_", " ");
export const statusClass = (status?: string | null) => status === "succeeded" ? "green" : status === "failed" ? "red" : status === "retrying" || status === "queued" ? "amber" : "gray";
