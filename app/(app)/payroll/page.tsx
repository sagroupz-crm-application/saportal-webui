"use client";

import { useEffect, useMemo, useState } from "react";
import { api, badge, download, getUser } from "@/lib/api";
import DataGrid from "@/components/grid/DataGrid";

type Payslip = {
  id: string;
  user_id: string;
  user_name: string;
  employee_code?: string;
  month: string;
  working_days: number;
  present_days: number;
  leave_days: number;
  lop_days: number;
  gross: number;
  lop_amount: number;
  total_deductions: number;
  net_pay: number;
  status: string;
  generated_at?: string;
  finalized_at?: string;
};

type Structure = {
  user_id: string;
  user_name: string;
  basic: number;
  hra: number;
  conveyance: number;
  medical: number;
  special: number;
  pf: number;
  professional_tax: number;
  effective_from: string;
  is_active: boolean;
};

type Opt = { id: string; name: string; employee_code?: string };
type Components = {
  basic: number; hra: number; conveyance: number; medical: number;
  special: number; pf: number; professional_tax: number;
};

const HR_ROLES = ["super_admin", "hr_admin", "manager"];
const money = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

export default function PayrollPage() {
  const me = getUser();
  const isHR = HR_ROLES.includes(me?.role ?? "");

  const [tab, setTab] = useState<"payslips" | "structures">("payslips");
  const [month, setMonth] = useState(thisMonth());
  const [rows, setRows] = useState<Payslip[]>([]);
  const [structures, setStructures] = useState<Structure[]>([]);
  const [users, setUsers] = useState<Opt[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [components, setComponents] = useState<Record<string, Components>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // structure form
  const [sUser, setSUser] = useState("");
  const [sForm, setSForm] = useState({ basic: "20000", hra: "8000", conveyance: "1600", medical: "1250", special: "3150", pf: "1800", professional_tax: "200" });

  async function load() {
    setError(null);
    try {
      const res = await api<{ data: Payslip[] }>(`/api/v1/payroll/payslips?month=${month}`);
      setRows(res.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed to load");
    }
  }

  async function loadStructures() {
    try {
      const res = await api<{ data: Structure[] }>("/api/v1/payroll/structures");
      setStructures(res.data);
    } catch { /* not permitted */ }
  }

  useEffect(() => {
    load();
    if (isHR) {
      loadStructures();
      api<{ data: Opt[] }>("/api/v1/users?limit=500").then((r) => setUsers(r.data)).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function generate() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api<{ generated: number; locked: number }>("/api/v1/payroll/payslips/generate", {
        method: "POST",
        body: JSON.stringify({ month }),
      });
      setNotice(`Generated ${res.generated} draft payslip(s)${res.locked ? `, ${res.locked} finalized one(s) left untouched` : ""}.`);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "generate failed");
    } finally {
      setBusy(false);
    }
  }

  async function finalize(id: string) {
    try {
      await api(`/api/v1/payroll/payslips/${id}/finalize`, { method: "POST", body: "{}" });
      setNotice("Payslip finalized.");
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "finalize failed");
    }
  }

  async function showDetail(ps: Payslip) {
    if (expanded === ps.id) {
      setExpanded(null);
      return;
    }
    setExpanded(ps.id);
    if (!components[ps.user_id]) {
      try {
        const res = await api<{ components: Components }>(`/api/v1/payroll/payslips/${ps.id}`);
        setComponents((c) => ({ ...c, [ps.user_id]: res.components }));
      } catch { /* structure may be missing */ }
    }
  }

  async function saveStructure() {
    setError(null);
    try {
      await api("/api/v1/payroll/structures", {
        method: "PUT",
        body: JSON.stringify({
          user_id: sUser,
          basic: Number(sForm.basic) || 0, hra: Number(sForm.hra) || 0,
          conveyance: Number(sForm.conveyance) || 0, medical: Number(sForm.medical) || 0,
          special: Number(sForm.special) || 0, pf: Number(sForm.pf) || 0,
          professional_tax: Number(sForm.professional_tax) || 0,
        }),
      });
      setNotice("Salary structure saved.");
      loadStructures();
    } catch (e) {
      setError(e instanceof Error ? e.message : "save failed");
    }
  }

  const kpis = useMemo(() => {
    const gross = rows.reduce((s, r) => s + r.gross, 0);
    const net = rows.reduce((s, r) => s + r.net_pay, 0);
    const lop = rows.reduce((s, r) => s + r.lop_amount, 0);
    return [
      { label: "Headcount", value: rows.length },
      { label: "Gross payroll", value: money(gross) },
      { label: "LOP deduction", value: money(lop) },
      { label: "Net payout", value: money(net) },
      { label: "Finalized", value: rows.filter((r) => r.status === "finalized").length },
    ];
  }, [rows]);

  const detailRow = (ps: Payslip) => {
    const c = components[ps.user_id];
    return <div className="app-grid-detail-panel">
      <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
        <div>
          <div className="muted" style={{ fontSize: 11, textTransform: "uppercase", fontWeight: 700 }}>Attendance</div>
          <div style={{ marginTop: 3 }}>{ps.working_days} working days</div>
          <div>{ps.present_days} present · {ps.leave_days} on approved leave</div>
          <div style={{ color: ps.lop_days > 0 ? "#b91c1c" : undefined }}>{ps.lop_days} loss of pay ({money(ps.lop_amount)})</div>
        </div>
        {c && <div>
          <div className="muted" style={{ fontSize: 11, textTransform: "uppercase", fontWeight: 700 }}>Earnings</div>
          <div style={{ marginTop: 3 }}>Basic {money(c.basic)} · HRA {money(c.hra)}</div>
          <div>Conveyance {money(c.conveyance)} · Medical {money(c.medical)}</div>
          <div>Special {money(c.special)}</div>
        </div>}
        {c && <div>
          <div className="muted" style={{ fontSize: 11, textTransform: "uppercase", fontWeight: 700 }}>Deductions</div>
          <div style={{ marginTop: 3 }}>PF {money(c.pf)} · Prof. tax {money(c.professional_tax)}</div>
          <div>LOP {money(ps.lop_amount)}</div>
          <div style={{ fontWeight: 700 }}>Net pay {money(ps.net_pay)}</div>
        </div>}
      </div>
    </div>;
  };

  return (
    <>
      <div className="page-head">
        <h1>Payroll</h1>
        <div className="sub">
          Monthly payslips are computed from geo-verified attendance, approved leave and the
          holiday calendar — loss of pay is derived, never keyed in. Finalized payslips are locked.
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      {notice && <p className="badge green" style={{ marginBottom: 12 }}>{notice}</p>}

      <div className="stat-grid" style={{ marginBottom: 18 }}>
        {kpis.map((k) => (
          <div key={k.label} className="stat-card">
            <div className="value">{k.value}</div>
            <div className="label">{k.label}</div>
          </div>
        ))}
      </div>

      <div className="toolbar">
        <button className={tab === "payslips" ? "" : "ghost"} onClick={() => setTab("payslips")}>Payslips</button>
        {isHR && (
          <button className={tab === "structures" ? "" : "ghost"} onClick={() => setTab("structures")}>Salary structures</button>
        )}
        <span style={{ flex: 1 }} />
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        <button className="ghost" onClick={load}>Load</button>
        {isHR && (
          <button onClick={generate} disabled={busy}>{busy ? "Working…" : "Generate / refresh"}</button>
        )}
        {isHR && rows.length > 0 && (
          <button className="ghost" onClick={() => download(`/api/v1/payroll/payslips/export?month=${month}`, `payroll-${month}.csv`)}>
            Export CSV
          </button>
        )}
      </div>

      {tab === "payslips" && <>
        <DataGrid
          label="Payslips"
          rows={rows}
          rowKey={(payslip) => payslip.id}
          empty={`No payslips for ${month} yet.${isHR ? " Click Generate." : ""}`}
          onRowClick={(payslip) => void showDetail(payslip)}
          showToolbar
          columns={[
            { key: "user_name", header: "Employee", value: (payslip) => `${payslip.user_name} ${payslip.employee_code ?? ""}`, render: (payslip) => <>{payslip.user_name}{payslip.employee_code && <span className="muted"> · {payslip.employee_code}</span>}</> },
            { key: "month", header: "Month", hide: !isHR, render: (payslip) => payslip.month.slice(0, 7) },
            { key: "working_days", header: "Working", width: 100 },
            { key: "present_days", header: "Present", width: 100 },
            { key: "leave_days", header: "Leave", width: 90 },
            { key: "lop_days", header: "LOP", width: 80, render: (payslip) => <span style={{ color: payslip.lop_days > 0 ? "#b91c1c" : undefined }}>{payslip.lop_days}</span> },
            { key: "net_pay", header: "Net pay", render: (payslip) => <strong>{money(payslip.net_pay)}</strong> },
            { key: "status", header: "Status", hide: !isHR, render: (payslip) => <span className={`badge ${badge(payslip.status)}`}>{payslip.status}</span> },
            { key: "actions", header: "", hide: !isHR, render: (payslip) => payslip.status === "draft" ? <button className="small" onClick={(event) => { event.stopPropagation(); void finalize(payslip.id); }}>Finalize</button> : null, sortable: false, filter: false, width: 110 },
          ]}
        />
        {rows.find((payslip) => payslip.id === expanded) && detailRow(rows.find((payslip) => payslip.id === expanded)!)}
      </>}

      {tab === "structures" && isHR && (
        <>
          <div className="toolbar" style={{ alignItems: "end", flexWrap: "wrap" }}>
            <label>
              <div className="muted" style={{ fontSize: 12 }}>Employee</div>
              <select value={sUser} onChange={(e) => setSUser(e.target.value)} style={{ minWidth: 200 }}>
                <option value="">Select…</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}{u.employee_code ? ` (${u.employee_code})` : ""}
                  </option>
                ))}
              </select>
            </label>
            {(["basic", "hra", "conveyance", "medical", "special", "pf", "professional_tax"] as const).map((k) => (
              <label key={k}>
                <div className="muted" style={{ fontSize: 12 }}>{k.replace(/_/g, " ")}</div>
                <input
                  type="number" min={0} value={sForm[k]} style={{ width: 110 }}
                  onChange={(e) => setSForm({ ...sForm, [k]: e.target.value })}
                />
              </label>
            ))}
            <button onClick={saveStructure} disabled={!sUser}>Save structure</button>
          </div>
          <DataGrid
            label="Salary structures"
            rows={structures}
            rowKey={(structure) => structure.user_id + structure.effective_from}
            empty="No structures yet."
            showToolbar
            columns={[
              { key: "user_name", header: "Employee" },
              { key: "basic", header: "Basic", render: (structure) => money(structure.basic) },
              { key: "hra", header: "HRA", render: (structure) => money(structure.hra) },
              { key: "conveyance", header: "Conveyance", render: (structure) => money(structure.conveyance) },
              { key: "medical", header: "Medical", render: (structure) => money(structure.medical) },
              { key: "special", header: "Special", render: (structure) => money(structure.special) },
              { key: "pf", header: "PF", render: (structure) => money(structure.pf) },
              { key: "professional_tax", header: "Prof. tax", render: (structure) => money(structure.professional_tax) },
              { key: "gross", header: "Gross", value: (structure) => structure.basic + structure.hra + structure.conveyance + structure.medical + structure.special, render: (structure) => <strong>{money(structure.basic + structure.hra + structure.conveyance + structure.medical + structure.special)}</strong> },
              { key: "effective_from", header: "Effective", render: (structure) => structure.effective_from.slice(0, 10) },
            ]}
          />
        </>
      )}
    </>
  );
}
