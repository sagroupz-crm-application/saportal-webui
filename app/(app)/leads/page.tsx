"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, Building2, CheckCircle2, Clock3, Plus, RefreshCw } from "lucide-react";
import { api, getUser } from "@/lib/api";
import DataGrid, { type AppGridColumn } from "@/components/grid/DataGrid";
import Drawer from "@/components/Drawer";
import "./leads.css";

type Lead = {
  id: string;
  company_name: string;
  contact_name?: string;
  job_title?: string;
  email?: string;
  phone?: string;
  industry?: string;
  source: string;
  status: "new" | "contacted" | "qualified" | "unqualified" | "converted";
  rating: "cold" | "warm" | "hot";
  score: number;
  estimated_value?: number;
  owner_id?: string;
  owner_name?: string;
  next_follow_up_at?: string;
  notes?: string;
  converted_customer_org_id?: string;
  converted_customer_name?: string;
  converted_project_id?: string;
  converted_opportunity_number?: string;
  converted_at?: string;
  creator_name?: string;
  created_at: string;
  updated_at: string;
  activity_count: number;
  last_activity_at?: string;
};

type LeadActivity = {
  id: string;
  kind: string;
  body: string;
  occurred_at: string;
  next_follow_up_at?: string;
  creator_name?: string;
};

type UserOption = { id: string; name: string; email?: string; role?: string; employee_code?: string; is_active?: boolean };
type Customer = { id: string; name: string };
type Stage = { id: string; name: string; percentage: number; is_active: boolean };
type ProductNode = { id: string; name: string; level: number; parent_id: string | null };
type ConversionResult = {
  lead_id: string;
  customer_org_id: string;
  project_id: string;
  opportunity_number: string;
  approval_status: string;
  approval_level?: string;
  already_converted: boolean;
};

type LeadForm = {
  company_name: string;
  contact_name: string;
  job_title: string;
  email: string;
  phone: string;
  industry: string;
  source: string;
  status: string;
  rating: string;
  score: string;
  estimated_value: string;
  owner_id: string;
  next_follow_up_at: string;
  notes: string;
};

const STATUSES = ["new", "contacted", "qualified", "unqualified", "converted"];
const SOURCES = ["manual", "website", "referral", "campaign", "event", "partner", "other"];
const ACTIVITY_KINDS = ["note", "call", "email", "meeting", "follow_up"];

function emptyForm(owner = ""): LeadForm {
  return {
    company_name: "", contact_name: "", job_title: "", email: "", phone: "", industry: "",
    source: "manual", status: "new", rating: "warm", score: "0", estimated_value: "",
    owner_id: owner, next_follow_up_at: "", notes: "",
  };
}

function formFromLead(lead: Lead): LeadForm {
  return {
    company_name: lead.company_name,
    contact_name: lead.contact_name ?? "",
    job_title: lead.job_title ?? "",
    email: lead.email ?? "",
    phone: lead.phone ?? "",
    industry: lead.industry ?? "",
    source: lead.source,
    status: lead.status,
    rating: lead.rating,
    score: String(lead.score),
    estimated_value: lead.estimated_value == null ? "" : String(lead.estimated_value),
    owner_id: lead.owner_id ?? "",
    next_follow_up_at: toLocalInput(lead.next_follow_up_at),
    notes: lead.notes ?? "",
  };
}

function toLocalInput(value?: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function toISO(value: string): string | undefined {
  return value ? new Date(value).toISOString() : undefined;
}

function when(value?: string): string {
  if (!value) return "Not scheduled";
  return new Date(value).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function money(value?: number): string {
  if (value == null) return "—";
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);
}

function label(value: string): string {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function isOverdue(lead: Lead): boolean {
  return Boolean(lead.next_follow_up_at && new Date(lead.next_follow_up_at).getTime() < Date.now() && !["converted", "unqualified"].includes(lead.status));
}

export default function LeadsPage() {
  const me = getUser();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [stages, setStages] = useState<Stage[]>([]);
  const [productNodes, setProductNodes] = useState<ProductNode[]>([]);
  const [status, setStatus] = useState("");
  const [source, setSource] = useState("");
  const [owner, setOwner] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [editor, setEditor] = useState<{ mode: "create" | "edit"; lead?: Lead } | null>(null);
  const [form, setForm] = useState<LeadForm>(() => emptyForm(me?.id));
  const [detail, setDetail] = useState<Lead | null>(null);
  const [activities, setActivities] = useState<LeadActivity[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [activitySaving, setActivitySaving] = useState(false);
  const [activity, setActivity] = useState({ kind: "note", body: "", occurred_at: "", next_follow_up_at: "" });
  const [conversionLead, setConversionLead] = useState<Lead | null>(null);
  const [conversionSaving, setConversionSaving] = useState(false);
  const [conversionResult, setConversionResult] = useState<ConversionResult | null>(null);
  const [conversionForm, setConversionForm] = useState({ name: "", customer_org_id: "", salesperson_id: "", segment_id: "", vertical_id: "", stage_id: "", tentative_close_date: "", description: "" });
  const highlightHandled = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ limit: "500" });
    if (status) params.set("status", status);
    if (source) params.set("source", source);
    if (owner) params.set("owner_id", owner);
    if (followUp) params.set("follow_up", followUp);
    try {
      const response = await api<{ data: Lead[] }>(`/api/v1/leads?${params}`);
      setLeads(response.data);
      setError("");
      if (!highlightHandled.current) {
        highlightHandled.current = true;
        const requested = new URLSearchParams(window.location.search).get("highlight");
        const match = response.data.find((lead) => lead.id === requested);
        if (match) window.setTimeout(() => void openLead(match), 0);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load leads.");
    } finally {
      setLoading(false);
    }
  }, [followUp, owner, source, status]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    void Promise.allSettled([
      api<{ data: UserOption[] }>("/api/v1/users?limit=500"),
      api<{ data: Customer[] }>("/api/v1/organizations?kind=customer&limit=500"),
      api<{ data: Stage[] }>("/api/v1/stage-master?limit=200"),
      api<{ data: ProductNode[] }>("/api/v1/products"),
    ]).then(([userResult, customerResult, stageResult, productResult]) => {
      if (userResult.status === "fulfilled") setUsers(userResult.value.data.filter((user) => user.is_active !== false));
      if (customerResult.status === "fulfilled") setCustomers(customerResult.value.data);
      if (stageResult.status === "fulfilled") setStages(stageResult.value.data.filter((stage) => stage.is_active));
      if (productResult.status === "fulfilled") setProductNodes(productResult.value.data);
    });
  }, []);

  const activeUsers = useMemo(() => users.filter((user) => user.is_active !== false), [users]);
  const salespeople = useMemo(() => activeUsers.filter((user) => ["employee", "marketing_user"].includes(user.role ?? "")), [activeUsers]);
  const segments = useMemo(() => productNodes.filter((node) => node.level === 1), [productNodes]);
  const verticals = useMemo(() => productNodes.filter((node) => node.level === 2 && (!conversionForm.segment_id || node.parent_id === conversionForm.segment_id)), [conversionForm.segment_id, productNodes]);
  const sourceOptions = useMemo(() => [...new Set([...SOURCES, ...leads.map((lead) => lead.source)])].sort(), [leads]);
  const qualified = leads.filter((lead) => lead.status === "qualified").length;
  const overdue = leads.filter(isOverdue).length;
  const pipeline = leads.filter((lead) => !["converted", "unqualified"].includes(lead.status)).reduce((sum, lead) => sum + Number(lead.estimated_value ?? 0), 0);
  const converted = leads.filter((lead) => lead.status === "converted").length;

  async function openLead(lead: Lead, conversion?: ConversionResult) {
    setDetail(lead);
    setEditor(null);
    setConversionLead(null);
    setConversionResult(conversion ?? null);
    setActivities([]);
    setActivity({ kind: "note", body: "", occurred_at: "", next_follow_up_at: "" });
    setDetailLoading(true);
    setError("");
    try {
      const response = await api<{ data: Lead; activities: LeadActivity[] }>(`/api/v1/leads/${lead.id}`);
      setDetail(response.data);
      setActivities(response.activities);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not open the lead.");
    } finally {
      setDetailLoading(false);
    }
  }

  function openCreate() {
    setDetail(null);
    setConversionResult(null);
    setForm(emptyForm(me?.id));
    setEditor({ mode: "create" });
    setError("");
  }

  function openEdit(lead: Lead) {
    setDetail(null);
    setForm(formFromLead(lead));
    setEditor({ mode: "edit", lead });
    setError("");
  }

  async function saveLead(event: FormEvent) {
    event.preventDefault();
    if (!editor || saving) return;
    setSaving(true);
    setError("");
    const payload = {
      company_name: form.company_name.trim(),
      contact_name: form.contact_name.trim(),
      job_title: form.job_title.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      industry: form.industry.trim(),
      source: form.source,
      status: form.status,
      rating: form.rating,
      score: Number(form.score),
      estimated_value: form.estimated_value ? Number(form.estimated_value) : undefined,
      owner_id: form.owner_id || undefined,
      next_follow_up_at: form.next_follow_up_at ? toISO(form.next_follow_up_at) : "",
      notes: form.notes.trim(),
    };
    try {
      const response = await api<{ data: Lead }>(editor.mode === "create" ? "/api/v1/leads" : `/api/v1/leads/${editor.lead?.id}`, {
        method: editor.mode === "create" ? "POST" : "PATCH",
        body: JSON.stringify(payload),
      });
      setEditor(null);
      setNotice(editor.mode === "create" ? `${response.data.company_name} captured and assigned.` : `${response.data.company_name} qualification details saved.`);
      await load();
      await openLead(response.data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the lead.");
    } finally {
      setSaving(false);
    }
  }

  async function addActivity(event: FormEvent) {
    event.preventDefault();
    if (!detail || activitySaving || !activity.body.trim()) return;
    if (activity.kind === "follow_up" && !activity.next_follow_up_at) {
      setError("Choose the next follow-up date and time.");
      return;
    }
    setActivitySaving(true);
    setError("");
    try {
      const response = await api<{ data: Lead; activities: LeadActivity[] }>(`/api/v1/leads/${detail.id}/activities`, {
        method: "POST",
        body: JSON.stringify({
          kind: activity.kind,
          body: activity.body.trim(),
          occurred_at: toISO(activity.occurred_at),
          next_follow_up_at: toISO(activity.next_follow_up_at),
        }),
      });
      setDetail(response.data);
      setActivities(response.activities);
      setActivity({ kind: "note", body: "", occurred_at: "", next_follow_up_at: "" });
      setNotice(`${label(activity.kind)} recorded in the lead timeline.`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not record the activity.");
    } finally {
      setActivitySaving(false);
    }
  }

  function openConversion(lead: Lead) {
    setDetail(null);
    setConversionResult(null);
    setConversionLead(lead);
    setConversionForm({
      name: `${lead.company_name} — New opportunity`,
      customer_org_id: customers.find((customer) => customer.name.toLowerCase() === lead.company_name.toLowerCase())?.id ?? "",
      salesperson_id: salespeople.some((user) => user.id === lead.owner_id) ? lead.owner_id ?? "" : "",
      segment_id: "", vertical_id: "", stage_id: "", tentative_close_date: "", description: lead.notes ?? "",
    });
    setError("");
  }

  async function convert(event: FormEvent) {
    event.preventDefault();
    if (!conversionLead || conversionSaving) return;
    if (!window.confirm(`Convert ${conversionLead.company_name} into a customer and opportunity? This completes the lead and makes it read-only.`)) return;
    setConversionSaving(true);
    setError("");
    try {
      const response = await api<ConversionResult>(`/api/v1/leads/${conversionLead.id}/convert`, {
        method: "POST",
        body: JSON.stringify({
          name: conversionForm.name.trim(),
          customer_org_id: conversionForm.customer_org_id || undefined,
          salesperson_id: conversionForm.salesperson_id,
          segment_id: conversionForm.segment_id || undefined,
          vertical_id: conversionForm.vertical_id || undefined,
          stage_id: conversionForm.stage_id || undefined,
          tentative_close_date: conversionForm.tentative_close_date || undefined,
          description: conversionForm.description.trim(),
        }),
      });
      const convertedLead = conversionLead;
      setConversionLead(null);
      setNotice(response.already_converted ? `Existing opportunity ${response.opportunity_number} returned; no duplicate was created.` : `Lead converted. Opportunity ${response.opportunity_number} is ready.`);
      await load();
      await openLead({ ...convertedLead, status: "converted" }, response);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not convert the lead.");
    } finally {
      setConversionSaving(false);
    }
  }

  const columns: AppGridColumn<Lead>[] = [
    { key: "company_name", header: "Company", minWidth: 220, pinned: "left", render: (lead) => <div className="lead-company"><strong>{lead.company_name}</strong><span>{lead.industry || label(lead.source)}</span></div> },
    { key: "contact_name", header: "Primary contact", minWidth: 180, value: (lead) => lead.contact_name ?? "", render: (lead) => <div className="lead-contact"><span>{lead.contact_name || "Not provided"}</span>{lead.email && <small>{lead.email}</small>}</div> },
    { key: "status", header: "Lifecycle", minWidth: 140, enableRowGroup: true, render: (lead) => <span className={`lead-status ${lead.status}`}>{label(lead.status)}</span> },
    { key: "rating", header: "Qualification", minWidth: 145, value: (lead) => `${lead.rating} ${lead.score}`, render: (lead) => <div className="lead-rating"><span className={`lead-rating-dot ${lead.rating}`} />{label(lead.rating)}<strong>{lead.score}/100</strong></div> },
    { key: "owner_name", header: "Owner", minWidth: 165, enableRowGroup: true, render: (lead) => lead.owner_name || "Unassigned" },
    { key: "estimated_value", header: "Estimated value", minWidth: 150, aggFunc: "sum", render: (lead) => money(lead.estimated_value) },
    { key: "next_follow_up_at", header: "Next follow-up", minWidth: 190, render: (lead) => <span className={isOverdue(lead) ? "lead-overdue" : ""}>{when(lead.next_follow_up_at)}{isOverdue(lead) && <small>Overdue</small>}</span> },
    { key: "activity_count", header: "Activities", minWidth: 105, maxWidth: 120, aggFunc: "sum" },
    { key: "actions", header: "", width: 92, minWidth: 92, maxWidth: 92, sortable: false, filter: false, pinned: "right", render: (lead) => <button type="button" className="small ghost" onClick={(event) => { event.stopPropagation(); void openLead(lead); }}>Open</button> },
  ];

  const hasFilters = Boolean(status || source || owner || followUp);

  return <div className="leads-page">
    <div className="page-head page-head-actions">
      <div>
        <div className="breadcrumb">Sales / Lead lifecycle</div>
        <h1>Leads</h1>
        <div className="sub">Capture prospects, assign ownership, qualify intent and convert the complete history into customers and opportunities.</div>
      </div>
      <div className="page-actions">
        <button type="button" className="ghost" onClick={() => void load()} disabled={loading}><RefreshCw size={15} className={loading ? "spin" : ""} /> Refresh</button>
        <button type="button" onClick={openCreate}><Plus size={16} /> New lead</button>
      </div>
    </div>

    <div className="lead-kpis" aria-label="Lead summary">
      <div className="stat-card"><div className="value">{leads.length}</div><div className="label">Leads in this view</div></div>
      <div className="stat-card"><div className="value">{qualified}</div><div className="label">Ready to convert</div></div>
      <div className="stat-card"><div className={`value ${overdue ? "lead-danger-text" : ""}`}>{overdue}</div><div className="label">Overdue follow-ups</div></div>
      <div className="stat-card"><div className="value">{money(pipeline)}</div><div className="label">Open estimated pipeline</div></div>
      <div className="stat-card"><div className="value">{converted}</div><div className="label">Converted in this view</div></div>
    </div>

    <section className="lead-filters" aria-label="Lead filters">
      <div className="field"><label htmlFor="lead-status-filter">Lifecycle</label><select id="lead-status-filter" value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option>{STATUSES.map((value) => <option key={value} value={value}>{label(value)}</option>)}</select></div>
      <div className="field"><label htmlFor="lead-source-filter">Source</label><select id="lead-source-filter" value={source} onChange={(event) => setSource(event.target.value)}><option value="">All sources</option>{sourceOptions.map((value) => <option key={value} value={value}>{label(value)}</option>)}</select></div>
      <div className="field"><label htmlFor="lead-owner-filter">Owner</label><select id="lead-owner-filter" value={owner} onChange={(event) => setOwner(event.target.value)}><option value="">All owners</option>{activeUsers.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}</select></div>
      <div className="field"><label htmlFor="lead-follow-filter">Follow-up</label><select id="lead-follow-filter" value={followUp} onChange={(event) => setFollowUp(event.target.value)}><option value="">Any schedule</option><option value="overdue">Overdue only</option></select></div>
      {hasFilters && <button type="button" className="small ghost lead-clear" onClick={() => { setStatus(""); setSource(""); setOwner(""); setFollowUp(""); }}>Clear filters</button>}
    </section>

    {error && !editor && !conversionLead && <div className="error-banner" role="alert">{error}<button type="button" className="small ghost" onClick={() => setError("")}>Dismiss</button></div>}
    {notice && <div className="lead-notice" role="status"><CheckCircle2 size={16} />{notice}<button type="button" className="small ghost" onClick={() => setNotice("")}>Dismiss</button></div>}

    <DataGrid
      label="Sales leads"
      rows={leads}
      columns={columns}
      rowKey={(lead) => lead.id}
      loading={loading}
      showToolbar
      enterpriseFeatures
      enableCharts
      pagination={leads.length > 25}
      height={520}
      onRowClick={(lead) => void openLead(lead)}
      rowClass={(lead) => isOverdue(lead) ? "lead-row-overdue" : undefined}
      empty={hasFilters ? "No leads match these filters." : <div className="lead-empty"><Building2 size={26} /><strong>No leads captured yet</strong><span>Start with a company and contact, then assign an owner and follow-up.</span><button type="button" onClick={openCreate}><Plus size={15} /> Capture first lead</button></div>}
      exportFileName="sa-portal-leads.csv"
    />
    <p className="lead-grid-help">Select a row to view its timeline. Use column menus for grouping and pivoting, or select cells to create an AG Grid chart.</p>

    <Drawer open={editor !== null} title={editor?.mode === "edit" ? `Edit & qualify ${editor.lead?.company_name}` : "Capture a new lead"} onClose={() => { if (!saving) setEditor(null); }} className="lead-editor-drawer">
      <form onSubmit={saveLead}>
        {error && <div className="error-banner" role="alert">{error}</div>}
        <section className="lead-form-section"><h3>Company and contact</h3><p>Identify the prospect and the person your team should engage.</p>
          <div className="field"><label htmlFor="lead-company">Company name *</label><input id="lead-company" required autoFocus maxLength={200} value={form.company_name} onChange={(event) => setForm({ ...form, company_name: event.target.value })} placeholder="e.g. Acme Manufacturing" /></div>
          <div className="field-row"><div className="field"><label htmlFor="lead-contact">Contact name</label><input id="lead-contact" value={form.contact_name} onChange={(event) => setForm({ ...form, contact_name: event.target.value })} /></div><div className="field"><label htmlFor="lead-job">Job title</label><input id="lead-job" value={form.job_title} onChange={(event) => setForm({ ...form, job_title: event.target.value })} /></div></div>
          <div className="field-row"><div className="field"><label htmlFor="lead-email">Email</label><input id="lead-email" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></div><div className="field"><label htmlFor="lead-phone">Phone</label><input id="lead-phone" type="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></div></div>
          <div className="field-row"><div className="field"><label htmlFor="lead-industry">Industry</label><input id="lead-industry" value={form.industry} onChange={(event) => setForm({ ...form, industry: event.target.value })} /></div><div className="field"><label htmlFor="lead-source">Lead source</label><select id="lead-source" value={form.source} onChange={(event) => setForm({ ...form, source: event.target.value })}>{sourceOptions.map((value) => <option key={value} value={value}>{label(value)}</option>)}</select></div></div>
        </section>
        <section className="lead-form-section"><h3>Ownership and qualification</h3><p>Make the next action explicit. Only qualified leads can be converted.</p>
          <div className="field"><label htmlFor="lead-owner">Lead owner</label><select id="lead-owner" value={form.owner_id} onChange={(event) => setForm({ ...form, owner_id: event.target.value })}><option value="">Assign to me</option>{activeUsers.map((user) => <option key={user.id} value={user.id}>{user.name}{user.employee_code ? ` · ${user.employee_code}` : ""}</option>)}</select></div>
          <div className="field-row"><div className="field"><label htmlFor="lead-lifecycle">Lifecycle status</label><select id="lead-lifecycle" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>{STATUSES.filter((value) => value !== "converted").map((value) => <option key={value} value={value}>{label(value)}</option>)}</select></div><div className="field"><label htmlFor="lead-rating">Rating</label><select id="lead-rating" value={form.rating} onChange={(event) => setForm({ ...form, rating: event.target.value })}>{["cold", "warm", "hot"].map((value) => <option key={value} value={value}>{label(value)}</option>)}</select></div></div>
          <div className="field-row"><div className="field"><label htmlFor="lead-score">Qualification score (0–100)</label><input id="lead-score" type="number" min="0" max="100" required value={form.score} onChange={(event) => setForm({ ...form, score: event.target.value })} /></div><div className="field"><label htmlFor="lead-value">Estimated value (INR)</label><input id="lead-value" type="number" min="0" step="0.01" value={form.estimated_value} onChange={(event) => setForm({ ...form, estimated_value: event.target.value })} /></div></div>
          <div className="field"><label htmlFor="lead-follow-at">Next follow-up date and time</label><input id="lead-follow-at" type="datetime-local" value={form.next_follow_up_at} onChange={(event) => setForm({ ...form, next_follow_up_at: event.target.value })} /><small className="muted">Stored as a timestamp and shown in your local time.</small></div>
          <div className="field"><label htmlFor="lead-notes">Qualification notes</label><textarea id="lead-notes" rows={5} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Needs, authority, budget, timing and important context…" /></div>
        </section>
        <div className="drawer-actions"><button type="button" className="ghost" onClick={() => setEditor(null)} disabled={saving}>Cancel</button><button type="submit" disabled={saving || !form.company_name.trim()}>{saving ? "Saving…" : editor?.mode === "edit" ? "Save qualification" : "Create lead"}</button></div>
      </form>
    </Drawer>

    <Drawer open={detail !== null} title={detail?.company_name ?? "Lead"} onClose={() => setDetail(null)} className="lead-detail-drawer">
      {detail && <div className="lead-detail">
        <div className="lead-detail-hero"><div><span className={`lead-status ${detail.status}`}>{label(detail.status)}</span><h3>{detail.contact_name || "Contact not provided"}</h3><p>{[detail.job_title, detail.email, detail.phone].filter(Boolean).join(" · ") || "Add contact details before outreach."}</p></div><div className="lead-score"><strong>{detail.score}</strong><span>Lead score</span></div></div>
        {detailLoading && <div className="lead-detail-loading"><span className="app-grid-spinner" /> Loading timeline…</div>}
        <div className="lead-facts"><div><span>Owner</span><strong>{detail.owner_name || "Unassigned"}</strong></div><div><span>Rating</span><strong>{label(detail.rating)}</strong></div><div><span>Estimated value</span><strong>{money(detail.estimated_value)}</strong></div><div><span>Source</span><strong>{label(detail.source)}</strong></div><div className={isOverdue(detail) ? "lead-overdue" : ""}><span>Next follow-up</span><strong>{when(detail.next_follow_up_at)}</strong></div><div><span>Activities</span><strong>{detail.activity_count}</strong></div></div>
        {detail.notes && <section className="lead-notes"><h3>Qualification notes</h3><p>{detail.notes}</p></section>}
        {detail.status === "converted" ? <section className="lead-converted"><CheckCircle2 size={22} /><div><h3>Conversion complete</h3><p>Converted {when(detail.converted_at)}. The original lead and its activity history remain available for audit.</p>{conversionResult?.already_converted && <small>The repeated conversion returned the existing opportunity; no duplicate was created.</small>}<div className="lead-conversion-links"><Link href={`/organizations?highlight=${detail.converted_customer_org_id}`}>Open {detail.converted_customer_name || "customer"} <ArrowRight size={14} /></Link><Link href={`/opportunities?highlight=${detail.converted_project_id}`}>Open {detail.converted_opportunity_number || "opportunity"} <ArrowRight size={14} /></Link></div></div></section> : <>
          <div className="lead-detail-actions"><button type="button" className="ghost" onClick={() => openEdit(detail)}>Edit & qualify</button><button type="button" onClick={() => openConversion(detail)} disabled={detail.status !== "qualified"} title={detail.status !== "qualified" ? "Change lifecycle status to Qualified first" : "Create or reuse a customer and create an opportunity"}>Convert to opportunity <ArrowRight size={15} /></button></div>
          {detail.status !== "qualified" && <p className="lead-qualification-hint">Qualification required: review the score, rating, value and notes, then change the lifecycle to Qualified.</p>}
          <section className="lead-activity-section"><div className="lead-section-heading"><div><h3>Activity timeline</h3><p>Calls, emails, meetings and follow-ups stay with the converted opportunity context.</p></div><span>{activities.length} events</span></div>
            <form className="lead-activity-composer" onSubmit={addActivity}>
              <div className="field-row"><div className="field"><label htmlFor="activity-kind">Activity type</label><select id="activity-kind" value={activity.kind} onChange={(event) => setActivity({ ...activity, kind: event.target.value })}>{ACTIVITY_KINDS.map((value) => <option key={value} value={value}>{label(value)}</option>)}</select></div><div className="field"><label htmlFor="activity-time">Occurred at</label><input id="activity-time" type="datetime-local" value={activity.occurred_at} onChange={(event) => setActivity({ ...activity, occurred_at: event.target.value })} /></div></div>
              <div className="field"><label htmlFor="activity-body">Activity details *</label><textarea id="activity-body" required rows={3} value={activity.body} onChange={(event) => setActivity({ ...activity, body: event.target.value })} placeholder="What happened, and what is the agreed next step?" /></div>
              <div className="field"><label htmlFor="activity-next">Next follow-up date and time{activity.kind === "follow_up" ? " *" : ""}</label><input id="activity-next" type="datetime-local" required={activity.kind === "follow_up"} value={activity.next_follow_up_at} onChange={(event) => setActivity({ ...activity, next_follow_up_at: event.target.value })} /></div>
              <div className="lead-activity-submit"><button type="submit" disabled={activitySaving || !activity.body.trim()}>{activitySaving ? "Recording…" : "Record activity"}</button></div>
            </form>
            <div className="lead-timeline">{activities.map((item) => <article className="lead-timeline-item" key={item.id}><div className={`lead-timeline-icon ${item.kind}`}><Clock3 size={14} /></div><div><div className="lead-timeline-meta"><strong>{label(item.kind)}</strong><time dateTime={item.occurred_at}>{when(item.occurred_at)}</time></div><p>{item.body}</p><small>{item.creator_name || "System"}{item.next_follow_up_at ? ` · Next: ${when(item.next_follow_up_at)}` : ""}</small></div></article>)}{!detailLoading && activities.length === 0 && <div className="lead-timeline-empty">No activities yet. Record the first outreach above.</div>}</div>
          </section>
        </>}
      </div>}
    </Drawer>

    <Drawer open={conversionLead !== null} title={`Convert ${conversionLead?.company_name ?? "lead"}`} onClose={() => { if (!conversionSaving) setConversionLead(null); }} className="lead-editor-drawer">
      {conversionLead && <form onSubmit={convert}>
        {error && <div className="error-banner" role="alert">{error}</div>}
        <div className="lead-conversion-intro"><CheckCircle2 size={20} /><div><strong>Qualified and ready</strong><p>Conversion will reuse an existing customer with the same name or create one, then create the opportunity and copy the primary contact.</p></div></div>
        <div className="field"><label htmlFor="conversion-name">Opportunity name *</label><input id="conversion-name" required autoFocus value={conversionForm.name} onChange={(event) => setConversionForm({ ...conversionForm, name: event.target.value })} /></div>
        <div className="field"><label htmlFor="conversion-customer">Existing customer (optional)</label><select id="conversion-customer" value={conversionForm.customer_org_id} onChange={(event) => setConversionForm({ ...conversionForm, customer_org_id: event.target.value })}><option value="">Match or create “{conversionLead.company_name}”</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select><small className="muted">Leave blank to match by company name or create a new customer.</small></div>
        <div className="field"><label htmlFor="conversion-salesperson">Main salesperson *</label><select id="conversion-salesperson" required value={conversionForm.salesperson_id} onChange={(event) => setConversionForm({ ...conversionForm, salesperson_id: event.target.value })}><option value="">Select salesperson…</option>{salespeople.map((user) => <option key={user.id} value={user.id}>{user.name}{user.employee_code ? ` · ${user.employee_code}` : ""}</option>)}</select>{salespeople.length === 0 && <small className="lead-danger-text">No active employee or marketing user is available for opportunity assignment.</small>}</div>
        <div className="field-row"><div className="field"><label htmlFor="conversion-segment">Segment</label><select id="conversion-segment" value={conversionForm.segment_id} onChange={(event) => setConversionForm({ ...conversionForm, segment_id: event.target.value, vertical_id: "" })}><option value="">Select segment…</option>{segments.map((node) => <option key={node.id} value={node.id}>{node.name}</option>)}</select></div><div className="field"><label htmlFor="conversion-vertical">Vertical</label><select id="conversion-vertical" value={conversionForm.vertical_id} onChange={(event) => setConversionForm({ ...conversionForm, vertical_id: event.target.value })}><option value="">Select vertical…</option>{verticals.map((node) => <option key={node.id} value={node.id}>{node.name}</option>)}</select></div></div>
        <div className="field-row"><div className="field"><label htmlFor="conversion-stage">Initial stage</label><select id="conversion-stage" value={conversionForm.stage_id} onChange={(event) => setConversionForm({ ...conversionForm, stage_id: event.target.value })}><option value="">Workspace default</option>{stages.map((stage) => <option key={stage.id} value={stage.id}>{stage.name} · {stage.percentage}%</option>)}</select></div><div className="field"><label htmlFor="conversion-close">Tentative close date</label><input id="conversion-close" type="date" value={conversionForm.tentative_close_date} onChange={(event) => setConversionForm({ ...conversionForm, tentative_close_date: event.target.value })} /></div></div>
        <div className="field"><label htmlFor="conversion-description">Opportunity description</label><textarea id="conversion-description" rows={4} value={conversionForm.description} onChange={(event) => setConversionForm({ ...conversionForm, description: event.target.value })} /></div>
        <p className="lead-conversion-warning">This action completes the lead and makes it read-only. Existing opportunity approval rules and numbering apply automatically.</p>
        <div className="drawer-actions"><button type="button" className="ghost" onClick={() => setConversionLead(null)} disabled={conversionSaving}>Cancel</button><button type="submit" disabled={conversionSaving || !conversionForm.name.trim() || !conversionForm.salesperson_id}>{conversionSaving ? "Converting…" : "Confirm conversion"}</button></div>
      </form>}
    </Drawer>
  </div>;
}
