"use client";

import { useEffect, useState } from "react";
import { Bot, KeyRound, ShieldCheck, Sparkles } from "lucide-react";
import { api } from "@/lib/api";
import { toast } from "@/lib/toast";

type Provider = { provider: "google_gemini"; model: string; enabled: boolean; configured: boolean; source: "workspace" | "environment" | "none"; updated_at?: string };

export default function AIProviderSettings() {
  const [provider, setProvider] = useState<Provider | null>(null);
  const [model, setModel] = useState("gemini-2.5-flash");
  const [enabled, setEnabled] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const response = await api<{ data: Provider }>("/api/v1/ai/provider");
      setProvider(response.data);
      setModel(response.data.model || "gemini-2.5-flash");
      setEnabled(response.data.enabled);
      setApiKey("");
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load AI settings");
    } finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError(null);
    try {
      const response = await api<{ data: Provider }>("/api/v1/ai/provider", { method: "PUT", body: JSON.stringify({ model, enabled, api_key: apiKey }) });
      setProvider(response.data);
      setModel(response.data.model);
      setEnabled(response.data.enabled);
      setApiKey("");
      toast.success("Gemini drafting settings saved. The API key was not returned to the browser.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "AI settings could not be saved"); }
    finally { setBusy(false); }
  }

  return <form className="card" onSubmit={save}>
    <div className="section-head"><div><h2 style={{ display: "flex", alignItems: "center", gap: 8 }}><Sparkles size={20} /> Gemini AI drafting</h2><p>Workspace-specific AI for quotation and notification template drafts. Drafts always require human review and an explicit save.</p></div>{provider?.configured ? <span className="badge green"><ShieldCheck size={13} /> Key configured</span> : <span className="badge gray"><KeyRound size={13} /> Not configured</span>}</div>
    {error && <div className="error-banner" role="alert">{error}<button type="button" className="link-button" onClick={() => setError(null)}>Dismiss</button></div>}
    {loading ? <div className="empty-state">Loading AI configuration…</div> : <>
      <div className="error-banner" style={{ background: "var(--info-bg, #eef5ff)", color: "var(--text)", borderColor: "var(--border)" }}><Bot size={17} /> The provider endpoint is fixed to Google Gemini. Your key is encrypted before storage and is never displayed or returned by the API. Restrict the key to the Gemini API in Google AI Studio.</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 12 }}>
        <div className="field"><label htmlFor="gemini-api-key">Google AI Studio API key</label><input id="gemini-api-key" type="password" autoComplete="new-password" spellCheck={false} value={apiKey} placeholder={provider?.configured ? "Saved — enter only to replace" : "Paste a Gemini API key"} onChange={(event) => setApiKey(event.target.value)} /></div>
        <div className="field"><label htmlFor="gemini-model">Gemini model</label><input id="gemini-model" list="gemini-models" required maxLength={100} value={model} onChange={(event) => setModel(event.target.value.toLowerCase())} /><datalist id="gemini-models"><option value="gemini-2.5-flash" /><option value="gemini-2.5-flash-lite" /></datalist><small className="muted">Use a model enabled for your Google project.</small></div>
      </div>
      <label className="feature-toggle"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /><span><strong>Enable AI template drafting</strong><small>Disabling AI never removes existing templates or manual editing.</small></span></label>
      {provider?.source === "environment" && <p className="muted">This workspace currently uses deployment environment configuration. Saving here creates an independent workspace configuration.</p>}
      {provider?.updated_at && <p className="muted">Workspace settings updated {new Date(provider.updated_at).toLocaleString("en-IN")}.</p>}
      <div className="page-actions"><button disabled={busy || (enabled && !provider?.configured && !apiKey.trim())}>{busy ? "Saving…" : "Save Gemini settings"}</button></div>
    </>}
  </form>;
}
