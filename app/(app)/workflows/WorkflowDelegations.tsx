"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, UserCheck } from "lucide-react";
import { api, getUser } from "@/lib/api";
import Drawer from "@/components/Drawer";
import AdminTable from "@/components/admin/AdminTable";
import DrawerFooter from "@/components/admin/DrawerFooter";
import EmptyState from "@/components/admin/EmptyState";
import FieldHelp from "@/components/admin/FieldHelp";
import { useUnsavedChanges } from "@/components/admin/useUnsavedChanges";
import { formatDate, subjectLabel, type Subject, type UserOpt } from "./workflow-types";

type Delegation = { id: string; delegator_id: string; delegator_name: string; delegate_id: string; delegate_name: string; from_date: string; to_date: string; subjects: string[]; is_active: boolean; created_at: string };
const today = () => new Date().toISOString().slice(0, 10);
const initialForm = () => ({ delegator_id: getUser()?.id ?? "", delegate_id: "", from_date: today(), to_date: today(), subjects: [] as string[], is_active: true });

export default function WorkflowDelegations({ subjects, users }: { subjects: Subject[]; users: UserOpt[] }) {
  const [rows, setRows] = useState<Delegation[]>([]); const [loading, setLoading] = useState(true); const [show, setShow] = useState(false); const [form, setForm] = useState(initialForm); const [initial, setInitial] = useState(""); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null); const [notice, setNotice] = useState<string | null>(null);
  const dirty = show && JSON.stringify(form) !== initial; const guard = useUnsavedChanges(dirty);
  const load = useCallback(async () => { setLoading(true); try { const r = await api<{ data: Delegation[] }>("/api/v1/approval-delegations"); setRows(r.data); } catch (e) { setError(e instanceof Error ? e.message : "Could not load delegations"); } finally { setLoading(false); } }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!form.delegator_id && getUser()?.id) setForm((f) => ({ ...f, delegator_id: getUser()?.id ?? "" })); }, [form.delegator_id]);
  function open() { const next = initialForm(); setForm(next); setInitial(JSON.stringify(next)); setShow(true); setError(null); }
  async function close() { if (await guard()) setShow(false); }
  async function save(e: React.FormEvent) { e.preventDefault(); setBusy(true); setError(null); try { await api("/api/v1/approval-delegations", { method: "POST", body: JSON.stringify(form) }); setNotice("Delegation saved. New matching tasks will route to the delegate."); setShow(false); await load(); } catch (err) { setError(err instanceof Error ? err.message : "Delegation save failed"); } finally { setBusy(false); } }
  async function toggle(row: Delegation) { try { await api(`/api/v1/approval-delegations/${row.id}`, { method: "PATCH", body: JSON.stringify({ is_active: !row.is_active }) }); setNotice(row.is_active ? "Delegation deactivated." : "Delegation activated."); await load(); } catch (e) { setError(e instanceof Error ? e.message : "Could not update delegation"); } }
  return <>
    {error && <div className="error-banner" role="alert">{error}<button className="link-button" onClick={() => setError(null)}>Dismiss</button></div>}{notice && <div className="success-banner" role="status">{notice}<button className="link-button" onClick={() => setNotice(null)}>Dismiss</button></div>}
    <div className="workflow-toolbar"><div><b>Approval delegations</b><div className="muted">Temporarily route new approvals without changing workflow definitions.</div></div><div className="grow" /><button onClick={open}><Plus size={15} /> New delegation</button></div>
    <div className="workflow-summary"><strong>How delegation works</strong><span className="muted">Only newly created tasks are delegated. The original approver, delegate, dates, subjects and every decision remain visible in history. Empty subject selection means all subjects.</span></div>
    <AdminTable label="Approval delegations" rows={rows} rowKey={(r) => r.id} loading={loading} empty={<EmptyState icon="users" title="No delegations" message="Create a dated delegation for yourself; administrators can also configure one for another user." action={<button onClick={open}>+ New delegation</button>} />} columns={[
      { key: "from", header: "Original approver", render: (r: Delegation) => <><b>{r.delegator_name}</b>{r.delegator_id === getUser()?.id && <div className="muted">You</div>}</> },
      { key: "to", header: "Delegate", render: (r: Delegation) => <><UserCheck size={14} style={{ verticalAlign: "middle", marginRight: 6 }} />{r.delegate_name}</> },
      { key: "dates", header: "Effective period", render: (r: Delegation) => <>{r.from_date} <span className="muted">to</span> {r.to_date}</> },
      { key: "subjects", header: "Subjects", render: (r: Delegation) => r.subjects.length ? r.subjects.map((s) => subjectLabel(subjects, s)).join(", ") : "All subjects" },
      { key: "created", header: "Created", render: (r: Delegation) => formatDate(r.created_at) },
      { key: "active", header: "Status", render: (r: Delegation) => <span className={`badge ${r.is_active ? "green" : "gray"}`}>{r.is_active ? "Active" : "Inactive"}</span> },
      { key: "actions", header: "Actions", render: (r: Delegation) => <button className="small ghost" onClick={() => void toggle(r)}>{r.is_active ? "Deactivate" : "Activate"}</button> },
    ]} />
    <Drawer open={show} title="Create approval delegation" dirty={dirty} onClose={() => void close()}><form onSubmit={save}>
      <div className="field"><label>Original approver</label><select value={form.delegator_id} onChange={(e) => setForm({ ...form, delegator_id: e.target.value })}>{users.map((u) => <option key={u.id} value={u.id}>{u.name}{u.id === getUser()?.id ? " (you)" : ""}{u.employee_code ? ` · ${u.employee_code}` : ""}</option>)}</select><FieldHelp>Selecting another user requires workflow administration permission.</FieldHelp></div>
      <div className="field"><label>Delegate *</label><select required value={form.delegate_id} onChange={(e) => setForm({ ...form, delegate_id: e.target.value })}><option value="">Select an active user</option>{users.filter((u) => u.id !== form.delegator_id).map((u) => <option key={u.id} value={u.id}>{u.name}{u.employee_code ? ` · ${u.employee_code}` : ""}</option>)}</select></div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}><div className="field"><label>From date *</label><input required type="date" value={form.from_date} onChange={(e) => setForm({ ...form, from_date: e.target.value })} /></div><div className="field"><label>To date *</label><input required type="date" min={form.from_date} value={form.to_date} onChange={(e) => setForm({ ...form, to_date: e.target.value })} /></div></div>
      <div className="field"><label>Subjects</label><div className="workflow-subject-picker">{subjects.map((s) => <label key={s.subject}><input type="checkbox" checked={form.subjects.includes(s.subject)} onChange={(e) => setForm({ ...form, subjects: e.target.checked ? [...form.subjects, s.subject] : form.subjects.filter((v) => v !== s.subject) })} />{s.label}</label>)}</div><FieldHelp>Leave every subject unselected to delegate all approvals.</FieldHelp></div>
      <label className="dynamic-check"><input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />Active immediately during the selected dates</label>
      <DrawerFooter onCancel={() => void close()} submitLabel="Create delegation" busy={busy} />
    </form></Drawer>
  </>;
}
