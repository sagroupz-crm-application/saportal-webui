import type * as ExcelJS from "exceljs";

export type ImportValues = Record<string, string>;
export type RawImportRow = Record<string, unknown>;

export type BulkImportField = {
  key: string;
  label: string;
  required?: boolean;
  description?: string;
  example?: string;
  aliases?: string[];
};

export type BulkImportConfig = {
  entity: string;
  title: string;
  endpoint: string;
  fields: BulkImportField[];
  /** Build the normal create request. Throw a row-specific validation message. */
  buildPayload: (values: ImportValues, sourceRow: number) => Record<string, unknown>;
  /** Groups of fields that must be unique together within the file and existing data. */
  uniqueGroups?: string[][];
  existingKeys?: Record<string, string[]>;
  resultText?: (response: Record<string, unknown>) => string;
};

export type PreparedImportRow = {
  id: number;
  sourceRow: number;
  values: ImportValues;
  errors: string[];
  status: "ready" | "invalid" | "importing" | "imported" | "failed";
  message?: string;
  result?: string;
};

export type ParsedSpreadsheet = {
  headers: string[];
  rows: RawImportRow[];
};

export function normalizeImportLabel(value: unknown): string {
  return String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function importText(value: unknown): string {
  if (value == null) return "";
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const pad = (part: number) => String(part).padStart(2, "0");
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  if (typeof value === "object") {
    const cell = value as { text?: unknown; richText?: { text?: unknown }[]; result?: unknown; formula?: unknown; hyperlink?: unknown };
    if (Array.isArray(cell.richText)) return cell.richText.map((part) => String(part.text ?? "")).join("");
    if (cell.result != null) return importText(cell.result);
    if (cell.text != null) return String(cell.text).trim();
    if (cell.hyperlink != null) return String(cell.hyperlink).trim();
    return "";
  }
  return String(value).trim();
}

export function importNumber(value: string, label: string, options: { min?: number; max?: number; integer?: boolean; optional?: boolean } = {}): number | null {
  const cleaned = value.trim().replace(/[₹,\s]/g, "");
  if (!cleaned) {
    if (options.optional) return null;
    throw new Error(`${label} is required.`);
  }
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) throw new Error(`${label} must be a number.`);
  if (options.integer && !Number.isInteger(parsed)) throw new Error(`${label} must be a whole number.`);
  if (options.min != null && parsed < options.min) throw new Error(`${label} must be at least ${options.min}.`);
  if (options.max != null && parsed > options.max) throw new Error(`${label} must be at most ${options.max}.`);
  return parsed;
}

export function importBoolean(value: string, fallback = false): boolean {
  const normalized = normalizeImportLabel(value);
  if (!normalized) return fallback;
  if (["true", "yes", "y", "1", "active", "optional", "allowed"].includes(normalized)) return true;
  if (["false", "no", "n", "0", "inactive", "company holiday", "not allowed"].includes(normalized)) return false;
  throw new Error(`Use Yes or No instead of “${value}”.`);
}

export function importDate(value: string, label: string): string {
  const trimmed = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (match) {
    const date = new Date(`${trimmed}T00:00:00Z`);
    if (!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === trimmed) return trimmed;
  }
  const slash = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
  if (slash) {
    const iso = `${slash[3]}-${slash[2].padStart(2, "0")}-${slash[1].padStart(2, "0")}`;
    return importDate(iso, label);
  }
  throw new Error(`${label} must be a valid date in YYYY-MM-DD format.`);
}

export function importList(value: string): string[] {
  return value.split(/[,;|\n]/).map((item) => item.trim()).filter(Boolean);
}

export function importChoice(value: string, label: string, choices: { value: string; label?: string; aliases?: string[] }[], fallback?: string): string {
  if (!value.trim() && fallback != null) return fallback;
  const normalized = normalizeImportLabel(value);
  const match = choices.find((choice) => [choice.value, choice.label, ...(choice.aliases ?? [])].some((candidate) => normalizeImportLabel(candidate) === normalized));
  if (!match) throw new Error(`${label} “${value}” was not found. Use an existing ${label.toLowerCase()} name.`);
  return match.value;
}

export function autoImportMapping(headers: string[], fields: BulkImportField[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  const used = new Set<string>();
  for (const field of fields) {
    const candidates = [field.key, field.label, ...(field.aliases ?? [])].map(normalizeImportLabel);
    const header = headers.find((item) => !used.has(item) && candidates.includes(normalizeImportLabel(item)));
    if (header) {
      mapping[field.key] = header;
      used.add(header);
    }
  }
  return mapping;
}

export function rowsFromMatrix(matrix: unknown[][]): ParsedSpreadsheet {
  const first = matrix.findIndex((row) => row.some((cell) => importText(cell)));
  if (first < 0) throw new Error("The file is empty.");
  const headers = (matrix[first] ?? []).map((cell) => importText(cell));
  while (headers.length && !headers[headers.length - 1]) headers.pop();
  if (!headers.length) throw new Error("The first non-empty row must contain column headings.");
  const seen = new Set<string>();
  headers.forEach((header, index) => {
    if (!header) throw new Error(`Column ${index + 1} has no heading.`);
    const normalized = normalizeImportLabel(header);
    if (seen.has(normalized)) throw new Error(`The heading “${header}” appears more than once.`);
    seen.add(normalized);
  });
  const rows: RawImportRow[] = [];
  for (const source of matrix.slice(first + 1)) {
    if (!source?.some((cell) => importText(cell))) continue;
    const row: RawImportRow = {};
    headers.forEach((header, index) => { row[header] = importText(source[index]); });
    rows.push(row);
  }
  if (!rows.length) throw new Error("No data rows were found below the headings.");
  if (rows.length > 500) throw new Error("Import up to 500 rows at a time. Split this file and try again.");
  return { headers, rows };
}

/** Small RFC-4180-compatible parser: quoted delimiters, escaped quotes and newlines. */
export function parseCSV(text: string): ParsedSpreadsheet {
  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "");
  for (let index = 0; index < source.length; index++) {
    const character = source[index];
    if (quoted) {
      if (character === '"' && source[index + 1] === '"') { cell += '"'; index++; }
      else if (character === '"') quoted = false;
      else if (character === "\r" && source[index + 1] === "\n") { cell += "\n"; index++; }
      else cell += character;
    } else if (character === '"' && cell === "") quoted = true;
    else if (character === ",") { row.push(cell); cell = ""; }
    else if (character === "\n" || character === "\r") {
      if (character === "\r" && source[index + 1] === "\n") index++;
      row.push(cell); cell = "";
      if (row.some((value) => value.trim())) matrix.push(row);
      row = [];
    } else cell += character;
  }
  if (quoted) throw new Error("The CSV contains an unclosed quoted value.");
  row.push(cell);
  if (row.some((value) => value.trim())) matrix.push(row);
  return rowsFromMatrix(matrix);
}

export async function parseSpreadsheet(file: File): Promise<ParsedSpreadsheet> {
  if (file.size === 0 || file.size > 5 * 1024 * 1024) throw new Error("Choose a non-empty file no larger than 5 MB.");
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (extension === "csv") return parseCSV(await file.text());
  if (extension !== "xlsx") throw new Error("Native import supports XLSX and CSV. Use AI extraction for PDF, DOCX, TXT or MD files.");
  const Excel = await import("exceljs");
  const workbook = new Excel.Workbook();
  const buffer = await file.arrayBuffer();
  try {
    await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  } catch {
    throw new Error("The Excel workbook could not be read. Save it as a valid .xlsx file and try again.");
  }
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error("The workbook has no worksheets.");
  if (sheet.columnCount > 80 || sheet.rowCount > 502) throw new Error("The worksheet is too large. Use at most 80 columns and 500 data rows.");
  const matrix: unknown[][] = [];
  for (let row = 1; row <= sheet.rowCount; row++) {
    const values: unknown[] = [];
    for (let column = 1; column <= sheet.columnCount; column++) values.push(sheet.getRow(row).getCell(column).value);
    matrix.push(values);
  }
  return rowsFromMatrix(matrix);
}

export function prepareImportRows(config: BulkImportConfig, rawRows: RawImportRow[], mapping: Record<string, string>): PreparedImportRow[] {
  const rows = rawRows.map((raw, index) => {
    const values: ImportValues = {};
    for (const field of config.fields) values[field.key] = importText(raw[mapping[field.key] ?? field.key]);
    return { id: index + 1, sourceRow: index + 2, values, errors: [] as string[], status: "ready" as const };
  });

  for (const row of rows) {
    for (const field of config.fields) {
      if (field.required && !row.values[field.key]?.trim()) row.errors.push(`${field.label} is required.`);
    }
    if (!row.errors.length) {
      try { config.buildPayload(row.values, row.sourceRow); }
      catch (error) { row.errors.push(error instanceof Error ? error.message : "This row is invalid."); }
    }
  }

  for (const group of config.uniqueGroups ?? []) {
    const groupKey = group.join("|");
    const seen = new Map<string, PreparedImportRow[]>();
    for (const row of rows) {
      const key = group.map((field) => normalizeImportLabel(row.values[field])).join("");
      if (!group.some((field) => row.values[field]?.trim())) continue;
      const existing = config.existingKeys?.[groupKey] ?? [];
      if (existing.includes(key)) row.errors.push(`A record with this ${group.map((field) => config.fields.find((item) => item.key === field)?.label ?? field).join(" + ")} already exists.`);
      seen.set(key, [...(seen.get(key) ?? []), row]);
    }
    for (const duplicates of seen.values()) {
      if (duplicates.length < 2) continue;
      duplicates.forEach((row) => row.errors.push(`Duplicate ${group.join(" + ")} in this file.`));
    }
  }
  return rows.map((row) => ({ ...row, errors: [...new Set(row.errors)], status: row.errors.length ? "invalid" : "ready" }));
}

export async function downloadImportTemplate(config: BulkImportConfig): Promise<void> {
  const Excel = await import("exceljs");
  const workbook = new Excel.Workbook();
  workbook.creator = "SA Portal";
  const sheet = workbook.addWorksheet("Import data");
  sheet.columns = config.fields.map((field) => ({ header: field.label, key: field.key, width: Math.min(36, Math.max(16, field.label.length + 4)) }));
  sheet.addRow(Object.fromEntries(config.fields.map((field) => [field.key, field.example ?? ""])));
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF17212B" } };
  sheet.getRow(1).height = 28;
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  const guide = workbook.addWorksheet("Instructions");
  guide.columns = [{ width: 28 }, { width: 14 }, { width: 76 }];
  guide.addRow(["Field", "Required", "Guidance"]).font = { bold: true };
  config.fields.forEach((field) => guide.addRow([field.label, field.required ? "Yes" : "No", field.description ?? ""]));
  guide.addRow([]);
  guide.addRow(["Import rule", "", "Create only: existing records are not updated. Remove the example row before importing. Required references must already exist."]);
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `sa-portal-${config.entity.replaceAll("_", "-")}-template.xlsx`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
