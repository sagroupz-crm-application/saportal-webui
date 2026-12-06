"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api, download } from "@/lib/api";
import { CustomFieldsView, type CustomFieldValues } from "@/components/CustomFields";
import DataGrid, { gridTheme } from "@/components/grid/DataGrid";
import { DEFAULT_QUOTATION_CONFIG, quotationMoney, type QuotationTemplateSnapshot } from "@/lib/quotationTemplates";

type Quote = {
  id: string;
  quote_number: string;
  status: string;
  total: number;
  created_at: string;
  project_id: string;
  opportunity_number: string;
  opportunity_name: string;
  customer_name?: string;
  salesperson_name?: string;
  workspace_name?: string;
  template_id?: string;
  template?: QuotationTemplateSnapshot;
  custom_fields?: CustomFieldValues;
  items: { item_name: string; item_code: string; qty: number; unit_price: number; line_total: number }[];
};

export default function QuotePage() {
  const { id } = useParams<{ id: string }>();
  const [q, setQ] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!id) return;
    api<Quote>(`/api/v1/quotations/${id}`).then(setQ).catch((e) => setError(e instanceof Error ? e.message : "Failed to load quotation"));
  }, [id]);

  async function downloadPDF() {
    if (!q) return;
    setDownloading(true); setError(null);
    try { await download(`/api/v1/quotations/${q.id}/pdf`, `${q.quote_number.replaceAll(/[^a-zA-Z0-9_-]/g, "-")}.pdf`); }
    catch (e) { setError(e instanceof Error ? e.message : "PDF download failed"); }
    finally { setDownloading(false); }
  }

  if (error && !q) return <p className="error">{error}</p>;
  if (!q) return <p className="muted">Loading quotation…</p>;
  const c = { ...DEFAULT_QUOTATION_CONFIG, ...(q.template?.config ?? {}) };
  const money = (value: number) => quotationMoney(c.currency_code, value);
  const issued = new Date(q.created_at);
  const validUntil = new Date(issued);
  validUntil.setDate(validUntil.getDate() + c.validity_days);

  return <div style={{ maxWidth: 900, margin: "0 auto", padding: "24px 16px" }}>
    <style>{`@media print { body * { visibility: hidden; } #quote-sheet, #quote-sheet * { visibility: visible; } #quote-sheet { position: absolute; inset: 0; padding: 24px; } .no-print { display: none !important; } }`}</style>
    <div className="no-print" style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
      <button onClick={() => void downloadPDF()} disabled={downloading}>{downloading ? "Preparing PDF…" : "Download PDF"}</button>
      <button className="ghost" onClick={() => window.print()}>Print</button>
      <button className="ghost" onClick={() => window.close()}>Close</button>
      <span className="muted" style={{ marginLeft: "auto", fontSize: 12 }}>{q.template?.name ?? "Standard quotation"} · v{q.template?.version ?? 1}</span>
    </div>
    {error && <div className="error-banner no-print" role="alert">{error}</div>}

    <div id="quote-sheet" style={{ border: "1px solid #e2e8f0", borderTop: c.layout === "modern" ? `5px solid ${c.accent_color}` : "1px solid #e2e8f0", borderRadius: 8, padding: c.layout === "compact" ? 22 : 32, background: "#fff", color: "#172033" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 20, alignItems: "flex-start", borderBottom: `2px solid ${c.accent_color}`, paddingBottom: 16 }}>
        <div style={{ maxWidth: "55%" }}><div style={{ fontSize: 22, fontWeight: 800, color: c.accent_color }}>{c.company_name || q.workspace_name || "SA Portal"}</div><div className="muted" style={{ fontSize: 12, whiteSpace: "pre-line" }}>{c.company_subtitle}</div></div>
        <div style={{ textAlign: "right", fontSize: 13 }}><div style={{ fontSize: 18, fontWeight: 800 }}>{c.document_title}</div><div style={{ fontFamily: "monospace", fontWeight: 700, marginTop: 5 }}>{q.quote_number}</div><div className="muted">Issued: {issued.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</div>{c.validity_days > 0 && <div className="muted">Valid until: {validUntil.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</div>}<div className="muted">Status: {q.status}</div></div>
      </div>
      {c.header_note && <p style={{ fontSize: 12, color: "#526075" }}>{c.header_note}</p>}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, margin: "18px 0", fontSize: 13 }}>
        <div><div className="muted" style={{ fontSize: 11, textTransform: "uppercase", fontWeight: 700 }}>Quotation for</div><div style={{ fontWeight: 700 }}>{q.customer_name ?? "—"}</div></div>
        <div><div className="muted" style={{ fontSize: 11, textTransform: "uppercase", fontWeight: 700 }}>Reference</div>{c.show_opportunity && <><div>Opportunity: <b style={{ fontFamily: "monospace" }}>{q.opportunity_number}</b></div><div>{q.opportunity_name}</div></>}{c.show_salesperson && <div className="muted">Salesperson: {q.salesperson_name ?? "—"}</div>}</div>
      </div>
      {c.show_custom_fields && q.custom_fields && Object.keys(q.custom_fields).length > 0 && <div style={{ marginBottom: 16 }}><CustomFieldsView entity="quotation" values={q.custom_fields} /></div>}

      <DataGrid label={`Quotation ${q.quote_number} items`} rows={q.items} rowKey={(item) => `${item.item_code}-${q.items.indexOf(item)}`} compact autoHeight theme={gridTheme.withParams({ accentColor: c.accent_color, headerBackgroundColor: c.accent_color, headerTextColor: "#ffffff", oddRowBackgroundColor: c.table_style === "striped" ? "#f6f8fb" : "#ffffff", wrapperBorder: c.table_style === "boxed", wrapperBorderRadius: 0, fontSize: 12, headerFontSize: 11 })} rowClass={(item) => c.table_style === "striped" && q.items.indexOf(item) % 2 === 1 ? "app-grid-striped-row" : undefined} columns={[
        { key: "item_name", header: "Item", minWidth: 220, sortable: false, filter: false, className: c.table_style === "boxed" ? "app-grid-boxed-cell" : undefined },
        { key: "item_code", header: "Code", hide: !c.show_item_code, minWidth: 130, sortable: false, filter: false, className: c.table_style === "boxed" ? "app-grid-boxed-cell" : undefined, render: (item) => <code>{item.item_code || "—"}</code> },
        { key: "qty", header: "Qty", sortable: false, filter: false, className: `app-grid-numeric-cell${c.table_style === "boxed" ? " app-grid-boxed-cell" : ""}` },
        { key: "unit_price", header: "Rate", minWidth: 140, sortable: false, filter: false, className: `app-grid-numeric-cell${c.table_style === "boxed" ? " app-grid-boxed-cell" : ""}`, render: (item) => money(item.unit_price) },
        { key: "line_total", header: "Amount", minWidth: 150, sortable: false, filter: false, className: `app-grid-numeric-cell${c.table_style === "boxed" ? " app-grid-boxed-cell" : ""}`, render: (item) => money(item.line_total) },
      ]} />
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}><div style={{ minWidth: 280, display: "flex", justifyContent: "space-between", padding: "12px 14px", background: "#f1f4f8", fontWeight: 800, fontSize: 15 }}><span>Total</span><span style={{ color: c.accent_color }}>{money(q.total)}</span></div></div>

      {c.terms.filter(Boolean).length > 0 && <div style={{ marginTop: 24, fontSize: 11, color: "#526075" }}><b style={{ color: "#172033" }}>Terms & conditions</b><ol style={{ paddingLeft: 20, lineHeight: 1.65 }}>{c.terms.filter(Boolean).map((term, i) => <li key={i}>{term}</li>)}</ol></div>}
      {c.show_signature && <div style={{ marginTop: 48, display: "flex", justifyContent: "space-between", gap: 20, fontSize: 12, color: "#64748b" }}><span style={{ borderTop: "1px solid #94a3b8", paddingTop: 7, minWidth: 190 }}>Customer signature &amp; seal</span><span style={{ borderTop: "1px solid #94a3b8", paddingTop: 7, textAlign: "right", minWidth: 220 }}>For {c.company_name || q.workspace_name || "SA Portal"} — {c.signature_label}</span></div>}
      <div className="muted" style={{ fontSize: 10, textAlign: "center", marginTop: 30 }}>{q.quote_number} · {c.footer_note}</div>
    </div>
  </div>;
}
