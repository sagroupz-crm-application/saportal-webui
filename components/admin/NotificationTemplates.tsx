"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import { DEFAULT_NOTIFICATION_CONTENT, NOTIFICATION_KINDS, NOTIFICATION_PLACEHOLDERS, type NotificationChannel, type NotificationTemplate, type NotificationTemplateContent, type NotificationTemplateVersion } from "@/lib/notificationTemplates";
import Drawer from "@/components/Drawer";
import AdminTable from "@/components/admin/AdminTable";
import EmptyState from "@/components/admin/EmptyState";
import RowActions, { type RowAction } from "@/components/admin/RowActions";
import StatusBadge from "@/components/admin/StatusBadge";
import DrawerFooter from "@/components/admin/DrawerFooter";
import FieldHelp from "@/components/admin/FieldHelp";
import NotificationTemplatePreview from "@/components/admin/NotificationTemplatePreview";
import NotificationTemplateChat from "@/components/admin/NotificationTemplateChat";
import { useUnsavedChanges } from "@/components/admin/useUnsavedChanges";
import { confirmDialog } from "@/components/Confirm";
import styles from "./NotificationTemplates.module.css";

type TemplateForm = {
  name: string;
  description: string;
  channel: NotificationChannel;
  kind: string;
  is_default: boolean;
  content: NotificationTemplateContent;
};
type TemplateView = "all" | "active" | "inactive" | "deleted";
type PreviewSource = Pick<NotificationTemplate, "name" | "description" | "version" | "content" | "channel">;

const blankForm = (): TemplateForm => ({ name: "", description: "", channel: "email", kind: "approval", is_default: false, content: { ...DEFAULT_NOTIFICATION_CONTENT } });
const viewLabels: Record<TemplateView, string> = { all: "All", active: "Active", inactive: "Inactive", deleted: "Trash" };
const kindLabel = (kind: string) => NOTIFICATION_KINDS.find(([key]) => key === kind)?.[1] ?? kind;
const date = (value: string) => new Date(value).toLocaleString("en-IN");

export default function NotificationTemplates() {
  const [templates, setTemplates] = useState<NotificationTemplate[]>([]);
  const [view, setView] = useState<TemplateView>("all");
  const [loading, setLoading] = useState(true);
  const [show, setShow] = useState(false);
  const [editing, setEditing] = useState<NotificationTemplate | null>(null);
  const [form, setForm] = useState<TemplateForm>(blankForm);
  const [initial, setInitial] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewSource | null>(null);
  const [historyTemplate, setHistoryTemplate] = useState<NotificationTemplate | null>(null);
  const [versions, setVersions] = useState<NotificationTemplateVersion[]>([]);
  const [selectedVersion, setSelectedVersion] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const dirty = show && JSON.stringify(form) !== initial;
  const guard = useUnsavedChanges(dirty);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api<{ data: NotificationTemplate[] }>(`/api/v1/notification-templates?view=${view}`);
      setTemplates(response.data ?? []);
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Failed to load notification templates");
    } finally { setLoading(false); }
  }, [view]);
  useEffect(() => { void reload(); }, [reload]);

  function open(template?: NotificationTemplate) {
    const next = template ? {
      name: template.name, description: template.description, channel: template.channel, kind: template.kind,
      is_default: template.is_default, content: { ...DEFAULT_NOTIFICATION_CONTENT, ...template.content },
    } : blankForm();
    setEditing(template ?? null);
    setForm(next);
    setInitial(JSON.stringify(next));
    setFormError(null);
    setShow(true);
  }
  async function close() { if (await guard()) setShow(false); }
  function setContent<K extends keyof NotificationTemplateContent>(key: K, value: NotificationTemplateContent[K]) {
    setForm((current) => ({ ...current, content: { ...current.content, [key]: value } }));
  }
  function openPreview(source: PreviewSource) { setPreview(source); }

  async function openHistory(template: NotificationTemplate) {
    setHistoryTemplate(template); setVersions([]); setSelectedVersion(0); setHistoryError(null); setHistoryLoading(true);
    try {
      const response = await api<{ data: NotificationTemplateVersion[] }>(`/api/v1/notification-templates/${template.id}/versions`);
      setVersions(response.data ?? []);
      setSelectedVersion(response.data?.[0]?.version ?? 0);
    } catch (reason) { setHistoryError(reason instanceof Error ? reason.message : "Failed to load version history"); }
    finally { setHistoryLoading(false); }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setFormError(null);
    const body = {
      name: form.name, description: form.description, content: form.content,
      ...(editing ? { expected_version: editing.version } : { channel: form.channel, kind: form.kind, is_default: form.is_default }),
    };
    try {
      await api(editing ? `/api/v1/notification-templates/${editing.id}` : "/api/v1/notification-templates", { method: editing ? "PATCH" : "POST", body: JSON.stringify(body) });
      setShow(false);
      setNotice(editing ? `Version ${editing.version + 1} saved. Earlier revisions remain unchanged.` : "Notification template created as active version 1.");
      await reload();
    } catch (reason) { setFormError(reason instanceof Error ? reason.message : "Template save failed"); }
    finally { setBusy(false); }
  }

  async function makeDefault(template: NotificationTemplate) {
    setActionBusy(template.id); setError(null);
    try {
      await api(`/api/v1/notification-templates/${template.id}/default`, { method: "POST", body: "{}" });
      setNotice(`${template.name} is now the default for ${kindLabel(template.kind).toLowerCase()} on ${template.channel === "email" ? "email" : "WhatsApp"}.`);
      await reload();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not set default"); }
    finally { setActionBusy(""); }
  }

  async function changeStatus(template: NotificationTemplate, status: "active" | "inactive") {
    if (status === "inactive" && !await confirmDialog({ title: `Deactivate “${template.name}”?`, message: "New outbound messages will use another matching default or the built-in notification format.", impact: "Existing notifications, delivery history, approval links and immutable revisions are not changed.", confirmLabel: "Deactivate" })) return;
    setActionBusy(template.id); setError(null);
    try {
      await api(`/api/v1/notification-templates/${template.id}/status`, { method: "POST", body: JSON.stringify({ status }) });
      setNotice(status === "active" ? `${template.name} is active and can be selected as a default.` : `${template.name} is inactive. Its content and revision history are preserved.`);
      await reload();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not change template status"); }
    finally { setActionBusy(""); }
  }

  async function remove(template: NotificationTemplate) {
    if (!await confirmDialog({ title: `Move “${template.name}” to Trash?`, message: "The template will no longer be available for new outbound messages. You can preview its history and restore it from Trash.", impact: "Existing notifications, provider deliveries and secure approval links are not changed.", confirmLabel: "Move to Trash", danger: true })) return;
    setActionBusy(template.id); setError(null);
    try {
      await api(`/api/v1/notification-templates/${template.id}`, { method: "DELETE" });
      setNotice("Template moved to Trash. Existing notifications and delivery history were not changed.");
      await reload();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not move template to Trash"); }
    finally { setActionBusy(""); }
  }

  async function restore(template: NotificationTemplate) {
    setActionBusy(template.id); setError(null);
    try {
      await api(`/api/v1/notification-templates/${template.id}/restore`, { method: "POST", body: "{}" });
      setNotice(`${template.name} restored as inactive. Reactivate it deliberately when it is ready for use.`);
      await reload();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not restore template"); }
    finally { setActionBusy(""); }
  }

  function actionsFor(template: NotificationTemplate) {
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

  const selectedRevision = versions.find((version) => version.version === selectedVersion) ?? versions[0];
  return <section className="card notification-template-manager">
    <div className="section-head"><div><h2>Notification templates</h2><p>Workspace-owned content for new email and WhatsApp messages. Only the active default for a channel and notification kind is used; unmatched messages keep the secure built-in format.</p></div><button type="button" onClick={() => open()}><Plus size={15} /> New template</button></div>
    {error && <div className="error-banner" role="alert">{error}<button className="link-button" onClick={() => setError(null)}>Dismiss</button></div>}
    {notice && <div className="success-banner" role="status">{notice}<button className="link-button" onClick={() => setNotice(null)}>Dismiss</button></div>}
    <div className={styles.toolbar}>
      <div className={styles.filters} role="group" aria-label="Notification template lifecycle filter">
        {(Object.keys(viewLabels) as TemplateView[]).map((key) => <button type="button" key={key} className={`${styles.filter} ${view === key ? styles.filterActive : ""}`} aria-pressed={view === key} onClick={() => setView(key)}>{viewLabels[key]}</button>)}
      </div>
      <button type="button" className="small ghost" onClick={() => void reload()} disabled={loading}><RefreshCw size={14} /> {loading ? "Loading…" : `${templates.length} ${templates.length === 1 ? "template" : "templates"}`}</button>
    </div>
    <AdminTable label={`Notification templates — ${viewLabels[view]}`} rows={templates} rowKey={(template) => template.id} loading={loading} showToolbar empty={<EmptyState icon="mail" title={view === "deleted" ? "Trash is empty" : `No ${viewLabels[view].toLowerCase()} notification templates`} message={view === "deleted" ? "Templates moved to Trash remain recoverable here." : "Create reusable content, then make it the default for a channel and notification kind."} action={view === "deleted" ? undefined : <button onClick={() => open()}>+ New template</button>} />} columns={[
      { key: "name", header: "Template", minWidth: 220, render: (template: NotificationTemplate) => <><b>{template.name}</b><div className="muted">{template.description || "No description"}</div><div className="muted">Updated {date(template.updated_at)}{template.updater_name ? ` by ${template.updater_name}` : ""}</div></> },
      { key: "channel", header: "Routing", minWidth: 160, render: (template: NotificationTemplate) => <><span className="badge gray">{template.channel === "email" ? "Email" : "WhatsApp"}</span><div className="muted">{kindLabel(template.kind)}</div></> },
      { key: "version", header: "Revision", render: (template: NotificationTemplate) => <button type="button" className="link-button" onClick={() => void openHistory(template)}>v{template.version} history</button> },
      { key: "is_default", header: "Usage", render: (template: NotificationTemplate) => template.is_default ? <span className="badge green">Default</span> : <span className="muted">{template.is_active ? "Available" : "Recoverable"}</span> },
      { key: "status", header: "Status", render: (template: NotificationTemplate) => !template.is_active ? <span className="badge gray">Trash</span> : <StatusBadge active={template.status === "active"} /> },
      { key: "actions", header: "", minWidth: 190, render: (template: NotificationTemplate) => <RowActions label={template.name} {...actionsFor(template)} /> },
    ]} />

    <Drawer open={!!preview} title={preview ? `${preview.name} — v${preview.version} preview` : "Notification template preview"} onClose={() => setPreview(null)}>
      {preview && <div className={styles.previewPanel}>
        <div className={styles.readonlyNotice}>Read-only representative preview. No provider is called and no message is sent. Use Edit to create a new immutable revision.</div>
        {preview.description && <p className="muted">{preview.description}</p>}
        <NotificationTemplatePreview content={preview.content} channel={preview.channel} />
      </div>}
    </Drawer>

    <Drawer open={!!historyTemplate} title={historyTemplate ? `${historyTemplate.name} — version history` : "Notification version history"} onClose={() => setHistoryTemplate(null)}>
      {historyError && <div className="error-banner" role="alert">{historyError}</div>}
      {historyLoading && <p className="muted">Loading immutable revisions…</p>}
      {!historyLoading && !historyError && versions.length === 0 && <EmptyState icon="history" title="No revisions found" message="Save the template to create its first immutable revision." />}
      {!historyLoading && historyTemplate && selectedRevision && <div className={styles.historyLayout}>
        <div className={styles.versionList} aria-label="Notification template revisions">
          {versions.map((version) => <button type="button" key={version.id} className={`${styles.versionButton} ${selectedRevision.version === version.version ? styles.versionButtonActive : ""}`} aria-pressed={selectedRevision.version === version.version} onClick={() => setSelectedVersion(version.version)}><b>Version {version.version}</b><small>{date(version.created_at)}</small><small>{version.creator_name || "System"}</small></button>)}
        </div>
        <div className={styles.previewPanel}>
          <div><h3>{selectedRevision.name} · v{selectedRevision.version}</h3><div className={styles.metadata}><span>Immutable revision</span><span>{selectedRevision.creator_name || "System"}</span><span>{date(selectedRevision.created_at)}</span></div></div>
          <div className={styles.readonlyNotice}>Historical revisions are read-only. Editing the current template creates a new revision and never rewrites this one.</div>
          <NotificationTemplatePreview content={selectedRevision.content} channel={historyTemplate.channel} />
        </div>
      </div>}
    </Drawer>

    <Drawer open={show} title={editing ? `Edit ${editing.name} — v${editing.version}` : "New notification template"} dirty={dirty} onClose={() => void close()}>
      <form onSubmit={save}>
        {formError && <div className="error-banner" role="alert">{formError}</div>}
        {editing && <div className={styles.readonlyNotice}>Lifecycle is managed separately from content. Saving creates v{editing.version + 1}; all previous revisions stay unchanged.</div>}
        <section className="form-section">
          <h3>Template identity & routing</h3>
          <div className="field"><label htmlFor="notification-template-name">Template name<span className="required-mark">*</span></label><input id="notification-template-name" required minLength={2} maxLength={120} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></div>
          <div className="field"><label htmlFor="notification-template-description">Description</label><textarea id="notification-template-description" rows={2} maxLength={500} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></div>
          <div className="field-row">
            <div className="field"><label htmlFor="notification-template-channel">Channel</label><select id="notification-template-channel" disabled={!!editing} value={form.channel} onChange={(event) => setForm({ ...form, channel: event.target.value as NotificationChannel })}><option value="email">Email</option><option value="whatsapp">WhatsApp</option></select></div>
            <div className="field"><label htmlFor="notification-template-kind">Notification kind</label><select id="notification-template-kind" disabled={!!editing} value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value })}>{NOTIFICATION_KINDS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div>
          </div>
          {!editing && <label className="dynamic-check"><input type="checkbox" checked={form.is_default} onChange={(event) => setForm({ ...form, is_default: event.target.checked })} />Use as the active default for this channel and kind</label>}
          <FieldHelp>Routing is fixed after creation so revision history always belongs to the same audience and channel.</FieldHelp>
        </section>
        <NotificationTemplateChat current={form} onDraft={(draft) => setForm((current) => ({ ...current, name: draft.name, description: draft.description, content: { ...current.content, ...draft.content } }))} />
        <section className="form-section">
          <h3>Message content</h3>
          {form.channel === "email" && <div className="field"><label htmlFor="notification-template-subject">Email subject</label><input id="notification-template-subject" maxLength={200} value={form.content.subject} onChange={(event) => setContent("subject", event.target.value)} /></div>}
          <div className="field"><label htmlFor="notification-template-body">Message body<span className="required-mark">*</span></label><textarea id="notification-template-body" required rows={9} maxLength={10000} value={form.content.body_text} onChange={(event) => setContent("body_text", event.target.value)} /><FieldHelp>Plain text only. Values are escaped in email HTML; scripts and arbitrary template code are never executed.</FieldHelp></div>
          <div className={styles.placeholderList} aria-label="Insert a supported placeholder">{NOTIFICATION_PLACEHOLDERS.map(([key, label]) => <button type="button" className={styles.placeholder} key={key} title={label} onClick={() => setContent("body_text", `${form.content.body_text}${form.content.body_text.endsWith("\n") || !form.content.body_text ? "" : "\n"}{{${key}}}`)}>{`{{${key}}}`}</button>)}</div>
          <div className="field"><label htmlFor="notification-template-footer">Footer note</label><textarea id="notification-template-footer" rows={2} maxLength={500} value={form.content.footer_note} onChange={(event) => setContent("footer_note", event.target.value)} /></div>
        </section>
        {form.channel === "email" && <section className="form-section">
          <h3>Email branding</h3>
          <div className="field-row"><div className="field"><label htmlFor="notification-template-header">Header label</label><input id="notification-template-header" maxLength={120} value={form.content.header_label} onChange={(event) => setContent("header_label", event.target.value)} /></div><div className="field"><label htmlFor="notification-template-accent">Accent color</label><input id="notification-template-accent" type="color" value={form.content.accent_color} onChange={(event) => setContent("accent_color", event.target.value.toUpperCase())} /></div></div>
          <div className="field"><label htmlFor="notification-template-button">Call-to-action label</label><input id="notification-template-button" maxLength={80} value={form.content.button_label} onChange={(event) => setContent("button_label", event.target.value)} /></div>
        </section>}
        <section className="form-section"><h3>Live sample preview</h3><FieldHelp>Representative data only. Secure action links remain generated by the notification service at delivery time.</FieldHelp><NotificationTemplatePreview content={form.content} channel={form.channel} /></section>
        <DrawerFooter onCancel={() => void close()} submitLabel={editing ? `Save version ${editing.version + 1}` : "Create template"} busy={busy} />
      </form>
    </Drawer>
  </section>;
}
