"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Bot, Send, Sparkles, UserRound } from "lucide-react";
import { api } from "@/lib/api";
import type { NotificationChannel, NotificationTemplateContent } from "@/lib/notificationTemplates";

type Draft = {
  name: string;
  description: string;
  channel: NotificationChannel;
  kind: string;
  content: NotificationTemplateContent;
};
type ChatMessage = { role: "user" | "assistant"; content: string };
type ChatResponse = { data: { reply: string; name: string; description: string; content: NotificationTemplateContent; model: string } };

export default function NotificationTemplateChat({ current, onDraft }: {
  current: Draft;
  onDraft: (draft: Pick<Draft, "name" | "description" | "content">) => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updated, setUpdated] = useState(false);
  const [model, setModel] = useState("");
  const log = useRef<HTMLDivElement>(null);
  const inputId = useId();
  const titleId = useId();
  const suggestions = current.channel === "email"
    ? ["Create a concise approval email with a secure action", "Make the message warmer and more professional", "Keep the content but use our brand color"]
    : ["Create a concise WhatsApp approval message", "Shorten the message for mobile reading", "Add a polite follow-up and secure approval link"];

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages, busy]);

  async function sendMessage(value = input) {
    const message = value.trim();
    if (!message || busy) return;
    const previousMessages = messages;
    setMessages([...previousMessages, { role: "user", content: message }]);
    setInput("");
    setBusy(true);
    setError(null);
    try {
      const response = await api<ChatResponse>("/api/v1/ai/notification-templates/chat", {
        method: "POST",
        body: JSON.stringify({ message, current, history: previousMessages.slice(-12) }),
      });
      onDraft({ name: response.data.name, description: response.data.description, content: response.data.content });
      setMessages((existing) => [...existing, { role: "assistant", content: response.data.reply }]);
      setModel(response.data.model);
      setUpdated(true);
    } catch (cause) {
      setMessages(previousMessages);
      setInput(message);
      setError(cause instanceof Error ? cause.message : "The AI could not update this draft. Your work was not changed.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="form-section template-copilot" aria-labelledby={titleId}>
    <div className="template-copilot__heading">
      <div><h3 id={titleId}><Sparkles size={17} /> AI notification designer <span className="badge gray">optional</span></h3><p className="muted">Chat to create or refine the unsaved draft. Channel and notification kind remain under your control.</p></div>
      {updated && <span className="template-copilot__draft-status">Unsaved draft updated</span>}
    </div>
    <div ref={log} className="template-copilot__log" role="log" aria-live="polite" aria-relevant="additions" aria-label="Notification designer conversation">
      {messages.length === 0 ? <div className="template-copilot__welcome">
        <span className="template-copilot__bot"><Bot size={21} /></span>
        <div><b>What should this notification say?</b><p>Describe the tone and content, then review the fields and live preview below. No message is sent by this designer.</p></div>
        <div className="template-copilot__suggestions">{suggestions.map((suggestion) => <button type="button" key={suggestion} disabled={busy} onClick={() => void sendMessage(suggestion)}>{suggestion}</button>)}</div>
      </div> : messages.map((message, index) => <div className={`template-copilot__message ${message.role}`} key={`${message.role}-${index}`}>
        <span className="template-copilot__avatar">{message.role === "assistant" ? <Bot size={15} /> : <UserRound size={15} />}</span>
        <div><span className="template-copilot__speaker">{message.role === "assistant" ? "Notification designer" : "You"}</span><p>{message.content}</p></div>
      </div>)}
      {busy && <div className="template-copilot__message assistant"><span className="template-copilot__avatar"><Bot size={15} /></span><div><span className="template-copilot__speaker">Notification designer</span><p className="template-copilot__thinking"><span className="loading-spinner" />Updating your draft…</p></div></div>}
    </div>
    {error && <div className="error-banner" role="alert">{error}</div>}
    <div className="template-copilot__composer">
      <label htmlFor={inputId} className="sr-only">Ask the AI to create or change the notification draft</label>
      <textarea id={inputId} rows={2} maxLength={2000} value={input} disabled={busy} placeholder="Describe the message or ask for a correction…" onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => {
        if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void sendMessage(); }
      }} />
      <button type="button" disabled={busy || !input.trim()} onClick={() => void sendMessage()} aria-label="Send message to notification designer"><Send size={16} /><span>Send</span></button>
    </div>
    <div className="template-copilot__footnote"><span>Enter to send · Shift + Enter for a new line{model ? ` · ${model}` : ""}</span><span>Only supported placeholders and plain text are accepted. AI updates are not saved until you select the save button below.</span></div>
  </section>;
}
