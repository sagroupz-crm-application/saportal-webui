"use client";

import type { HTMLAttributes, MouseEvent, ReactNode } from "react";
import DataGrid, { type AppGridColumn } from "@/components/grid/DataGrid";

export type AdminColumn<T> = AppGridColumn<T> & { render?: (row: T) => ReactNode };

export default function AdminTable<T>({ columns, rows, rowKey, rowProps, loading = false, empty, page, pageSize = 50, total, onPageChange, onRowDrop, label = "Administration records", showToolbar = false, enterpriseFeatures = false, enableCharts = false }: {
  columns: AdminColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  rowProps?: (row: T) => HTMLAttributes<HTMLTableRowElement>;
  loading?: boolean;
  empty: ReactNode;
  page?: number;
  pageSize?: number;
  total?: number;
  onPageChange?: (page: number) => void;
  onRowDrop?: (source: T, target: T | undefined) => void;
  label?: string;
  showToolbar?: boolean;
  enterpriseFeatures?: boolean;
  enableCharts?: boolean;
}) {
  const currentPage = Math.max(1, page ?? 1);
  const hasPagination = typeof total === "number" && !!onPageChange;
  const clickedRow = (row: T) => rowProps?.(row).onClick?.({} as MouseEvent<HTMLTableRowElement>);
  return <div className="admin-table-wrap">
    <DataGrid
      label={label}
      columns={columns}
      rows={rows}
      rowKey={rowKey}
      loading={loading}
      empty={empty}
      height={hasPagination ? 500 : 460}
      pagination={!hasPagination && rows.length > pageSize}
      pageSize={pageSize}
      showToolbar={showToolbar}
      enterpriseFeatures={enterpriseFeatures}
      enableCharts={enableCharts}
      exportFileName={`${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`}
      onRowClick={rowProps && rows.some((row) => !!rowProps(row).onClick) ? clickedRow : undefined}
      rowClass={rowProps ? (row) => rowProps(row).className : undefined}
      rowDragEnabled={!!onRowDrop}
      onRowDrop={onRowDrop}
    />
    {hasPagination && <nav className="admin-pagination" aria-label={`${label} pagination`}>
      <span>{total === 0 ? "0" : `${(currentPage - 1) * pageSize + 1}–${Math.min(currentPage * pageSize, total!)}`} of {total}</span>
      <div><button type="button" className="small ghost" disabled={currentPage <= 1} onClick={() => onPageChange(currentPage - 1)}>Previous</button><span>Page {currentPage} of {Math.max(1, Math.ceil(total! / pageSize))}</span><button type="button" className="small ghost" disabled={currentPage * pageSize >= total!} onClick={() => onPageChange(currentPage + 1)}>Next</button></div>
    </nav>}
  </div>;
}
