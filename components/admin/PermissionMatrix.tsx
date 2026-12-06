"use client";

import { useMemo } from "react";
import FieldHelp from "@/components/admin/FieldHelp";
import DataGrid from "@/components/grid/DataGrid";

export type PermissionDefinition = { key: string; module: string; action: string };
export const PERMISSION_ACTIONS = ["view", "create", "edit", "delete", "approve", "export"] as const;
const MODULE_LABELS: Record<string, string> = {
  users: "Users", roles: "Roles & access", stages: "Opportunity stages", settings: "Business rules",
  custom_fields: "Custom fields", workflows: "Approval workflows", workspace: "Workspace profile",
  hierarchy: "Hierarchy", expense_rates: "Expense rates", audit_logs: "Audit logs",
  labels: "Terminology", internal_divisions: "Internal divisions",
};

export default function PermissionMatrix({ registry, value, onChange }: { registry: PermissionDefinition[]; value: string[]; onChange: (permissions: string[]) => void }) {
  const modules = useMemo(() => {
    const grouped = new Map<string, PermissionDefinition[]>();
    registry.forEach((permission) => grouped.set(permission.module, [...(grouped.get(permission.module) ?? []), permission]));
    return [...grouped.entries()];
  }, [registry]);
  const selected = new Set(value);
  const setKeys = (keys: string[], enabled: boolean) => {
    const next = new Set(value);
    keys.forEach((key) => enabled ? next.add(key) : next.delete(key));
    onChange([...next].sort());
  };

  return <div className="drawer-section permission-section">
    <div className="section-head"><div><h3>Action permissions</h3><p>Control backend actions independently from menu visibility.</p></div><span className="menu-selection-count">{value.length} selected</span></div>
    <div className="permission-matrix-wrap">
      <DataGrid label="Permission matrix" rows={modules} rowKey={(row) => row[0]} height={480} compact empty="Permission registry is unavailable." columns={[
        { key: "module", header: "Module", value: (row) => MODULE_LABELS[row[0]] ?? row[0], render: (row) => { const keys = row[1].map((permission) => permission.key); return <div><span>{MODULE_LABELS[row[0]] ?? row[0].replaceAll("_", " ")}</span><button type="button" className="link-button" onClick={() => setKeys(keys, keys.some((key) => !selected.has(key)))}>{keys.every((key) => selected.has(key)) ? "Clear row" : "Select row"}</button></div>; }, pinned: "left", minWidth: 180 },
        ...PERMISSION_ACTIONS.map((action) => {
          const keys = registry.filter((permission) => permission.action === action).map((permission) => permission.key);
          return { key: action, header: <span>{action}<button type="button" className="link-button" onClick={() => setKeys(keys, keys.some((key) => !selected.has(key)))}>{keys.every((key) => selected.has(key)) ? "Clear" : "All"}</button></span>, value: (row: [string, PermissionDefinition[]]) => row[1].some((permission) => permission.action === action && selected.has(permission.key)) ? "allowed" : "", render: (row: [string, PermissionDefinition[]]) => { const permission = row[1].find((item) => item.action === action); return permission ? <input type="checkbox" aria-label={`${MODULE_LABELS[row[0]] ?? row[0]}: ${action}`} checked={selected.has(permission.key)} onChange={(event) => setKeys([permission.key], event.target.checked)} /> : null; }, sortable: false, filter: false, width: 110, minWidth: 100 };
        }),
      ]} />
      {!registry.length && <div className="menu-picker-empty">Permission registry is unavailable.</div>}
    </div>
    <FieldHelp>Changes take effect on the next API request. Super Admin always retains full access; menu access still controls which screens are shown.</FieldHelp>
  </div>;
}
