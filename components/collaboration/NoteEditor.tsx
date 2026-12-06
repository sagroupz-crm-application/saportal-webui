"use client";

import { useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import type { Content } from "@tiptap/core";
import { Bold, Heading2, Heading3, Italic, List, ListOrdered, Quote, Redo2, Strikethrough, Undo2 } from "lucide-react";
import Drawer from "@/components/Drawer";
import { confirmDialog } from "@/components/Confirm";
import { api, ApiError } from "@/lib/api";
import { emptyCollaborationDocument, type CollaborationNote, type CollaborationSpace } from "@/lib/collaboration";

export default function NoteEditor({ space, note, onClose, onSaved }: {
  space: CollaborationSpace;
  note?: CollaborationNote;
  onClose: () => void;
  onSaved: (id: string) => Promise<void>;
}) {
  const [title, setTitle] = useState(note?.title ?? "");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: { levels: [1, 2, 3] } })],
    content: (note?.content ?? emptyCollaborationDocument()) as Content,
    immediatelyRender: false,
    onUpdate: () => setDirty(true),
    editorProps: { attributes: { "aria-label": "Note rich-text content", class: "note-rich-editor" } },
  });

  async function requestClose() {
    if (dirty && !busy) {
      const discard = await confirmDialog({
        title: "Discard unsaved note changes?",
        message: "Your latest edits have not been saved as a new version.",
        impact: "Previously saved versions will not be affected.",
        confirmLabel: "Discard changes",
        danger: true,
      });
      if (!discard) return;
    }
    onClose();
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError(""); setConflict(false);
    if (!title.trim()) return setError("Give this note a clear title.");
    if (!editor || !editor.getText().trim()) return setError("Add some content before saving this note.");
    setBusy(true);
    try {
      const path = note ? `/api/v1/collaboration-spaces/${space.id}/notes/${note.id}` : `/api/v1/collaboration-spaces/${space.id}/notes`;
      const response = await api<{ data: { id: string; current_version: number } }>(path, {
        method: note ? "PATCH" : "POST",
        body: JSON.stringify({ title: title.trim(), content: editor.getJSON(), ...(note ? { expected_version: note.current_version } : {}) }),
      });
      setDirty(false);
      await onSaved(response.data.id);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) setConflict(true);
      setError(cause instanceof Error ? cause.message : "Could not save this note.");
    } finally { setBusy(false); }
  }

  const toolbar = editor ? [
    { key: "bold", label: "Bold", icon: Bold, active: editor.isActive("bold"), run: () => editor.chain().focus().toggleBold().run() },
    { key: "italic", label: "Italic", icon: Italic, active: editor.isActive("italic"), run: () => editor.chain().focus().toggleItalic().run() },
    { key: "strike", label: "Strikethrough", icon: Strikethrough, active: editor.isActive("strike"), run: () => editor.chain().focus().toggleStrike().run() },
    { key: "h2", label: "Heading 2", icon: Heading2, active: editor.isActive("heading", { level: 2 }), run: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
    { key: "h3", label: "Heading 3", icon: Heading3, active: editor.isActive("heading", { level: 3 }), run: () => editor.chain().focus().toggleHeading({ level: 3 }).run() },
    { key: "bullet", label: "Bullet list", icon: List, active: editor.isActive("bulletList"), run: () => editor.chain().focus().toggleBulletList().run() },
    { key: "ordered", label: "Numbered list", icon: ListOrdered, active: editor.isActive("orderedList"), run: () => editor.chain().focus().toggleOrderedList().run() },
    { key: "quote", label: "Blockquote", icon: Quote, active: editor.isActive("blockquote"), run: () => editor.chain().focus().toggleBlockquote().run() },
  ] : [];

  return <Drawer open title={note ? "Edit shared note" : "Create shared note"} onClose={() => void requestClose()} className="note-editor-drawer" dirty={dirty}>
    <form className="note-editor-form" onSubmit={save}>
      <p className="drawer-intro">{note ? `Editing version ${note.current_version}. Saving creates version ${note.current_version + 1}; earlier versions remain readable.` : "Write a shared brief, meeting summary, decision log, or operating note for every space member."}</p>
      {error && <div className="error-banner" role="alert"><span>{error}</span>{conflict && <button type="button" className="small ghost" onClick={() => void requestClose()}>Close and reload</button>}</div>}
      <div className="field"><label htmlFor="collaboration-note-title">Note title</label><input id="collaboration-note-title" autoFocus required maxLength={200} placeholder="e.g. Customer launch decisions" value={title} onChange={(event) => { setTitle(event.target.value); setDirty(true); }} /></div>
      <div className="note-editor-shell">
        <div className="note-toolbar" role="toolbar" aria-label="Rich-text formatting">
          {toolbar.map((item) => <button key={item.key} type="button" className={item.active ? "active" : ""} aria-label={item.label} aria-pressed={item.active} title={item.label} disabled={!editor || busy} onClick={item.run}><item.icon size={16} /></button>)}
          <span className="note-toolbar-divider" />
          <button type="button" aria-label="Undo" title="Undo" disabled={!editor?.can().undo() || busy} onClick={() => editor?.chain().focus().undo().run()}><Undo2 size={16} /></button>
          <button type="button" aria-label="Redo" title="Redo" disabled={!editor?.can().redo() || busy} onClick={() => editor?.chain().focus().redo().run()}><Redo2 size={16} /></button>
        </div>
        <EditorContent editor={editor} className="note-editor-content" />
      </div>
      <p className="note-editor-help">Formatting is stored as a safe structured document, not raw HTML. Every save creates an immutable revision.</p>
      <div className="drawer-actions"><button type="button" className="ghost" disabled={busy} onClick={() => void requestClose()}>Cancel</button><button type="submit" disabled={busy || !editor}>{busy ? "Saving…" : note ? "Save new version" : "Create note"}</button></div>
    </form>
  </Drawer>;
}
