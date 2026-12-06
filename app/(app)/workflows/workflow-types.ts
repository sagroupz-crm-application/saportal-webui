export type Subject = { subject: string; label: string; source_table?: string | null };
export type UserOpt = { id: string; name: string; employee_code?: string | null };
export type RoleOpt = { id: string; name: string; base_role?: string };
export type UnitOpt = { id: string; name: string; is_active: boolean };
export type ConditionLeaf = { field: string; op: string; value?: unknown };
export type Condition = { all?: Condition[]; any?: Condition[]; field?: string; op?: string; value?: unknown };
export type Approver = { type: string; ref?: string };
export type ApprovalConfig = {
  approver: Approver; mode: "any_one" | "all"; condition?: Condition;
  sla_hours?: number; on_sla_breach?: "remind" | "escalate" | "auto_approve" | "auto_reject";
  escalate_to?: Approver; fallback?: Approver; allow_send_back?: boolean;
  skip_if_requester_is_approver?: boolean; skip_if_already_approved?: boolean; allow_self_approve?: boolean;
};
export type ParallelBranch = { key: string; label: string } & ApprovalConfig;
export type Step = { id: string; definition_id?: string; step_order: number; type: "approval" | "condition" | "parallel" | "action"; label: string; config: any; is_active: boolean };
export type Definition = { id: string; subject: string; name: string; version: number; status: "draft" | "active" | "archived"; created_at?: string; steps: Step[] };
export type SimulationEntry = { step_id: string; label: string; type: string; status: string; reason?: string; matched?: boolean; target?: string; mode?: string; action?: string; fallback?: boolean; resolution_error?: string; approvers?: { id: string; name: string; email: string }[]; branches?: { key: string; label: string; status?: string; approvers?: { id: string; name: string }[] }[] };
export const newId = () => globalThis.crypto.randomUUID();
export const defaultApproval = (): ApprovalConfig => ({ approver: { type: "reporting_manager" }, mode: "any_one", sla_hours: 24, on_sla_breach: "remind", allow_send_back: true, skip_if_requester_is_approver: true, skip_if_already_approved: true });
export function defaultStep(type: Step["type"], order: number): Step {
  const config = type === "approval" ? defaultApproval()
    : type === "condition" ? { condition: { all: [{ field: "amount", op: ">=", value: 0 }] }, if_true: "end", if_false: "end" }
      : type === "parallel" ? { mode: "all", steps: [{ key: "finance", label: "Finance review", ...defaultApproval() }, { key: "business", label: "Business review", ...defaultApproval() }] }
        : { action: "notify", config: { title: "Workflow update", body: "A workflow action has completed." } };
  return { id: newId(), step_order: order, type, label: `${type[0].toUpperCase()}${type.slice(1)} step`, config, is_active: true };
}
export const subjectLabel = (subjects: Subject[], key: string) => subjects.find((s) => s.subject === key)?.label ?? key.replaceAll("_", " ");
export const formatDate = (value?: string | null) => value ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "—";
