"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api, getUser } from "@/lib/api";
import Drawer from "@/components/Drawer";
import { CustomFieldsInput, CustomFieldsView, type CustomFieldValues } from "@/components/CustomFields";
import DataGrid from "@/components/grid/DataGrid";
import BulkImportAction from "@/components/BulkImportAction";
import { customersImport } from "@/lib/bulk-import-configs";
import CustomerLocations from "@/components/customers/CustomerLocations";

type Customer = {
  id: string;
  name: string;
  kind: "customer";
  parent_id: string | null;
  status: string;
  settings: Record<string, unknown>;
  custom_fields?: CustomFieldValues;
  created_at: string;
};

type CustomerForm = { name: string; parent_id: string; status: string; address: string; custom_fields: CustomFieldValues };
const EMPTY_FORM: CustomerForm = { name: "", parent_id: "", status: "active", address: "", custom_fields: {} };

function fmtDate(iso?: string): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function addressOf(customer: Customer): string {
  return typeof customer.settings?.address === "string" ? customer.settings.address : "";
}

export default function OrganizationsPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [locationCustomer, setLocationCustomer] = useState<Customer | null>(null);
  const [form, setForm] = useState<CustomerForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const isSuper = getUser()?.role === "super_admin";

  async function load() {
    try {
      const res = await api<{ data: Customer[] }>("/api/v1/organizations?kind=customer&limit=500");
      setCustomers(res.data);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load customers");
    }
  }

  useEffect(() => { load(); }, []);

  const names = useMemo(() => new Map(customers.map((customer) => [customer.id, customer.name])), [customers]);
  const visible = useMemo(() => customers.filter((customer) => {
    const matchesQuery = !query || `${customer.name} ${addressOf(customer)}`.toLowerCase().includes(query.toLowerCase());
    return matchesQuery && (!statusFilter || customer.status === statusFilter);
  }), [customers, query, statusFilter]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  }

  function openEdit(customer: Customer) {
    setEditing(customer);
    setForm({ name: customer.name, parent_id: customer.parent_id ?? "", status: customer.status, address: addressOf(customer), custom_fields: customer.custom_fields ?? {} });
    setShowForm(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const settings = { ...(editing?.settings ?? {}) };
      if (form.address.trim()) settings.address = form.address.trim();
      else delete settings.address;
      const payload = {
        name: form.name.trim(),
        parent_id: form.parent_id || (editing ? "" : undefined),
        status: form.status,
        settings,
        custom_fields: form.custom_fields,
        ...(editing ? {} : { kind: "customer" }),
      };
      await api(editing ? `/api/v1/organizations/${editing.id}` : "/api/v1/organizations", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      setShowForm(false);
      setEditing(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save customer");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="page-head page-head-actions">
        <div>
          <div className="breadcrumb">Sales / Customer master</div>
          <h1>Customers</h1>
          <div className="sub">External companies you sell to. These records are available in Opportunities, Orders and Service Dispatch—not in user assignment.</div>
        </div>
        {isSuper && <div className="page-actions"><BulkImportAction config={customersImport(customers)} onComplete={load} /><button onClick={openCreate}>+ New customer</button></div>}
      </div>
      {error && <p className="error">{error}</p>}
      <div className="toolbar">
        <input aria-label="Search customers" placeholder="Search customer or address…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select aria-label="Filter customer status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        <span className="muted">{visible.length} of {customers.length} customers</span>
      </div>
      <DataGrid
        label="Customers"
        rows={visible}
        rowKey={(customer) => customer.id}
        empty={customers.length ? "No customers match these filters." : "No customers yet. Add your first external customer company."}
        columns={[
          { key: "name", header: "Customer", render: (customer) => <><b>{customer.name}</b><div className="cell-sub">{customer.parent_id ? "Subsidiary / branch" : "Customer group"}</div><CustomFieldsView entity="customer" values={customer.custom_fields} /></> },
          { key: "parent", header: "Parent company", value: (customer) => customer.parent_id ? names.get(customer.parent_id) ?? "" : "Independent root", render: (customer) => customer.parent_id ? names.get(customer.parent_id) ?? "—" : <span className="muted">Independent root</span> },
          { key: "address", header: "Address", value: addressOf, render: (customer) => addressOf(customer) || <span className="muted">Not provided</span> },
          { key: "status", header: "Status", render: (customer) => <span className={`badge ${customer.status === "active" ? "green" : "gray"}`}>{customer.status}</span> },
          { key: "created_at", header: "Created", render: (customer) => fmtDate(customer.created_at) },
          { key: "actions", header: "Actions", render: (customer) => <div className="row-actions"><Link className="table-link" href={`/accounts?customer=${customer.id}`}>Account 360</Link><button className="small ghost" onClick={() => setLocationCustomer(customer)}>Locations</button>{isSuper && <button className="small ghost" onClick={() => openEdit(customer)}>Edit</button>}</div>, sortable: false, filter: false, minWidth: 250 },
        ]}
      />
      <CustomerLocations open={Boolean(locationCustomer)} customer={locationCustomer} canEdit={isSuper} onClose={() => setLocationCustomer(null)} />
      <Drawer open={showForm} title={editing ? `Edit customer — ${editing.name}` : "New customer"} onClose={() => setShowForm(false)}>
        <form onSubmit={save}>
          <p className="muted">Create an external customer company. To manage your own company divisions, use Administration → Internal Divisions.</p>
          <div className="field">
            <label>Customer name</label>
            <input autoFocus required maxLength={200} placeholder="e.g. Acme Industries" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="field">
            <label>Parent customer company</label>
            <select value={form.parent_id} onChange={(e) => setForm({ ...form, parent_id: e.target.value })}>
              <option value="">No parent — independent customer group</option>
              {customers.filter((customer) => customer.id !== editing?.id).map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}
            </select>
            <p className="muted">Use a parent for subsidiaries, regional branches or customer groups.</p>
          </div>
          <div className="field">
            <label>Billing / primary address</label>
            <textarea rows={3} placeholder="Customer address (optional)" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </div>
          <div className="field">
            <label>Status</label>
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
          <CustomFieldsInput entity="customer" value={form.custom_fields} onChange={(custom_fields) => setForm({ ...form, custom_fields })} />
          <div className="drawer-actions">
            <button type="button" className="ghost" onClick={() => setShowForm(false)}>Cancel</button>
            <button type="submit" disabled={saving}>{saving ? "Saving…" : editing ? "Save changes" : "Create customer"}</button>
          </div>
        </form>
      </Drawer>
      {!isSuper && <p className="muted" style={{ marginTop: 12 }}>Only Super Admin can create or modify customer records.</p>}
    </>
  );
}
