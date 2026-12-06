import type { BeatTask, Option } from "./beat";

export type CollaborationLifecycleStatus = "active" | "inactive";
export type CollaborationDocument = Record<string, unknown>;

export type CollaborationSpace = {
  id: string;
  workspace_id: string;
  org_id: string;
  name: string;
  purpose?: string;
  created_by?: string;
  creator_name: string;
  created_at: string;
  updated_at: string;
  status: CollaborationLifecycleStatus;
  is_active: boolean;
  deleted_at?: string;
  deleted_by?: string;
  my_role: "owner" | "member";
  member_count: number;
  task_count: number;
  open_task_count: number;
  note_count: number;
  open_note_count: number;
  last_task_activity_at?: string;
};

export type CollaborationMember = {
  user_id: string;
  name: string;
  employee_code?: string;
  is_active: boolean;
  role: "owner" | "member";
  created_at: string;
};

export type CollaborationActivity = {
  id: number;
  task_id: string;
  task_title: string;
  actor_name: string;
  action: string;
  details: Record<string, unknown>;
  created_at: string;
};

export type CollaborationNote = {
  id: string;
  space_id: string;
  title: string;
  content: CollaborationDocument;
  content_text: string;
  current_version: number;
  status: CollaborationLifecycleStatus;
  is_active: boolean;
  created_by?: string;
  creator_name: string;
  updated_by?: string;
  updater_name: string;
  created_at: string;
  updated_at: string;
  deleted_at?: string;
  deleted_by?: string;
};

export type CollaborationNoteVersion = {
  id: string;
  note_id: string;
  version: number;
  title: string;
  content: CollaborationDocument;
  content_text: string;
  created_by?: string;
  creator_name: string;
  created_at: string;
};

export type CollaborationDetail = {
  space: CollaborationSpace;
  members: CollaborationMember[];
  tasks: BeatTask[];
  activity: CollaborationActivity[];
};

export type { Option };

export function normalizeCollaborationTask(task: BeatTask): BeatTask {
  return {
    ...task,
    labels: Array.isArray(task.labels) ? task.labels : [],
    assignees: Array.isArray(task.assignees) ? task.assignees : [],
  };
}

export function filterCollaborationSpaces(spaces: CollaborationSpace[], query: string, view: "current" | "deleted" = "current") {
  const term = query.trim().toLowerCase();
  return spaces.filter((space) => {
    if (view === "deleted" ? space.is_active : !space.is_active) return false;
    return !term || `${space.name} ${space.purpose ?? ""} ${space.creator_name}`.toLowerCase().includes(term);
  });
}

export function noteLifecycle(note: Pick<CollaborationNote, "is_active" | "status">) {
  if (!note.is_active) return "deleted" as const;
  return note.status;
}

export function canManageCollaborationNote(note: Pick<CollaborationNote, "created_by">, space: Pick<CollaborationSpace, "my_role">, userID: string) {
  return space.my_role === "owner" || (!!userID && note.created_by === userID);
}

export function emptyCollaborationDocument(): CollaborationDocument {
  return { type: "doc", content: [{ type: "paragraph" }] };
}

export function linkableTasks(tasks: BeatTask[], linked: BeatTask[], query = "") {
  const linkedIDs = new Set(linked.map((task) => task.id));
  const term = query.trim().toLowerCase();
  return tasks.filter((task) => {
    if (linkedIDs.has(task.id)) return false;
    const text = `${task.title} ${task.description ?? ""} ${task.project_name ?? ""} ${task.client_name ?? ""}`.toLowerCase();
    return !term || text.includes(term);
  }).sort((a, b) => {
    const aClosed = ["done", "cancelled"].includes(a.status);
    const bClosed = ["done", "cancelled"].includes(b.status);
    if (aClosed !== bClosed) return aClosed ? 1 : -1;
    return (a.due_at ?? a.start_at ?? a.created_at).localeCompare(b.due_at ?? b.start_at ?? b.created_at);
  });
}

export function activityLabel(action: string) {
  const labels: Record<string, string> = {
    created: "created the task",
    updated: "updated task details",
    status_changed: "changed the task status",
    checklist_added: "added a checklist step",
    checklist_updated: "updated the checklist",
    commented: "shared a comment",
    attachment_added: "added an attachment",
    next_occurrence_created: "scheduled the next occurrence",
    nudged: "requested a follow-up",
  };
  return labels[action] ?? action.replaceAll("_", " ");
}
