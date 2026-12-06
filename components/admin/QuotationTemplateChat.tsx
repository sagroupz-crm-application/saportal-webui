"use client";

import { useEffect, useRef, useState } from "react";
import { Bot, FileText, Paperclip, Send, Sparkles, UserRound, X } from "lucide-react";
import { api } from "@/lib/api";
import type { QuotationTemplateConfig, QuotationTemplateDocument } from "@/lib/quotationTemplates";

type Draft = {
  name: string;
  description: string;
  config: QuotationTemplateConfig;
};

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

type ChatResponse = {
  data: Draft & {
    reply: string;
    model: string;
  };
};

const suggestions = [
  "Create a professional template from my documents",
  "Use a compact layout with our brand colors",
  "Add payment, delivery and warranty terms",
];

const allowedExtensions = ["pdf", "docx", "txt", "md", "csv"];

export default function QuotationTemplateChat({ current, onDraft }: {
  current: Draft;
  onDraft: (draft: Draft) => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [documents, setDocuments] = useState<QuotationTemplateDocument[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState<"upload" | "chat" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [updated, setUpdated] = useState(false);
  const [model, setModel] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages, busy]);

  async function addDocuments(files: FileList | null) {
    if (!files?.length || busy) return;
    const selected = Array.from(files);
    setError(null);
    setNotice(null);
    if (documents.length + selected.length > 3) {
      setError("You can attach up to three reference documents to this draft.");
      if (fileInput.current) fileInput.current.value = "";
      return;
    }
    const invalid = selected.find((file) => {
      const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
      return !allowedExtensions.includes(extension) || file.size > 5 * 1024 * 1024 || file.size === 0;
    });
    if (invalid) {
      setError(`${invalid.name}: use a non-empty PDF, DOCX, TXT, MD or CSV file no larger than 5 MB.`);
      if (fileInput.current) fileInput.current.value = "";
      return;
    }
    const body = new FormData();
    selected.forEach((file) => body.append("documents", file));
    setBusy("upload");
    try {
      const response = await api<{ data: QuotationTemplateDocument[] }>("/api/v1/ai/quotation-templates/documents/extract", { method: "POST", body });
      setDocuments((existing) => [
        ...existing.filter((document) => !response.data.some((added) => added.name.toLowerCase() === document.name.toLowerCase())),
        ...response.data,
      ]);
      setNotice(`${response.data.length} reference ${response.data.length === 1 ? "document is" : "documents are"} ready. Describe what to create or change.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The reference documents could not be read.");
    } finally {
      setBusy(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function sendMessage(value = input) {
    const message = value.trim();
    if (!message || busy) return;
    const previousMessages = messages;
    setMessages([...previousMessages, { role: "user", content: message }]);
    setInput("");
    setBusy("chat");
    setError(null);
    setNotice(null);
    try {
      const response = await api<ChatResponse>("/api/v1/ai/quotation-templates/chat", {
        method: "POST",
        body: JSON.stringify({
          message,
          current,
          history: previousMessages.slice(-12),
          documents,
        }),
      });
      onDraft({ name: response.data.name, description: response.data.description, config: response.data.config });
      setMessages((existing) => [...existing, { role: "assistant", content: response.data.reply }]);
      setModel(response.data.model);
      setUpdated(true);
    } catch (cause) {
      setMessages(previousMessages);
      setInput(message);
      setError(cause instanceof Error ? cause.message : "The AI could not update this draft. Your work was not changed.");
    } finally {
      setBusy(null);
    }
  }

  return <section className="form-section template-copilot" aria-labelledby="template-copilot-title">
    <div className="template-copilot__heading">
      <div>
        <h3 id="template-copilot-title"><Sparkles size={17} /> AI template copilot <span className="badge gray">optional</span></h3>
        <p className="muted">Upload a reference, then chat to create and refine this draft. Each response updates the fields and preview below.</p>
      </div>
      {updated && <span className="template-copilot__draft-status">Unsaved draft updated</span>}
    </div>

    <input ref={fileInput} className="template-copilot__file" type="file" accept=".pdf,.docx,.txt,.md,.csv" multiple tabIndex={-1} aria-hidden="true" onChange={(event) => void addDocuments(event.target.files)} />
    <div className="template-copilot__attachments">
      <button type="button" className="ghost" disabled={busy !== null || documents.length >= 3} onClick={() => fileInput.current?.click()}>
        <Paperclip size={15} />{busy === "upload" ? "Reading documents…" : "Add reference documents"}
      </button>
      <span className="muted">PDF, DOCX, TXT, MD or CSV · 3 files · 5 MB each</span>
    </div>

    {documents.length > 0 && <div className="template-copilot__documents" aria-label="Reference documents">
      {documents.map((document) => <div className="template-copilot__document" key={document.name}>
        <FileText size={16} />
        <div><b>{document.name}</b><span>{document.characters.toLocaleString()} characters{document.truncated ? " · first 24,000 used" : ""}</span></div>
        <button type="button" className="icon-button" disabled={busy !== null} onClick={() => setDocuments((existing) => existing.filter((item) => item.name !== document.name))} aria-label={`Remove ${document.name}`}><X size={15} /></button>
      </div>)}
    </div>}

    <div ref={log} className="template-copilot__log" role="log" aria-live="polite" aria-relevant="additions" aria-label="Template copilot conversation">
      {messages.length === 0 ? <div className="template-copilot__welcome">
        <span className="template-copilot__bot"><Bot size={21} /></span>
        <div><b>How should your quotation look?</b><p>Start with an idea or an existing document. You can then say “make it more compact”, “use 45-day terms”, or “keep the layout but change the accent”.</p></div>
        <div className="template-copilot__suggestions">
          {suggestions.map((suggestion) => <button type="button" key={suggestion} disabled={busy !== null} onClick={() => void sendMessage(suggestion)}>{suggestion}</button>)}
        </div>
      </div> : messages.map((message, index) => <div className={`template-copilot__message ${message.role}`} key={`${message.role}-${index}`}>
        <span className="template-copilot__avatar">{message.role === "assistant" ? <Bot size={15} /> : <UserRound size={15} />}</span>
        <div><span className="template-copilot__speaker">{message.role === "assistant" ? "Template copilot" : "You"}</span><p>{message.content}</p></div>
      </div>)}
      {busy === "chat" && <div className="template-copilot__message assistant"><span className="template-copilot__avatar"><Bot size={15} /></span><div><span className="template-copilot__speaker">Template copilot</span><p className="template-copilot__thinking"><span className="loading-spinner" />Updating your draft…</p></div></div>}
    </div>

    {error && <div className="error-banner" role="alert">{error}</div>}
    {notice && <div className="template-copilot__notice" role="status">{notice}</div>}

    <div className="template-copilot__composer">
      <label htmlFor="template-chat-message" className="sr-only">Ask the template copilot to create or change the draft</label>
      <textarea id="template-chat-message" rows={2} maxLength={2000} value={input} disabled={busy !== null} placeholder={documents.length ? "Describe what to create or correct using your references…" : "Describe your quotation template or ask for a correction…"} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => {
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          void sendMessage();
        }
      }} />
      <button type="button" disabled={busy !== null || !input.trim()} onClick={() => void sendMessage()} aria-label="Send message to template copilot"><Send size={16} /><span>Send</span></button>
    </div>
    <div className="template-copilot__footnote">
      <span>Enter to send · Shift + Enter for a new line{model ? ` · ${model}` : ""}</span>
      <span>Reference text is sent to your configured AI provider only when you send. Files are not saved. Review every AI change before saving.</span>
    </div>
  </section>;
}
