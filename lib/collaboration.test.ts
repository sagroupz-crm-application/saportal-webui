import { describe, expect, it } from "vitest";
import type { BeatTask } from "./beat";
import { activityLabel, canManageCollaborationNote, emptyCollaborationDocument, filterCollaborationSpaces, linkableTasks, noteLifecycle, type CollaborationSpace } from "./collaboration";

const space = (patch: Partial<CollaborationSpace>): CollaborationSpace => ({
  id: crypto.randomUUID(), workspace_id: "workspace", org_id: "org", name: "Delivery team", purpose: "Coordinate launch",
  creator_name: "Admin", created_at: "", updated_at: "", my_role: "owner", member_count: 2, task_count: 1, open_task_count: 1,
  status: "active", is_active: true, note_count: 0, open_note_count: 0, ...patch,
});
const task = (patch: Partial<BeatTask>): BeatTask => ({
  id: crypto.randomUUID(), org_id: "org", title: "Follow up", status: "todo", priority: "normal", labels: [],
  estimated_minutes: 0, actual_hours: 0, recurrence: "none", creator_name: "", created_at: "2026-12-01", updated_at: "2026-12-01",
  assignees: [], checklist_total: 0, checklist_done: 0, comment_count: 0, attachment_count: 0, can_manage: true, ...patch,
});

describe("collaboration directory", () => {
  it("searches names, purposes and creators without changing source order", () => {
    const spaces = [space({ name: "Sales launch" }), space({ name: "Service", purpose: "Enterprise onboarding" }), space({ creator_name: "Priya", purpose: "Internal coordination" })];
    expect(filterCollaborationSpaces(spaces, "launch")).toEqual([spaces[0]]);
    expect(filterCollaborationSpaces(spaces, "onboarding")).toEqual([spaces[1]]);
    expect(filterCollaborationSpaces(spaces, "priya")).toEqual([spaces[2]]);
    expect(filterCollaborationSpaces(spaces, " ")).toEqual(spaces);
  });

  it("keeps soft-deleted spaces out of current results and available in Trash", () => {
    const current = space({ name: "Current" });
    const deleted = space({ name: "Deleted", is_active: false, status: "inactive" });
    expect(filterCollaborationSpaces([current, deleted], "", "current")).toEqual([current]);
    expect(filterCollaborationSpaces([current, deleted], "", "deleted")).toEqual([deleted]);
  });
});

describe("shared note lifecycle", () => {
  it("keeps deletion distinct from activation status", () => {
    expect(noteLifecycle({ is_active: true, status: "active" })).toBe("active");
    expect(noteLifecycle({ is_active: true, status: "inactive" })).toBe("inactive");
    expect(noteLifecycle({ is_active: false, status: "active" })).toBe("deleted");
  });

  it("allows authors and space owners to manage notes, not other members", () => {
    const note = { created_by: "author" };
    expect(canManageCollaborationNote(note, { my_role: "member" }, "author")).toBe(true);
    expect(canManageCollaborationNote(note, { my_role: "owner" }, "owner")).toBe(true);
    expect(canManageCollaborationNote(note, { my_role: "member" }, "other")).toBe(false);
    expect(canManageCollaborationNote(note, { my_role: "member" }, "")).toBe(false);
  });

  it("creates a valid empty structured document", () => {
    expect(emptyCollaborationDocument()).toEqual({ type: "doc", content: [{ type: "paragraph" }] });
  });
});

describe("existing task linking", () => {
  it("excludes linked tasks and keeps open work before completed work", () => {
    const linked = task({ title: "Already linked" });
    const done = task({ title: "Finished", status: "done", due_at: "2026-12-01" });
    const open = task({ title: "Customer proposal", due_at: "2026-12-03" });
    const earlier = task({ title: "Prepare brief", due_at: "2026-12-02" });
    expect(linkableTasks([done, linked, open, earlier], [linked]).map((item) => item.title)).toEqual(["Prepare brief", "Customer proposal", "Finished"]);
    expect(linkableTasks([done, linked, open, earlier], [linked], "proposal").map((item) => item.id)).toEqual([open.id]);
  });

  it("uses readable activity labels without exposing internal action names", () => {
    expect(activityLabel("status_changed")).toBe("changed the task status");
    expect(activityLabel("custom_event")).toBe("custom event");
  });
});
