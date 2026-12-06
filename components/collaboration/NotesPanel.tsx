"use client";

import { useCallback, useDeferredValue, useEffect, useState } from "react";
import { ArchiveRestore, Edit3, Eye, FileText, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { canManageCollaborationNote, noteLifecycle, type CollaborationNote, type CollaborationSpace } from "@/lib/collaboration";
import NoteEditor from "./NoteEditor";
import { NoteHistoryDrawer, NotePreviewDrawer, noteTime } from "./NotePreview";

type NoteView = "all" | "active" | "inactive" | "deleted";

export default function NotesPanel({ space, currentUserID, onSpaceChanged }: {
  space: CollaborationSpace;
  currentUserID: string;
  onSpaceChanged: () => Promise<void>;
}) {
  const [notes, setNotes] = useState<CollaborationNote[]>([]);
  const [view, setView] = useState<NoteView>("all");
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<CollaborationNote | undefined>();
  const [previewNote, setPreviewNote] = useState<CollaborationNote | null>(null);
  const [historyNote, setHistoryNote] = useState<CollaborationNote | null>(null);
  const [openingID, setOpeningID] = useState("");
  const writable = space.is_active && space.status === "active";

  const loadNotes = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ view });
      if (deferredQuery.trim()) params.set("q", deferredQuery.trim());
      const response = await api<{ data: CollaborationNote[] }>(`/api/v1/collaboration-spaces/${space.id}/notes?${params}`);
      setNotes(response.data); setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load shared notes."); }
    finally { setLoading(false); }
  }, [space.id, view, deferredQuery]);
  useEffect(() => { void loadNotes(); }, [loadNotes]);

  async function openPreview(note: CollaborationNote) {
    setOpeningID(note.id); setError("");
    try {
      const response = await api<{ data: CollaborationNote }>(`/api/v1/collaboration-spaces/${space.id}/notes/${note.id}`);
      setPreviewNote(response.data);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not open this note."); }
    finally { setOpeningID(""); }
  }
  function create() { setEditingNote(undefined); setPreviewNote(null); setHistoryNote(null); setEditorOpen(true); }
  function edit(note: CollaborationNote) { setEditingNote(note); setPreviewNote(null); setHistoryNote(null); setEditorOpen(true); }
  function closeEditor() { setEditorOpen(false); setEditingNote(undefined); void loadNotes(); }
  async function saved(id: string) {
    setEditorOpen(false); setEditingNote(undefined);
    await Promise.all([loadNotes(), onSpaceChanged()]);
    const response = await api<{ data: CollaborationNote }>(`/api/v1/collaboration-spaces/${space.id}/notes/${id}`);
    setPreviewNote(response.data);
  }
  async function lifecycleChanged() { await Promise.all([loadNotes(), onSpaceChanged()]); }

  const views: { id: NoteView; label: string; icon?: typeof Trash2 }[] = [
    { id: "all", label: "All notes" }, { id: "active", label: "Active" }, { id: "inactive", label: "Inactive" }, { id: "deleted", label: "Trash", icon: Trash2 },
  ];
  const emptyTitle = view === "deleted" ? "Trash is empty" : query ? "No notes match your search" : view === "all" ? "No shared notes yet" : `No ${view} notes`;

  return <section className="notes-panel">
    <div className="notes-panel-head"><div><h3>Shared notes</h3><p>Write structured team knowledge with safe preview and a complete revision trail.</p></div><button className="small" disabled={!writable} title={!writable ? "Reactivate or restore the space to create notes" : undefined} onClick={create}><Plus size={15} /> New note</button></div>
    <div className="notes-controls"><div className="notes-view-tabs" role="tablist" aria-label="Note lifecycle filters">{views.map((item) => <button key={item.id} role="tab" aria-selected={view === item.id} className={view === item.id ? "active" : ""} onClick={() => setView(item.id)}>{item.icon && <item.icon size={13} />}{item.label}</button>)}</div><label className="member-search note-search"><Search size={15} /><input type="search" aria-label="Search shared notes" placeholder="Search titles and content…" value={query} onChange={(event) => setQuery(event.target.value)} /></label></div>
    {!writable && <div className="note-state-banner"><FileText size={16} /><span>{space.is_active ? "This space is inactive. Notes remain readable; reactivate the space to make changes." : "This space is in Trash. Restore and reactivate it to make note changes."}</span></div>}
    {error && <div className="error-banner" role="alert"><span>{error}</span><button className="small ghost" onClick={() => void loadNotes()}>Retry</button></div>}
    {loading && <div className="notes-loading"><RefreshCw className="spin" size={20} /> Loading shared notes…</div>}
    {!loading && <div className="notes-grid">{notes.map((note) => {
      const lifecycle = noteLifecycle(note);
      const manageable = canManageCollaborationNote(note, space, currentUserID);
      return <article className={`note-card ${lifecycle === "deleted" ? "deleted" : ""}`} key={note.id}>
        <button className="note-card-main" onClick={() => void openPreview(note)} aria-label={`Preview ${note.title}`}>
          <span className="note-card-icon">{lifecycle === "deleted" ? <Trash2 size={18} /> : <FileText size={18} />}</span>
          <span className="note-card-title"><strong>{note.title}</strong><span className={`badge ${lifecycle === "active" ? "green" : lifecycle === "deleted" ? "red" : "gray"}`}>{lifecycle === "deleted" ? "In Trash" : lifecycle}</span></span>
          <span className="note-excerpt">{note.content_text}</span>
          <span className="note-card-meta"><span>v{note.current_version}</span><span>{note.updater_name || note.creator_name || "Former user"}</span><span>{noteTime(note.updated_at)}</span></span>
        </button>
        <footer><button className="small ghost" disabled={openingID === note.id} onClick={() => void openPreview(note)}><Eye size={14} />{openingID === note.id ? "Opening…" : "Preview"}</button>{manageable && note.is_active && <button className="small ghost" disabled={!writable || note.status !== "active"} onClick={() => edit(note)}><Edit3 size={14} /> Edit</button>}{manageable && !note.is_active && <span className="note-recoverable"><ArchiveRestore size={13} /> Recoverable from preview</span>}</footer>
      </article>;
    })}</div>}
    {!loading && !notes.length && <div className="drawer-empty notes-empty"><FileText size={28} /><strong>{emptyTitle}</strong><p>{view === "deleted" ? "Soft-deleted notes remain here with their content and version history." : "Create a note to capture decisions, meeting outcomes, and shared operating knowledge."}</p>{view === "all" && !query && <button className="small" disabled={!writable} onClick={create}><Plus size={14} /> Create first note</button>}</div>}

    {editorOpen && <NoteEditor key={editingNote ? `${editingNote.id}-${editingNote.current_version}` : "new-note"} space={space} note={editingNote} onClose={closeEditor} onSaved={saved} />}
    {previewNote && <NotePreviewDrawer space={space} note={previewNote} canManage={canManageCollaborationNote(previewNote, space, currentUserID)} onClose={() => setPreviewNote(null)} onEdit={() => edit(previewNote)} onHistory={() => { setHistoryNote(previewNote); setPreviewNote(null); }} onChanged={lifecycleChanged} onNoteChange={setPreviewNote} />}
    {historyNote && <NoteHistoryDrawer space={space} note={historyNote} onClose={() => { setHistoryNote(null); setPreviewNote(historyNote); }} />}
  </section>;
}
