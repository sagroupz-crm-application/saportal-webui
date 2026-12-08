"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, getUser } from "@/lib/api";
import Drawer from "@/components/Drawer";
import AdminTable from "@/components/admin/AdminTable";
import EmptyState from "@/components/admin/EmptyState";
import RowActions from "@/components/admin/RowActions";
import DrawerFooter from "@/components/admin/DrawerFooter";
import FieldHelp from "@/components/admin/FieldHelp";
import { useUnsavedChanges } from "@/components/admin/useUnsavedChanges";

type Requisition = {
  id: string; title: string; division_id: string | null; division_name: string;
  positions: number; employment_type: string; min_experience_years: number; location: string;
  skills: string[]; summary: string; status: string; jd: string; published: boolean;
  md_comment: string; created_by: string; creator_name: string; referral_count: number; created_at: string;
};
type Referral = {
  id: string; requisition_id: string; job_title: string; referrer_id: string; referrer_name: string;
  candidate_name: string; candidate_email: string; candidate_phone: string; current_company: string;
  relation: string; notice_period_days: number | null; resume_file_key: string; resume_file_name: string;
  status: string; hr_note: string; referral_bonus: number; bonus_status: string; created_at: string;
  offer_file_key?: string; offer_file_name?: string; offer_generated_at?: string;
  registration_status?: string;
};
type Policy = { bonus_amount: number; currency: string };
type Division = { id: string; name: string };

const REQ_STATUSES = ["pending_md", "approved", "rejected", "open", "filled", "closed"];
const REF_STATUSES = ["submitted", "screening", "shortlisted", "interviewing", "selected", "onboarded", "rejected"];
const EMP_TYPES = ["full_time", "part_time", "contract", "intern"];

const reqBadge = (s: string) => ({ pending_md: "amber", approved: "blue", rejected: "red", open: "green", filled: "purple", closed: "gray" }[s] ?? "gray");
const refBadge = (s: string) => ({ submitted: "blue", screening: "amber", shortlisted: "purple", interviewing: "amber", selected: "blue", onboarded: "green", rejected: "red" }[s] ?? "gray");
const bonusBadge = (s: string) => ({ due: "amber", paid: "green" }[s] ?? "gray");
const registrationBadge = (s: string) => ({ invited: "blue", registered: "green", expired: "gray" }[s] ?? "");
const fmt = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const money = (n: number, c: string) => `${c} ${Number(n).toLocaleString("en-IN")}`;

export default function ReferralsPage() {
  const user = getUser();
  const canManageReq = !!user && ["manager", "lead", "hr_admin", "md", "super_admin"].includes(user.role);
  const isMD = !!user && ["md", "super_admin"].includes(user.role);
  const isHR = !!user && ["hr_admin", "super_admin"].includes(user.role);
  const canSeeAllRefs = !!user && ["hr_admin", "md", "manager", "super_admin"].includes(user.role);

  const [tab, setTab] = useState<string>("openings");
  const [openings, setOpenings] = useState<Requisition[]>([]);
  const [reqs, setReqs] = useState<Requisition[]>([]);
  const [refs, setRefs] = useState<Referral[]>([]);
  const [policy, setPolicy] = useState<Policy>({ bonus_amount: 10000, currency: "INR" });
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // New requirement drawer.
  const [reqForm, setReqForm] = useState<{ title: string; division_id: string; positions: number; employment_type: string; min_exp: number; location: string; skills: string; summary: string } | null>(null);
  const [reqBusy, setReqBusy] = useState(false);

  // MD decision + HR publish drawers.
  const [decideReq, setDecideReq] = useState<{ rq: Requisition; action: "approve" | "reject"; comment: string } | null>(null);
  const [jdForm, setJdForm] = useState<{ rq: Requisition; jd: string; publish: boolean } | null>(null);
  const [reqActionBusy, setReqActionBusy] = useState(false);

  // Refer drawer.
  const [referTo, setReferTo] = useState<Requisition | null>(null);
  const [referForm, setReferForm] = useState({ candidate_name: "", candidate_email: "", candidate_phone: "", current_company: "", relation: "", notice_period_days: "", resume_file_key: "", resume_file_name: "" });
  const [referBusy, setReferBusy] = useState(false);
  const [uploading, setUploading] = useState(false);

  // HR referral pipeline drawer.
  const [refTarget, setRefTarget] = useState<{ ref: Referral; status: string; hr_note: string } | null>(null);
  const [refBusy, setRefBusy] = useState(false);

  // Offer letter generation.
  const [offerForm, setOfferForm] = useState<{ ref: Referral; ctc_annual: string; joining_date: string; location: string; notes: string } | null>(null);
  const [offerBusy, setOfferBusy] = useState(false);

  // Policy editor.
  const [policyDraft, setPolicyDraft] = useState<Policy | null>(null);
  const [policyBusy, setPolicyBusy] = useState(false);

  const guard = useUnsavedChanges(!!reqForm || !!jdForm || !!referTo || !!policyDraft);

  const load = useCallback(async () => {
    try { const r = await api<{ data: Requisition[] }>("/api/v1/job-openings"); setOpenings(r.data); } catch { /* optional */ }
    try { const r = await api<{ data: Policy }>("/api/v1/referral-policy"); setPolicy(r.data); } catch { /* optional */ }
    if (canManageReq) {
      try { const r = await api<{ data: Requisition[] }>(`/api/v1/requisitions${isHR || isMD ? "?all=1" : ""}`); setReqs(r.data); } catch { /* optional */ }
    }
    try { const r = await api<{ data: Referral[] }>(`/api/v1/referrals${canSeeAllRefs ? "?all=1" : ""}`); setRefs(r.data); } catch { /* optional */ }
  }, [canManageReq, canSeeAllRefs, isHR, isMD]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { api<{ data: Division[] }>("/api/v1/organizations?kind=internal&limit=500").then((r) => setDivisions(r.data)).catch(() => {}); }, []);

  async function closeDrawers() { if (await guard()) { setReqForm(null); setJdForm(null); setReferTo(null); setPolicyDraft(null); } }

  async function saveRequirement(e: React.FormEvent) {
    e.preventDefault();
    if (!reqForm) return;
    setReqBusy(true); setError(null);
    try {
      await api("/api/v1/requisitions", { method: "POST", body: JSON.stringify({
        title: reqForm.title, division_id: reqForm.division_id || undefined, positions: reqForm.positions,
        employment_type: reqForm.employment_type, min_experience_years: reqForm.min_exp,
        location: reqForm.location, skills: reqForm.skills.split(",").map((s) => s.trim()).filter(Boolean), summary: reqForm.summary,
      }) });
      setReqForm(null); setNotice("Requirement raised — MD has been notified for approval."); await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Save failed"); } finally { setReqBusy(false); }
  }

  async function submitDecision() {
    if (!decideReq) return;
    setReqActionBusy(true); setError(null);
    try {
      await api(`/api/v1/requisitions/${decideReq.rq.id}/decision`, { method: "POST", body: JSON.stringify({ action: decideReq.action, comment: decideReq.comment || undefined }) });
      setNotice(decideReq.action === "approve" ? "Requirement approved — HR can publish it now." : "Requirement returned to the manager.");
      setDecideReq(null); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Decision failed"); } finally { setReqActionBusy(false); }
  }

  async function saveJD() {
    if (!jdForm) return;
    setReqActionBusy(true); setError(null);
    try {
      await api(`/api/v1/requisitions/${jdForm.rq.id}`, { method: "PATCH", body: JSON.stringify({ jd: jdForm.jd, published: jdForm.publish || undefined }) });
      setJdForm(null); setNotice(jdForm.publish ? "Opening published — employees can now refer." : "JD saved."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Save failed"); } finally { setReqActionBusy(false); }
  }

  async function setReqStatus(rq: Requisition, status: string) {
    try { await api(`/api/v1/requisitions/${rq.id}`, { method: "PATCH", body: JSON.stringify({ status }) }); setNotice(`Requirement marked ${status}.`); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Update failed"); }
  }

  async function uploadResume(rq: Requisition, file: File) {
    setError(null);
    if (file.size > 5 * 1024 * 1024) { setError("Resume must be under 5 MB."); return; }
    setUploading(true);
    try {
      const sign = await api<{ upload_url: string; file_key: string; file_name: string }>("/api/v1/referrals/resume-sign", {
        method: "POST", body: JSON.stringify({ requisition_id: rq.id, filename: file.name, content_type: file.type || "application/octet-stream", size_bytes: file.size }),
      });
      const put = await fetch(sign.upload_url, { method: "PUT", body: file, headers: { "Content-Type": file.type || "application/octet-stream" } });
      if (!put.ok) throw new Error(`upload failed (${put.status})`);
      setReferForm((f) => ({ ...f, resume_file_key: sign.file_key, resume_file_name: sign.file_name }));
      setNotice("Resume attached.");
    } catch (e) { setError(e instanceof Error ? e.message : "Upload failed"); } finally { setUploading(false); }
  }

  async function saveReferral(e: React.FormEvent) {
    e.preventDefault();
    if (!referTo) return;
    setReferBusy(true); setError(null);
    try {
      const res = await api<{ referral_bonus: number }>("/api/v1/referrals", { method: "POST", body: JSON.stringify({
        requisition_id: referTo.id, candidate_name: referForm.candidate_name, candidate_email: referForm.candidate_email,
        candidate_phone: referForm.candidate_phone, current_company: referForm.current_company, relation: referForm.relation,
        notice_period_days: referForm.notice_period_days ? Number(referForm.notice_period_days) : undefined,
        resume_file_key: referForm.resume_file_key || undefined, resume_file_name: referForm.resume_file_name || undefined,
      }) });
      setReferTo(null); setNotice(`Referral submitted. Bonus on joining: ${money(res.referral_bonus, policy.currency)}. HR has been notified.`);
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Referral failed"); } finally { setReferBusy(false); }
  }

  async function saveRefStatus() {
    if (!refTarget) return;
    setRefBusy(true); setError(null);
    try {
      await api(`/api/v1/referrals/${refTarget.ref.id}/status`, { method: "PATCH", body: JSON.stringify({ status: refTarget.status, hr_note: refTarget.hr_note }) });
      setRefTarget(null); setNotice("Referral updated — the referrer has been notified."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Update failed"); } finally { setRefBusy(false); }
  }

  async function markBonusPaid(r: Referral) {
    try { await api(`/api/v1/referrals/${r.id}/bonus-paid`, { method: "POST" }); setNotice(`Bonus for ${r.candidate_name} marked paid.`); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Update failed"); }
  }

  async function generateOffer(e: React.FormEvent) {
    e.preventDefault();
    if (!offerForm) return;
    setOfferBusy(true); setError(null);
    try {
      const res = await api<{ download_url: string; email_sent: boolean }>(`/api/v1/referrals/${offerForm.ref.id}/offer-letter`, {
        method: "POST",
        body: JSON.stringify({ ctc_annual: offerForm.ctc_annual, joining_date: offerForm.joining_date, location: offerForm.location, notes: offerForm.notes }),
      });
      setOfferForm(null); setRefTarget(null);
      setNotice(res.email_sent
        ? `Offer letter generated and emailed to ${offerForm.ref.candidate_email} with a 14-day registration link.`
        : `Offer letter generated for ${offerForm.ref.candidate_name}, but the email could not be sent (SMTP down?) — download the PDF and use "Copy registration link" in the referral details.`);
      window.open(res.download_url, "_blank");
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Generation failed"); } finally { setOfferBusy(false); }
  }

  async function openOffer(r: Referral) {
    try { const res = await api<{ url: string }>(`/api/v1/referrals/${r.id}/offer-letter`); window.open(res.url, "_blank"); }
    catch (e) { setError(e instanceof Error ? e.message : "Download failed"); }
  }

  async function copyInviteLink(r: Referral) {
    try {
      const res = await api<{ registration_url: string }>(`/api/v1/referrals/${r.id}/invite-link`, { method: "POST" });
      await navigator.clipboard.writeText(res.registration_url);
      setNotice(`Registration link for ${r.candidate_name} copied — share it over any channel.`);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not create link"); }
  }

  async function savePolicy(e: React.FormEvent) {
    e.preventDefault();
    if (!policyDraft) return;
    setPolicyBusy(true); setError(null);
    try {
      await api("/api/v1/referral-policy", { method: "PUT", body: JSON.stringify(policyDraft) });
      setPolicyDraft(null); setNotice("Referral policy saved."); await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Save failed"); } finally { setPolicyBusy(false); }
  }

  const reqColumns = useMemo(() => [
    { key: "title", header: "Requirement", minWidth: 260, value: (r: Requisition) => r.title, render: (r: Requisition) => <div><b>{r.title}</b><small className="muted" style={{ display: "block" }}>{[r.division_name, r.location].filter(Boolean).join(" · ") || "—"} · {r.positions} position{r.positions === 1 ? "" : "s"}</small></div> },
    { key: "status", header: "Status", width: 120, value: (r: Requisition) => r.status, render: (r: Requisition) => <span className={`badge ${reqBadge(r.status)}`}>{r.status.replace("_", " ")}</span> },
    { key: "referral_count", header: "Referrals", width: 90, value: (r: Requisition) => r.referral_count },
    { key: "creator_name", header: "Raised by", value: (r: Requisition) => r.creator_name },
    { key: "created_at", header: "Raised", width: 140, value: (r: Requisition) => r.created_at, render: (r: Requisition) => fmt(r.created_at) },
    {
      key: "actions", header: "", width: 170, sortable: false, filter: false, value: () => "",
      render: (r: Requisition) => <RowActions label={r.title} actions={[{ key: "view", label: "Details", onClick: () => setJdForm({ rq: r, jd: r.jd, publish: false }) }]}
        menuActions={[
          ...(r.status === "pending_md" && isMD ? [
            { key: "approve", label: "Approve", onClick: () => setDecideReq({ rq: r, action: "approve", comment: "" }) },
            { key: "reject", label: "Reject", danger: true, onClick: () => setDecideReq({ rq: r, action: "reject", comment: "" }) },
          ] : []),
          ...(r.status === "approved" && isHR ? [{ key: "publish", label: "Add JD & publish", onClick: () => setJdForm({ rq: r, jd: r.jd, publish: true }) }] : []),
          ...(r.status === "open" && isHR ? [{ key: "filled", label: "Mark filled", onClick: () => void setReqStatus(r, "filled") }] : []),
          ...((r.status === "open" || r.status === "filled") && isHR ? [{ key: "closed", label: "Close", onClick: () => void setReqStatus(r, "closed") }] : []),
        ]} />,
    },
  ], [isMD, isHR]); // eslint-disable-line react-hooks/exhaustive-deps

  const refColumns = useMemo(() => [
    { key: "candidate_name", header: "Candidate", minWidth: 240, value: (r: Referral) => r.candidate_name, render: (r: Referral) => <div><b>{r.candidate_name}</b><small className="muted" style={{ display: "block" }}>{r.job_title}{r.current_company ? ` · ${r.current_company}` : ""}</small></div> },
    { key: "status", header: "Status", width: 120, value: (r: Referral) => r.status, render: (r: Referral) => <span className={`badge ${refBadge(r.status)}`}>{r.status}</span> },
    { key: "referral_bonus", header: "Bonus", width: 150, value: (r: Referral) => r.referral_bonus, render: (r: Referral) => r.bonus_status === "none" ? <span className="muted">—</span> : <span className={`badge ${bonusBadge(r.bonus_status)}`}>{money(r.referral_bonus, policy.currency)} {r.bonus_status}</span> },
    ...(canSeeAllRefs ? [{ key: "referrer_name", header: "Referrer", value: (r: Referral) => r.referrer_name }] : []),
    { key: "created_at", header: "Referred", width: 140, value: (r: Referral) => r.created_at, render: (r: Referral) => fmt(r.created_at) },
    {
      key: "actions", header: "", width: 150, sortable: false, filter: false, value: () => "",
      render: (r: Referral) => <RowActions label={r.candidate_name} actions={[{ key: "view", label: "Details", onClick: () => setRefTarget({ ref: r, status: r.status, hr_note: r.hr_note }) }]}
        menuActions={[
          ...(r.bonus_status === "due" && isHR ? [{ key: "paid", label: "Mark bonus paid", onClick: () => void markBonusPaid(r) }] : []),
        ]} />,
    },
  ], [canSeeAllRefs, isHR, policy.currency]);

  return <>
    <div className="page-head page-head-actions">
      <div>
        <h1>Referrals</h1>
        <div className="sub">Managers raise candidate requirements, MD approves, HR publishes the opening — then anyone can refer. Referral bonus: {money(policy.bonus_amount, policy.currency)} on joining, paid after onboarding.</div>
      </div>
      <div className="page-actions">
        {canManageReq && <button onClick={() => setReqForm({ title: "", division_id: "", positions: 1, employment_type: "full_time", min_exp: 0, location: "", skills: "", summary: "" })}>+ New requirement</button>}
      </div>
    </div>

    {error && <div className="error-banner" role="alert">{error}<button className="link-button" onClick={() => setError(null)}>Dismiss</button></div>}
    {notice && <div className="success-banner" role="status">{notice}<button className="link-button" onClick={() => setNotice(null)}>Dismiss</button></div>}

    <div className="req-tabs" role="tablist">
      <button type="button" role="tab" aria-selected={tab === "openings"} className={tab === "openings" ? "active" : ""} onClick={() => setTab("openings")}>Open positions</button>
      <button type="button" role="tab" aria-selected={tab === "mine"} className={tab === "mine" ? "active" : ""} onClick={() => setTab("mine")}>{canSeeAllRefs ? "All referrals" : "My referrals"}</button>
      {canManageReq && <button type="button" role="tab" aria-selected={tab === "requirements"} className={tab === "requirements" ? "active" : ""} onClick={() => setTab("requirements")}>Requirements</button>}
    </div>

    {tab === "openings" && <>
      {!openings.length && <EmptyState icon="users" title="No open positions" message="Approved openings appear here once HR publishes them. Referrals earn a bonus when the candidate joins." />}
      {!!openings.length && openings.map((o) => <div key={o.id} className="req-type-card"><div style={{ flex: 1 }}>
        <h3>{o.title} <span className="badge green">{o.positions} opening{o.positions === 1 ? "" : "s"}</span></h3>
        <p>{[o.division_name, o.location, o.employment_type.replace("_", " "), o.min_experience_years ? `${o.min_experience_years}+ yrs` : ""].filter(Boolean).join(" · ")}</p>
        {!!o.skills.length && <p className="chain-summary">Skills: {o.skills.join(", ")}</p>}
        {o.summary && <p>{o.summary}</p>}
        {o.jd && <p className="chain-summary" style={{ whiteSpace: "pre-wrap" }}>{o.jd}</p>}
        <p className="onb-maxmb-note">Referral bonus on joining: {money(policy.bonus_amount, policy.currency)}</p>
      </div>
        <div className="workflow-inline-actions"><button type="button" onClick={() => { setReferTo(o); setReferForm({ candidate_name: "", candidate_email: "", candidate_phone: "", current_company: "", relation: "", notice_period_days: "", resume_file_key: "", resume_file_name: "" }); }}>Refer a candidate</button></div>
      </div>)}
    </>}

    {tab === "mine" && <>
      {!refs.length && <EmptyState icon="users" title="No referrals yet" message="Refer a friend from Open positions — track their progress and your bonus here." />}
      {!!refs.length && <AdminTable label="Referrals" rows={refs} rowKey={(r) => r.id} loading={false} empty={<span />} columns={refColumns} />}
    </>}

    {tab === "requirements" && canManageReq && <>
      {isHR && <div className="req-type-card"><div>
        <h3>Referral policy</h3>
        <p>Bonus on joining: {money(policy.bonus_amount, policy.currency)}</p>
      </div>
        <div className="workflow-inline-actions"><button type="button" className="small" onClick={() => setPolicyDraft({ ...policy })}>Edit policy</button></div>
      </div>}
      {!reqs.length && <EmptyState icon="flag" title="No requirements yet" message="Raise a candidate requirement — MD approves it, HR publishes the opening." action={<button onClick={() => setReqForm({ title: "", division_id: "", positions: 1, employment_type: "full_time", min_exp: 0, location: "", skills: "", summary: "" })}>+ New requirement</button>} />}
      {!!reqs.length && <AdminTable label="Requirements" rows={reqs} rowKey={(r) => r.id} loading={false} empty={<span />} columns={reqColumns} />}
    </>}

    {/* ---- New requirement ---- */}
    <Drawer open={!!reqForm} title="New candidate requirement" dirty={!!reqForm} onClose={() => void closeDrawers()}><form onSubmit={saveRequirement}>
      {reqForm && <>
        <div className="field"><label>Job title<span className="required-mark">*</span></label><input required maxLength={140} value={reqForm.title} onChange={(e) => setReqForm({ ...reqForm, title: e.target.value })} placeholder="e.g. Sales Executive — Chennai" /></div>
        <div className="field-row">
          <div className="field"><label>Internal division</label><select value={reqForm.division_id} onChange={(e) => setReqForm({ ...reqForm, division_id: e.target.value })}><option value="">—</option>{divisions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
          <div className="field"><label>Positions</label><input type="number" min={1} max={99} value={reqForm.positions} onChange={(e) => setReqForm({ ...reqForm, positions: Number(e.target.value) })} /></div>
        </div>
        <div className="field-row">
          <div className="field"><label>Employment type</label><select value={reqForm.employment_type} onChange={(e) => setReqForm({ ...reqForm, employment_type: e.target.value })}>{EMP_TYPES.map((t) => <option key={t} value={t}>{t.replace("_", " ")}</option>)}</select></div>
          <div className="field"><label>Min experience (years)</label><input type="number" min={0} max={40} value={reqForm.min_exp} onChange={(e) => setReqForm({ ...reqForm, min_exp: Number(e.target.value) })} /></div>
        </div>
        <div className="field"><label>Location</label><input maxLength={120} value={reqForm.location} onChange={(e) => setReqForm({ ...reqForm, location: e.target.value })} placeholder="City / region" /></div>
        <div className="field"><label>Skills</label><input value={reqForm.skills} onChange={(e) => setReqForm({ ...reqForm, skills: e.target.value })} placeholder="Comma separated: b2b sales, negotiation" /></div>
        <div className="field"><label>Requirement summary</label><textarea rows={3} value={reqForm.summary} onChange={(e) => setReqForm({ ...reqForm, summary: e.target.value })} placeholder="Why is this role needed, what will they own?" /></div>
        <FieldHelp>Goes to MD for approval first. HR adds the JD and publishes it after approval.</FieldHelp>
      </>}
      <DrawerFooter onCancel={() => void closeDrawers()} submitLabel="Send for MD approval" busy={reqBusy} />
    </form></Drawer>

    {/* ---- MD decision ---- */}
    <Drawer open={!!decideReq} title={decideReq ? `MD decision: ${decideReq.rq.title}` : ""} onClose={() => setDecideReq(null)}>
      {decideReq && <>
        <div className="field"><label>Decision</label><select value={decideReq.action} onChange={(e) => setDecideReq({ ...decideReq, action: e.target.value as "approve" | "reject" })}><option value="approve">Approve — HR can publish</option><option value="reject">Reject</option></select></div>
        <div className="field"><label>Comment {decideReq.action === "reject" ? "(required)" : "(optional)"}</label><textarea rows={3} value={decideReq.comment} onChange={(e) => setDecideReq({ ...decideReq, comment: e.target.value })} /></div>
        <div className="req-decision-actions">
          <button type="button" className={decideReq.action === "reject" ? "danger-btn" : ""} disabled={reqActionBusy || (decideReq.action === "reject" && !decideReq.comment.trim())} onClick={() => void submitDecision()}>
            {reqActionBusy ? "Saving…" : decideReq.action === "approve" ? "Approve requirement" : "Reject requirement"}
          </button>
        </div>
      </>}
    </Drawer>

    {/* ---- JD edit / publish ---- */}
    <Drawer open={!!jdForm} title={jdForm ? jdForm.rq.title : ""} dirty={!!jdForm} onClose={() => void closeDrawers()}>
      {jdForm && <>
        <div className="req-detail-meta">
          <span className={`badge ${reqBadge(jdForm.rq.status)}`}>{jdForm.rq.status.replace("_", " ")}</span>
          <span className="muted">raised by {jdForm.rq.creator_name}</span>
        </div>
        {jdForm.rq.summary && <p className="muted">{jdForm.rq.summary}</p>}
        <div className="field"><label>Job description</label><textarea rows={10} value={jdForm.jd} onChange={(e) => setJdForm({ ...jdForm, jd: e.target.value })} placeholder="Responsibilities, requirements, benefits — shown to everyone on Open positions." /></div>
        {jdForm.rq.status === "approved" && !jdForm.rq.published && <label className="dynamic-check"><input type="checkbox" checked={jdForm.publish} onChange={(e) => setJdForm({ ...jdForm, publish: e.target.checked })} />Publish as an open position (employees can refer immediately)</label>}
        {jdForm.rq.published && <FieldHelp>Already published. JD edits are visible on Open positions.</FieldHelp>}
        <div className="workflow-inline-actions" style={{ marginTop: 14 }}>
          <button type="button" onClick={() => void saveJD()} disabled={reqActionBusy}>{reqActionBusy ? "Saving…" : "Save"}</button>
        </div>
      </>}
    </Drawer>

    {/* ---- Refer a candidate ---- */}
    <Drawer open={!!referTo} title={referTo ? `Refer: ${referTo.title}` : ""} dirty={!!referTo} onClose={() => void closeDrawers()}><form onSubmit={saveReferral}>
      {referTo && <>
        <div className="field"><label>Candidate name<span className="required-mark">*</span></label><input required maxLength={120} value={referForm.candidate_name} onChange={(e) => setReferForm({ ...referForm, candidate_name: e.target.value })} /></div>
        <div className="field-row">
          <div className="field"><label>Email<span className="required-mark">*</span></label><input required type="email" value={referForm.candidate_email} onChange={(e) => setReferForm({ ...referForm, candidate_email: e.target.value })} /></div>
          <div className="field"><label>Phone</label><input value={referForm.candidate_phone} onChange={(e) => setReferForm({ ...referForm, candidate_phone: e.target.value })} /></div>
        </div>
        <div className="field-row">
          <div className="field"><label>Current company</label><input value={referForm.current_company} onChange={(e) => setReferForm({ ...referForm, current_company: e.target.value })} /></div>
          <div className="field"><label>Your relation</label><input value={referForm.relation} onChange={(e) => setReferForm({ ...referForm, relation: e.target.value })} placeholder="Friend, ex-colleague…" /></div>
        </div>
        <div className="field"><label>Notice period (days)</label><input type="number" min={0} value={referForm.notice_period_days} onChange={(e) => setReferForm({ ...referForm, notice_period_days: e.target.value })} /></div>
        <div className="field"><label>Resume (optional, max 5 MB)</label>
          <input className="file-input" type="file" aria-label="Upload resume" disabled={uploading} onChange={(e) => { const f = e.target.files?.[0]; if (f && referTo) void uploadResume(referTo, f); e.target.value = ""; }} />
          {referForm.resume_file_name && <FieldHelp>Attached: {referForm.resume_file_name}</FieldHelp>}
        </div>
        <FieldHelp>Bonus on joining: {money(policy.bonus_amount, policy.currency)} — due once the candidate completes onboarding.</FieldHelp>
      </>}
      <DrawerFooter onCancel={() => void closeDrawers()} submitLabel="Submit referral" busy={referBusy} />
    </form></Drawer>

    {/* ---- HR referral pipeline ---- */}
    <Drawer open={!!refTarget} title={refTarget ? refTarget.ref.candidate_name : ""} onClose={() => setRefTarget(null)}>
      {refTarget && <>
        <div className="req-detail-meta">
          <span className={`badge ${refBadge(refTarget.ref.status)}`}>{refTarget.ref.status}</span>
          <span className="badge blue">{refTarget.ref.job_title}</span>
          {refTarget.ref.registration_status && refTarget.ref.registration_status !== "none" &&
            <span className={`badge ${registrationBadge(refTarget.ref.registration_status)}`}>registration: {refTarget.ref.registration_status}</span>}
          {refTarget.ref.bonus_status !== "none" && <span className={`badge ${bonusBadge(refTarget.ref.bonus_status)}`}>{money(refTarget.ref.referral_bonus, policy.currency)} {refTarget.ref.bonus_status}</span>}
        </div>
        <div className="req-payload">
          <div className="kv"><b>Email</b><span>{refTarget.ref.candidate_email}</span></div>
          <div className="kv"><b>Phone</b><span>{refTarget.ref.candidate_phone || "—"}</span></div>
          <div className="kv"><b>Current company</b><span>{refTarget.ref.current_company || "—"}</span></div>
          <div className="kv"><b>Relation</b><span>{refTarget.ref.relation || "—"}</span></div>
          <div className="kv"><b>Notice period</b><span>{refTarget.ref.notice_period_days != null ? `${refTarget.ref.notice_period_days} days` : "—"}</span></div>
          <div className="kv"><b>Referred by</b><span>{refTarget.ref.referrer_name}</span></div>
        </div>
        {refTarget.ref.resume_file_key && <div className="workflow-inline-actions" style={{ marginBottom: 12 }}>
          <button type="button" className="small" onClick={() => void (async () => {
            try { const res = await api<{ url: string }>(`/api/v1/referrals/${refTarget.ref.id}/resume-view`, { method: "POST" }); window.open(res.url, "_blank"); }
            catch (e) { setError(e instanceof Error ? e.message : "Could not open resume"); }
          })()}>Open resume</button>
        </div>}
        <div className="offer-letter-block" style={{ marginBottom: 12 }}>
          <div className="kv"><b>Offer letter</b><span>{refTarget.ref.offer_file_key ? `Generated ${new Date(refTarget.ref.offer_generated_at || "").toLocaleDateString()}` : "Not generated yet"}</span></div>
          <div className="workflow-inline-actions" style={{ marginTop: 6 }}>
            {refTarget.ref.offer_file_key && <button type="button" className="small" onClick={() => void openOffer(refTarget.ref)}>Download offer letter</button>}
            {isHR && (refTarget.ref.status === "selected" || refTarget.ref.status === "onboarded") && <>
              <button type="button" className="small" onClick={() => setOfferForm({ ref: refTarget.ref, ctc_annual: "", joining_date: "", location: "", notes: "" })}>{refTarget.ref.offer_file_key ? "Regenerate offer letter" : "Generate offer letter"}</button>
              <button type="button" className="small" onClick={() => void copyInviteLink(refTarget.ref)}>Copy registration link</button>
            </>}
          </div>
        </div>
        {isHR && refTarget.ref.status !== "onboarded" && <>
          <div className="field-row">
            <div className="field"><label>Pipeline status</label><select value={refTarget.status} onChange={(e) => setRefTarget({ ...refTarget, status: e.target.value })}>{REF_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select></div>
            <div className="field"><label>HR note</label><input value={refTarget.hr_note} onChange={(e) => setRefTarget({ ...refTarget, hr_note: e.target.value })} placeholder="Visible to the referrer on updates" /></div>
          </div>
          <FieldHelp>"Onboarded" releases the referral bonus to the referrer; it also happens automatically when the candidate's onboarding is validated.</FieldHelp>
          <div className="req-decision-actions">
            <button type="button" disabled={refBusy} onClick={() => void saveRefStatus()}>{refBusy ? "Saving…" : "Update referral"}</button>
            {refTarget.ref.bonus_status === "due" && <button type="button" className="ghost" disabled={refBusy} onClick={() => void markBonusPaid(refTarget.ref)}>Mark bonus paid</button>}
          </div>
        </>}
        {refTarget.ref.hr_note && <p className="muted" style={{ marginTop: 10 }}>HR note: {refTarget.ref.hr_note}</p>}
      </>}
    </Drawer>

    {/* ---- Offer letter form ---- */}
    <Drawer open={!!offerForm} title={offerForm ? `Offer letter — ${offerForm.ref.candidate_name}` : ""} onClose={() => setOfferForm(null)}><form onSubmit={generateOffer}>
      {offerForm && <>
        <p className="sub" style={{ marginBottom: 12 }}>Role: <b>{offerForm.ref.job_title}</b>. The PDF is generated with company header, role summary from the JD, and your compensation terms, then stored against the referral.</p>
        <div className="field-row">
          <div className="field"><label>Annual CTC (Rs.)<span className="required-mark">*</span></label><input required type="number" min={0} step={1000} value={offerForm.ctc_annual} onChange={(e) => setOfferForm({ ...offerForm, ctc_annual: e.target.value })} placeholder="e.g. 850000" /></div>
          <div className="field"><label>Joining date<span className="required-mark">*</span></label><input required type="date" value={offerForm.joining_date} onChange={(e) => setOfferForm({ ...offerForm, joining_date: e.target.value })} /></div>
        </div>
        <div className="field"><label>Work location (defaults to requirement location)</label><input value={offerForm.location} onChange={(e) => setOfferForm({ ...offerForm, location: e.target.value })} placeholder="e.g. Chennai" /></div>
        <div className="field"><label>Additional terms / notes</label><textarea rows={3} value={offerForm.notes} onChange={(e) => setOfferForm({ ...offerForm, notes: e.target.value })} placeholder="Probation, NDA, benefits…" /></div>
      </>}
      <DrawerFooter onCancel={() => setOfferForm(null)} submitLabel={offerBusy ? "Generating…" : "Generate PDF"} busy={offerBusy} />
    </form></Drawer>

    {/* ---- Policy editor ---- */}    <Drawer open={!!policyDraft} title="Referral policy" onClose={() => setPolicyDraft(null)}><form onSubmit={savePolicy}>
      {policyDraft && <>
        <div className="field-row">
          <div className="field"><label>Bonus amount<span className="required-mark">*</span></label><input required type="number" min={0} step={100} value={policyDraft.bonus_amount} onChange={(e) => setPolicyDraft({ ...policyDraft, bonus_amount: Number(e.target.value) })} /></div>
          <div className="field"><label>Currency</label><input required maxLength={8} value={policyDraft.currency} onChange={(e) => setPolicyDraft({ ...policyDraft, currency: e.target.value.toUpperCase() })} /></div>
        </div>
        <FieldHelp>Paid to the referrer once the referred candidate completes onboarding. Applies to new referrals; existing ones keep the amount captured at referral time.</FieldHelp>
      </>}
      <DrawerFooter onCancel={() => { setPolicyDraft(null); }} submitLabel="Save policy" busy={policyBusy} />
    </form></Drawer>
  </>;
}
