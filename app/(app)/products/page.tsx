"use client";

import { useEffect, useMemo, useState } from "react";
import { api, getUser } from "@/lib/api";
import { confirmDialog } from "@/components/Confirm";
import Drawer from "@/components/Drawer";
import { CustomFieldsInput, type CustomFieldValues } from "@/components/CustomFields";
import DataGrid from "@/components/grid/DataGrid";
import BulkImportAction from "@/components/BulkImportAction";
import { productsImport } from "@/lib/bulk-import-configs";

type Product = {
  id: string;
  parent_id?: string | null;
  level: number; // 1 Segment, 2 Vertical, 3 Brand, 4 Item
  name: string;
  head_name?: string | null;
  head_user_id?: string | null;
  head_employee_code?: string | null;
  item_code?: string | null;
  unit_price?: number | null;
  price_deviation?: number | null;
  attributes?: Record<string, string> | null;
  custom_fields?: CustomFieldValues;
  sort_order: number;
  is_active: boolean;
};

type AttrRow = { k: string; v: string };

function attrsToRows(a?: Record<string, string> | null): AttrRow[] {
  if (!a) return [];
  return Object.entries(a).map(([k, v]) => ({ k, v }));
}

function rowsToAttrs(rows: AttrRow[]): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  for (const r of rows) {
    if (r.k.trim()) out[r.k.trim()] = r.v;
  }
  return Object.keys(out).length ? out : undefined;
}

type UserOpt = {
  id: string;
  first_name: string;
  last_name: string;
  employee_code?: string | null;
};

type Row = { node: Product; depth: number };

const LEVELS: Record<number, { label: string; background: string; color: string }> = {
  1: { label: "Segment", background: "#e0e9f9", color: "#1d4ed8" },
  2: { label: "Vertical", background: "#f3e8ff", color: "#7e22ce" },
  3: { label: "Brand", background: "#ccfbf1", color: "#0f766e" },
  4: { label: "Item", background: "#f1f5f9", color: "#475569" },
};

const EDITORS = ["super_admin", "hr_admin", "manager", "lead"];

function inr(v?: number | null): string {
  const n = Number(v ?? 0);
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(1)} L`;
  if (n >= 1e3) return `₹${(n / 1e3).toFixed(1)}k`;
  return `₹${n.toFixed(0)}`;
}

function levelBadge(level: number) {
  const s = LEVELS[level] ?? LEVELS[4];
  return <span className="badge" style={{ background: s.background, color: s.color }}>{s.label}</span>;
}

function headLabel(p: Product): string | null {
  if (p.head_user_id) {
    const u = p.head_employee_code ? `${p.head_employee_code} · ` : "";
    return `${u}${p.head_name ?? ""}`.trim() || p.head_name || null;
  }
  return p.head_name ?? null;
}

export default function ProductsPage() {
  const me = getUser();
  const canEdit = me ? EDITORS.includes(me.role) : false;

  const [items, setItems] = useState<Product[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Drawer state: null closed; create carries the parent (or null for a new
  // segment); edit carries the node.
  const [createParent, setCreateParent] = useState<Product | null | "closed">("closed");
  const [editing, setEditing] = useState<Product | null>(null);
  const [users, setUsers] = useState<UserOpt[]>([]);
  const [form, setForm] = useState({ name: "", head_user_id: "", item_code: "", unit_price: "", price_deviation: "", sort_order: "0", is_active: true, attrs: [] as AttrRow[], custom_fields: {} as CustomFieldValues });

  async function load() {
    try {
      const res = await api<{ data: Product[] }>("/api/v1/products");
      setItems(res.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed to load");
    }
  }

  useEffect(() => {
    load();
    api<{ data: UserOpt[] }>("/api/v1/users?limit=500").then((r) => setUsers(r.data)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Render as a depth-first tree: roots (segments) then children sorted.
  const rows = useMemo<Row[]>(() => {
    const byParent = new Map<string | null, Product[]>();
    for (const p of items) {
      const key = p.parent_id ?? null;
      byParent.set(key, [...(byParent.get(key) ?? []), p]);
    }
    const sortFn = (a: Product, b: Product) => a.sort_order - b.sort_order || a.name.localeCompare(b.name);
    for (const list of byParent.values()) list.sort(sortFn);
    const out: Row[] = [];
    const walk = (parent: string | null, depth: number) => {
      for (const n of byParent.get(parent) ?? []) {
        out.push({ node: n, depth });
        walk(n.id, depth + 1);
      }
    };
    walk(null, 0);
    return out;
  }, [items]);

  function openCreate(parent: Product | null) {
    setCreateParent(parent);
    setForm({ name: "", head_user_id: "", item_code: "", unit_price: "", price_deviation: "", sort_order: "0", is_active: true, attrs: [], custom_fields: {} as CustomFieldValues });
  }

  function openEdit(p: Product) {
    setEditing(p);
    setForm({
      name: p.name,
      head_user_id: p.head_user_id ?? "",
      item_code: p.item_code ?? "",
      unit_price: p.unit_price != null ? String(p.unit_price) : "",
      price_deviation: p.price_deviation != null ? String(p.price_deviation) : "",
      sort_order: String(p.sort_order),
      is_active: p.is_active,
      attrs: attrsToRows(p.attributes),
      custom_fields: p.custom_fields ?? {},
    });
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (createParent === "closed") return;
    try {
      const level = createParent ? createParent.level + 1 : 1;
      const attrs = rowsToAttrs(form.attrs);
      await api("/api/v1/products", {
        method: "POST",
        body: JSON.stringify({
          parent_id: createParent ? createParent.id : null,
          level,
          name: form.name,
          head_user_id: level <= 2 ? form.head_user_id || null : null,
          ...(attrs ? { attributes: attrs } : {}),
          custom_fields: form.custom_fields,
          item_code: level === 4 ? form.item_code || null : null,
          unit_price: level === 4 && form.unit_price ? Number(form.unit_price) : null,
          price_deviation: level === 4 && form.price_deviation ? Number(form.price_deviation) : null,
          sort_order: Number(form.sort_order) || 0,
          is_active: true,
        }),
      });
      setCreateParent("closed");
      setNotice("Created.");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "create failed");
    }
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    try {
      const attrs = rowsToAttrs(form.attrs);
      await api(`/api/v1/products/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: form.name,
          head_user_id: editing.level <= 2 ? form.head_user_id || null : null,
          attributes: attrs ?? {},
          custom_fields: form.custom_fields,
          item_code: editing.level === 4 ? form.item_code || null : null,
          unit_price: editing.level === 4 && form.unit_price ? Number(form.unit_price) : null,
          price_deviation: editing.level === 4 && form.price_deviation ? Number(form.price_deviation) : null,
          sort_order: Number(form.sort_order) || 0,
          is_active: form.is_active,
        }),
      });
      setEditing(null);
      setNotice("Saved.");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "update failed");
    }
  }

  async function remove(p: Product) {
    const ok = await confirmDialog({
      title: `Delete "${p.name}"?`,
      message: "Its children (segments, verticals, brands, items) will be deleted too.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/v1/products/${p.id}`, { method: "DELETE" });
      setNotice("Deleted.");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "delete failed");
    }
  }

  async function duplicate(p: Product) {
    if (p.level !== 4 || !p.parent_id) return;
    try {
      await api("/api/v1/products", {
        method: "POST",
        body: JSON.stringify({
          parent_id: p.parent_id,
          level: 4,
          name: `${p.name} (Copy)`,
          item_code: p.item_code ? `${p.item_code}-C` : null,
          unit_price: p.unit_price ?? null,
          price_deviation: p.price_deviation ?? null,
          attributes: p.attributes ?? {},
          sort_order: p.sort_order + 1,
          is_active: true,
        }),
      });
      setNotice("Item duplicated — edit the copy to adjust code/price.");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "duplicate failed");
    }
  }

  const setAttr = (i: number, patch: Partial<AttrRow>) =>
    setForm((f) => ({ ...f, attrs: f.attrs.map((a, j) => (j === i ? { ...a, ...patch } : a)) }));

  const createLevel = createParent === "closed" || createParent === null ? 1 : createParent.level + 1;

  return (
    <>
      <h1>Product Master</h1>
      <p className="muted">
        Segment → Vertical → Brand → Items. Heads on segments and verticals approve
        opportunities by value range; items carry model codes and prices for quotations.
      </p>
      {error && <p className="error">{error}</p>}
      {notice && <p className="badge green" style={{ marginBottom: 12 }}>{notice}</p>}

      <div className="toolbar">
        <span className="muted">Catalog structure and item pricing used by opportunities and quotations.</span>
        {canEdit && <><BulkImportAction config={productsImport(items, users)} onComplete={load} /><button onClick={() => openCreate(null)}>+ New segment</button></>}
      </div>

      <DataGrid
        label="Product master"
        rows={rows}
        rowKey={(row) => row.node.id}
        empty="No products yet — add your first segment."
        showToolbar
        columns={[
          { key: "name", header: "Name", width: 220, minWidth: 200, value: (row) => row.node.name, render: (row) => <span style={{ display: "block", boxSizing: "border-box", paddingLeft: row.depth * 20, fontWeight: row.depth === 0 ? 600 : 400, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{row.depth > 0 && <span className="muted">└ </span>}{row.node.name}</span> },
          { key: "level", header: "Level", value: (row) => LEVELS[row.node.level]?.label ?? "Item", render: (row) => levelBadge(row.node.level) },
          { key: "head", header: "Head", value: (row) => headLabel(row.node) ?? "", render: (row) => headLabel(row.node) ?? "—" },
          { key: "price", header: "Item code / Price", width: 260, minWidth: 240, value: (row) => `${row.node.item_code ?? ""} ${row.node.unit_price ?? ""}`, render: (row) => row.node.level === 4 ? <div style={{ display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}>{row.node.item_code ? <span className="badge gray">{row.node.item_code}</span> : "—"}{row.node.unit_price != null && <span className="muted">{inr(row.node.unit_price)}</span>}{row.node.price_deviation != null && <span className="badge" style={{ background: "#fef3c7", color: "#b45309" }}>±{row.node.price_deviation}%</span>}</div> : <span className="muted">—</span> },
          { key: "status", header: "Status", value: (row) => row.node.is_active ? "active" : "inactive", render: (row) => <span className={`badge ${row.node.is_active ? "green" : ""}`}>{row.node.is_active ? "active" : "inactive"}</span> },
          { key: "actions", header: "", hide: !canEdit, render: (row) => <div className="workflow-inline-actions">{row.node.level < 4 && <button className="small ghost" onClick={() => openCreate(row.node)}>+ {LEVELS[row.node.level + 1].label}</button>}<button className="small ghost" onClick={() => openEdit(row.node)}>Edit</button>{row.node.level === 4 && <button className="small ghost" onClick={() => duplicate(row.node)} title="Duplicate item" aria-label={`Duplicate ${row.node.name}`}>⧉</button>}<button className="small danger" onClick={() => remove(row.node)} aria-label={`Delete ${row.node.name}`}>✕</button></div>, sortable: false, filter: false, minWidth: 240 },
        ]}
      />

      {/* ── Create ── */}
      <Drawer open={createParent !== "closed"} title={createParent && createParent !== "closed" ? `New ${LEVELS[createLevel].label} under ${createParent.name}` : "New Segment"} onClose={() => setCreateParent("closed")}>
        <form onSubmit={create}>
          <div className="field">
            <label>Name</label>
            <input placeholder={createLevel === 4 ? "e.g. Ball valve DN50 PN16" : "Name"} value={form.name} required onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          {createLevel <= 2 && (
            <div className="field">
              <label>{createLevel === 1 ? "Segment Head" : "Vertical Head"}</label>
              <select value={form.head_user_id} onChange={(e) => setForm({ ...form, head_user_id: e.target.value })}>
                <option value="">— none —</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.employee_code ? `${u.employee_code} · ` : ""}{u.first_name} {u.last_name}
                  </option>
                ))}
              </select>
              <p className="muted">Picked from User Management — the chosen user approves opportunities in the 3–5L band.</p>
            </div>
          )}
          {createLevel === 4 && (
            <>
              <div className="field-row">
                <div className="field">
                  <label>Item code</label>
                  <input placeholder="e.g. KS2F1A2NGRCN" value={form.item_code} onChange={(e) => setForm({ ...form, item_code: e.target.value })} />
                </div>
                <div className="field">
                  <label>Unit price (₹)</label>
                  <input type="number" min="0" step="0.01" value={form.unit_price} onChange={(e) => setForm({ ...form, unit_price: e.target.value })} />
                </div>
                <div className="field">
                  <label>Price deviation (±%)</label>
                  <input type="number" min="0" max="100" step="0.01" placeholder="e.g. 5" value={form.price_deviation} onChange={(e) => setForm({ ...form, price_deviation: e.target.value })} />
                </div>
              </div>
              <p className="muted">Price deviation is how far a quoted price may move from the list price for this item.</p>
            </>
          )}
          <div className="field">
            <label>Custom attributes <span className="muted">(optional — HSN, GST %, warranty, specs…)</span></label>
            {form.attrs.map((a, i) => (
              <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6 }}>
                <input placeholder="Name" value={a.k} style={{ flex: 1 }} onChange={(e) => setAttr(i, { k: e.target.value })} />
                <input placeholder="Value" value={a.v} style={{ flex: 1 }} onChange={(e) => setAttr(i, { v: e.target.value })} />
                <button type="button" className="small danger" onClick={() => setForm((f) => ({ ...f, attrs: f.attrs.filter((_, j) => j !== i) }))}>✕</button>
              </div>
            ))}
            <button type="button" className="small ghost" onClick={() => setForm((f) => ({ ...f, attrs: [...f.attrs, { k: "", v: "" }] }))}>+ Add attribute</button>
          </div>
          <CustomFieldsInput entity="product" value={form.custom_fields} onChange={(custom_fields) => setForm({ ...form, custom_fields })} />
          <div className="field">
            <label>Sort order</label>
            <input type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: e.target.value })} />
          </div>
          <div className="drawer-actions">
            <button type="button" className="ghost" onClick={() => setCreateParent("closed")}>Cancel</button>
            <button type="submit">Create</button>
          </div>
        </form>
      </Drawer>

      {/* ── Edit ── */}
      <Drawer open={editing !== null} title={editing ? `Edit — ${editing.name}` : ""} onClose={() => setEditing(null)}>
        {editing && (
          <form onSubmit={saveEdit}>
            <div className="field">
              <label>Name</label>
              <input value={form.name} required onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            {editing.level <= 2 && (
              <div className="field">
                <label>{editing.level === 1 ? "Segment Head" : "Vertical Head"}</label>
                <select value={form.head_user_id} onChange={(e) => setForm({ ...form, head_user_id: e.target.value })}>
                  <option value="">— none —</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.employee_code ? `${u.employee_code} · ` : ""}{u.first_name} {u.last_name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {editing.level === 4 && (
              <div className="field-row">
                <div className="field">
                  <label>Item code</label>
                  <input value={form.item_code} onChange={(e) => setForm({ ...form, item_code: e.target.value })} />
                </div>
                <div className="field">
                  <label>Unit price (₹)</label>
                  <input type="number" min="0" step="0.01" value={form.unit_price} onChange={(e) => setForm({ ...form, unit_price: e.target.value })} />
                </div>
                <div className="field">
                  <label>Price deviation (±%)</label>
                  <input type="number" min="0" max="100" step="0.01" value={form.price_deviation} onChange={(e) => setForm({ ...form, price_deviation: e.target.value })} />
                </div>
              </div>
            )}
            <div className="field">
              <label>Custom attributes <span className="muted">(optional)</span></label>
              {form.attrs.length > 0 && (
                <div style={{ marginBottom: 8 }}>
                  {Object.entries(editing?.attributes ?? {}).filter(([k]) => !form.attrs.some((a) => a.k === k)).map(([k, v]) => (
                    <span key={k} className="badge gray" style={{ marginRight: 4 }}>{k}: {v}</span>
                  ))}
                </div>
              )}
              {form.attrs.map((a, i) => (
                <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6 }}>
                  <input placeholder="Name" value={a.k} style={{ flex: 1 }} onChange={(e) => setAttr(i, { k: e.target.value })} />
                  <input placeholder="Value" value={a.v} style={{ flex: 1 }} onChange={(e) => setAttr(i, { v: e.target.value })} />
                  <button type="button" className="small danger" onClick={() => setForm((f) => ({ ...f, attrs: f.attrs.filter((_, j) => j !== i) }))}>✕</button>
                </div>
              ))}
              <button type="button" className="small ghost" onClick={() => setForm((f) => ({ ...f, attrs: [...f.attrs, { k: "", v: "" }] }))}>+ Add attribute</button>
            </div>
            <CustomFieldsInput entity="product" value={form.custom_fields} onChange={(custom_fields) => setForm({ ...form, custom_fields })} />
            <div className="field-row">
              <div className="field">
                <label>Sort order</label>
                <input type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: e.target.value })} />
              </div>
              <div className="field">
                <label>Status</label>
                <select value={form.is_active ? "active" : "inactive"} onChange={(e) => setForm({ ...form, is_active: e.target.value === "active" })}>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>
            <div className="drawer-actions">
              <button type="button" className="ghost" onClick={() => setEditing(null)}>Cancel</button>
              <button type="submit">Save changes</button>
            </div>
          </form>
        )}
      </Drawer>
    </>
  );
}
