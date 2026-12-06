"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import Drawer from "@/components/Drawer";
import DrawerFooter from "@/components/admin/DrawerFooter";
import FieldHelp from "@/components/admin/FieldHelp";
import { useUnsavedChanges } from "@/components/admin/useUnsavedChanges";

const HOSTNAME = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

export function normalizeWebhookHosts(raw: string): string[] {
  const hosts: string[] = [];
  for (const entry of raw.split(/\r?\n/)) {
    const host = entry.trim().toLowerCase();
    if (!host) continue;
    if (!HOSTNAME.test(host)) throw new Error(`“${entry.trim()}” is not a valid hostname. Enter a host such as hooks.example.com without a protocol, port, path, credentials or wildcard.`);
    if (!hosts.includes(host)) hosts.push(host);
  }
  return hosts;
}

export default function WebhookSecurityEditor({ onClose, onSaved }: { onClose: () => void; onSaved: (count: number) => void }) {
  const [settings, setSettings] = useState<Record<string, unknown> | null>(null);
  const [hosts, setHosts] = useState("");
  const [original, setOriginal] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty = settings !== null && hosts !== original;
  const guard = useUnsavedChanges(dirty);
  const close = () => void guard().then((ok) => { if (ok) onClose(); });

  useEffect(() => {
    let live = true;
    void api<{ data: { settings?: Record<string, unknown> } }>("/api/v1/workspace").then((response) => {
      if (!live) return;
      const current = response.data.settings ?? {};
      const list = Array.isArray(current.webhook_allowlist) ? current.webhook_allowlist.filter((item): item is string => typeof item === "string") : [];
      const value = list.join("\n");
      setSettings(current); setHosts(value); setOriginal(value); setError("");
    }).catch((e) => { if (live) setError(e instanceof Error ? e.message : "Could not load webhook security settings"); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!settings) return;
    setBusy(true); setError("");
    try {
      const allowlist = normalizeWebhookHosts(hosts);
      await api("/api/v1/workspace", { method: "PATCH", body: JSON.stringify({ settings: { ...settings, webhook_allowlist: allowlist } }) });
      window.dispatchEvent(new Event("workspace-features-changed"));
      onSaved(allowlist.length);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save webhook security settings"); }
    finally { setBusy(false); }
  }

  return <Drawer open title="Webhook security" dirty={dirty} onClose={close}><form onSubmit={(event) => void save(event)}>
    <div className="automation-security-note"><strong>Workspace outbound allowlist</strong><br />Only HTTPS webhooks whose exact hostname appears here can leave the server. An empty list blocks every webhook. Matching ignores hostname letter case; ports and URL paths do not broaden access.</div>
    {error && <div className="error-banner" role="alert">{error}</div>}
    {loading ? <p className="muted">Loading current workspace settings…</p> : <div className="field automation-webhook-field"><label htmlFor="webhook-allowlist">Allowed hostnames</label><textarea id="webhook-allowlist" autoFocus className="automation-json" spellCheck={false} placeholder={"hooks.example.com\nintegrations.client.com"} value={hosts} onChange={(event) => setHosts(event.target.value)} aria-describedby="webhook-allowlist-help" /><FieldHelp>Enter one hostname per line. Do not include https://, ports, paths, query strings, credentials or wildcards. Duplicate entries are removed when saving.</FieldHelp></div>}
    <div className="automation-security-note"><strong>Secrets stay outside the database</strong><br />This screen never accepts signing secrets. Configure each rule with an environment-variable name, then store its value only in the identity service runtime environment. Receivers verify the JSON body using the SHA-256 HMAC in <code>X-SA-Signature</code>; <code>X-SA-Delivery</code> identifies the delivery attempt.</div>
    <DrawerFooter onCancel={close} submitLabel="Save webhook security" busy={busy} disabled={loading || !settings} />
  </form></Drawer>;
}
