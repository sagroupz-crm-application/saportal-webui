"use client";

import type { DynamicData, DynamicValue, FieldDefinition, UserOption } from "@/lib/operations";

export function DynamicRecordFields({ fields, value, onChange, users }: {
  fields: FieldDefinition[];
  value: DynamicData;
  onChange: (value: DynamicData) => void;
  users: UserOption[];
}) {
  const set = (name: string, next: DynamicValue) => onChange({ ...value, [name]: next });
  return (
    <div className="dynamic-field-grid">
      {fields.map((field) => {
        const current = value[field.name];
        const label = <>{field.label}{field.required && <span className="required-mark"> *</span>}</>;
        if (field.type === "boolean") {
          return <label className="dynamic-check" key={field.name}><input type="checkbox" checked={Boolean(current)} onChange={(e) => set(field.name, e.target.checked)} /><span>{label}</span></label>;
        }
        return (
          <div className="field" key={field.name}>
            <label>{label}</label>
            {field.type === "textarea" ? (
              <textarea rows={3} required={field.required} value={String(current ?? "")} onChange={(e) => set(field.name, e.target.value)} />
            ) : field.type === "select" ? (
              <select required={field.required} value={String(current ?? "")} onChange={(e) => set(field.name, e.target.value)}>
                <option value="">Select {field.label.toLowerCase()}</option>
                {(field.options ?? []).map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            ) : field.type === "user" ? (
              <select required={field.required} value={String(current ?? "")} onChange={(e) => set(field.name, e.target.value)}>
                <option value="">Select user</option>
                {users.map((user) => <option key={user.id} value={user.id}>{user.name}{user.employee_code ? ` · ${user.employee_code}` : ""}</option>)}
              </select>
            ) : (
              <input
                type={field.type === "number" ? "number" : field.type === "date" ? "date" : field.type === "url" ? "url" : "text"}
                step={field.type === "number" ? "any" : undefined}
                required={field.required}
                value={String(current ?? "")}
                placeholder={field.type === "url" ? "https://" : field.label}
                onChange={(e) => set(field.name, field.type === "number" && e.target.value !== "" ? Number(e.target.value) : e.target.value)}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

export function displayDynamicValue(value: DynamicValue | undefined, field: FieldDefinition, users: UserOption[]): string {
  if (value === undefined || value === "") return "—";
  if (field.type === "boolean") return value ? "Yes" : "No";
  if (field.type === "user") return users.find((user) => user.id === value)?.name ?? String(value);
  return String(value);
}
