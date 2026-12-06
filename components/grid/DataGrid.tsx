"use client";

import { isValidElement, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AgGridReact } from "ag-grid-react";
import { Download, FileSpreadsheet, Search } from "lucide-react";
import {
  themeQuartz,
  type ColDef,
  type DefaultMenuItem,
  type GridApi,
  type GridReadyEvent,
  type MenuItemDef,
  type RowClickedEvent,
  type RowDragEndEvent,
} from "ag-grid-community";

export type AppGridColumn<T> = {
  key: string;
  header: ReactNode;
  render?: (row: T) => ReactNode;
  value?: (row: T) => unknown;
  className?: string;
  width?: number;
  minWidth?: number;
  maxWidth?: number;
  flex?: number;
  sortable?: boolean;
  filter?: boolean | string;
  resizable?: boolean;
  pinned?: "left" | "right";
  rowDrag?: boolean;
  hide?: boolean;
  enableRowGroup?: boolean;
  enablePivot?: boolean;
  aggFunc?: string;
};

type DataGridProps<T> = {
  rows: T[];
  columns: AppGridColumn<T>[];
  rowKey: (row: T) => string;
  label: string;
  loading?: boolean;
  empty?: ReactNode;
  height?: number | string;
  compact?: boolean;
  autoHeight?: boolean;
  showToolbar?: boolean;
  exportFileName?: string;
  pagination?: boolean;
  pageSize?: number;
  enterpriseFeatures?: boolean;
  enableCharts?: boolean;
  filterModel?: Record<string, unknown> | null;
  onFilterModelChange?: (model: Record<string, unknown>) => void;
  onApiReady?: (api: GridApi<T>) => void;
  onRowClick?: (row: T) => void;
  rowClass?: (row: T) => string | undefined;
  theme?: typeof gridTheme;
  rowDragEnabled?: boolean;
  onRowDrop?: (source: T, target: T | undefined) => void;
};

export const gridTheme = themeQuartz.withParams({
  accentColor: "#c81e32",
  backgroundColor: "#ffffff",
  foregroundColor: "#243047",
  borderColor: "#e5eaf0",
  chromeBackgroundColor: "#f8fafc",
  headerBackgroundColor: "#f8fafc",
  headerTextColor: "#526078",
  oddRowBackgroundColor: "#fbfcfe",
  selectedRowBackgroundColor: "#fff1f3",
  fontFamily: "Manrope Variable, Manrope, sans-serif",
  fontSize: 13,
  headerFontSize: 11,
  headerFontWeight: 700,
  rowBorder: true,
  wrapperBorder: true,
  wrapperBorderRadius: 10,
});

export const gridThemeDark = themeQuartz.withParams({
  accentColor: "#e5484d",
  backgroundColor: "#1b2130",
  foregroundColor: "#dbe2ee",
  borderColor: "#2c3547",
  chromeBackgroundColor: "#212838",
  headerBackgroundColor: "#212838",
  headerTextColor: "#8e99ad",
  oddRowBackgroundColor: "#1e2433",
  selectedRowBackgroundColor: "#3a2230",
  fontFamily: "Manrope Variable, Manrope, sans-serif",
  fontSize: 13,
  headerFontSize: 11,
  headerFontWeight: 700,
  rowBorder: true,
  wrapperBorder: true,
  wrapperBorderRadius: 10,
});

/** Live grid theme that follows the app dark/light toggle. */
export function useGridTheme() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const sync = () => setDark(typeof document !== "undefined" && document.documentElement.dataset.theme === "dark");
    sync();
    window.addEventListener("sap-theme-changed", sync);
    return () => window.removeEventListener("sap-theme-changed", sync);
  }, []);
  return dark ? gridThemeDark : gridTheme;
}

function defaultValue<T>(row: T, key: string): unknown {
  if (row && typeof row === "object" && key in row) return (row as Record<string, unknown>)[key];
  return "";
}

export function gridNodeText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number" || typeof node === "bigint") return String(node);
  if (Array.isArray(node)) return node.map(gridNodeText).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  if (isValidElement<{ children?: ReactNode }>(node)) return gridNodeText(node.props.children);
  return "";
}

function cellValue<T>(row: T, column: AppGridColumn<T>): unknown {
  const value = column.value ? column.value(row) : defaultValue(row, column.key);
  if (value !== "" && value !== undefined && value !== null) return value;
  return column.render ? gridNodeText(column.render(row)) : value ?? "";
}

export default function DataGrid<T>({
  rows,
  columns,
  rowKey,
  label,
  loading = false,
  empty = "No records found.",
  height = 480,
  compact = false,
  autoHeight = false,
  showToolbar = false,
  exportFileName = "sa-portal-export.csv",
  pagination = false,
  pageSize = 25,
  enterpriseFeatures = false,
  enableCharts = false,
  filterModel,
  onFilterModelChange,
  onApiReady,
  onRowClick,
  rowClass,
  theme,
  rowDragEnabled = false,
  onRowDrop,
}: DataGridProps<T>) {
  const apiRef = useRef<GridApi<T> | null>(null);
  const [quickFilter, setQuickFilter] = useState("");
  const liveTheme = useGridTheme();
  const activeTheme = theme ?? liveTheme;
  const columnDefs = useMemo<ColDef<T>[]>(() => columns.map((column) => {
    const definition: ColDef<T> = {
      colId: column.key,
      headerName: typeof column.header === "string" || typeof column.header === "number" ? String(column.header) : column.key,
      valueGetter: (params) => params.data ? cellValue(params.data, column) : "",
      cellRenderer: column.render ? (params: { data?: T }) => params.data ? column.render!(params.data) : null : undefined,
      cellClass: column.className,
      width: column.width,
      minWidth: column.minWidth ?? (column.render ? 150 : 110),
      maxWidth: column.maxWidth,
      flex: column.flex ?? (column.width ? undefined : 1),
      sortable: column.sortable ?? true,
      filter: column.filter ?? (enterpriseFeatures ? "agSetColumnFilter" : true),
      resizable: column.resizable ?? true,
      pinned: column.pinned,
      rowDrag: column.rowDrag ?? (rowDragEnabled && column.key === columns[0]?.key),
      hide: column.hide,
      enableRowGroup: column.enableRowGroup ?? enterpriseFeatures,
      enablePivot: column.enablePivot ?? enterpriseFeatures,
      enableValue: true,
      aggFunc: column.aggFunc,
      tooltipValueGetter: (params) => {
        const value = params.value;
        return typeof value === "string" || typeof value === "number" ? String(value) : undefined;
      },
    };
    if (typeof column.header !== "string" && typeof column.header !== "number") {
      definition.headerComponent = () => <span className="app-grid-custom-header">{column.header}</span>;
    }
    return definition;
  }), [columns, enterpriseFeatures, rowDragEnabled]);
  const defaultColDef = useMemo<ColDef<T>>(() => ({
    sortable: true,
    filter: enterpriseFeatures ? "agSetColumnFilter" : true,
    resizable: true,
    minWidth: 110,
    suppressMovable: false,
    enableValue: true,
    enableRowGroup: enterpriseFeatures,
    enablePivot: enterpriseFeatures,
  }), [enterpriseFeatures]);
  const getRowId = useMemo(() => (params: { data: T }) => rowKey(params.data), [rowKey]);

  useEffect(() => {
    if (apiRef.current && filterModel !== undefined) apiRef.current.setFilterModel(filterModel);
  }, [filterModel]);

  function onGridReady(event: GridReadyEvent<T>) {
    apiRef.current = event.api;
    if (filterModel) event.api.setFilterModel(filterModel);
    if (!autoHeight) event.api.sizeColumnsToFit();
    onApiReady?.(event.api);
  }

  return <section className={`app-grid-shell ${compact ? "app-grid-compact" : ""} ${autoHeight ? "app-grid-auto-height" : ""}`} aria-label={label} aria-busy={loading}>
    {showToolbar && <div className="app-grid-toolbar">
      <label className="app-grid-search"><Search size={15} /><input type="search" value={quickFilter} onChange={(event) => setQuickFilter(event.target.value)} placeholder={`Search ${label.toLowerCase()}…`} aria-label={`Search ${label}`} /></label>
      <span className="app-grid-count">{rows.length} {rows.length === 1 ? "record" : "records"}</span>
      {enterpriseFeatures && <button type="button" className="small ghost" onClick={() => apiRef.current?.exportDataAsExcel({ fileName: exportFileName.replace(/\.csv$/i, ".xlsx") })} disabled={!rows.length}><FileSpreadsheet size={14} /> Excel</button>}
      <button type="button" className="small ghost" onClick={() => apiRef.current?.exportDataAsCsv({ fileName: exportFileName })} disabled={!rows.length}><Download size={14} /> Export CSV</button>
    </div>}
    <div className="app-grid-canvas" style={{ height: autoHeight ? "auto" : typeof height === "number" ? `${height}px` : height }}>
      <AgGridReact<T>
        theme={activeTheme}
        rowData={rows}
        columnDefs={columnDefs}
        defaultColDef={defaultColDef}
        getRowId={getRowId}
        onGridReady={onGridReady}
        onRowDataUpdated={(event) => {
          // AG Grid emits this before completing its model refresh. Defer the
          // redraw so React cells receive the replacement row, not the old one.
          window.requestAnimationFrame(() => {
            if (!event.api.isDestroyed()) event.api.redrawRows();
          });
        }}
        quickFilterText={quickFilter}
        pagination={pagination}
        paginationPageSize={pageSize}
        paginationPageSizeSelector={pagination ? [10, 25, 50, 100] : undefined}
        rowHeight={compact ? 48 : 58}
        headerHeight={compact ? 40 : 44}
        domLayout={autoHeight ? "autoHeight" : "normal"}
        animateRows
        enableCellTextSelection
        ensureDomOrder
        suppressRowClickSelection
        rowDragManaged={false}
        suppressMoveWhenRowDragging
        onRowClicked={onRowClick ? (event: RowClickedEvent<T>) => { if (event.data) onRowClick(event.data); } : undefined}
        getRowClass={rowClass ? (params) => params.data ? rowClass(params.data) : undefined : undefined}
        onRowDragEnd={onRowDrop ? (event: RowDragEndEvent<T>) => {
          if (event.node.data) onRowDrop(event.node.data, event.overNode?.data ?? undefined);
        } : undefined}
        rowDragEntireRow={false}
        cellSelection={enterpriseFeatures || enableCharts}
        enableCharts={enableCharts}
        allowContextMenuWithControlKey
        getContextMenuItems={() => {
          const items: (DefaultMenuItem | MenuItemDef<T>)[] = enterpriseFeatures ? [
            "copy", "copyWithHeaders", "copyWithGroupHeaders", "separator",
            "csvExport", "excelExport", "separator", ...(enableCharts ? ["chartRange" as const] : []),
          ] : ["copy", "copyWithHeaders", "separator", "csvExport"];
          return items;
        }}
        sideBar={enterpriseFeatures ? { toolPanels: ["filters", "columns"], defaultToolPanel: "" } : false}
        onFilterChanged={onFilterModelChange ? () => onFilterModelChange(apiRef.current?.getFilterModel() ?? {}) : undefined}
        suppressNoRowsOverlay
        suppressLoadingOverlay
      />
      {loading && <div className="app-grid-state"><span className="app-grid-spinner" /><strong>Loading records…</strong></div>}
      {!loading && rows.length === 0 && <div className="app-grid-state app-grid-empty">{empty}</div>}
    </div>
  </section>;
}
