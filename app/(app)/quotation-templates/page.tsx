"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { DEFAULT_QUOTATION_CONFIG, type QuotationTemplate, type QuotationTemplateConfig, type QuotationTemplateVersion } from "@/lib/quotationTemplates";
import Drawer from "@/components/Drawer";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminTable from "@/components/admin/AdminTable";
import EmptyState from "@/components/admin/EmptyState";
import RowActions, { type RowAction } from "@/components/admin/RowActions";
import StatusBadge from "@/components/admin/StatusBadge";
import DrawerFooter from "@/components/admin/DrawerFooter";
import FieldHelp from "@/components/admin/FieldHelp";
import QuotationTemplateChat from "@/components/admin/QuotationTemplateChat";
import QuotationTemplatePreview from "@/components/admin/QuotationTemplatePreview";
import { useUnsavedChanges } from "@/components/admin/useUnsavedChanges";
import { confirmDialog } from "@/components/Confirm";
import styles from "./quotation-templates.module.css";

type TemplateForm = {
  name: string;
  description: string;
  is_default: boolean;
  config: QuotationTemplateConfig;
};
type TemplateView = "all" | "active" | "inactive" | "deleted";
type PreviewSource = Pick<QuotationTemplate, "name" | "description" | "version" | "config">;

const blankForm = (): TemplateForm => ({
  name: "", description: "", is_default: false,
  config: { ...DEFAULT_QUOTATION_CONFIG, terms: [...DEFAULT_QUOTATION_CONFIG.terms] },
});
const viewLabels: Record<TemplateView, string> = { all: "All", active: "Active", inactive: "Inactive", deleted: "Trash" };

export default function QuotationTemplatesPage() {
  const [templates, setTemplates] = useState<QuotationTemplate[]>([]);
  const [view, setView] = useState<TemplateView>("all");
  const [loading, setLoading] = useState(true);
  const [show, setShow] = useState(false);
  const [editing, setEditing] = useState<QuotationTemplate | null>(null);
  const [form, setForm] = useState<TemplateForm>(blankForm);
  const [initial, setInitial] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draftNotice, setDraftNotice] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewSource | null>(null);
  const [historyTemplate, setHistoryTemplate] = useState<QuotationTemplate | null>(null);
  const [versions, setVersions] = useState<QuotationTemplateVersion[]>([]);
  const [selectedVersion, setSelectedVersion] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const dirty = show && JSON.stringify(form) !== initial;
  const guard = useUnsavedChanges(dirty);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api<{ data: QuotationTemplate[] }>(`/api/v1/quotation-templates?view=${view}`);
      setTemplates(response.data);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load quotation templates");
    } finally {
      setLoading(false);
    }
  }, [view]);
  useEffect(() => { void reload(); }, [reload]);

  function open(template?: QuotationTemplate) {
    const next = template ? {
      name: template.name, description: template.description, is_default: template.is_default,
      config: { ...DEFAULT_QUOTATION_CONFIG, ...template.config, terms: [...(template.config.terms ?? [])] },
    } : blankForm();
    setEditing(template ?? null);
    setForm(next);
    setInitial(JSON.stringify(next));
    setFormError(null);
    setDraftNotice(null);
    setShow(true);
  }
  async function close() { if (await guard()) setShow(false); }
  function setConfig<K extends keyof QuotationTemplateConfig>(key: K, value: QuotationTemplateConfig[K]) {
    setForm((current) => ({ ...current, config: { ...current.config, [key]: value } }));
  }
  function openPreview(source: PreviewSource) { setPreview(source); }

  async function openHistory(template: QuotationTemplate) {
    setHistoryTemplate(template);
    setVersions([]);
    setSelectedVersion(0);
    setHistoryError(null);
    setHistoryLoading(true);
    try {
      const response = await api<{ data: QuotationTemplateVersion[] }>(`/api/v1/quotation-templates/${template.id}/versions`);
      setVersions(response.data);
      setSelectedVersion(response.data[0]?.version ?? 0);
    } catch (e) {
      setHistoryError(e instanceof Error ? e.message : "Failed to load version history");
    } finally {
      setHistoryLoading(false);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setFormError(null);
    const body = {
      name: form.name, description: form.description, config: form.config,
      ...(editing ? { expected_version: editing.version } : { is_default: form.is_default }),
    };
    try {
      await api(editing ? `/api/v1/quotation-templates/${editing.id}` : "/api/v1/quotation-templates", {
        method: editing ? "PATCH" : "POST", body: JSON.stringify(body),
      });
      setShow(false);
      setNotice(editing ? `Version ${editing.version + 1} saved. Existing quotations retain their original snapshots.` : "Quotation template created as active version 1.");
      await reload();
    } catch (e) { setFormError(e instanceof Error ? e.message : "Template save failed"); }
    finally { setBusy(false); }
  }

  async function makeDefault(template: QuotationTemplate) {
    setActionBusy(template.id); setError(null);
    try {
      await api(`/api/v1/quotation-templates/${template.id}/default`, { method: "POST", body: "{}" });
      setNotice(`${template.name} is now the default for new quotations.`);
      await reload();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not set default"); }
    finally { setActionBusy(""); }
  }

  async function changeStatus(template: QuotationTemplate, status: "active" | "inactive") {
    if (status === "inactive" && !await confirmDialog({ title: `Deactivate “${template.name}”?`, message: "It will no longer be offered for new quotations.", impact: "Existing quotations, version history, and PDFs are not changed.", confirmLabel: "Deactivate" })) return;
    setActionBusy(template.id); setError(null);
    try {
      await api(`/api/v1/quotation-templates/${template.id}/status`, { method: "POST", body: JSON.stringify({ status }) });
      setNotice(status === "active" ? `${template.name} is active and available for new quotations.` : `${template.name} is inactive. Its revisions and existing quotations are preserved.`);
      await reload();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not change template status"); }
    finally { setActionBusy(""); }
  }

  async function remove(template: QuotationTemplate) {
    if (!await confirmDialog({ title: `Move “${template.name}” to Trash?`, message: "The template will no longer be available for new quotations. You can preview and restore it from Trash.", impact: "Existing quotations and their immutable PDF snapshots are not changed.", confirmLabel: "Move to Trash", danger: true })) return;
    setActionBusy(template.id); setError(null);
    try {
      await api(`/api/v1/quotation-templates/${template.id}`, { method: "DELETE" });
      setNotice("Template moved to Trash. Existing quotations were not changed.");
      await reload();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not move template to Trash"); }
    finally { setActionBusy(""); }
  }

  async function restore(template: QuotationTemplate) {
    setActionBusy(template.id); setError(null);
    try {
      await api(`/api/v1/quotation-templates/${template.id}/restore`, { method: "POST", body: "{}" });
      setNotice(`${template.name} restored as inactive. Reactivate it when it is ready for new quotations.`);
      await reload();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not restore template"); }
    finally { setActionBusy(""); }
  }

  function actionsFor(template: QuotationTemplate) {
    const disabled = actionBusy === template.id;
    if (!template.is_active) return {
      actions: [{ key: "preview", label: "Preview", onClick: () => openPreview(template) }, { key: "restore", label: "Restore", onClick: () => void restore(template), disabled }],
      menuActions: [{ key: "history", label: "Version history", onClick: () => void openHistory(template) }],
    };
    const menuActions: RowAction[] = [
      { key: "history", label: "Version history", onClick: () => void openHistory(template) },
      { key: "status", label: template.status === "active" ? "Deactivate" : "Activate", onClick: () => void changeStatus(template, template.status === "active" ? "inactive" : "active"), disabled: disabled || (template.is_default && template.status === "active") },
    ];
    if (!template.is_default && template.status === "active") menuActions.push({ key: "default", label: "Make default", onClick: () => void makeDefault(template), disabled });
    menuActions.push({ key: "delete", label: "Move to Trash", danger: true, onClick: () => void remove(template), disabled: disabled || template.is_default });
    return {
      actions: [{ key: "preview", label: "Preview", onClick: () => openPreview(template) }, { key: "edit", label: "Edit", onClick: () => open(template), disabled }],
      menuActions,
    };
  }

  const c = form.config;
  const selectedRevision = versions.find((version) => version.version === selectedVersion) ?? versions[0];
  return <>
    <AdminPageHeader group="Workspace setup" title="Quotation Templates" subtitle="Design reusable, branded quotation documents. Content edits create immutable revisions; every issued quote retains its original template snapshot." action={<button onClick={() => open()}>+ New template</button>} />
    {error && <div className="error-banner" role="alert">{error}<button className="link-button" style={{ flexShrink: 0, whiteSpace: "nowrap", overflowWrap: "normal" }} onClick={() => setError(null)}>Dismiss</button></div>}
    {notice && <div className="success-banner" role="status">{notice}<button className="link-button" style={{ flexShrink: 0, whiteSpace: "nowrap", overflowWrap: "normal" }} onClick={() => setNotice(null)}>Dismiss</button></div>}
    <div className="toolbar">
      <div className={styles.filters} role="group" aria-label="Template lifecycle filter">
        {(Object.keys(viewLabels) as TemplateView[]).map((key) => <button type="button" key={key} className={`${styles.filter} ${view === key ? styles.filterActive : ""}`} aria-pressed={view === key} onClick={() => setView(key)}>{viewLabels[key]}</button>)}
      </div>
      <span className="muted">{templates.length} {templates.length === 1 ? "template" : "templates"} · AI drafts are saved only when you choose Save.</span>
    </div>
    <AdminTable label={`Quotation templates — ${viewLabels[view]}`} rows={templates} rowKey={(t) => t.id} loading={loading} empty={<EmptyState icon="receipt" title={view === "deleted" ? "Trash is empty" : `No ${viewLabels[view].toLowerCase()} quotation templates`} message={view === "deleted" ? "Templates moved to Trash remain recoverable here." : "Create a reusable document layout for your sales team."} action={view === "deleted" ? undefined : <button onClick={() => open()}>+ New template</button>} />} columns={[
      { key: "name", header: "Template", minWidth: 220, render: (t: QuotationTemplate) => <><b>{t.name}</b><div className="muted">{t.description || "No description"}</div><div className="muted">Updated {new Date(t.updated_at).toLocaleDateString("en-IN")}{t.updater_name ? ` by ${t.updater_name}` : ""}</div></> },
      { key: "layout", header: "Document", render: (t: QuotationTemplate) => <><span className="badge gray">{t.config.layout}</span><div className="muted">{t.config.page_size} · {t.config.table_style} · {t.config.currency_code}</div></> },
      { key: "version", header: "Revision", render: (t: QuotationTemplate) => <button type="button" className="link-button" onClick={() => void openHistory(t)}>v{t.version} history</button> },
      { key: "default", header: "Usage", render: (t: QuotationTemplate) => t.is_default ? <span className="badge green">Default</span> : <span className="muted">{t.is_active ? "Reusable" : "Recoverable"}</span> },
      { key: "status", header: "Status", render: (t: QuotationTemplate) => !t.is_active ? <span className="badge gray">Trash</span> : <StatusBadge active={t.status === "active"} /> },
      { key: "actions", header: "", minWidth: 190, render: (t: QuotationTemplate) => <RowActions label={t.name} {...actionsFor(t)} /> },
    ]} />

    <Drawer open={!!preview} title={preview ? `${preview.name} — v${preview.version} preview` : "Template preview"} onClose={() => setPreview(null)}>
      {preview && <div className={styles.previewPanel}>
        <div className={styles.readonlyNotice}>Read-only sample preview. This revision cannot be changed here; use Edit to create a new revision.</div>
        {preview.description && <p className="muted">{preview.description}</p>}
        <QuotationTemplatePreview config={preview.config} />
      </div>}
    </Drawer>

    <Drawer open={!!historyTemplate} title={historyTemplate ? `${historyTemplate.name} — version history` : "Version history"} onClose={() => setHistoryTemplate(null)}>
      {historyError && <div className="error-banner" role="alert">{historyError}</div>}
      {historyLoading && <p className="muted">Loading immutable revisions…</p>}
      {!historyLoading && !historyError && versions.length === 0 && <EmptyState icon="history" title="No revisions found" message="Save the template to create its first immutable revision." />}
      {!historyLoading && selectedRevision && <div className={styles.historyLayout}>
        <div className={styles.versionList} aria-label="Template revisions">
          {versions.map((version) => <button type="button" key={version.id} className={`${styles.versionButton} ${selectedRevision.version === version.version ? styles.versionButtonActive : ""}`} aria-pressed={selectedRevision.version === version.version} onClick={() => setSelectedVersion(version.version)}><b>Version {version.version}</b><small>{new Date(version.created_at).toLocaleString("en-IN")}</small><small>{version.creator_name || "System"}</small></button>)}
        </div>
        <div className={styles.previewPanel}>
          <div><h3>{selectedRevision.name} · v{selectedRevision.version}</h3><div className={styles.metadata}><span>Immutable revision</span><span>{selectedRevision.creator_name || "System"}</span><span>{new Date(selectedRevision.created_at).toLocaleString("en-IN")}</span></div></div>
          <div className={styles.readonlyNotice}>Historical revisions are read-only. Editing the current template creates a new revision and never rewrites this one.</div>
          <QuotationTemplatePreview config={selectedRevision.config} />
        </div>
      </div>}
    </Drawer>

    <Drawer open={show} title={editing ? `Edit ${editing.name} — v${editing.version}` : "New quotation template"} dirty={dirty} onClose={() => void close()}>
      <form onSubmit={save}>
        {formError && <div className="error-banner" role="alert">{formError}</div>}
        {draftNotice && <div className="success-banner" role="status">{draftNotice}</div>}
        {editing && <div className={styles.readonlyNotice}>Lifecycle is managed separately from document content. Saving creates v{editing.version + 1}; previous revisions and issued quotation snapshots stay unchanged.</div>}
        <QuotationTemplateChat current={{ name: form.name, description: form.description, config: form.config }} onDraft={(draft) => {
          setForm((current) => ({ ...current, ...draft }));
          setDraftNotice("AI updated the unsaved draft. Review the fields and preview, then save explicitly.");
        }} />
        <section className="form-section">
          <h3>Template identity</h3>
          <div className="field"><label>Template name<span className="required-mark">*</span></label><input required minLength={2} maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="field"><label>Description</label><textarea rows={2} maxLength={500} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          {!editing && <label className="dynamic-check"><input type="checkbox" checked={form.is_default} onChange={(e) => setForm({ ...form, is_default: e.target.checked })} />Use as the default template</label>}
        </section>
        <section className="form-section">
          <h3>Branding & layout</h3>
          <div className="field-row"><div className="field"><label>Document title</label><input required maxLength={120} value={c.document_title} onChange={(e) => setConfig("document_title", e.target.value)} /></div><div className="field"><label>Accent color</label><input type="color" value={c.accent_color} onChange={(e) => setConfig("accent_color", e.target.value.toUpperCase())} /></div></div>
          <div className="field"><label>Company display name</label><input maxLength={160} placeholder="Blank uses the workspace name" value={c.company_name} onChange={(e) => setConfig("company_name", e.target.value)} /></div>
          <div className="field"><label>Company subtitle / address</label><textarea rows={2} maxLength={240} value={c.company_subtitle} onChange={(e) => setConfig("company_subtitle", e.target.value)} /></div>
          <div className="field-row"><div className="field"><label>Layout</label><select value={c.layout} onChange={(e) => setConfig("layout", e.target.value as QuotationTemplateConfig["layout"])}><option value="modern">Modern</option><option value="classic">Classic</option><option value="compact">Compact</option></select></div><div className="field"><label>Item table</label><select value={c.table_style} onChange={(e) => setConfig("table_style", e.target.value as QuotationTemplateConfig["table_style"])}><option value="striped">Striped</option><option value="boxed">Boxed</option><option value="minimal">Minimal</option></select></div></div>
          <div className="field-row"><div className="field"><label>Page size</label><select value={c.page_size} onChange={(e) => setConfig("page_size", e.target.value as QuotationTemplateConfig["page_size"])}><option value="A4">A4</option><option value="LETTER">Letter</option></select></div><div className="field"><label>Currency</label><input required pattern="[A-Za-z]{3}" maxLength={3} value={c.currency_code} onChange={(e) => setConfig("currency_code", e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))} /></div><div className="field"><label>Validity (days)</label><input type="number" min={0} max={365} value={c.validity_days} onChange={(e) => setConfig("validity_days", Number(e.target.value))} /></div></div>
        </section>
        <section className="form-section">
          <h3>Document content</h3>
          <div className="field"><label>Header note</label><textarea rows={2} maxLength={500} value={c.header_note} onChange={(e) => setConfig("header_note", e.target.value)} /></div>
          <div className="field"><label>Terms & conditions — one per line</label><textarea rows={6} value={c.terms.join("\n")} onChange={(e) => setConfig("terms", e.target.value.split("\n"))} /></div>
          <div className="field"><label>Footer note</label><input maxLength={300} value={c.footer_note} onChange={(e) => setConfig("footer_note", e.target.value)} /></div>
          <div className="field"><label>Signature label</label><input maxLength={120} value={c.signature_label} onChange={(e) => setConfig("signature_label", e.target.value)} /></div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 8 }}>
            {([ ["show_item_code", "Item codes"], ["show_opportunity", "Opportunity reference"], ["show_salesperson", "Salesperson"], ["show_custom_fields", "Custom fields"], ["show_signature", "Signature blocks"] ] as const).map(([key, label]) => <label className="dynamic-check" key={key}><input type="checkbox" checked={c[key]} onChange={(e) => setConfig(key, e.target.checked)} />{label}</label>)}
          </div>
        </section>
        <section className="form-section">
          <h3>Live document preview</h3>
          <FieldHelp>Representative HTML preview. Download a quotation PDF to verify the final paginated document.</FieldHelp>
          <QuotationTemplatePreview config={c} />
        </section>
        <DrawerFooter onCancel={() => void close()} submitLabel={editing ? `Save version ${editing.version + 1}` : "Create template"} busy={busy} />
      </form>
    </Drawer>
  </>;
}
