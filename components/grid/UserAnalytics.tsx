"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AgGridReact } from "ag-grid-react";
import { BarChart3, RefreshCw } from "lucide-react";
import type { ChartRef, ChartType, ColDef, GridApi } from "ag-grid-community";
import { useGridTheme } from "@/components/grid/DataGrid";

export type UserAnalyticsRecord = {
  id: string;
  name: string;
  role: string;
  role_name?: string;
  org_name?: string;
  manager_id?: string;
  is_active: boolean;
  last_login_at?: string;
  shift_key?: string;
  vehicle_type?: string;
};

type Dimension = "division" | "role" | "status" | "manager" | "activity" | "shift";
type AggregateRow = { label: string; total: number; active: number; inactive: number };

const DIMENSION_LABELS: Record<Dimension, string> = {
  division: "Division",
  role: "Role",
  status: "Account status",
  manager: "Reporting manager",
  activity: "Sign-in activity",
  shift: "Attendance shift",
};

export default function UserAnalytics({ users }: { users: UserAnalyticsRecord[] }) {
  const apiRef = useRef<GridApi<AggregateRow> | null>(null);
  const chartRef = useRef<ChartRef | undefined>(undefined);
  const gridTheme = useGridTheme();
  const [dimension, setDimension] = useState<Dimension>("division");
  const [chartType, setChartType] = useState<ChartType>("groupedColumn");
  const [chartVersion, setChartVersion] = useState(0);
  const names = useMemo(() => new Map(users.map((user) => [user.id, user.name || user.id])), [users]);

  const aggregates = useMemo<AggregateRow[]>(() => {
    const groups = new Map<string, AggregateRow>();
    const labelFor = (user: UserAnalyticsRecord) => {
      if (dimension === "division") return user.org_name || "Unassigned division";
      if (dimension === "role") return (user.role_name || user.role || "Unassigned role").replaceAll("_", " ");
      if (dimension === "status") return user.is_active ? "Active" : "Inactive";
      if (dimension === "manager") return user.manager_id ? names.get(user.manager_id) ?? "Unknown manager" : "No manager assigned";
      if (dimension === "shift") return user.shift_key || "Client default shift";
      return user.last_login_at ? "Has signed in" : "Never signed in";
    };
    for (const user of users) {
      const label = labelFor(user);
      const current = groups.get(label) ?? { label, total: 0, active: 0, inactive: 0 };
      current.total += 1;
      if (user.is_active) current.active += 1;
      else current.inactive += 1;
      groups.set(label, current);
    }
    return [...groups.values()].sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
  }, [users, dimension]);

  const kpis = useMemo(() => ({
    total: users.length,
    active: users.filter((user) => user.is_active).length,
    divisions: new Set(users.map((user) => user.org_name).filter(Boolean)).size,
    unassigned: users.filter((user) => !user.manager_id).length,
  }), [users]);

  const columns = useMemo<ColDef<AggregateRow>[]>(() => [
    { field: "label", headerName: DIMENSION_LABELS[dimension], minWidth: 190, flex: 1, filter: "agSetColumnFilter" },
    { field: "total", headerName: "Users", width: 100, type: "numericColumn" },
    { field: "active", headerName: "Active", width: 100, type: "numericColumn" },
    { field: "inactive", headerName: "Inactive", width: 100, type: "numericColumn" },
  ], [dimension]);

  useEffect(() => {
    const api = apiRef.current;
    if (!api || !aggregates.length) return;
    chartRef.current?.destroyChart();
    const timer = window.setTimeout(() => {
      chartRef.current = api.createRangeChart({
        cellRange: { columns: ["label", "total"] },
        chartType,
        suppressChartRanges: true,
        chartThemeOverrides: {
          common: {
            title: { text: `Users by ${DIMENSION_LABELS[dimension].toLowerCase()}`, fontSize: 16, fontWeight: "bold" },
            legend: { position: "bottom" },
          },
        },
      });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [aggregates, chartType, dimension, chartVersion]);

  useEffect(() => () => chartRef.current?.destroyChart(), []);

  return <section className="user-analytics" aria-label="User analytics">
    <div className="user-analytics-head">
      <div><span className="user-analytics-icon"><BarChart3 size={19} /></span><div><h2>User analytics</h2><p>Live AG Grid charts from the employee directory. Select a dimension and chart type to explore the organization.</p></div></div>
      <div className="user-analytics-controls">
        <select aria-label="Analytics dimension" value={dimension} onChange={(event) => setDimension(event.target.value as Dimension)}>{Object.entries(DIMENSION_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
        <select aria-label="Chart type" value={chartType} onChange={(event) => setChartType(event.target.value as ChartType)}><option value="groupedColumn">Column</option><option value="bar">Bar</option><option value="donut">Donut</option><option value="pie">Pie</option><option value="line">Line</option></select>
        <button type="button" className="small ghost" onClick={() => setChartVersion((version) => version + 1)} disabled={!aggregates.length}><RefreshCw size={14} /> Refresh chart</button>
      </div>
    </div>
    <div className="user-analytics-kpis">
      <div><strong>{kpis.total}</strong><span>Total users</span></div>
      <div><strong>{kpis.active}</strong><span>Active users</span></div>
      <div><strong>{kpis.divisions}</strong><span>Divisions</span></div>
      <div><strong>{kpis.unassigned}</strong><span>Without manager</span></div>
    </div>
    <div className="app-grid-canvas user-analytics-grid">
      <AgGridReact<AggregateRow>
        theme={gridTheme}
        rowData={aggregates}
        columnDefs={columns}
        defaultColDef={{ sortable: true, resizable: true, enableValue: true }}
        getRowId={(params) => params.data.label}
        onGridReady={(event) => { apiRef.current = event.api; event.api.sizeColumnsToFit(); setChartVersion((version) => version + 1); }}
        enableCharts
        cellSelection
        rowHeight={44}
        headerHeight={40}
        animateRows
        suppressNoRowsOverlay
        getContextMenuItems={() => ["copy", "copyWithHeaders", "separator", "excelExport", "chartRange"]}
      />
      {!aggregates.length && <div className="app-grid-state app-grid-empty">No user data is available for analytics.</div>}
    </div>
  </section>;
}
