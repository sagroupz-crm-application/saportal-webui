"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { DEFAULT_LABELS, invalidateLabels, type LabelKey, type LabelMap } from "@/lib/labels";
import { confirmDialog } from "@/components/Confirm";
import { toast } from "@/lib/toast";
import FieldHelp from "@/components/admin/FieldHelp";
import { useUnsavedChanges } from "@/components/admin/useUnsavedChanges";

const ORDER: LabelKey[] = ["opportunity", "customer", "visit", "segment", "vertical", "internal_division", "lead", "manager", "employee", "claim", "beat_plan"];

export default function TerminologyPanel() {
  const [labels, setLabels] = useState<LabelMap>(DEFAULT_LABELS);
  const [baseline, setBaseline] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = ORDER.filter((key) => baseline && JSON.stringify(labels[key]) !== JSON.stringify((JSON.parse(baseline) as LabelMap)[key])).length;
  useUnsavedChanges(changed > 0, `You changed ${changed} terminology labels. Leave without saving?`);

  useEffect(() => {
    api<{ data: LabelMap }>("/api/v1/admin/labels").then((response) => {
      const next = { ...DEFAULT_LABELS, ...response.data };
      setLabels(next); setBaseline(JSON.stringify(next)); setLoaded(true);
    }).catch((reason) => setError(reason instanceof Error ? reason.message : "Unable to load terminology"));
  }, []);

  function update(key: LabelKey, form: "singular" | "plural", value: string) {
    setLabels((current) => ({ ...current, [key]: { ...current[key], [form]: value } }));
  }

  async function save() {
    const invalid = ORDER.find((key) => !labels[key].singular.trim() || !labels[key].plural.trim());
    if (invalid) { setError(`Both singular and plural labels are required for ${DEFAULT_LABELS[invalid].singular}.`); return; }
    if (!changed || !await confirmDialog({ title: "Save workspace terminology?", message: `You changed ${changed} label${changed === 1 ? "" : "s"}.`, impact: "New labels update navigation and Administration screens. Existing records and API field names do not change.", confirmLabel: "Save terminology" })) return;
    setBusy(true); setError(null);
    try {
      const payload = Object.fromEntries(ORDER.map((key) => [key, { singular: labels[key].singular.trim(), plural: labels[key].plural.trim() }])) as LabelMap;
      await api("/api/v1/admin/labels", { method: "PUT", body: JSON.stringify({ labels: payload }) });
      setLabels(payload); setBaseline(JSON.stringify(payload)); invalidateLabels();
      window.dispatchEvent(new Event("workspace-labels-changed"));
      toast.success("Workspace terminology saved.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to save terminology"); }
    finally { setBusy(false); }
  }

  return <section className="card">
    <div className="section-head"><div><h2>Workspace terminology</h2><p>Choose the vocabulary your teams see. Internal API keys remain stable.</p></div><div className="page-actions"><span className="change-count" aria-live="polite">{changed ? `${changed} changed` : "All labels saved"}</span><button type="button" disabled={!loaded || busy || !changed} onClick={() => void save()}>{busy ? "Saving…" : "Save terminology"}</button></div></div>
    {error && <div className="error-banner" role="alert">{error}<button className="link-button" onClick={() => setError(null)}>Dismiss</button></div>}
    {!loaded ? <div className="empty-state">Loading terminology…</div> : <div className="terminology-grid">
      <div className="terminology-head"><span>Internal key</span><span>Singular label</span><span>Plural label</span></div>
      {ORDER.map((key) => <div className="terminology-row" key={key}>
        <code>{key}</code>
        <input aria-label={`${key} singular label`} maxLength={80} value={labels[key].singular} onChange={(event) => update(key, "singular", event.target.value)} />
        <input aria-label={`${key} plural label`} maxLength={80} value={labels[key].plural} onChange={(event) => update(key, "plural", event.target.value)} />
      </div>)}
    </div>}
    <FieldHelp>Examples: Opportunity → Deal, Customer → Account, Internal Division → Business Unit. Labels affect display text only, not stored data or integrations.</FieldHelp>
  </section>;
}
