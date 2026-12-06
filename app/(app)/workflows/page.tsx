"use client";

import { useEffect, useState } from "react";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import { api } from "@/lib/api";
import WorkflowDesigner from "./WorkflowDesigner";
import WorkflowInbox from "./WorkflowInbox";
import WorkflowDelegations from "./WorkflowDelegations";
import type { RoleOpt, Subject, UnitOpt, UserOpt } from "./workflow-types";
import "./workflows.css";

type Tab = "designer" | "inbox" | "delegations";

export default function WorkflowsPage() {
  const [tab, setTab] = useState<Tab>("designer");
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [users, setUsers] = useState<UserOpt[]>([]);
  const [roles, setRoles] = useState<RoleOpt[]>([]);
  const [units, setUnits] = useState<UnitOpt[]>([]);
  const [initialInstance, setInitialInstance] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("instance")) { setInitialInstance(params.get("instance") ?? ""); setTab("inbox"); }
    else if (params.get("tab") === "inbox" || params.get("tab") === "delegations") setTab(params.get("tab") as Tab);
    void api<{ data: Subject[] }>("/api/v1/workflow-subjects").then((r) => setSubjects(r.data)).catch(() => {});
    void api<{ data: UserOpt[] }>("/api/v1/users/options").then((r) => setUsers(r.data)).catch(() => {});
    void api<{ data: RoleOpt[] }>("/api/v1/roles?limit=200").then((r) => setRoles(r.data)).catch(() => {});
    void api<{ data: UnitOpt[] }>("/api/v1/hierarchy/units").then((r) => setUnits(r.data)).catch(() => {});
  }, []);
  function selectTab(next: Tab) {
    setTab(next);
    const url = new URL(window.location.href); url.searchParams.delete("instance");
    if (next === "designer") url.searchParams.delete("tab"); else url.searchParams.set("tab", next);
    window.history.replaceState({}, "", url);
  }
  return <>
    <AdminPageHeader group="Automation & customization" title="Approval Workflows" subtitle="Design versioned approval journeys, resolve the right people at runtime, and keep every decision traceable." />
    <div className="workflow-tabs" role="tablist" aria-label="Workflow workspace">
      <button role="tab" aria-selected={tab === "designer"} className={tab === "designer" ? "active" : ""} onClick={() => selectTab("designer")}>Designer</button>
      <button role="tab" aria-selected={tab === "inbox"} className={tab === "inbox" ? "active" : ""} onClick={() => selectTab("inbox")}>Approver inbox</button>
      <button role="tab" aria-selected={tab === "delegations"} className={tab === "delegations" ? "active" : ""} onClick={() => selectTab("delegations")}>Delegations</button>
    </div>
    {tab === "designer" && <WorkflowDesigner subjects={subjects} users={users} roles={roles} units={units} />}
    {tab === "inbox" && <WorkflowInbox subjects={subjects} initialInstance={initialInstance} />}
    {tab === "delegations" && <WorkflowDelegations subjects={subjects} users={users} />}
  </>;
}
