"use client";

import DataGrid, { gridTheme } from "@/components/grid/DataGrid";
import { quotationMoney, type QuotationTemplateConfig } from "@/lib/quotationTemplates";

export default function QuotationTemplatePreview({ config }: { config: QuotationTemplateConfig }) {
  const terms = (config.terms ?? []).filter(Boolean);
  return <div style={{ minWidth: 0, overflow: "hidden", border: "1px solid #dbe2ea", borderTop: `5px solid ${config.accent_color}`, padding: config.layout === "compact" ? 14 : 22, background: "white", color: "#172033" }}>
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12 }}>
      <div style={{ minWidth: 0 }}><b style={{ color: config.accent_color, fontSize: 18, overflowWrap: "anywhere" }}>{config.company_name || "Your workspace"}</b><div className="muted" style={{ whiteSpace: "pre-line", fontSize: 11, overflowWrap: "anywhere" }}>{config.company_subtitle}</div></div>
      <div style={{ textAlign: "right" }}><b>{config.document_title}</b><div className="muted" style={{ fontSize: 11 }}>Q/EXAMPLE/0001<br />Valid for {config.validity_days} days</div></div>
    </div>
    {config.header_note && <p style={{ fontSize: 11, whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{config.header_note}</p>}
    <div style={{ marginTop: 14 }}><DataGrid label="Quotation template item preview" rows={[{ item_name: "Sample product or service", item_code: "ITEM-01", qty: 1, amount: 10000 }]} rowKey={(item) => item.item_code} compact autoHeight theme={gridTheme.withParams({ accentColor: config.accent_color, headerBackgroundColor: config.accent_color, headerTextColor: "#ffffff", oddRowBackgroundColor: config.table_style === "striped" ? "#f6f8fb" : "#ffffff", wrapperBorder: config.table_style === "boxed", wrapperBorderRadius: 0, fontSize: 11, headerFontSize: 10 })} columns={[
      { key: "item_name", header: "Item", minWidth: 180, sortable: false, filter: false, className: config.table_style === "boxed" ? "app-grid-boxed-cell" : undefined },
      { key: "item_code", header: "Code", hide: !config.show_item_code, sortable: false, filter: false, className: config.table_style === "boxed" ? "app-grid-boxed-cell" : undefined },
      { key: "qty", header: "Qty", sortable: false, filter: false, className: `app-grid-numeric-cell${config.table_style === "boxed" ? " app-grid-boxed-cell" : ""}` },
      { key: "amount", header: "Amount", minWidth: 140, sortable: false, filter: false, className: `app-grid-numeric-cell${config.table_style === "boxed" ? " app-grid-boxed-cell" : ""}`, render: (item) => quotationMoney(config.currency_code, item.amount) },
    ]} /></div>
    <div style={{ textAlign: "right", marginTop: 8 }}><b>Total {quotationMoney(config.currency_code, 10000)}</b></div>
    {terms.length > 0 && <div style={{ marginTop: 12, fontSize: 10 }}><b>Terms & conditions</b><ol style={{ paddingLeft: 18 }}>{terms.map((term, index) => <li key={index} style={{ overflowWrap: "anywhere" }}>{term}</li>)}</ol></div>}
    {config.show_signature && <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "space-between", borderTop: "1px solid #dbe2ea", marginTop: 20, paddingTop: 6, fontSize: 10 }}><span>Customer signature & seal</span><span>{config.signature_label}</span></div>}
    <div className="muted" style={{ textAlign: "center", marginTop: 12, fontSize: 9, overflowWrap: "anywhere" }}>{config.footer_note}</div>
  </div>;
}
