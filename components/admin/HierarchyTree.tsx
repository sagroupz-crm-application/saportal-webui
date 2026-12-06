"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, LockKeyhole } from "lucide-react";
import RowActions from "./RowActions";
import StatusBadge from "./StatusBadge";
import EmptyState from "./EmptyState";

export type HierarchyUnit = { id: string; name: string; code: string; parent_id?: string; level_id?: string; level_name?: string; manager_id?: string; manager_name?: string; member_count: number; is_active: boolean };

export default function HierarchyTree({ units, onEdit, onDelete, onMove, onAdd }: {
  units: HierarchyUnit[];
  onEdit: (unit: HierarchyUnit) => void;
  onDelete: (unit: HierarchyUnit) => void;
  onMove: (unit: HierarchyUnit, parentID: string | null) => Promise<void>;
  onAdd: () => void;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [dragged, setDragged] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const children = useMemo(() => { const map = new Map<string, HierarchyUnit[]>(); for (const unit of units) { const key = unit.parent_id ?? ""; map.set(key, [...(map.get(key) ?? []), unit]); } return map; }, [units]);
  const descendants = useMemo(() => { const result = new Map<string, Set<string>>(); const collect = (id: string): Set<string> => { const found = new Set<string>(); for (const child of children.get(id) ?? []) { found.add(child.id); for (const nested of collect(child.id)) found.add(nested); } result.set(id, found); return found; }; for (const unit of units) collect(unit.id); return result; }, [children, units]);
  function toggle(id: string) { setCollapsed((old) => { const next = new Set(old); if (next.has(id)) next.delete(id); else next.add(id); return next; }); }
  function drop(parentID: string | null) { const unit = units.find((item) => item.id === dragged); setTarget(null); setDragged(null); if (!unit || unit.parent_id === parentID || (parentID && (unit.id === parentID || descendants.get(unit.id)?.has(parentID)))) return; void onMove(unit, parentID); }
  function renderNodes(parentID: string | null, depth = 0): React.ReactNode {
    return (children.get(parentID ?? "") ?? []).map((unit) => {
      const childUnits = children.get(unit.id) ?? []; const isCollapsed = collapsed.has(unit.id); const invalidTarget = !!dragged && (dragged === unit.id || !!descendants.get(dragged)?.has(unit.id));
      return <div key={unit.id}>
        <div className={`hierarchy-tree-node${target === unit.id ? " hierarchy-drop-target" : ""}`} draggable onDragStart={() => setDragged(unit.id)} onDragEnd={() => { setDragged(null); setTarget(null); }} onDragOver={(e) => { if (!invalidTarget) { e.preventDefault(); setTarget(unit.id); } }} onDragLeave={() => setTarget(null)} onDrop={(e) => { e.preventDefault(); drop(unit.id); }}>
          {childUnits.length ? <button type="button" className="hierarchy-node-toggle" aria-label={`${isCollapsed ? "Expand" : "Collapse"} ${unit.name}`} aria-expanded={!isCollapsed} onClick={() => toggle(unit.id)}>{isCollapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}</button> : <span style={{ width: 28 }} />}
          <div style={{ flex: 1 }}><b>{unit.name}</b> <code className="muted">{unit.code}</code><div className="muted">{unit.level_name ?? "No level"} · {unit.manager_name ?? "No unit manager"} · {unit.member_count} people</div></div>
          {!unit.is_active && <span className="workspace-lock"><LockKeyhole size={12} />Inactive</span>}<StatusBadge active={unit.is_active} />
          <RowActions label={unit.name} actions={[{ key: "edit", label: "Edit", onClick: () => onEdit(unit) }]} menuActions={[{ key: "delete", label: "Delete", danger: true, disabled: childUnits.length > 0, onClick: () => onDelete(unit) }]} />
        </div>
        {!isCollapsed && childUnits.length > 0 && <div className="hierarchy-tree-children">{renderNodes(unit.id, depth + 1)}</div>}
      </div>;
    });
  }
  if (!units.length) return <EmptyState icon="network" title="No hierarchy units" message="Create levels first, then add units and arrange the organization tree." action={<button onClick={onAdd}>+ Add unit</button>} />;
  return <div>
    <p className="muted">Drag a unit onto another unit to change its parent. Drops onto the unit or its descendants are blocked, and the backend repeats the cycle check. Use Edit for keyboard-based parent changes.</p>
    <div className="hierarchy-tree">{renderNodes(null)}</div>
    <button type="button" className={`ghost${target === "root" ? " hierarchy-drop-target" : ""}`} onDragOver={(e) => { e.preventDefault(); setTarget("root"); }} onDragLeave={() => setTarget(null)} onDrop={(e) => { e.preventDefault(); drop(null); }}>Move dragged unit to root</button>
  </div>;
}
