export type QuotationTemplateConfig = {
  document_title: string;
  company_name: string;
  company_subtitle: string;
  accent_color: string;
  layout: "modern" | "classic" | "compact";
  table_style: "minimal" | "boxed" | "striped";
  page_size: "A4" | "LETTER";
  currency_code: string;
  validity_days: number;
  header_note: string;
  footer_note: string;
  terms: string[];
  show_item_code: boolean;
  show_opportunity: boolean;
  show_salesperson: boolean;
  show_custom_fields: boolean;
  show_signature: boolean;
  signature_label: string;
};

export type QuotationTemplate = {
  id: string;
  name: string;
  description: string;
  config: QuotationTemplateConfig;
  is_default: boolean;
  /** Soft-deletion marker: false means the template is in Trash. */
  is_active: boolean;
  /** Availability for new quotations, independent of Trash. */
  status: "active" | "inactive";
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  deleted_by: string | null;
  created_by: string | null;
  updated_by: string | null;
  creator_name: string;
  updater_name: string;
};

export type QuotationTemplateVersion = {
  id: string;
  template_id: string;
  version: number;
  name: string;
  description: string;
  config: QuotationTemplateConfig;
  created_by: string | null;
  creator_name: string;
  created_at: string;
};

export type QuotationTemplateSnapshot = {
  name: string;
  version: number;
  config: QuotationTemplateConfig;
};

export type QuotationTemplateDocument = {
  name: string;
  text: string;
  characters: number;
  truncated: boolean;
};

export const DEFAULT_QUOTATION_CONFIG: QuotationTemplateConfig = {
  document_title: "Sales Quotation",
  company_name: "",
  company_subtitle: "",
  accent_color: "#C81E32",
  layout: "modern",
  table_style: "striped",
  page_size: "A4",
  currency_code: "INR",
  validity_days: 30,
  header_note: "",
  footer_note: "Thank you for your business.",
  terms: [
    "Prices are subject to the approved price deviation policy.",
    "This quotation reflects the items and prices at the time of creation.",
  ],
  show_item_code: true,
  show_opportunity: true,
  show_salesperson: true,
  show_custom_fields: true,
  show_signature: true,
  signature_label: "Authorized signatory",
};

export function quotationMoney(currency: string, value: number): string {
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: currency || "INR", minimumFractionDigits: 2 }).format(Number(value));
  } catch {
    return `${currency || "INR"} ${Number(value).toFixed(2)}`;
  }
}
