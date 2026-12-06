"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Loader2, Sparkles, Upload } from "lucide-react";
import Drawer from "./Drawer";
import { confirmDialog } from "./Confirm";
import { api } from "@/lib/api";
import {
  autoImportMapping, downloadImportTemplate, parseSpreadsheet, prepareImportRows,
  type BulkImportConfig, type ParsedSpreadsheet, type PreparedImportRow, type RawImportRow,
} from "@/lib/bulk-import";

type AIResponse = { data: { rows: RawImportRow[]; warnings?: string[] }; model?: string };
const nativeExtensions = ["xlsx", "csv"];
const acceptedExtensions = [...nativeExtensions, "pdf", "docx", "txt", "md"];

export default function BulkImportDrawer({ open, config, onClose, onComplete }: {
  open: boolean;
  config: BulkImportConfig;
  onClose: () => void;
  onComplete: () => void | Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<ParsedSpreadsheet | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [rows, setRows] = useState<PreparedImportRow[]>([]);
  const [sourceKind, setSourceKind] = useState<"native" | "ai">("native");
  const [busy, setBusy] = useState<"template" | "parse" | "ai" | "import" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFile(null); setParsed(null); setMapping({}); setRows([]); setSourceKind("native");
    setBusy(null); setError(""); setNotice(""); setWarnings([]); setDragging(false);
  }, [open, config.entity]);

  useEffect(() => {
    if (!parsed) { setRows([]); return; }
    // Revalidate only when source/mapping changes; a parent refresh after import
    // must not erase per-row results or one-time onboarding credentials.
    setRows(prepareImportRows(config, parsed.rows, mapping));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsed, mapping]);

  const counts = useMemo(() => ({
    ready: rows.filter((row) => row.status === "ready").length,
    invalid: rows.filter((row) => row.status === "invalid").length,
    imported: rows.filter((row) => row.status === "imported").length,
    failed: rows.filter((row) => row.status === "failed").length,
  }), [rows]);

  async function template() {
    setBusy("template"); setError("");
    try { await downloadImportTemplate(config); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The template could not be generated."); }
    finally { setBusy(null); }
  }

  async function extractWithAI(selected: File) {
    const body = new FormData();
    body.append("file", selected);
    body.append("entity", config.entity);
    body.append("fields", JSON.stringify(config.fields.map(({ key, label, description, required }) => ({ key, label, description, required }))));
    return api<AIResponse>("/api/v1/ai/master-imports/extract", { method: "POST", body });
  }

  async function selectFile(selected: File | undefined) {
    if (!selected || busy) return;
    const extension = selected.name.split(".").pop()?.toLowerCase() ?? "";
    setError(""); setNotice(""); setWarnings([]);
    if (!acceptedExtensions.includes(extension)) {
      setError("Use an XLSX, CSV, PDF, DOCX, TXT or MD file.");
      if (input.current) input.current.value = "";
      return;
    }
    if (selected.size === 0 || selected.size > 5 * 1024 * 1024) {
      setError("Choose a non-empty file no larger than 5 MB.");
      return;
    }
    setFile(selected); setParsed(null); setRows([]);
    if (!nativeExtensions.includes(extension)) {
      setBusy("ai");
      try {
        const response = await extractWithAI(selected);
        const canonical = config.fields.map((field) => field.key);
        setSourceKind("ai"); setParsed({ headers: canonical, rows: response.data.rows });
        setMapping(Object.fromEntries(canonical.map((key) => [key, key])));
        setWarnings(response.data.warnings ?? []);
        setNotice(`AI extracted ${response.data.rows.length} row${response.data.rows.length === 1 ? "" : "s"}. Review every value before importing.`);
      } catch (cause) { setError(cause instanceof Error ? cause.message : "AI extraction failed. No records were imported."); }
      finally { setBusy(null); if (input.current) input.current.value = ""; }
      return;
    }
    setBusy("parse");
    try {
      const next = await parseSpreadsheet(selected);
      setSourceKind("native"); setParsed(next); setMapping(autoImportMapping(next.headers, config.fields));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The spreadsheet could not be read."); }
    finally { setBusy(null); if (input.current) input.current.value = ""; }
  }

  async function mapWithAI() {
    if (!file || !parsed || busy) return;
    if (parsed.rows.length > 100) { setError("AI mapping supports up to 100 rows. Native Excel/CSV mapping remains available for this file, or split it into smaller files."); return; }
    setBusy("ai"); setError(""); setNotice("");
    try {
      const response = await api<AIResponse>("/api/v1/ai/master-imports/extract", {
        method: "POST",
        body: JSON.stringify({
          entity: config.entity, source_name: file.name,
          fields: config.fields.map(({ key, label, description, required }) => ({ key, label, description, required })),
          rows: parsed.rows,
        }),
      });
      const canonical = config.fields.map((field) => field.key);
      setSourceKind("ai"); setParsed({ headers: canonical, rows: response.data.rows });
      setMapping(Object.fromEntries(canonical.map((key) => [key, key])));
      setWarnings(response.data.warnings ?? []);
      setNotice("AI mapping is ready. Check the preview and resolve any validation messages before importing.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "AI mapping failed. Your parsed spreadsheet is unchanged."); }
    finally { setBusy(null); }
  }

  function changeMapping(field: string, header: string) {
    setMapping((current) => {
      const next = { ...current, [field]: header };
      if (header) Object.keys(next).forEach((key) => { if (key !== field && next[key] === header) next[key] = ""; });
      return next;
    });
    setNotice("");
  }

  async function importRows() {
    const candidates = rows.filter((row) => row.status === "ready" || row.status === "failed");
    if (!candidates.length || busy) return;
    setBusy("import"); setError(""); setNotice("");
    let completed = 0;
    for (const row of candidates) {
      setRows((current) => current.map((item) => item.id === row.id ? { ...item, status: "importing", message: undefined } : item));
      try {
        const payload = config.buildPayload(row.values, row.sourceRow);
        const response = await api<Record<string, unknown>>(config.endpoint, { method: "POST", body: JSON.stringify(payload) });
        completed++;
        setRows((current) => current.map((item) => item.id === row.id ? { ...item, status: "imported", message: "Created successfully", result: config.resultText?.(response) } : item));
      } catch (cause) {
        setRows((current) => current.map((item) => item.id === row.id ? { ...item, status: "failed", message: cause instanceof Error ? cause.message : "The service rejected this row." } : item));
      }
    }
    if (completed) await onComplete();
    setNotice(`${completed} record${completed === 1 ? "" : "s"} imported. ${candidates.length - completed ? `${candidates.length - completed} failed; review the row messages and retry after correction.` : "All submitted rows completed successfully."}`);
    setBusy(null);
  }

  async function requestClose() {
    if (busy) return;
    if (parsed && counts.imported < rows.length) {
      const discard = await confirmDialog({ title: "Close bulk import?", message: "The remaining import preview will be discarded. Records already imported will remain in SA Portal.", confirmLabel: "Close import" });
      if (!discard) return;
    }
    onClose();
  }

  const readyToImport = counts.ready + counts.failed;
  return <Drawer open={open} title={config.title} onClose={() => void requestClose()} className="bulk-import-drawer">
    <div className="bulk-import-intro">
      <div><span className="bulk-import-icon"><Upload size={20} /></span><div><h3>Review first. Import with confidence.</h3><p>Download the Excel template or bring your own file. Only confirmed valid rows are created; existing records are not updated.</p></div></div>
      <button type="button" className="ghost" disabled={busy !== null} onClick={() => void template()}>{busy === "template" ? <Loader2 className="spin" size={16} /> : <Download size={16} />}Download Excel template</button>
    </div>

    <section className="bulk-import-section">
      <div className="bulk-import-step"><span>1</span><div><h3>Choose source</h3><p>XLSX and CSV are parsed in your browser. PDF, DOCX, TXT and MD use your configured AI provider.</p></div></div>
      <input ref={input} type="file" className="bulk-import-file" accept=".xlsx,.csv,.pdf,.docx,.txt,.md" onChange={(event) => void selectFile(event.target.files?.[0])} />
      <div className={`bulk-import-dropzone${dragging ? " dragging" : ""}`} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); void selectFile(event.dataTransfer.files[0]); }}>
        {busy === "parse" || busy === "ai" ? <Loader2 className="spin" size={28} /> : <FileSpreadsheet size={28} />}
        <strong>{busy === "ai" ? "AI is extracting reviewable rows…" : busy === "parse" ? "Reading spreadsheet…" : file ? file.name : "Drop a file here or choose from your device"}</strong>
        <span>{file && !busy ? `${(file.size / 1024).toFixed(0)} KB` : "Maximum 5 MB · up to 500 rows"}</span>
        {!busy && <button type="button" className="ghost small" onClick={() => input.current?.click()}>{file ? "Choose another file" : "Choose file"}</button>}
      </div>
      {file && nativeExtensions.includes(file.name.split(".").pop()?.toLowerCase() ?? "") && parsed && sourceKind === "native" && <div className="bulk-import-ai-option"><Sparkles size={17} /><div><b>Different column names or layout?</b><span>Ask AI to map this spreadsheet into the required fields. Only the extracted draft is returned.</span></div><button type="button" className="ghost small" disabled={busy !== null || parsed.rows.length > 100} onClick={() => void mapWithAI()}>Map with AI</button></div>}
    </section>

    {error && <div className="error-banner" role="alert"><AlertCircle size={17} /><span>{error}</span></div>}
    {notice && <div className="success-banner" role="status">{notice}</div>}
    {warnings.length > 0 && <div className="warning-banner"><div><b>Review these AI warnings</b>{warnings.map((warning, index) => <div key={index}>{warning}</div>)}</div></div>}

    {parsed && <>
      <section className="bulk-import-section">
        <div className="bulk-import-step"><span>2</span><div><h3>{sourceKind === "native" ? "Map columns and review" : "Review extracted records"}</h3><p>{sourceKind === "native" ? "Match each target field to a source column. Unmapped optional fields stay blank." : "AI output is an unverified draft. Correct the source or mapping before retrying any invalid row."}</p></div></div>
        {sourceKind === "native" && <div className="bulk-import-mapping">{config.fields.map((field) => <label key={field.key}><span>{field.label}{field.required && <b aria-label="required"> *</b>}</span><select aria-label={`Source column for ${field.label}`} value={mapping[field.key] ?? ""} disabled={busy !== null} onChange={(event) => changeMapping(field.key, event.target.value)}><option value="">Not mapped</option>{parsed.headers.map((header) => <option value={header} key={header}>{header}</option>)}</select></label>)}</div>}
        <div className="bulk-import-summary" aria-live="polite"><span className="ready"><CheckCircle2 size={15} />{counts.ready} ready</span><span className={counts.invalid ? "invalid" : ""}>{counts.invalid} invalid</span><span>{counts.imported} imported</span>{counts.failed > 0 && <span className="invalid">{counts.failed} failed</span>}</div>
        <div className="bulk-import-preview" tabIndex={0} aria-label="Import row preview">
          <table><thead><tr><th>Row</th><th>Status</th>{config.fields.map((field) => <th key={field.key}>{field.label}</th>)}<th>Validation / result</th></tr></thead>
            <tbody>{rows.slice(0, 100).map((row) => <tr key={row.id} className={row.status === "invalid" || row.status === "failed" ? "has-error" : row.status === "imported" ? "is-imported" : ""}><td>{row.sourceRow}</td><td><span className={`bulk-status ${row.status}`}>{row.status === "importing" && <Loader2 className="spin" size={12} />}{row.status}</span></td>{config.fields.map((field) => <td key={field.key} title={row.values[field.key]}>{row.values[field.key] || <span className="muted">—</span>}</td>)}<td className="bulk-import-message">{row.errors.length ? row.errors.join(" ") : row.result ?? row.message ?? "Ready for domain validation"}</td></tr>)}</tbody>
          </table>
        </div>
        {rows.length > 100 && <p className="muted">Showing the first 100 of {rows.length} rows. All ready rows are included when you import.</p>}
      </section>
      <div className="bulk-import-footer"><div><b>{readyToImport ? `${readyToImport} row${readyToImport === 1 ? "" : "s"} selected for creation` : "No rows waiting for import"}</b><span>Each row is sent to the owning service with your normal permissions and business rules.</span></div><button type="button" disabled={busy !== null || !readyToImport} onClick={() => void importRows()}>{busy === "import" ? <Loader2 className="spin" size={16} /> : <Upload size={16} />}{busy === "import" ? "Importing…" : counts.failed && !counts.ready ? `Retry ${counts.failed} failed` : `Import ${readyToImport} valid`}</button></div>
    </>}
  </Drawer>;
}
