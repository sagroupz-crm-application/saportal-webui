"use client";

import { useEffect, useMemo, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import type { Content } from "@tiptap/core";
import { ArchiveRestore, Clock3, Edit3, History, PauseCircle, PlayCircle, Trash2 } from "lucide-react";
import Drawer from "@/components/Drawer";
import { confirmDialog } from "@/components/Confirm";
import { api } from "@/lib/api";
import { noteLifecycle, type CollaborationDocument, type CollaborationNote, type CollaborationNoteVersion, type CollaborationSpace } from "@/lib/collaboration";

export function noteTime(value?: string) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function NoteDocument({ document }: { document: CollaborationDocument }) {
  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: { levels: [1, 2, 3] } })],
    content: document as Content,
    editable: false,
    immediatelyRender: false,
    editorProps: { attributes: { "aria-label": "Read-only note content", class: "note-rich-editor note-readonly" } },
  });
  useEffect(() => {
    if (editor) editor.commands.setContent(document as Content);
  }, [editor, document]);
  return <EditorContent editor={editor} className="note-document" />;
}

export function NotePreviewDrawer({ space, note, canManage, onClose, onEdit, onHistory, onChanged, onNoteChange }: {
  space: CollaborationSpace;
  note: CollaborationNote;
  canManage: boolean;
  onClose: () => void;
  onEdit: () => void;
  onHistory: () => void;
  onChanged: () => Promise<void>;
  onNoteChange: (note: CollaborationNote) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lifecycle = noteLifecycle(note);
  const spaceWritable = space.is_active && space.status === "active";

  async function change(action: "status" | "delete" | "restore") {
    setError("");
    if (action === "delete") {
      const approved = await confirmDialog({
        title: "Move this shared note to Trash?",
        message: `“${note.title}” will disappear from active notes but remain previewable and restorable.`,
        impact: "All immutable versions, authorship, and timestamps will be preserved.",
        confirmLabel: "Move to Trash",
        danger: true,
      });
      if (!approved) return;
    }
    setBusy(true);
    try {
      const base = `/api/v1/collaboration-spaces/${space.id}/notes/${note.id}`;
      if (action === "status") {
        const status = note.status === "active" ? "inactive" : "active";
        await api(`${base}/status`, { method: "POST", body: JSON.stringify({ status }) });
        onNoteChange({ ...note, status });
      } else if (action === "delete") {
        await api(base, { method: "DELETE" });
        onNoteChange({ ...note, is_active: false, deleted_at: new Date().toISOString() });
      } else {
        await api(`${base}/restore`, { method: "POST", body: "{}" });
        onNoteChange({ ...note, is_active: true, status: "inactive", deleted_at: undefined, deleted_by: undefined });
      }
      await onChanged();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The note lifecycle update failed."); }
    finally { setBusy(false); }
  }

  return <Drawer open title={note.title} onClose={onClose} className="note-preview-drawer">
    <div className="note-preview-meta">
      <span className={`badge ${lifecycle === "active" ? "green" : lifecycle === "deleted" ? "red" : "gray"}`}>{lifecycle === "deleted" ? "In Trash" : lifecycle}</span>
      <span>Version {note.current_version}</span><span>Updated by {note.updater_name || note.creator_name || "Former user"}</span><span>{noteTime(note.updated_at)}</span>
    </div>
    {error && <div className="error-banner" role="alert">{error}</div>}
    {lifecycle === "deleted" && <div className="warning-banner note-state-banner"><Trash2 size={16} /><span>This note is in Trash. Its content and complete version history are preserved.</span></div>}
    {lifecycle === "inactive" && <div className="note-state-banner"><PauseCircle size={16} /><span>This note is inactive and read-only. Reactivate it to allow editing.</span></div>}
    {!spaceWritable && <div className="warning-banner note-state-banner"><PauseCircle size={16} /><span>The parent space must be active before this note can be changed or restored.</span></div>}
    <article className="note-preview-document"><NoteDocument document={note.content} /></article>
    <div className="note-audit-line"><span>Created by {note.creator_name || "Former user"} · {noteTime(note.created_at)}</span>{note.deleted_at && <span>Moved to Trash {noteTime(note.deleted_at)}</span>}</div>
    <div className="drawer-actions note-preview-actions">
      <button type="button" className="ghost" onClick={onHistory}><History size={15} /> Version history</button>
      <span className="note-action-spacer" />
      {canManage && note.is_active && <>
        <button type="button" className="ghost" disabled={busy || !spaceWritable} onClick={() => void change("status")}>{note.status === "active" ? <PauseCircle size={15} /> : <PlayCircle size={15} />}{note.status === "active" ? "Deactivate" : "Activate"}</button>
        <button type="button" className="ghost danger-text" disabled={busy || !spaceWritable} onClick={() => void change("delete")}><Trash2 size={15} /> Delete</button>
        <button type="button" disabled={busy || !spaceWritable || note.status !== "active"} onClick={onEdit}><Edit3 size={15} /> Edit</button>
      </>}
      {canManage && !note.is_active && <button type="button" disabled={busy || !spaceWritable} onClick={() => void change("restore")}><ArchiveRestore size={15} /> Restore</button>}
    </div>
  </Drawer>;
}

export function NoteHistoryDrawer({ space, note, onClose }: { space: CollaborationSpace; note: CollaborationNote; onClose: () => void }) {
  const [versions, setVersions] = useState<CollaborationNoteVersion[]>([]);
  const [selectedVersion, setSelectedVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    api<{ data: CollaborationNoteVersion[] }>(`/api/v1/collaboration-spaces/${space.id}/notes/${note.id}/versions`)
      .then((response) => { if (live) { setVersions(response.data); setSelectedVersion(response.data[0]?.version ?? 0); } })
      .catch((cause) => { if (live) setError(cause instanceof Error ? cause.message : "Could not load version history."); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [space.id, note.id]);
  const selected = useMemo(() => versions.find((version) => version.version === selectedVersion) ?? versions[0], [versions, selectedVersion]);

  return <Drawer open title={`Version history — ${note.title}`} onClose={onClose} className="note-history-drawer">
    <p className="drawer-intro">Every content edit is retained as an immutable snapshot. Select a version to preview it without changing the current note.</p>
    {error && <div className="error-banner" role="alert">{error}</div>}
    {loading && <p className="muted">Loading saved versions…</p>}
    {!loading && !versions.length && !error && <div className="drawer-empty"><History size={26} /><strong>No saved versions</strong><p>A revision will appear after the note is created.</p></div>}
    {selected && <div className="note-history-layout">
      <div className="note-version-list" aria-label="Saved note versions">{versions.map((version) => <button key={version.id} className={selected.version === version.version ? "selected" : ""} aria-pressed={selected.version === version.version} onClick={() => setSelectedVersion(version.version)}><span><strong>Version {version.version}</strong>{version.version === note.current_version && <small>Current</small>}</span><span>{version.creator_name || "Former user"}</span><small><Clock3 size={11} /> {noteTime(version.created_at)}</small></button>)}</div>
      <section className="note-version-preview"><div className="note-version-heading"><div><span>Version {selected.version}</span><h3>{selected.title}</h3></div><span>{versions.length} {versions.length === 1 ? "revision" : "revisions"}</span></div><NoteDocument document={selected.content} /><footer>{selected.creator_name || "Former user"} · {noteTime(selected.created_at)}</footer></section>
    </div>}
  </Drawer>;
}
