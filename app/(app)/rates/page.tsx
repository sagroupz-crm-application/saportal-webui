"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { useSettings, vehicleLabel } from "@/lib/settings";
import Drawer from "@/components/Drawer";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminTable from "@/components/admin/AdminTable";
import EmptyState from "@/components/admin/EmptyState";
import StatusBadge from "@/components/admin/StatusBadge";
import RowActions from "@/components/admin/RowActions";
import DrawerFooter from "@/components/admin/DrawerFooter";
import FieldHelp from "@/components/admin/FieldHelp";
import { confirmDialog } from "@/components/Confirm";
import { useUnsavedChanges } from "@/components/admin/useUnsavedChanges";
import BulkImportAction from "@/components/BulkImportAction";
import { ratesImport } from "@/lib/bulk-import-configs";

type Rate = { id: string; vehicle: string; rate_per_km: number; km_cap_daily: number; effective_from: string; is_active: boolean };
type RateForm = { vehicle: string; rate_per_km: string; km_cap_daily: string; effective_from: string };
const FALLBACK_VEHICLES = ["two_wheeler", "car"];
const EMPTY: RateForm = { vehicle: "two_wheeler", rate_per_km: "", km_cap_daily: "200", effective_from: new Date().toISOString().slice(0, 10) };

export default function RatesPage() {
  const [rates, setRates] = useState<Rate[]>([]); const [error, setError] = useState<string | null>(null); const [notice, setNotice] = useState<string | null>(null); const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false); const [editing, setEditing] = useState<Rate | null>(null); const [form, setForm] = useState<RateForm>(EMPTY); const [initial, setInitial] = useState<RateForm>(EMPTY); const [busy, setBusy] = useState(false);
  const settings = useSettings(); const vehicles = settings.vehicle_types?.length ? settings.vehicle_types.map((t) => t.key) : FALLBACK_VEHICLES;
  const dirty = showForm && JSON.stringify(form) !== JSON.stringify(initial); const guard = useUnsavedChanges(dirty);
  const load = useCallback(async () => { setLoading(true); try { const res = await api<{ data: Rate[] }>("/api/v1/expense-rates"); setRates(res.data); } catch (e) { setError(e instanceof Error ? e.message : "Failed to load rates"); } finally { setLoading(false); } }, []);
  useEffect(() => { void load(); }, [load]);
  const groups = useMemo(() => vehicles.map((vehicle) => ({ vehicle, rows: rates.filter((rate) => rate.vehicle === vehicle).sort((a, b) => b.effective_from.localeCompare(a.effective_from)) })).filter((group) => group.rows.length), [rates, vehicles]);
  function open(rate?: Rate) { const next = rate ? { vehicle: rate.vehicle, rate_per_km: String(rate.rate_per_km), km_cap_daily: String(rate.km_cap_daily), effective_from: rate.effective_from.slice(0, 10) } : { ...EMPTY, vehicle: vehicles[0] ?? "two_wheeler" }; setEditing(rate ?? null); setForm(next); setInitial(next); setShowForm(true); setError(null); }
  async function close() { if (await guard()) setShowForm(false); }
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try { await api(editing ? `/api/v1/expense-rates/${editing.id}` : "/api/v1/expense-rates", { method: editing ? "PATCH" : "POST", body: JSON.stringify({ vehicle: form.vehicle, rate_per_km: Number(form.rate_per_km), km_cap_daily: Number(form.km_cap_daily), effective_from: form.effective_from }) }); setShowForm(false); setNotice(editing ? "Rate updated." : "Effective-dated rate added."); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : "Rate save failed"); } finally { setBusy(false); }
  }
  async function toggle(rate: Rate) { try { await api(`/api/v1/expense-rates/${rate.id}`, { method: "PATCH", body: JSON.stringify({ is_active: !rate.is_active }) }); setNotice(rate.is_active ? "Rate deactivated. Historical claims remain unchanged." : "Rate activated for eligible new claims."); await load(); } catch (err) { setError(err instanceof Error ? err.message : "Status update failed"); } }
  async function remove(rate: Rate) { if (!await confirmDialog({ title: `Delete ${vehicleLabel(settings, rate.vehicle)} rate?`, message: `This deletes the ${rate.rate_per_km}/km rate effective ${rate.effective_from.slice(0, 10)}.`, impact: "Existing claims keep their calculated amounts. Delete only an incorrectly entered rate; deactivate it to preserve configuration history.", typedConfirmation: "DELETE", confirmLabel: "Delete rate", danger: true })) return; try { await api(`/api/v1/expense-rates/${rate.id}`, { method: "DELETE" }); setNotice("Rate deleted."); await load(); } catch (err) { setError(err instanceof Error ? err.message : "Delete failed"); } }
  const columns = [
    { key: "effective", header: "Effective from", render: (r: Rate) => new Date(`${r.effective_from.slice(0, 10)}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) },
    { key: "rate", header: "Rate / km", render: (r: Rate) => <b>{new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(r.rate_per_km)}</b> },
    { key: "cap", header: "Daily km cap", render: (r: Rate) => `${r.km_cap_daily} km` },
    { key: "status", header: "Status", render: (r: Rate) => <StatusBadge active={r.is_active} /> },
    { key: "actions", header: "", render: (r: Rate) => <RowActions label={`${vehicleLabel(settings, r.vehicle)} ${r.effective_from}`} actions={[{ key: "edit", label: "Edit", onClick: () => open(r) }, { key: "active", label: r.is_active ? "Deactivate" : "Activate", onClick: () => void toggle(r) }]} menuActions={[{ key: "delete", label: "Delete", danger: true, onClick: () => void remove(r) }]} /> },
  ];
  return <>
    <AdminPageHeader group="Finance & governance" title="Expense Rates" subtitle="Maintain effective-dated vehicle reimbursement rates and daily distance limits without changing historical claims." action={<div className="page-actions"><BulkImportAction config={ratesImport(rates, vehicles.map((key) => ({ key, label: vehicleLabel(settings, key) })))} onComplete={load} disabled={!vehicles.length} /><button onClick={() => open()}>+ New rate</button></div>} />
    {error && <div className="error-banner" role="alert">{error}<button className="link-button" onClick={() => setError(null)}>Dismiss</button></div>}{notice && <div className="success-banner" role="status">{notice}<button className="link-button" onClick={() => setNotice(null)}>Dismiss</button></div>}
    {!loading && !rates.length && <EmptyState icon="gauge" title="No expense rates configured" message="Add the first effective-dated rate so local visit reimbursement can be calculated." action={<button onClick={() => open()}>+ New rate</button>} />}
    {groups.map((group) => <section className="rate-history-group" key={group.vehicle}><h2>{vehicleLabel(settings, group.vehicle)} <span className="muted">· {group.rows.length} historical rate{group.rows.length === 1 ? "" : "s"}</span></h2><AdminTable label={`${vehicleLabel(settings, group.vehicle)} rate history`} rows={group.rows} rowKey={(r) => r.id} loading={loading} empty={<span />} columns={columns} /></section>)}
    <Drawer open={showForm} title={editing ? "Edit expense rate" : "New expense rate"} dirty={dirty} onClose={() => void close()}><form onSubmit={save}>
      <div className="field"><label>Vehicle<span className="required-mark">*</span></label><select value={form.vehicle} onChange={(e) => setForm({ ...form, vehicle: e.target.value })}>{vehicles.map((v) => <option key={v} value={v}>{vehicleLabel(settings, v)}</option>)}</select></div>
      <div className="field-row"><div className="field"><label>Rate per km<span className="required-mark">*</span></label><input type="number" step="0.01" min="0" required value={form.rate_per_km} onChange={(e) => setForm({ ...form, rate_per_km: e.target.value })} /></div><div className="field"><label>Daily km cap<span className="required-mark">*</span></label><input type="number" min="1" required value={form.km_cap_daily} onChange={(e) => setForm({ ...form, km_cap_daily: e.target.value })} /></div></div>
      <div className="field"><label>Effective from<span className="required-mark">*</span></label><input type="date" required value={form.effective_from} onChange={(e) => setForm({ ...form, effective_from: e.target.value })} /><FieldHelp>The latest active rate on or before a visit date is used. Historical rates stay available for audit.</FieldHelp></div>
      <DrawerFooter onCancel={() => void close()} submitLabel={editing ? "Save changes" : "Add rate"} busy={busy} />
    </form></Drawer>
  </>;
}
