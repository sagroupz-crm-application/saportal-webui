"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Bot, RotateCcw, Send, Sparkles, Trash2 } from "lucide-react";
import { api } from "@/lib/api";

type Msg = { role: "user" | "ai"; text: string; error?: boolean; retryQuestion?: string };

const MAX_QUESTION_LENGTH = 500;
const SUGGESTIONS = [
  "Show my sales pipeline",
  "What is pending my approval?",
  "My attendance this month",
  "Top opportunities",
  "Expenses this month",
  "My target vs quota",
];

// Explainable assistance over live portal data. Conversations intentionally
// remain in memory and are never persisted in browser storage.
export default function AskAIPage() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  async function ask(question: string, echoUser = true) {
    const q = question.trim();
    if (!q || busy || q.length > MAX_QUESTION_LENGTH) return;
    if (echoUser) setMessages((current) => [...current, { role: "user", text: q }]);
    setInput("");
    setBusy(true);
    try {
      const res = await api<{ data: { answer: string } }>("/api/v1/ai/ask", {
        method: "POST",
        body: JSON.stringify({ question: q }),
      });
      setMessages((current) => [...current, { role: "ai", text: res.data.answer }]);
    } catch (error) {
      const text = error instanceof Error ? error.message : "The request could not be completed.";
      setMessages((current) => [...current, { role: "ai", text, error: true, retryQuestion: q }]);
    } finally {
      setBusy(false);
    }
  }

  function retry(message: Msg) {
    if (!message.retryQuestion || busy) return;
    setMessages((current) => current.filter((item) => item !== message));
    void ask(message.retryQuestion, false);
  }

  return (
    <>
      <div className="page-head page-head-actions">
        <div>
          <h1>AI Assistant</h1>
          <div className="sub">Ask about sales, approvals, attendance, expenses and targets. Answers use live workspace records within your access permissions.</div>
        </div>
        {messages.length > 0 && <button type="button" className="ghost" disabled={busy} onClick={() => setMessages([])}><Trash2 size={15} /> Clear conversation</button>}
      </div>

      <div className="chat-wrap">
        <div ref={scrollRef} className="chat-scroll" role="log" aria-live="polite" aria-relevant="additions" aria-label="AI conversation">
          {messages.length === 0 && (
            <div className="chat-welcome">
              <span className="chat-welcome-icon"><Sparkles size={23} /></span>
              <h2>What would you like to know?</h2>
              <p>Choose a question or write your own. You will get a concise answer based on current records, not sample data.</p>
              <div className="chat-suggestions">
                {SUGGESTIONS.map((suggestion) => (
                  <button key={suggestion} type="button" className="ghost chat-chip" disabled={busy} onClick={() => void ask(suggestion)}>{suggestion}</button>
                ))}
              </div>
            </div>
          )}
          {messages.map((message, index) => (
            <div key={`${message.role}-${index}`} className={`chat-row ${message.role}`}>
              {message.role === "ai" && <span className="chat-avatar" aria-hidden="true">{message.error ? <AlertCircle size={16} /> : <Bot size={16} />}</span>}
              <div className={`chat-bubble${message.error ? " chat-error" : ""}`} role={message.error ? "alert" : undefined}>
                {message.text}
                {message.error && <button type="button" className="small ghost chat-retry" disabled={busy} onClick={() => retry(message)}><RotateCcw size={13} /> Retry question</button>}
              </div>
            </div>
          ))}
          {busy && <div className="chat-row ai"><span className="chat-avatar"><Bot size={16} /></span><div className="chat-bubble chat-thinking"><span className="loading-spinner" />Reading live records…</div></div>}
        </div>

        <form className="chat-composer" onSubmit={(event) => { event.preventDefault(); void ask(input); }}>
          <div className="chat-input-wrap">
            <label className="sr-only" htmlFor="ai-question">Ask a question about your workspace</label>
            <input
              id="ai-question"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ask about your pipeline, approvals, attendance…"
              maxLength={MAX_QUESTION_LENGTH}
              autoComplete="off"
              disabled={busy}
            />
            {input.length > 400 && <span className="chat-count">{input.length}/{MAX_QUESTION_LENGTH}</span>}
          </div>
          <button type="submit" disabled={busy || !input.trim()} aria-label="Send question"><Send size={16} /> Ask</button>
        </form>
        <p className="chat-note">AI-style guidance is explainable and record-based. Confirm critical business decisions in the underlying records.</p>
      </div>
    </>
  );
}
