"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, getUser } from "@/lib/api";
import Drawer from "@/components/Drawer";
import AdminTable from "@/components/admin/AdminTable";
import EmptyState from "@/components/admin/EmptyState";
import RowActions from "@/components/admin/RowActions";
import FieldHelp from "@/components/admin/FieldHelp";
import { useUnsavedChanges } from "@/components/admin/useUnsavedChanges";

type FieldType = "text" | "number" | "date" | "select";
type OnbField = { key: string; label: string; type: FieldType; required?: boolean; options?: string[]; note?: string };
type OnbSection = { key: string; label: string; enabled: boolean; repeatable?: boolean; fields: OnbField[] };
type OnbDoc = { key: string; label: string; required: boolean; note?: string };
type OnbConfig = { max_file_mb: number; sections: OnbSection[]; documents: OnbDoc[] };

type DocRow = { doc_key: string; doc_label: string; file_key: string; file_name: string; file_size: number; content_type: string; uploaded_at: string };
type MyOnboarding = { status: string; target_role: string; documents: DocRow[]; sections?: Record<string, unknown>; submitted_at?: string; review_comment?: string };
type ReviewRow = {
  user_id: string; name: string; email: string; employee_code: string; target_role: string;
  status: string; sections: Record<string, unknown>; review_comment: string; submitted_at: string; documents: DocRow[];
};

type SectionValues = Record<string, string>;
type EntryValues = SectionValues[];

const MAX_MB_HARD = 2;
const REVIEW_ROLES = ["super_admin", "hr_admin", "md"];
const CONFIG_ROLES = ["super_admin", "hr_admin"];

const statusLabel: Record<string, string> = {
  none: "No onboarding pending",
  pending: "Registration not submitted",
  submitted: "Waiting for HR review",
  rejected: "Returned by HR — please fix and resubmit",
  validated: "Onboarding complete — your access is fully active",
};

function entryTitle(section: OnbSection, entry: SectionValues): string {
  const pick = (keys: string[]) => { for (const k of keys) { const v = entry[k]; if (v && String(v).trim()) return String(v); } return ""; };
  return pick(["degree", "company", "full_name"]) || section.label;
}

export default function OnboardingPage() {
  const user = getUser();
  const canReview = !!user && REVIEW_ROLES.includes(user.role);
  const canConfig = !!user && CONFIG_ROLES.includes(user.role);

  const [config, setConfig] = useState<OnbConfig | null>(null);
  const [mine, setMine] = useState<MyOnboarding | null>(null);
  const [tab, setTab] = useState<"wizard" | "review" | "settings">("wizard");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Wizard state.
  const enabledSections = useMemo(() => (config?.sections ?? []).filter((s) => s.enabled), [config]);
  const [step, setStep] = useState(0);
  const [single, setSingle] = useState<Record<string, SectionValues>>({});
  const [entries, setEntries] = useState<Record<string, EntryValues>>({});
  const [uploading, setUploading] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Review tab.
  const [queue, setQueue] = useState<ReviewRow[]>([]);
  const [queueStatus, setQueueStatus] = useState("submitted");
  const [reviewTarget, setReviewTarget] = useState<ReviewRow | null>(null);
  const [decision, setDecision] = useState<{ action: "validate" | "reject"; comment: string }>({ action: "validate", comment: "" });
  const [decisionBusy, setDecisionBusy] = useState(false);

  // Settings tab.
  const [cfgDraft, setCfgDraft] = useState<OnbConfig | null>(null);
  const [cfgBusy, setCfgBusy] = useState(false);

  const guard = useUnsavedChanges(!!cfgDraft);

  const loadMine = useCallback(async () => {
    try { const res = await api<{ data: MyOnboarding }>("/api/v1/onboarding/mine"); setMine(res.data); } catch { setMine(null); }
  }, []);
  const loadConfig = useCallback(async () => {
    try { const res = await api<{ data: OnbConfig }>("/api/v1/onboarding/config"); setConfig(res.data); } catch { /* optional */ }
  }, []);
  const loadQueue = useCallback(async () => {
    if (!canReview) return;
    try { const res = await api<{ data: ReviewRow[] }>(`/api/v1/onboarding/review?status=${queueStatus}`); setQueue(res.data); }
    catch (e) { setError(e instanceof Error ? e.message : "Failed to load review queue"); }
  }, [canReview, queueStatus]);

  useEffect(() => { void loadConfig(); void loadMine(); setLoading(false); }, [loadConfig, loadMine]);
  useEffect(() => { void loadQueue(); }, [loadQueue]);

  // Seed wizard values from a previously saved submission.
  useEffect(() => {
    if (!config || !mine?.sections) return;
    const s = mine.sections as Record<string, unknown>;
    const nextSingle: Record<string, SectionValues> = {};
    const nextEntries: Record<string, EntryValues> = {};
    for (const sec of config.sections) {
      const v = s[sec.key];
      if (sec.repeatable) {
        nextEntries[sec.key] = Array.isArray(v) ? (v as EntryValues) : [];
      } else if (v && typeof v === "object") {
        nextSingle[sec.key] = v as SectionValues;
      }
    }
    setSingle(nextSingle); setEntries(nextEntries);
  }, [config, mine]);

  const status = mine?.status ?? "none";
  const readOnly = status === "submitted" || status === "validated";
  const maxMB = config?.max_file_mb ?? MAX_MB_HARD;
  const docsByKey = useMemo(() => Object.fromEntries((mine?.documents ?? []).map((d) => [d.doc_key, d])), [mine]);

  function setField(secKey: string, fieldKey: string, value: string) {
    setSingle((prev) => ({ ...prev, [secKey]: { ...prev[secKey], [fieldKey]: value } }));
  }
  function setEntryField(secKey: string, idx: number, fieldKey: string, value: string) {
    setEntries((prev) => {
      const list = [...(prev[secKey] ?? [])];
      list[idx] = { ...list[idx], [fieldKey]: value };
      return { ...prev, [secKey]: list };
    });
  }

  async function uploadDoc(doc: OnbDoc, file: File) {
    setError(null);
    if (file.size > maxMB * 1024 * 1024) {
      setError(`${doc.label} is ${(file.size / 1024 / 1024).toFixed(2)} MB — the limit is ${maxMB} MB.`);
      return;
    }
    setUploading(doc.key);
    try {
      const sign = await api<{ upload_url: string }>("/api/v1/onboarding/documents/sign", {
        method: "POST", body: JSON.stringify({ doc_key: doc.key, filename: file.name, content_type: file.type || "application/octet-stream", size_bytes: file.size }),
      });
      const put = await fetch(sign.upload_url, { method: "PUT", body: file, headers: { "Content-Type": file.type || "application/octet-stream" } });
      if (!put.ok) throw new Error(`upload failed (${put.status}) — is MinIO running with bucket "saportal-docs"?`);
      setNotice(`${doc.label} uploaded.`);
      await loadMine();
    } catch (e) { setError(e instanceof Error ? e.message : "Upload failed"); } finally { setUploading(null); }
  }

  async function viewDoc(d: DocRow) {
    try { const res = await api<{ url: string }>("/api/v1/onboarding/documents/view", { method: "POST", body: JSON.stringify({ file_key: d.file_key }) }); window.open(res.url, "_blank"); }
    catch (e) { setError(e instanceof Error ? e.message : "Cannot open document"); }
  }

  function collectSections(): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const sec of enabledSections) {
      if (sec.repeatable) out[sec.key] = entries[sec.key] ?? [];
      else out[sec.key] = single[sec.key] ?? {};
    }
    return out;
  }

  function stepValid(idx: number): boolean {
    if (idx < enabledSections.length) {
      const sec = enabledSections[idx];
      if (sec.repeatable) return true; // entries optional; required fields enforced per added entry client-side
      const vals = single[sec.key] ?? {};
      return sec.fields.filter((f) => f.required).every((f) => (vals[f.key] ?? "").trim() !== "");
    }
    // Documents step: required docs uploaded.
    return (config?.documents ?? []).filter((d) => d.required).every((d) => docsByKey[d.key]);
  }

  async function submit() {
    setSubmitting(true); setError(null);
    try {
      await api("/api/v1/onboarding/submit", { method: "POST", body: JSON.stringify({ sections: collectSections() }) });
      setNotice("Onboarding submitted — HR has been notified.");
      await loadMine();
    } catch (e) { setError(e instanceof Error ? e.message : "Submit failed"); } finally { setSubmitting(false); }
  }

  function openReview(r: ReviewRow) {
    setReviewTarget(r);
    setDecision({ action: "validate", comment: "" });
    setError(null);
  }

  async function decide() {
    if (!reviewTarget) return;
    setDecisionBusy(true); setError(null);
    try {
      await api(`/api/v1/onboarding/review/${reviewTarget.user_id}/decision`, { method: "POST", body: JSON.stringify({ action: decision.action, comment: decision.comment || undefined }) });
      setNotice(decision.action === "validate" ? `${reviewTarget.name} validated — their role is now active.` : `${reviewTarget.name}'s submission returned with comments.`);
      setReviewTarget(null); await loadQueue();
    } catch (e) { setError(e instanceof Error ? e.message : "Decision failed"); } finally { setDecisionBusy(false); }
  }

  function openConfig() {
    if (!config) return;
    setCfgDraft(JSON.parse(JSON.stringify(config)));
  }

  async function saveConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!cfgDraft) return;
    if (cfgDraft.max_file_mb > MAX_MB_HARD) { setError(`File size limit cannot exceed ${MAX_MB_HARD} MB.`); return; }
    setCfgBusy(true); setError(null);
    try {
      await api("/api/v1/onboarding/config", { method: "PUT", body: JSON.stringify(cfgDraft) });
      setNotice("Onboarding configuration saved.");
      setCfgDraft(null); await loadConfig();
    } catch (err) { setError(err instanceof Error ? err.message : "Save failed"); } finally { setCfgBusy(false); }
  }

  const queueColumns = useMemo(() => [
    { key: "name", header: "Employee", minWidth: 220, value: (r: ReviewRow) => r.name, render: (r: ReviewRow) => <div><button type="button" className="link-button" onClick={() => openReview(r)}><b>{r.name}</b></button><small className="muted">{r.email}{r.employee_code ? ` · ${r.employee_code}` : ""}</small></div> },
    { key: "target_role", header: "Joining as", width: 140, value: (r: ReviewRow) => r.target_role, render: (r: ReviewRow) => <span className="badge purple">{r.target_role || "—"}</span> },
    { key: "status", header: "Status", width: 120, value: (r: ReviewRow) => r.status, render: (r: ReviewRow) => <span className={`badge ${{ submitted: "amber", rejected: "red", validated: "green" }[r.status] ?? "gray"}`}>{r.status}</span> },
    { key: "documents", header: "Documents", width: 100, value: (r: ReviewRow) => r.documents.length, render: (r: ReviewRow) => `${r.documents.length} file${r.documents.length === 1 ? "" : "s"}` },
    { key: "submitted_at", header: "Submitted", width: 150, value: (r: ReviewRow) => r.submitted_at, render: (r: ReviewRow) => new Date(r.submitted_at).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) },
    { key: "actions", header: "", width: 140, sortable: false, filter: false, value: () => "", render: (r: ReviewRow) => <RowActions label={r.name} actions={[{ key: "view", label: "Review", onClick: () => openReview(r) }]} /> },
  ], []);

  const stepCount = enabledSections.length + 1; // + documents
  const isWizardUser = status !== "none" || canReview;

  return <>
    <div className="page-head page-head-actions">
      <div>
        <h1>Onboarding</h1>
        <div className="sub">New-joiner registration: personal, education, experience, family and nominee details plus the document checklist. HR validates the submission and your real role activates automatically.</div>
      </div>
      <div className="page-actions">
        {canConfig && <button type="button" className="ghost" onClick={() => setTab("settings")}>Checklist settings</button>}
      </div>
    </div>

    {error && <div className="error-banner" role="alert">{error}<button className="link-button" onClick={() => setError(null)}>Dismiss</button></div>}
    {notice && <div className="success-banner" role="status">{notice}<button className="link-button" onClick={() => setNotice(null)}>Dismiss</button></div>}

    {(canReview || canConfig) && <div className="req-tabs" role="tablist">
      <button type="button" role="tab" aria-selected={tab === "wizard"} className={tab === "wizard" ? "active" : ""} onClick={() => setTab("wizard")}>My onboarding</button>
      {canReview && <button type="button" role="tab" aria-selected={tab === "review"} className={tab === "review" ? "active" : ""} onClick={() => setTab("review")}>HR review</button>}
      {canConfig && <button type="button" role="tab" aria-selected={tab === "settings"} className={tab === "settings" ? "active" : ""} onClick={() => setTab("settings")}>Checklist settings</button>}
    </div>}

    {tab === "wizard" && <>
      {!loading && !isWizardUser && <EmptyState icon="usercheck" title="Nothing to do here" message="Your account has no onboarding pending. This page is for new joiners completing their registration." />}
      {isWizardUser && <>
        {status !== "none" && <div className={`onb-status-banner ${status}`}>
          <div><b>{statusLabel[status] ?? status}</b>
            {status === "pending" && mine?.target_role && <>Submit your details to activate your {mine.target_role.replace("_", " ")} access.</>}
            {status === "submitted" && <>Submitted {mine?.submitted_at ? new Date(mine.submitted_at).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : ""}. HR has been notified — you will hear back shortly.</>}
            {status === "rejected" && mine?.review_comment && <><b>HR comment:</b> {mine.review_comment}</>}
            {status === "validated" && <>You can keep this page as your record. All sections and documents stay available below.</>}
          </div>
        </div>}

        {!config && <p className="muted">Loading configuration…</p>}
        {config && <>
          <div className="onb-steps">
            {enabledSections.map((s, i) => <button type="button" key={s.key} className={`onb-step-pill ${i === step ? "active" : i < step ? "done" : ""}`} onClick={() => setStep(i)}>{s.label}</button>)}
            <button type="button" className={`onb-step-pill ${step === enabledSections.length ? "active" : step > enabledSections.length ? "done" : ""}`} onClick={() => setStep(enabledSections.length)}>Documents</button>
          </div>

          {step < enabledSections.length && (() => {
            const sec = enabledSections[step];
            if (sec.repeatable) {
              const list = entries[sec.key] ?? [];
              return <section>
                <h3>{sec.label}</h3>
                <FieldHelp>Add each {sec.label.toLowerCase()} entry separately. Leave empty if not applicable.</FieldHelp>
                {list.map((entry, idx) => <div className="onb-entry" key={idx}>
                  <div className="onb-entry-head"><b>{entryTitle(sec, entry) || `${sec.label} ${idx + 1}`}</b>
                    <button type="button" className="icon-btn" aria-label="Remove entry" onClick={() => setEntries((prev) => ({ ...prev, [sec.key]: (prev[sec.key] ?? []).filter((_, j) => j !== idx) }))}>×</button></div>
                  <div className="field-row">{sec.fields.map((f) => <div className="field" key={f.key}>
                    <label>{f.label}{f.required && <span className="required-mark">*</span>}</label>
                    {f.type === "select"
                      ? <select disabled={readOnly} required={f.required} value={entry[f.key] ?? ""} onChange={(e) => setEntryField(sec.key, idx, f.key, e.target.value)}><option value="">Choose…</option>{(f.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}</select>
                      : <input disabled={readOnly} required={f.required} type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"} value={entry[f.key] ?? ""} onChange={(e) => setEntryField(sec.key, idx, f.key, e.target.value)} />}
                    {f.note && <FieldHelp>{f.note}</FieldHelp>}
                  </div>)}</div>
                </div>)}
                {!readOnly && <button type="button" className="small" onClick={() => setEntries((prev) => ({ ...prev, [sec.key]: [...(prev[sec.key] ?? []), {}] }))}>+ Add {sec.label.toLowerCase().replace(/s$/, "")}</button>}
                <div className="workflow-inline-actions" style={{ marginTop: 14 }}>
                  {step > 0 && <button type="button" className="ghost" onClick={() => setStep(step - 1)}>Back</button>}
                  <button type="button" onClick={() => setStep(step + 1)}>Continue</button>
                </div>
              </section>;
            }
            const vals = single[sec.key] ?? {};
            return <section>
              <h3>{sec.label}</h3>
              <div className="field-row">{sec.fields.map((f) => <div className="field" key={f.key}>
                <label>{f.label}{f.required && <span className="required-mark">*</span>}</label>
                {f.type === "select"
                  ? <select disabled={readOnly} required={f.required} value={vals[f.key] ?? ""} onChange={(e) => setField(sec.key, f.key, e.target.value)}><option value="">Choose…</option>{(f.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}</select>
                  : <input disabled={readOnly} required={f.required} type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"} value={vals[f.key] ?? ""} onChange={(e) => setField(sec.key, f.key, e.target.value)} />}
                {f.note && <FieldHelp>{f.note}</FieldHelp>}
              </div>)}</div>
              <div className="workflow-inline-actions">
                {step > 0 && <button type="button" className="ghost" onClick={() => setStep(step - 1)}>Back</button>}
                <button type="button" onClick={() => setStep(step + 1)}>Continue</button>
              </div>
            </section>;
          })()}

          {step === enabledSections.length && <section>
            <h3>Documents</h3>
            <FieldHelp>Maximum {maxMB} MB per file{maxMB < MAX_MB_HARD ? ` (admin-set; hard cap ${MAX_MB_HARD} MB)` : ""}. Uploads are stored securely and visible only to you and HR.</FieldHelp>
            {(config.documents ?? []).map((d) => {
              const up = docsByKey[d.key];
              return <div key={d.key} className={`onb-doc-row ${up ? "uploaded" : ""}`}>
                <div className="doc-meta">
                  <b>{d.label}{d.required && <span className="required-mark">*</span>}</b>
                  {d.note && <small className="muted">{d.note}</small>}
                  <small>{up ? `${up.file_name} · ${(up.file_size / 1024).toFixed(0)} KB · uploaded` : "not uploaded"}</small>
                </div>
                <div className="onb-doc-actions">
                  {up && <button type="button" className="small ghost" onClick={() => void viewDoc(up)}>View</button>}
                  {!readOnly && <input className="file-input" type="file" aria-label={`Upload ${d.label}`} disabled={uploading === d.key} onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadDoc(d, f); e.target.value = ""; }} />}
                  {uploading === d.key && <small className="muted">uploading…</small>}
                </div>
              </div>;
            })}
            <div className="workflow-inline-actions" style={{ marginTop: 14 }}>
              <button type="button" className="ghost" onClick={() => setStep(step - 1)}>Back</button>
              {!readOnly && <button type="button" disabled={submitting || !stepValid(step)} onClick={() => void submit()}>
                {submitting ? "Submitting…" : status === "rejected" ? "Resubmit for review" : "Submit for HR review"}
              </button>}
            </div>
          </section>}
        </>}
      </>}
    </>}

    {tab === "review" && canReview && <>
      <div className="toolbar">
        <select value={queueStatus} onChange={(e) => setQueueStatus(e.target.value)} aria-label="Filter by status">
          <option value="submitted">Awaiting review</option>
          <option value="rejected">Returned</option>
          <option value="validated">Validated</option>
        </select>
      </div>
      {!queue.length && <EmptyState icon="usercheck" title="Nothing here" message={queueStatus === "submitted" ? "No onboarding submissions are waiting for review." : `No ${queueStatus} submissions.`} />}
      {!!queue.length && <AdminTable label="Onboarding review" rows={queue} rowKey={(r) => r.user_id} loading={false} empty={<span />} columns={queueColumns} />}
    </>}

    {tab === "settings" && canConfig && <>
      {!cfgDraft && <>
        <div className="toolbar"><button onClick={openConfig}>Edit checklist</button></div>
        <div className="req-type-card"><div>
          <h3>File size limit: {config?.max_file_mb ?? MAX_MB_HARD} MB</h3>
          <p>Hard cap {MAX_MB_HARD} MB — admins can lower it, never raise it.</p>
          <p className="chain-summary">{config?.documents.length ?? 0} documents · {enabledSections.length} sections enabled</p>
        </div></div>
        {(config?.documents ?? []).map((d) => <div key={d.key} className="req-type-card"><div>
          <h3>{d.label} {d.required && <span className="badge amber">required</span>}</h3>
          <p>{d.key}</p>
        </div></div>)}
      </>}
      {cfgDraft && <form onSubmit={saveConfig}>
        <h3>File size limit</h3>
        <div className="field" style={{ maxWidth: 220 }}>
          <label>Maximum size per document (MB)</label>
          <input type="number" min={0.1} max={MAX_MB_HARD} step={0.1} value={cfgDraft.max_file_mb}
            onChange={(e) => setCfgDraft({ ...cfgDraft, max_file_mb: Math.min(Number(e.target.value), MAX_MB_HARD) })} />
          <FieldHelp>Configurable, but never above {MAX_MB_HARD} MB.</FieldHelp>
        </div>

        <h3>Document checklist</h3>
        <FieldHelp>Notes appear under each document in the new joiner&apos;s checklist — use them for format or validity guidance.</FieldHelp>
        <div className="req-schema-list">
          {cfgDraft.documents.map((d, i) => <div className="req-schema-field" key={i} style={{ gridTemplateColumns: "1fr 1.3fr 1.3fr 90px 32px" }}>
            <div className="field"><label>Key</label><input required pattern="[a-z0-9_]+" value={d.key} onChange={(e) => { const c = [...cfgDraft.documents]; c[i] = { ...d, key: e.target.value.toLowerCase() }; setCfgDraft({ ...cfgDraft, documents: c }); }} /></div>
            <div className="field"><label>Label</label><input required value={d.label} onChange={(e) => { const c = [...cfgDraft.documents]; c[i] = { ...d, label: e.target.value }; setCfgDraft({ ...cfgDraft, documents: c }); }} /></div>
            <div className="field"><label>Note <span className="muted">(shown to joiner)</span></label><input maxLength={300} value={d.note ?? ""} placeholder="e.g. PDF or clear photo, both sides" onChange={(e) => { const c = [...cfgDraft.documents]; c[i] = { ...d, note: e.target.value }; setCfgDraft({ ...cfgDraft, documents: c }); }} /></div>
            <div className="field"><label>Required</label><label className="bug-mine-toggle" style={{ paddingTop: 6 }}><input type="checkbox" checked={d.required} onChange={(e) => { const c = [...cfgDraft.documents]; c[i] = { ...d, required: e.target.checked }; setCfgDraft({ ...cfgDraft, documents: c }); }} /> Req.</label></div>
            <button type="button" className="icon-btn" aria-label="Remove document" onClick={() => setCfgDraft({ ...cfgDraft, documents: cfgDraft.documents.filter((_, j) => j !== i) })}>×</button>
          </div>)}
        </div>
        <button type="button" className="small req-row-add" onClick={() => setCfgDraft({ ...cfgDraft, documents: [...cfgDraft.documents, { key: "", label: "", required: false }] })}>+ Add document</button>

        <h3>Registration sections</h3>
        <FieldHelp>Design the form: toggle sections, and edit every field — label, type, choices, whether it is required, and the note shown under the field.</FieldHelp>
        {cfgDraft.sections.map((s, i) => <div key={s.key} className="req-type-card onb-section-designer"><div style={{ width: "100%" }}>
          <div className="onb-section-head">
            <div className="field" style={{ flex: 1 }}><label>Section name</label><input required value={s.label} onChange={(e) => { const c = [...cfgDraft.sections]; c[i] = { ...s, label: e.target.value }; setCfgDraft({ ...cfgDraft, sections: c }); }} /></div>
            {s.repeatable && <span className="badge gray" style={{ marginTop: 22 }}>repeatable</span>}
            <label className="bug-mine-toggle" style={{ paddingTop: 24 }}><input type="checkbox" checked={s.enabled} onChange={(e) => { const c = [...cfgDraft.sections]; c[i] = { ...s, enabled: e.target.checked }; setCfgDraft({ ...cfgDraft, sections: c }); }} /> Enabled</label>
          </div>
          <div className="req-schema-list">
            {s.fields.map((f, j) => <div className="req-schema-field" key={j} style={{ gridTemplateColumns: "1fr 1.2fr 110px 90px 1.4fr 32px" }}>
              <div className="field"><label>Key</label><input required pattern="[a-z0-9_]+" value={f.key} onChange={(e) => { const fields = [...s.fields]; fields[j] = { ...f, key: e.target.value.toLowerCase() }; const c = [...cfgDraft.sections]; c[i] = { ...s, fields }; setCfgDraft({ ...cfgDraft, sections: c }); }} /></div>
              <div className="field"><label>Label</label><input required value={f.label} onChange={(e) => { const fields = [...s.fields]; fields[j] = { ...f, label: e.target.value }; const c = [...cfgDraft.sections]; c[i] = { ...s, fields }; setCfgDraft({ ...cfgDraft, sections: c }); }} /></div>
              <div className="field"><label>Type</label><select value={f.type} onChange={(e) => { const fields = [...s.fields]; fields[j] = { ...f, type: e.target.value as FieldType }; const c = [...cfgDraft.sections]; c[i] = { ...s, fields }; setCfgDraft({ ...cfgDraft, sections: c }); }}><option value="text">Text</option><option value="number">Number</option><option value="date">Date</option><option value="select">Select</option></select></div>
              <div className="field"><label>Required</label><label className="bug-mine-toggle" style={{ paddingTop: 6 }}><input type="checkbox" checked={!!f.required} onChange={(e) => { const fields = [...s.fields]; fields[j] = { ...f, required: e.target.checked }; const c = [...cfgDraft.sections]; c[i] = { ...s, fields }; setCfgDraft({ ...cfgDraft, sections: c }); }} /> Req.</label></div>
              <div className="field"><label>{f.type === "select" ? "Choices (comma separated)" : "Note (shown under field)"}</label>
                {f.type === "select"
                  ? <input value={(f.options ?? []).join(", ")} placeholder="Male, Female, Other" onChange={(e) => { const fields = [...s.fields]; fields[j] = { ...f, options: e.target.value.split(",").map((o) => o.trim()).filter(Boolean) }; const c = [...cfgDraft.sections]; c[i] = { ...s, fields }; setCfgDraft({ ...cfgDraft, sections: c }); }} />
                  : <input maxLength={300} value={f.note ?? ""} placeholder="e.g. As printed on your Aadhaar card" onChange={(e) => { const fields = [...s.fields]; fields[j] = { ...f, note: e.target.value }; const c = [...cfgDraft.sections]; c[i] = { ...s, fields }; setCfgDraft({ ...cfgDraft, sections: c }); }} />}</div>
              <button type="button" className="icon-btn" aria-label="Remove field" onClick={() => { const c = [...cfgDraft.sections]; c[i] = { ...s, fields: s.fields.filter((_, k) => k !== j) }; setCfgDraft({ ...cfgDraft, sections: c }); }}>×</button>
            </div>)}
          </div>
          <button type="button" className="small req-row-add" onClick={() => { const c = [...cfgDraft.sections]; c[i] = { ...s, fields: [...s.fields, { key: "", label: "", type: "text" }] }; setCfgDraft({ ...cfgDraft, sections: c }); }}>+ Add field to {s.label.toLowerCase()}</button>
        </div></div>)}

        <div className="workflow-inline-actions" style={{ marginTop: 16 }}>
          <button type="button" className="ghost" disabled={cfgBusy} onClick={async () => { if (await guard()) setCfgDraft(null); }}>Cancel</button>
          <button type="submit" disabled={cfgBusy}>{cfgBusy ? "Saving…" : "Save configuration"}</button>
        </div>
      </form>}
    </>}

    {/* ---- HR review drawer ---- */}
    <Drawer open={!!reviewTarget} title={reviewTarget ? reviewTarget.name : ""} onClose={() => setReviewTarget(null)}>
      {reviewTarget && <>
        <div className="req-detail-meta">
          <span className={`badge ${{ submitted: "amber", rejected: "red", validated: "green" }[reviewTarget.status] ?? "gray"}`}>{reviewTarget.status}</span>
          <span className="badge purple">joins as {reviewTarget.target_role || "—"}</span>
          {reviewTarget.employee_code && <span className="badge gray">{reviewTarget.employee_code}</span>}
        </div>
        <p className="req-detail-people muted">{reviewTarget.email} · submitted {new Date(reviewTarget.submitted_at).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
        {reviewTarget.review_comment && <div className="step-comment" style={{ marginBottom: 12 }}><b>HR comment:</b> {reviewTarget.review_comment}</div>}

        {enabledSections.map((sec) => {
          const v = reviewTarget.sections?.[sec.key];
          if (sec.repeatable) {
            const list = Array.isArray(v) ? (v as EntryValues) : [];
            if (!list.length) return null;
            return <div className="onb-review-section" key={sec.key}><h4>{sec.label}</h4>
              {list.map((entry, idx) => <div className="onb-review-entry" key={idx}><b>{entryTitle(sec, entry) || `${sec.label} ${idx + 1}`}</b>
                <div className="onb-review-grid">{sec.fields.filter((f) => entry[f.key]).map((f) => <div className="kv" key={f.key}><b>{f.label}</b><span>{entry[f.key]}</span>{f.note && <small className="muted">{f.note}</small>}</div>)}</div>
              </div>)}
            </div>;
          }
          const vals = (v ?? {}) as SectionValues;
          if (!Object.values(vals).some((x) => x && String(x).trim())) return null;
          return <div className="onb-review-section" key={sec.key}><h4>{sec.label}</h4>
            <div className="onb-review-grid">{sec.fields.filter((f) => vals[f.key]).map((f) => <div className="kv" key={f.key}><b>{f.label}</b><span>{String(vals[f.key])}</span>{f.note && <small className="muted">{f.note}</small>}</div>)}</div>
          </div>;
        })}

        <h3>Documents ({reviewTarget.documents.length})</h3>
        {reviewTarget.documents.map((d) => <div key={d.doc_key} className="onb-doc-row uploaded">
          <div className="doc-meta"><b>{d.doc_label}</b>
            {config?.documents.find((x) => x.key === d.doc_key)?.note && <small className="muted">{config.documents.find((x) => x.key === d.doc_key)?.note}</small>}
            <small>{d.file_name} · {(d.file_size / 1024).toFixed(0)} KB</small></div>
          <div className="onb-doc-actions"><button type="button" className="small ghost" onClick={() => void viewDoc(d)}>View</button></div>
        </div>)}

        {reviewTarget.status === "submitted" && <>
          <h3>Decision</h3>
          <div className="field-row">
            <div className="field"><label>Decision</label><select value={decision.action} onChange={(e) => setDecision({ ...decision, action: e.target.value as "validate" | "reject" })}><option value="validate">Validate — activate role</option><option value="reject">Return with comments</option></select></div>
            <div className="field"><label>Comment {decision.action === "reject" ? "(required)" : "(optional)"}</label><input value={decision.comment} onChange={(e) => setDecision({ ...decision, comment: e.target.value })} placeholder="Note for the new joiner" /></div>
          </div>
          <div className="req-decision-actions">
            <button type="button" className={decision.action === "reject" ? "danger-btn" : ""} disabled={decisionBusy || (decision.action === "reject" && !decision.comment.trim())} onClick={() => void decide()}>
              {decisionBusy ? "Saving…" : decision.action === "validate" ? "Validate & activate role" : "Return to employee"}
            </button>
          </div>
        </>}
      </>}
    </Drawer>
  </>;
}
