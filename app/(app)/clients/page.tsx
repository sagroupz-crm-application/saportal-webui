"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import Drawer from "@/components/Drawer";
import DataGrid from "@/components/grid/DataGrid";
import BulkImportAction from "@/components/BulkImportAction";
import { clientsImport } from "@/lib/bulk-import-configs";

type Client = {
  id: string;
  name: string;
  contact_person?: string;
  phone?: string;
  email?: string;
  industry?: string;
  address?: string;
};

export default function ClientsPage() {
  const [clients, setClients] = useState<Client[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: "", contact_person: "", phone: "", email: "", industry: "", address: "" });
  const [editing, setEditing] = useState<Client | null>(null);
  const [editForm, setEditForm] = useState({ name: "", contact_person: "", phone: "", email: "", industry: "", address: "" });

  function openEdit(c: Client) {
    setEditing(c);
    setEditForm({
      name: c.name,
      contact_person: c.contact_person ?? "",
      phone: c.phone ?? "",
      email: c.email ?? "",
      industry: c.industry ?? "",
      address: c.address ?? "",
    });
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    try {
      await api(`/api/v1/clients/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editForm.name,
          contact_person: editForm.contact_person || undefined,
          phone: editForm.phone || undefined,
          email: editForm.email || undefined,
          industry: editForm.industry || undefined,
          address: editForm.address || undefined,
        }),
      });
      setEditing(null);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "update failed");
    }
  }

  async function load() {
    try {
      const res = await api<{ data: Client[] }>(`/api/v1/clients?q=${encodeURIComponent(q)}`);
      setClients(res.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed to load");
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/api/v1/clients", {
        method: "POST",
        body: JSON.stringify({
          name: form.name,
          contact_person: form.contact_person || undefined,
          phone: form.phone || undefined,
          email: form.email || undefined,
          industry: form.industry || undefined,
          address: form.address || undefined,
        }),
      });
      setShowForm(false);
      setForm({ name: "", contact_person: "", phone: "", email: "", industry: "", address: "" });
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "create failed");
    }
  }

  return (
    <>
      <h1>Clients</h1>
      {error && <p className="error">{error}</p>}
      <div className="toolbar">
        <input placeholder="Search clients…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="ghost" onClick={load}>Search</button>
        <BulkImportAction config={clientsImport(clients)} onComplete={load} />
        <button onClick={() => setShowForm(true)}>+ New client</button>
      </div>
      <Drawer open={showForm} title="New client" onClose={() => setShowForm(false)}>
        <form onSubmit={create}>
          <div className="field">
            <label>Client name</label>
            <input placeholder="Client name" value={form.name} required onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="field">
            <label>Contact person</label>
            <input placeholder="Contact person" value={form.contact_person} onChange={(e) => setForm({ ...form, contact_person: e.target.value })} />
          </div>
          <div className="field-row">
            <div className="field">
              <label>Phone</label>
              <input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div className="field">
              <label>Email</label>
              <input type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
          </div>
          <div className="field">
            <label>Industry</label>
            <input placeholder="Industry" value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value })} />
          </div>
          <div className="field">
            <label>Address</label>
            <input placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </div>
          <div className="drawer-actions">
            <button type="button" className="ghost" onClick={() => setShowForm(false)}>Cancel</button>
            <button type="submit">Create client</button>
          </div>
        </form>
      </Drawer>
      <DataGrid
        label="Clients"
        rows={clients}
        rowKey={(client) => client.id}
        empty="No clients found. Create a client or change your search."
        columns={[
          { key: "name", header: "Name" },
          { key: "contact_person", header: "Contact", value: (client) => client.contact_person ?? "", render: (client) => client.contact_person ?? "—" },
          { key: "phone", header: "Phone", value: (client) => client.phone ?? "", render: (client) => client.phone ?? "—" },
          { key: "email", header: "Email", value: (client) => client.email ?? "", render: (client) => client.email ?? "—" },
          { key: "industry", header: "Industry", value: (client) => client.industry ?? "", render: (client) => client.industry ?? "—" },
          { key: "actions", header: "", render: (client) => <button className="small ghost" onClick={() => openEdit(client)}>Edit</button>, sortable: false, filter: false, width: 90 },
        ]}
      />
      <Drawer open={editing !== null} title={`Edit client${editing ? ` — ${editing.name}` : ""}`} onClose={() => setEditing(null)}>
        {editing && (
          <form onSubmit={saveEdit}>
            <div className="field">
              <label>Client name</label>
              <input value={editForm.name} required onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} />
            </div>
            <div className="field">
              <label>Contact person</label>
              <input value={editForm.contact_person} onChange={(e) => setEditForm({ ...editForm, contact_person: e.target.value })} />
            </div>
            <div className="field-row">
              <div className="field">
                <label>Phone</label>
                <input value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} />
              </div>
              <div className="field">
                <label>Email</label>
                <input type="email" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} />
              </div>
            </div>
            <div className="field">
              <label>Industry</label>
              <input value={editForm.industry} onChange={(e) => setEditForm({ ...editForm, industry: e.target.value })} />
            </div>
            <div className="field">
              <label>Address</label>
              <input value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} />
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
