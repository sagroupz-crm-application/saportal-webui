"use client";

import { useCallback, useEffect, useState } from "react";
import { KeyRound, Mail, MessageCircle, RefreshCw, Send, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import { toast } from "@/lib/toast";
import DataGrid from "@/components/grid/DataGrid";
import NotificationTemplates from "@/components/admin/NotificationTemplates";

type Channel = "email" | "whatsapp";
type Provider = {
  channel: Channel;
  provider: "sendgrid" | "karix";
  enabled: boolean;
  public_config: Record<string, string>;
  credentials_configured: boolean;
  updated_at?: string;
};
type EmailForm = { enabled: boolean; api_key: string; from_email: string; from_name: string; region: string };
type WhatsAppForm = { enabled: boolean; auth_id: string; auth_token: string; source_number: string; endpoint: string };
type Delivery = {
  id: string; notification_id?: string; channel: Channel; provider: string; destination: string;
  status: string; attempts: number; provider_message_id: string; last_error: string;
  next_attempt_at: string; sent_at?: string; created_at: string; title: string;
};

const defaultEmail: EmailForm = { enabled: false, api_key: "", from_email: "", from_name: "SA Portal", region: "global" };
const defaultWhatsApp: WhatsAppForm = { enabled: false, auth_id: "", auth_token: "", source_number: "", endpoint: "https://api.karix.io/message/" };
const grid: React.CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: 12 };

function statusClass(status: string) {
  if (status === "sent") return "green";
  if (status === "failed") return "red";
  if (status === "pending" || status === "processing") return "amber";
  return "gray";
}
function date(value?: string) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
}

export default function NotificationProviders() {
  const [providers, setProviders] = useState<Record<Channel, Provider> | null>(null);
  const [email, setEmail] = useState<EmailForm>(defaultEmail);
  const [whatsApp, setWhatsApp] = useState<WhatsAppForm>(defaultWhatsApp);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [channel, setChannel] = useState("");
  const [status, setStatus] = useState("");
  const [recipient, setRecipient] = useState<Record<Channel, string>>({ email: "", whatsapp: "" });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const loadProviders = useCallback(async () => {
    const response = await api<{ data: { email: Provider; whatsapp: Provider } }>("/api/v1/notification-providers");
    setProviders(response.data);
    setEmail({
      enabled: response.data.email.enabled, api_key: "",
      from_email: response.data.email.public_config.from_email ?? "",
      from_name: response.data.email.public_config.from_name ?? "SA Portal",
      region: response.data.email.public_config.region ?? "global",
    });
    setWhatsApp({
      enabled: response.data.whatsapp.enabled, auth_id: "", auth_token: "",
      source_number: response.data.whatsapp.public_config.source_number ?? "",
      endpoint: response.data.whatsapp.public_config.endpoint ?? defaultWhatsApp.endpoint,
    });
  }, []);

  const loadDeliveries = useCallback(async () => {
    const query = new URLSearchParams();
    if (channel) query.set("channel", channel);
    if (status) query.set("status", status);
    const response = await api<{ data: Delivery[] }>(`/api/v1/notification-deliveries?${query}`);
    setDeliveries(response.data ?? []);
  }, [channel, status]);

  useEffect(() => {
    loadProviders().then(() => setLoaded(true)).catch((reason) => {
      setError(reason instanceof Error ? reason.message : "Unable to load notification settings");
      setLoaded(true);
    });
  }, [loadProviders]);
  useEffect(() => {
    loadDeliveries().catch((reason) => setError(reason instanceof Error ? reason.message : "Unable to load delivery history"));
  }, [loadDeliveries]);

  async function save(channelName: Channel) {
    setBusy(`save-${channelName}`); setError(null);
    try {
      await api(`/api/v1/notification-providers/${channelName}`, { method: "PUT", body: JSON.stringify(channelName === "email" ? email : whatsApp) });
      await loadProviders();
      toast.success(`${channelName === "email" ? "SendGrid email" : "Karix WhatsApp"} settings saved. Only new notifications will be queued.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Provider settings could not be saved"); }
    finally { setBusy(""); }
  }

  async function test(channelName: Channel) {
    setBusy(`test-${channelName}`); setError(null);
    try {
      await api(`/api/v1/notification-providers/test`, { method: "POST", body: JSON.stringify({ channel: channelName, recipient: recipient[channelName] }) });
      toast.success(`Test ${channelName === "email" ? "email" : "WhatsApp message"} was accepted by the provider.`);
      await loadDeliveries();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "The provider test failed"); await loadDeliveries().catch(() => {}); }
    finally { setBusy(""); }
  }

  async function retry(id: string) {
    setBusy(`retry-${id}`); setError(null);
    try {
      await api(`/api/v1/notification-deliveries/${id}/retry`, { method: "POST", body: "{}" });
      toast.success("Delivery queued for retry."); await loadDeliveries();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Retry failed"); }
    finally { setBusy(""); }
  }

  const credentialNote = (configured?: boolean) => configured
    ? <span className="badge green"><ShieldCheck size={13} /> Credentials saved</span>
    : <span className="badge gray"><KeyRound size={13} /> Credentials not configured</span>;

  return <div className="notification-settings">
    <NotificationTemplates />
    <section className="card">
      <div className="section-head"><div><h2>Notification channels</h2><p>Workspace-specific delivery through SendGrid and Karix. Provider secrets are encrypted and never returned to the browser.</p></div></div>
      <div className="error-banner" style={{ background: "var(--info-bg, #eef5ff)", color: "var(--text)", borderColor: "var(--border)" }}>
        Approval messages contain an expiring, single-use secure link. Approvers confirm in a browser; email scanners cannot approve a request. WhatsApp business messages require recipient opt-in and an approved Karix/Meta template.
      </div>
      {error && <div className="error-banner" role="alert">{error}<button className="link-button" onClick={() => setError(null)}>Dismiss</button></div>}
      {!loaded && <div className="empty-state">Loading notification configuration…</div>}
    </section>

    {loaded && <>
      <section className="card">
        <div className="section-head"><div><h2 style={{ display: "flex", alignItems: "center", gap: 8 }}><Mail size={20} /> SendGrid email</h2><p>Professional HTML and plain-text notifications with secure approval actions.</p></div>{credentialNote(providers?.email.credentials_configured)}</div>
        <div style={grid}>
          <div className="field"><label htmlFor="sg-key">API key</label><input id="sg-key" type="password" autoComplete="new-password" value={email.api_key} placeholder={providers?.email.credentials_configured ? "Saved — enter only to replace" : "SendGrid API key"} onChange={(e) => setEmail({ ...email, api_key: e.target.value })} /></div>
          <div className="field"><label htmlFor="sg-email">Verified sender email</label><input id="sg-email" type="email" value={email.from_email} placeholder="no-reply@yourcompany.com" onChange={(e) => setEmail({ ...email, from_email: e.target.value })} /></div>
          <div className="field"><label htmlFor="sg-name">Sender name</label><input id="sg-name" value={email.from_name} maxLength={200} onChange={(e) => setEmail({ ...email, from_name: e.target.value })} /></div>
          <div className="field"><label htmlFor="sg-region">SendGrid region</label><select id="sg-region" value={email.region} onChange={(e) => setEmail({ ...email, region: e.target.value })}><option value="global">Global</option><option value="eu">EU data residency</option></select></div>
        </div>
        <label className="feature-toggle"><input type="checkbox" checked={email.enabled} onChange={(e) => setEmail({ ...email, enabled: e.target.checked })} /><span><strong>Enable email for new notifications</strong><small>Existing history is never backfilled.</small></span></label>
        <div className="page-actions"><button disabled={busy !== ""} onClick={() => save("email")}>{busy === "save-email" ? "Saving…" : "Save SendGrid settings"}</button></div>
        <div style={{ ...grid, alignItems: "end", marginTop: 16 }}><div className="field"><label htmlFor="test-email">Test recipient</label><input id="test-email" type="email" value={recipient.email} placeholder="you@yourcompany.com (defaults to your email)" onChange={(e) => setRecipient({ ...recipient, email: e.target.value })} /></div><button className="secondary" disabled={busy !== "" || !providers?.email.credentials_configured} onClick={() => test("email")}><Send size={15} /> {busy === "test-email" ? "Sending…" : "Send test email"}</button></div>
      </section>

      <section className="card">
        <div className="section-head"><div><h2 style={{ display: "flex", alignItems: "center", gap: 8 }}><MessageCircle size={20} /> Karix WhatsApp</h2><p>Workspace notifications and secure approval links to opted-in E.164 mobile numbers.</p></div>{credentialNote(providers?.whatsapp.credentials_configured)}</div>
        <div style={grid}>
          <div className="field"><label htmlFor="karix-id">Auth ID</label><input id="karix-id" type="password" autoComplete="new-password" value={whatsApp.auth_id} placeholder={providers?.whatsapp.credentials_configured ? "Saved — enter only to replace" : "Karix auth ID"} onChange={(e) => setWhatsApp({ ...whatsApp, auth_id: e.target.value })} /></div>
          <div className="field"><label htmlFor="karix-token">Auth token</label><input id="karix-token" type="password" autoComplete="new-password" value={whatsApp.auth_token} placeholder={providers?.whatsapp.credentials_configured ? "Saved — enter only to replace" : "Karix auth token"} onChange={(e) => setWhatsApp({ ...whatsApp, auth_token: e.target.value })} /></div>
          <div className="field"><label htmlFor="karix-source">WhatsApp source number</label><input id="karix-source" type="tel" value={whatsApp.source_number} placeholder="+919876543210" onChange={(e) => setWhatsApp({ ...whatsApp, source_number: e.target.value })} /></div>
          <div className="field"><label htmlFor="karix-endpoint">Provisioned API endpoint</label><input id="karix-endpoint" type="url" value={whatsApp.endpoint} onChange={(e) => setWhatsApp({ ...whatsApp, endpoint: e.target.value })} /></div>
        </div>
        <label className="feature-toggle"><input type="checkbox" checked={whatsApp.enabled} onChange={(e) => setWhatsApp({ ...whatsApp, enabled: e.target.checked })} /><span><strong>Enable WhatsApp for new notifications</strong><small>Missing mobile numbers are marked skipped, not failed.</small></span></label>
        <div className="page-actions"><button disabled={busy !== ""} onClick={() => save("whatsapp")}>{busy === "save-whatsapp" ? "Saving…" : "Save Karix settings"}</button></div>
        <div style={{ ...grid, alignItems: "end", marginTop: 16 }}><div className="field"><label htmlFor="test-whatsapp">Test recipient (E.164)</label><input id="test-whatsapp" type="tel" value={recipient.whatsapp} placeholder="+919876543210" onChange={(e) => setRecipient({ ...recipient, whatsapp: e.target.value })} /></div><button className="secondary" disabled={busy !== "" || !providers?.whatsapp.credentials_configured} onClick={() => test("whatsapp")}><Send size={15} /> {busy === "test-whatsapp" ? "Sending…" : "Send test WhatsApp"}</button></div>
      </section>

      <section className="card">
        <div className="section-head"><div><h2>Delivery history</h2><p>Provider responses, retry schedule and masked recipients for operational troubleshooting.</p></div><button className="small ghost" onClick={() => loadDeliveries()}><RefreshCw size={14} /> Refresh</button></div>
        <div style={{ ...grid, marginBottom: 14 }}><div className="field"><label htmlFor="delivery-channel">Channel</label><select id="delivery-channel" value={channel} onChange={(e) => setChannel(e.target.value)}><option value="">All channels</option><option value="email">Email</option><option value="whatsapp">WhatsApp</option></select></div><div className="field"><label htmlFor="delivery-status">Status</label><select id="delivery-status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{["pending", "processing", "sent", "failed", "skipped"].map((item) => <option key={item}>{item}</option>)}</select></div></div>
        <DataGrid label="Notification delivery history" rows={deliveries} rowKey={(item) => item.id} empty="No deliveries match these filters. Send a provider test or create a new notification." showToolbar columns={[
          { key: "title", header: "Notification", render: (item) => <><strong>{item.title}</strong><div className="muted">{item.provider}</div></> },
          { key: "channel", header: "Channel", render: (item) => item.channel === "email" ? "Email" : "WhatsApp" },
          { key: "destination", header: "Recipient", value: (item) => item.destination || "", render: (item) => item.destination || "—" },
          { key: "status", header: "Status", render: (item) => <span className={`badge ${statusClass(item.status)}`}>{item.status}</span> },
          { key: "attempts", header: "Attempts", width: 100 },
          { key: "created_at", header: "Last update", value: (item) => item.sent_at ?? item.created_at, render: (item) => date(item.sent_at ?? item.created_at) },
          { key: "last_error", header: "Details", value: (item) => item.last_error || item.provider_message_id, render: (item) => item.last_error ? <span title={item.last_error}>{item.last_error}</span> : item.provider_message_id || "—" },
          { key: "actions", header: "", render: (item) => item.status === "failed" && item.notification_id ? <button className="small ghost" disabled={busy !== ""} onClick={() => retry(item.id)}>{busy === `retry-${item.id}` ? "Queueing…" : "Retry"}</button> : null, sortable: false, filter: false, width: 110 },
        ]} />
      </section>
    </>}
  </div>;
}
