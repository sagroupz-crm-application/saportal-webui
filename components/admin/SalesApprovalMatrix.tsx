"use client";

import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import type { ApprovalBand, ApproverType } from "@/lib/settings";

type Role = { id: string; name: string; base_role: string };
type Person = { id: string; name: string; employee_code?: string; is_active?: boolean };
type Level = { id: string; name: string; code: string; is_active: boolean };
type Unit = { id: string; name: string; code: string; is_active: boolean };
type Option = { value: string; label: string; legacy?: boolean };

const APPROVER_TYPES: { value: ApproverType; label: string; help: string }[] = [
  { value: "auto_approve", label: "Auto approve", help: "No manual approval is required for this value band." },
  { value: "reporting_manager", label: "Reporting manager", help: "Resolved from the opportunity owner; an active Super Admin is the final fallback." },
  { value: "role", label: "Any holder of a role", help: "Routes to an active user holding the selected workspace role." },
  { value: "person", label: "Specific person", help: "Always routes to the selected active workspace user." },
  { value: "org_unit_manager", label: "Organization-unit manager", help: "Uses the selected unit, or the opportunity owner's primary unit when no unit is selected." },
  { value: "hierarchy_level", label: "Hierarchy level", help: "Routes to an active member assigned to the selected hierarchy level." },
];

function withLegacy(options: Option[], current?: string): Option[] {
  if (current && !options.some((option) => option.value === current)) {
    return [...options, { value: current, label: `${current} (legacy reference)`, legacy: true }];
  }
  return options;
}

const money = (value: number | null) => value == null
  ? "Any remaining value"
  : `Up to ₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export default function SalesApprovalMatrix({ value, onChange }: { value: ApprovalBand[]; onChange: (bands: ApprovalBand[]) => void }) {
  const [roles, setRoles] = useState<Role[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [levels, setLevels] = useState<Level[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([
      api<{ data: Role[] }>("/api/v1/roles?limit=200"),
      api<{ data: Person[] }>("/api/v1/users?limit=500"),
      api<{ data: Level[] }>("/api/v1/hierarchy/levels"),
      api<{ data: Unit[] }>("/api/v1/hierarchy/units"),
    ]).then(([roleResult, userResult, levelResult, unitResult]) => {
      if (!live) return;
      setRoles(roleResult.data);
      setPeople(userResult.data.filter((person) => person.is_active !== false));
      setLevels(levelResult.data.filter((level) => level.is_active));
      setUnits(unitResult.data.filter((unit) => unit.is_active));
    }).catch((reason) => {
      if (live) setError(reason instanceof Error ? reason.message : "Unable to load approver choices");
    }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, []);

  const options = useMemo<Record<ApproverType, Option[]>>(() => ({
    auto_approve: [],
    reporting_manager: [],
    role: roles.map((role) => ({ value: role.id, label: `${role.name} · ${role.base_role.replaceAll("_", " ")}` })),
    person: people.map((person) => ({ value: person.id, label: `${person.name}${person.employee_code ? ` · ${person.employee_code}` : ""}` })),
    org_unit_manager: [{ value: "", label: "Opportunity owner's primary unit" }, ...units.map((unit) => ({ value: unit.id, label: `${unit.name} · ${unit.code}` }))],
    hierarchy_level: levels.map((level) => ({ value: level.id, label: `${level.name} · ${level.code}` })),
  }), [roles, people, levels, units]);

  function update(index: number, patch: Partial<ApprovalBand>) {
    onChange(value.map((band, position) => position === index ? { ...band, ...patch } : band));
  }

  function changeType(index: number, type: ApproverType) {
    const band = value[index];
    const nextOptions = options[type];
    const keepsReference = nextOptions.some((option) => option.value === band.approver_ref);
    update(index, {
      approver_type: type,
      approver_ref: ["auto_approve", "reporting_manager"].includes(type) ? "" : keepsReference ? band.approver_ref : nextOptions[0]?.value ?? "",
      label: band.label,
    });
  }

  function describe(band: ApprovalBand) {
    if (band.label?.trim()) return band.label.trim();
    const type = APPROVER_TYPES.find((item) => item.value === band.approver_type);
    if (["auto_approve", "reporting_manager"].includes(band.approver_type)) return type?.label ?? band.approver_type;
    const match = options[band.approver_type]?.find((option) => option.value === (band.approver_ref ?? ""));
    return match?.label ?? (band.approver_ref ? `${type?.label}: ${band.approver_ref}` : type?.label ?? "Approver not configured");
  }

  function addBand() {
    const finite = value.flatMap((band) => band.max_amount == null ? [] : [band.max_amount]);
    const nextMaximum = finite.length ? Math.max(...finite) + 100000 : 300000;
    const band: ApprovalBand = { max_amount: nextMaximum, approver_type: "reporting_manager", approver_ref: "", label: "" };
    const hasCatchAll = value.at(-1)?.max_amount == null;
    onChange(hasCatchAll ? [...value.slice(0, -1), band, value.at(-1)!] : [...value, band]);
  }

  const catchAllValid = value.length > 0 && value.at(-1)?.max_amount == null;
  return <section className="card">
    <div className="section-head"><div><h2>Opportunity approval matrix</h2><p>Value bands select the initial approval path. Custom workflow steps run afterward.</p></div><button type="button" className="small ghost" onClick={addBand}>+ Add value band</button></div>
    {loading && <p className="muted">Loading workspace approvers…</p>}
    {error && <div className="error-banner" role="alert">{error}. Existing references remain visible and can still be reviewed.</div>}
    <div style={{ display: "grid", gap: 14 }}>
      {value.map((band, index) => {
        const referenceOptions = withLegacy(options[band.approver_type] ?? [], band.approver_ref);
        const needsReference = ["role", "person", "org_unit_manager", "hierarchy_level"].includes(band.approver_type);
        const requiredReference = ["role", "person", "hierarchy_level"].includes(band.approver_type);
        return <div key={index} style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 16, display: "grid", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <strong>Band {index + 1}{band.max_amount == null ? " · Catch-all" : ""}</strong>
            <button type="button" aria-label={`Remove band ${index + 1}`} className="small ghost danger" disabled={value.length <= 1} onClick={() => onChange(value.filter((_, position) => position !== index))}>Remove</button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12 }}>
            <div className="field"><label htmlFor={`approval-max-${index}`}>Maximum amount (₹)</label><input id={`approval-max-${index}`} type="number" min={0} step="0.01" value={band.max_amount ?? ""} placeholder="No limit" onChange={(event) => update(index, { max_amount: event.target.value === "" ? null : Number(event.target.value) })} /><small className="muted">Leave blank only on the final catch-all band.</small></div>
            <div className="field"><label htmlFor={`approval-type-${index}`}>Approver type</label><select id={`approval-type-${index}`} value={band.approver_type} onChange={(event) => changeType(index, event.target.value as ApproverType)}>{APPROVER_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}</select></div>
            {needsReference && <div className="field"><label htmlFor={`approval-ref-${index}`}>{band.approver_type === "role" ? "Workspace role" : band.approver_type === "person" ? "Person" : band.approver_type === "org_unit_manager" ? "Organization unit" : "Hierarchy level"}{requiredReference && <span className="required-mark">*</span>}</label><select id={`approval-ref-${index}`} required={requiredReference} value={band.approver_ref ?? ""} onChange={(event) => update(index, { approver_ref: event.target.value })}>{!requiredReference && !referenceOptions.some((option) => option.value === "") && <option value="">Opportunity owner's primary unit</option>}{requiredReference && <option value="" disabled>Select an option</option>}{referenceOptions.map((option) => <option key={`${option.value}-${option.label}`} value={option.value}>{option.label}</option>)}</select></div>}
            <div className="field"><label htmlFor={`approval-label-${index}`}>Display label (optional)</label><input id={`approval-label-${index}`} maxLength={100} value={band.label ?? ""} placeholder={APPROVER_TYPES.find((type) => type.value === band.approver_type)?.label} onChange={(event) => update(index, { label: event.target.value })} /></div>
          </div>
          <small className="muted">{APPROVER_TYPES.find((type) => type.value === band.approver_type)?.help}</small>
        </div>;
      })}
    </div>
    {!catchAllValid && <div className="error-banner" role="alert">Set the final band's maximum amount to blank (no limit) so every opportunity has an approval path.</div>}
    <div className="rule-preview"><strong>Rule preview</strong><span>{value.map((band) => `${money(band.max_amount)} → ${describe(band)}`).join(" · ")}</span></div>
  </section>;
}
