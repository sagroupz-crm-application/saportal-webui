"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { api, badge, download, getUser } from "@/lib/api";
import type { QuotationTemplate } from "@/lib/quotationTemplates";
import AiInsights from "@/components/AiInsights";
import DealBrief from "@/components/DealBrief";
import { CustomFieldsInput, CustomFieldsView, type CustomFieldValues } from "@/components/CustomFields";
import Drawer from "@/components/Drawer";
import DataGrid from "@/components/grid/DataGrid";

type Opportunity = {
  id: string;
  customer_org_id?: string;
  customer_name?: string;
  name: string;
  description?: string;
  target_value?: number;
  tentative_close_date?: string;
  lead_source_name?: string;
  status: string;
  stage_id?: string;
  stage_name?: string;
  stage_pct?: number;
  stage_outcome?: string;
  closed_amount?: number;
  progress_pct: number;
  opportunity_number?: string;
  segment_id?: string;
  segment_name?: string;
  vertical_id?: string;
  vertical_name?: string;
  salesperson_id?: string;
  salesperson_name?: string;
  approval_status: string;
  approval_level?: string;
  approver_name?: string;
  approved_at?: string;
};

type Org = { id: string; name: string; parent_id: string | null };
type StageMaster = { id: string; name: string; percentage: number; outcome: string; is_active: boolean };
type UserOpt = { id: string; name: string; role?: string; employee_code?: string };
type Contact = { id: string; name: string; email?: string; mobile?: string; role?: string; dept?: string };
type OppDoc = { id: string; filename: string; label: string; remark?: string; uploader_name?: string; uploaded_at: string };
type StageReq = {
  id: string; project_id: string; project_name: string; requester_name?: string;
  from_stage?: string; to_stage?: string; remark?: string; closed_amount?: number;
  status: string; decider_name?: string; decided_at?: string; created_at: string;
};
type ProductNode = { id: string; name: string; level: number; parent_id: string | null; unit_price?: number | null; item_code?: string | null };
type OppItem = { id: string; item_id: string; item_name: string; item_code?: string; brand_name?: string; qty: number; unit_price: number; line_total: number };
type QuoteRow = { id: string; quote_number: string; status: string; total: number; created_at: string; template_id?: string; template_name?: string };
type Remark = { id: string; body: string; created_at: string; user_id: string; user_name: string };
type OppApproval = {
  id: string; opportunity_number: string; name: string; target_value: number;
  approval_level: string; requester_name?: string; salesperson_name?: string; created_at: string;
};
type ApprovalEvent = {
  id?: string; step_order: number; step_label?: string | null; actor_id?: string | null;
  actor_name?: string | null; action: string; remarks?: string | null; created_at: string;
};

function fmtWhen(iso?: string): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

// Indian-style compact amount: ₹1.2L, ₹3.4Cr
function inr(v?: number | null): string {
  const n = Number(v ?? 0);
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(1)} L`;
  if (n >= 1e3) return `₹${(n / 1e3).toFixed(1)}k`;
  return `₹${n.toFixed(0)}`;
}

function inrFull(v?: number | null): string {
  return `₹${Number(v ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDate(iso?: string): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

// Stage pill colored by outcome: won = green, lost = red, open = blue.
function stagePill(o: { stage_name?: string; stage_pct?: number; stage_outcome?: string }) {
  if (!o.stage_name) return "—";
  const style = o.stage_outcome === "won"
    ? { background: "#dcfce7", color: "#15803d" }
    : o.stage_outcome === "lost"
      ? { background: "#fee2e2", color: "#b91c1c" }
      : { background: "#e0e9f9", color: "#1d4ed8" };
  return <span className="badge" style={style}>{o.stage_name} · {o.stage_pct}%</span>;
}

function statusBadge(status: string) {
  if (status === "approved") return <span className="badge green">approved</span>;
  if (status === "rejected") return <span className="badge" style={{ background: "#fee2e2", color: "#b91c1c" }}>rejected</span>;
  return <span className="badge" style={{ background: "#fef3c7", color: "#b45309" }}>pending</span>;
}

function approvalBadge(o: { approval_status: string; approval_level?: string }) {
  if (o.approval_status === "pending") {
    const businessHead = ["business_head", "hierarchy_level:director"].includes(o.approval_level ?? "");
    const verticalHead = ["vertical_head", "hierarchy_level:manager"].includes(o.approval_level ?? "");
    const label = businessHead ? "Business head" : verticalHead ? "Vertical head" : (o.approval_level ?? "Configured approver").replaceAll("_", " ");
    return (
      <span className="badge" style={{ background: "#fef3c7", color: "#b45309" }} title={`${label} approval`}>
        {businessHead ? "BH approval" : verticalHead ? "VH approval" : `${label} approval`}
      </span>
    );
  }
  if (o.approval_status === "rejected") return <span className="badge" style={{ background: "#fee2e2", color: "#b91c1c" }}>rejected</span>;
  if (o.approval_status === "approved") return <span className="badge green">approved</span>;
  return <span className="badge green">auto</span>;
}

// StageStepper renders the opportunity's journey through the stage master.
function StageStepper({ stages, currentId }: { stages: StageMaster[]; currentId?: string }) {
  const sorted = [...stages].sort((a, b) => a.percentage - b.percentage);
  const idx = sorted.findIndex((s) => s.id === currentId);
  if (sorted.length === 0) return null;
  return (
    <div style={{ display: "flex", alignItems: "flex-start", marginTop: 6 }}>
      {sorted.map((s, i) => {
        const done = idx >= 0 && i < idx;
        const cur = i === idx;
        const color = cur
          ? s.outcome === "won" ? "#16a34a" : "#dc1e2e"
          : done ? "#16a34a" : "#cbd5e1";
        return (
          <div key={s.id} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", position: "relative" }}>
            {i > 0 && (
              <div style={{
                position: "absolute", top: 11, left: "-50%", width: "100%", height: 2,
                background: done || cur ? "#16a34a" : "#e2e8f0",
              }} />
            )}
            <div style={{
              width: 22, height: 22, borderRadius: "50%", zIndex: 1,
              background: done || cur ? color : "#fff",
              border: `2px solid ${color}`,
              color: "#fff", fontSize: 11, fontWeight: 700,
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              {done ? "✓" : ""}
            </div>
            <div style={{
              marginTop: 4, fontSize: 11, textAlign: "center", lineHeight: 1.25,
              fontWeight: cur ? 700 : 400, color: cur ? "#0f172a" : "#64748b",
            }}>
              {s.name}
              <div style={{ fontSize: 10, color: "#94a3b8" }}>{s.percentage}%</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

const EMPTY_CREATE = {
  name: "", customer_org_id: "", segment_id: "", vertical_id: "",
  salesperson_id: "", support_ids: [] as string[],
  tentative_close_date: "", stage_id: "", description: "",
  custom_fields: {} as CustomFieldValues,
};
const APPROVERS = ["super_admin", "hr_admin", "md", "manager", "lead"];

export default function OpportunitiesPage() {
  const me = getUser();
  const canDecide = me ? APPROVERS.includes(me.role) : false;

  const [items, setItems] = useState<Opportunity[]>([]);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [stageMaster, setStageMaster] = useState<StageMaster[]>([]);
  const [leads, setLeads] = useState<UserOpt[]>([]);
  const [salespeople, setSalespeople] = useState<UserOpt[]>([]);
  const [productNodes, setProductNodes] = useState<ProductNode[]>([]);
  const [oppApprovals, setOppApprovals] = useState<OppApproval[]>([]);
  const [requests, setRequests] = useState<StageReq[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_CREATE);

  const [detail, setDetail] = useState<Opportunity | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [docs, setDocs] = useState<OppDoc[]>([]);
  const [history, setHistory] = useState<StageReq[]>([]);
  const [approvalHistory, setApprovalHistory] = useState<ApprovalEvent[]>([]);
  const [oppItems, setOppItems] = useState<OppItem[]>([]);
  const [quotes, setQuotes] = useState<QuoteRow[]>([]);
  const [quoteTemplates, setQuoteTemplates] = useState<QuotationTemplate[]>([]);
  const [quoteTemplateID, setQuoteTemplateID] = useState("");
  const [downloadingQuote, setDownloadingQuote] = useState("");
  const [quoteCustomFields, setQuoteCustomFields] = useState<CustomFieldValues>({});
  const [remarks, setRemarks] = useState<Remark[]>([]);
  const [remarkDraft, setRemarkDraft] = useState("");
  const [itemForm, setItemForm] = useState({ vertical_id: "", brand_id: "", item_id: "", qty: "1", unit_price: "" });
  const [editItem, setEditItem] = useState<{ id: string; qty: string; unit_price: string } | null>(null);
  const [contactForm, setContactForm] = useState({ name: "", email: "", mobile: "", role: "", dept: "" });
  const [docLabel, setDocLabel] = useState("");
  const [docRemark, setDocRemark] = useState("");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [reqStageId, setReqStageId] = useState("");
  const [reqRemark, setReqRemark] = useState("");

  // List filters
  const [allUsers, setAllUsers] = useState<UserOpt[]>([]);
  const [fCustomer, setFCustomer] = useState("");
  const [fStage, setFStage] = useState("");
  const [fScope, setFScope] = useState("all");
  const [fPerson, setFPerson] = useState("");
  const highlightHandled = useRef(false);

  const segments = useMemo(() => productNodes.filter((n) => n.level === 1), [productNodes]);
  const verticals = useMemo(() => productNodes.filter((n) => n.level === 2), [productNodes]);
  const brands = useMemo(() => productNodes.filter((n) => n.level === 3), [productNodes]);
  const leafItems = useMemo(() => productNodes.filter((n) => n.level === 4), [productNodes]);

  const formVerticals = form.segment_id ? verticals.filter((v) => v.parent_id === form.segment_id) : verticals;
  const itemVerticals = itemForm.vertical_id
    ? verticals
    : detail?.vertical_id
      ? verticals.filter((v) => v.id === detail.vertical_id)
      : verticals;
  const itemBrands = itemForm.vertical_id ? brands.filter((b) => b.parent_id === itemForm.vertical_id) : brands;
  const itemLeaves = itemForm.brand_id ? leafItems.filter((i) => i.parent_id === itemForm.brand_id) : leafItems;

  async function load() {
    try {
      const params = new URLSearchParams({ limit: "200" });
      if (fCustomer) params.set("customer_org_id", fCustomer);
      if (fStage) params.set("stage_id", fStage);
      if (fScope === "user" && fPerson) params.set("user_id", fPerson);
      if (fScope === "lead" && fPerson) params.set("lead_id", fPerson);
      if (fScope === "manager" && fPerson) params.set("manager_id", fPerson);
      const res = await api<{ data: Opportunity[] }>(`/api/v1/projects?${params}`);
      setItems(res.data);
      setDetail((current) => current ? res.data.find((opportunity) => opportunity.id === current.id) ?? current : current);
      if (!highlightHandled.current) {
        highlightHandled.current = true;
        const requested = new URLSearchParams(window.location.search).get("highlight");
        const match = res.data.find((opportunity) => opportunity.id === requested);
        if (match) window.setTimeout(() => void openDetail(match), 0);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed to load");
    }
  }

  async function loadRequests() {
    try {
      const res = await api<{ data: StageReq[] }>("/api/v1/stage-requests?status=pending");
      setRequests(res.data);
    } catch { /* approval queue is optional */ }
  }

  async function loadOppApprovals() {
    try {
      const res = await api<{ data: OppApproval[] }>("/api/v1/opportunity-approvals");
      setOppApprovals(res.data);
    } catch { /* opportunity approval queue is optional */ }
  }

  useEffect(() => {
    load();
    loadRequests();
    loadOppApprovals();
    api<{ data: Org[] }>("/api/v1/organizations?kind=customer&limit=500").then((r) => setOrgs(r.data)).catch(() => {});
    api<{ data: StageMaster[] }>("/api/v1/stage-master?limit=200")
      .then((r) => setStageMaster(r.data.filter((s) => s.is_active))).catch(() => {});
    api<{ data: UserOpt[] }>("/api/v1/users?role=lead&limit=200").then((r) => setLeads(r.data)).catch(() => {});
    api<{ data: UserOpt[] }>("/api/v1/users?limit=500").then((r) => setAllUsers(r.data)).catch(() => {});
    api<{ data: ProductNode[] }>("/api/v1/products").then((r) => setProductNodes(r.data)).catch(() => {});
    api<{ data: QuotationTemplate[] }>("/api/v1/quotation-templates").then((r) => {
      const active = r.data.filter((template) => template.is_active && template.status === "active");
      setQuoteTemplates(active);
      setQuoteTemplateID(active.find((template) => template.is_default)?.id ?? active[0]?.id ?? "");
    }).catch(() => {});
    api<{ data: UserOpt[] }>("/api/v1/users?limit=500")
      .then((r) => setSalespeople(r.data.filter((u) => ["employee", "marketing_user"].includes(u.role ?? ""))))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fCustomer, fStage, fScope, fPerson]);

  const filterPeople = fScope === "lead"
    ? allUsers.filter((u) => u.role === "lead")
    : fScope === "manager"
      ? allUsers.filter((u) => ["manager", "md", "hr_admin", "super_admin"].includes(u.role ?? ""))
      : allUsers;

  async function loadHistory(projectId: string) {
    setApprovalHistory([]);
    try {
      const res = await api<{ data: StageReq[] }>(`/api/v1/stage-requests?project_id=${projectId}`);
      setHistory(res.data);
    } catch { /* stage history is best-effort */ }
    try {
      const res = await api<{ data: ApprovalEvent[] }>(`/api/v1/projects/${projectId}/approval-history`);
      setApprovalHistory(res.data);
    } catch { /* configured workflow history is best-effort */ }
  }

  async function openDetail(o: Opportunity) {
    setDetail(o);
    setReqStageId("");
    setReqRemark("");
    setHistory([]);
    setItemForm({ vertical_id: o.vertical_id ?? "", brand_id: "", item_id: "", qty: "1", unit_price: "" });
    setEditItem(null);
    setRemarks([]);
    setRemarkDraft("");
    loadHistory(o.id);
    try {
      const [c, d, i, q, r] = await Promise.all([
        api<{ data: Contact[] }>(`/api/v1/projects/${o.id}/contacts`),
        api<{ data: OppDoc[] }>(`/api/v1/projects/${o.id}/documents`),
        api<{ data: OppItem[] }>(`/api/v1/projects/${o.id}/items`),
        api<{ data: QuoteRow[] }>(`/api/v1/projects/${o.id}/quotations`),
        api<{ data: Remark[] }>(`/api/v1/projects/${o.id}/remarks`),
      ]);
      setContacts(c.data);
      setDocs(d.data);
      setOppItems(i.data);
      setQuotes(q.data);
      setRemarks(r.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed to load details");
    }
  }

  async function sendRemark(e: React.FormEvent) {
    e.preventDefault();
    if (!detail || !remarkDraft.trim()) return;
    try {
      await api(`/api/v1/projects/${detail.id}/remarks`, {
        method: "POST",
        body: JSON.stringify({ body: remarkDraft.trim() }),
      });
      setRemarkDraft("");
      await reloadRemarks(detail.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "send failed");
    }
  }

  async function reloadRemarks(projectId: string) {
    try {
      const r = await api<{ data: Remark[] }>(`/api/v1/projects/${projectId}/remarks`);
      setRemarks(r.data);
    } catch { /* best-effort */ }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await api<{ id: string; opportunity_number: string; approval_status: string }>("/api/v1/projects", {
        method: "POST",
        body: JSON.stringify({
          name: form.name,
          customer_org_id: form.customer_org_id,
          segment_id: form.segment_id || undefined,
          vertical_id: form.vertical_id || undefined,
          salesperson_id: form.salesperson_id,
          support_ids: form.support_ids.length ? form.support_ids : undefined,
          description: form.description || undefined,
          tentative_close_date: form.tentative_close_date || undefined,
          stage_id: form.stage_id || undefined,
          custom_fields: Object.keys(form.custom_fields).length ? form.custom_fields : undefined,
        }),
      });
      setShowForm(false);
      setForm(EMPTY_CREATE);
      setNotice(res.approval_status === "pending"
        ? `Opportunity ${res.opportunity_number} created — sent for approval.`
        : `Opportunity ${res.opportunity_number} created. Open it to add items, contacts and documents.`);
      load();
      loadOppApprovals();
    } catch (err) {
      setError(err instanceof Error ? err.message : "create failed");
    }
  }

  // ── Line items ──────────────────────────────────────────────────────────

  function pickItem(itemId: string) {
    const node = leafItems.find((i) => i.id === itemId);
    setItemForm((f) => ({
      ...f,
      item_id: itemId,
      unit_price: f.unit_price || (node?.unit_price != null ? String(node.unit_price) : ""),
    }));
  }

  async function addItem(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    setError(null);
    try {
      const res = await api<{ data: OppItem[]; target_value: number }>(`/api/v1/projects/${detail.id}/items`, {
        method: "POST",
        body: JSON.stringify({
          item_id: itemForm.item_id,
          qty: Number(itemForm.qty),
          unit_price: Number(itemForm.unit_price),
        }),
      });
      setOppItems(res.data);
      setDetail({ ...detail, target_value: res.target_value });
      setItemForm({ ...itemForm, item_id: "", qty: "1", unit_price: "" });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "add item failed");
    }
  }

  async function saveItemEdit() {
    if (!detail || !editItem) return;
    try {
      const res = await api<{ data: OppItem[]; target_value: number }>(`/api/v1/opportunity-items/${editItem.id}`, {
        method: "PATCH",
        body: JSON.stringify({ item_id: editItem.id, qty: Number(editItem.qty), unit_price: Number(editItem.unit_price) }),
      });
      setOppItems(res.data);
      setDetail({ ...detail, target_value: res.target_value });
      setEditItem(null);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "update failed");
    }
  }

  async function removeItem(id: string) {
    if (!detail) return;
    try {
      const res = await api<{ target_value: number }>(`/api/v1/opportunity-items/${id}`, { method: "DELETE" });
      setOppItems(oppItems.filter((i) => i.id !== id));
      setDetail({ ...detail, target_value: res.target_value });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "delete failed");
    }
  }

  const itemsTotal = oppItems.reduce((s, i) => s + i.line_total, 0);

  // ── Quotations ──────────────────────────────────────────────────────────

  async function createQuote() {
    if (!detail) return;
    setError(null);
    try {
      const res = await api<{ id: string; quote_number: string; total: number }>(`/api/v1/projects/${detail.id}/quotation`, {
        method: "POST",
        body: JSON.stringify({ custom_fields: quoteCustomFields, template_id: quoteTemplateID || null }),
      });
      setQuoteCustomFields({});
      setNotice(`Quotation ${res.quote_number} created (${inrFull(res.total)}).`);
      const q = await api<{ data: QuoteRow[] }>(`/api/v1/projects/${detail.id}/quotations`);
      setQuotes(q.data);
      reloadRemarks(detail.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "quote failed");
    }
  }

  async function downloadQuote(quote: QuoteRow) {
    setDownloadingQuote(quote.id); setError(null);
    try { await download(`/api/v1/quotations/${quote.id}/pdf`, `${quote.quote_number.replaceAll(/[^a-zA-Z0-9_-]/g, "-")}.pdf`); }
    catch (err) { setError(err instanceof Error ? err.message : "PDF download failed"); }
    finally { setDownloadingQuote(""); }
  }

  // ── Opportunity approval decisions ──────────────────────────────────────

  async function decideOpp(id: string, decision: "approved" | "rejected") {
    try {
      await api(`/api/v1/opportunity-approvals/${id}/decide`, { method: "POST", body: JSON.stringify({ decision }) });
      setNotice(`Opportunity ${decision}.`);
      loadOppApprovals();
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "decision failed");
    }
  }

  // ── Contacts / documents / stage (unchanged behaviour) ──────────────────

  async function addContact(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    try {
      await api(`/api/v1/projects/${detail.id}/contacts`, {
        method: "POST",
        body: JSON.stringify({
          name: contactForm.name,
          email: contactForm.email || undefined,
          mobile: contactForm.mobile || undefined,
          role: contactForm.role || undefined,
          dept: contactForm.dept || undefined,
        }),
      });
      setContactForm({ name: "", email: "", mobile: "", role: "", dept: "" });
      const c = await api<{ data: Contact[] }>(`/api/v1/projects/${detail.id}/contacts`);
      setContacts(c.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "add contact failed");
    }
  }

  async function removeContact(id: string) {
    if (!detail) return;
    try {
      await api(`/api/v1/contacts/${id}`, { method: "DELETE" });
      setContacts(contacts.filter((c) => c.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "delete failed");
    }
  }

  async function uploadDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!detail || !docFile) return;
    setUploading(true);
    setError(null);
    try {
      const sign = await api<{ upload_url: string }>(`/api/v1/projects/${detail.id}/documents/sign-url`, {
        method: "POST",
        body: JSON.stringify({
          filename: docFile.name,
          label: docLabel || "other",
          remark: docRemark || undefined,
          content_type: docFile.type,
          size_bytes: docFile.size,
        }),
      });
      const put = await fetch(sign.upload_url, { method: "PUT", body: docFile, headers: { "Content-Type": docFile.type } });
      if (!put.ok) throw new Error(`upload failed: HTTP ${put.status}`);
      setDocFile(null);
      setDocLabel("");
      setDocRemark("");
      const d = await api<{ data: OppDoc[] }>(`/api/v1/projects/${detail.id}/documents`);
      setDocs(d.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function downloadDoc(id: string) {
    try {
      const res = await api<{ download_url: string }>(`/api/v1/opportunity-documents/${id}`);
      window.open(res.download_url, "_blank");
    } catch (err) {
      setError(err instanceof Error ? err.message : "download failed");
    }
  }

  async function removeDoc(id: string) {
    if (!detail) return;
    try {
      await api(`/api/v1/opportunity-documents/${id}`, { method: "DELETE" });
      setDocs(docs.filter((d) => d.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "delete failed");
    }
  }

  async function requestStage(e: React.FormEvent) {
    e.preventDefault();
    if (!detail || !reqStageId) return;
    try {
      await api(`/api/v1/projects/${detail.id}/stage-request`, {
        method: "POST",
        body: JSON.stringify({ to_stage_id: reqStageId, remark: reqRemark || undefined }),
      });
      setNotice("Stage change sent for lead approval.");
      setReqStageId("");
      setReqRemark("");
      loadRequests();
      loadHistory(detail.id);
      reloadRemarks(detail.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "request failed");
    }
  }

  async function decide(id: string, decision: "approved" | "rejected") {
    try {
      await api(`/api/v1/stage-requests/${id}/decide`, { method: "POST", body: JSON.stringify({ decision }) });
      setNotice(`Stage change ${decision}.`);
      loadRequests();
      load();
      if (detail) {
        loadHistory(detail.id);
        reloadRemarks(detail.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "decision failed");
    }
  }

  return (
    <>
      <h1>Opportunities &amp; Stages</h1>
      {error && <p className="error">{error}</p>}
      {notice && <p className="badge green" style={{ marginBottom: 12 }}>{notice}</p>}

      {canDecide && oppApprovals.length > 0 && (
        <div style={{ marginBottom: 20 }}>
          <h2 style={{ fontSize: 15 }}>Opportunity value approvals pending</h2>
          <DataGrid label="Opportunity value approvals" rows={oppApprovals} rowKey={(a) => a.id} showToolbar enterpriseFeatures columns={[
            { key: "opportunity_number", header: "Number", minWidth: 165, render: (a) => <code>{a.opportunity_number}</code> },
            { key: "name", header: "Opportunity", minWidth: 220 }, { key: "target_value", header: "Value", aggFunc: "sum", render: (a) => inrFull(a.target_value) },
            { key: "approval_level", header: "Band", minWidth: 190, render: (a) => a.approval_level === "business_head" ? "Business head (>5L)" : "Vertical head (3–5L)" },
            { key: "requester_name", header: "Created by", render: (a) => a.requester_name ?? "—" },
            { key: "salesperson_name", header: "Salesperson", render: (a) => a.salesperson_name ?? "—" },
            { key: "actions", header: "Actions", sortable: false, filter: false, minWidth: 175, render: (a) => <><button className="small" onClick={() => decideOpp(a.id, "approved")}>Approve</button> <button className="small danger" onClick={() => decideOpp(a.id, "rejected")}>Reject</button></> },
          ]} />
        </div>
      )}

      {canDecide && requests.length > 0 && (
        <div style={{ marginBottom: 20 }}>
          <h2 style={{ fontSize: 15 }}>Stage approvals pending</h2>
          <DataGrid label="Stage change approvals" rows={requests} rowKey={(r) => r.id} showToolbar enterpriseFeatures columns={[
            { key: "project_name", header: "Opportunity", minWidth: 220 }, { key: "requester_name", header: "Requested by", render: (r) => r.requester_name ?? "—" },
            { key: "from_stage", header: "From → To", minWidth: 190, render: (r) => <>{r.from_stage ?? "—"} → <b>{r.to_stage ?? "—"}</b></> },
            { key: "remark", header: "Remark", minWidth: 220, render: (r) => r.remark ?? "—" },
            { key: "actions", header: "Actions", sortable: false, filter: false, minWidth: 175, render: (r) => <><button className="small" onClick={() => decide(r.id, "approved")}>Approve</button> <button className="small danger" onClick={() => decide(r.id, "rejected")}>Reject</button></> },
          ]} />
        </div>
      )}

      <div className="toolbar">
        <span className="muted">Customer is picked from Sales → Customers. The opportunity number is generated automatically; value above ₹3L needs approval.</span>
        <button onClick={() => setShowForm(true)}>+ New opportunity</button>
      </div>

      {/* Filters: customer, stage, and person scope */}
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
        <select value={fCustomer} onChange={(e) => setFCustomer(e.target.value)} style={{ maxWidth: 200 }}>
          <option value="">All customers</option>
          {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
        <select value={fStage} onChange={(e) => setFStage(e.target.value)} style={{ maxWidth: 180 }}>
          <option value="">All stages</option>
          {stageMaster.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.percentage}%)</option>)}
        </select>
        <select value={fScope} onChange={(e) => { setFScope(e.target.value); setFPerson(""); }} style={{ maxWidth: 160 }}>
          <option value="all">Everyone</option>
          <option value="user">User wise</option>
          <option value="lead">Lead&apos;s team</option>
          <option value="manager">Manager&apos;s teams</option>
        </select>
        {fScope !== "all" && (
          <select value={fPerson} onChange={(e) => setFPerson(e.target.value)} style={{ maxWidth: 200 }}>
            <option value="">Select person…</option>
            {filterPeople.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        )}
        {(fCustomer || fStage || fPerson) && (
          <button className="small ghost" onClick={() => { setFCustomer(""); setFStage(""); setFScope("all"); setFPerson(""); }}>
            Clear
          </button>
        )}
      </div>

      <DataGrid label="Sales opportunities" rows={items} rowKey={(o) => o.id} showToolbar enterpriseFeatures enableCharts pagination={items.length > 25} onRowClick={openDetail} empty={!(fCustomer || fStage || fScope !== "all" || fPerson) ? <div style={{ display: "grid", gap: 10, justifyItems: "center" }}><div style={{ fontSize: 15, fontWeight: 600 }}>No opportunities yet</div><div className="muted" style={{ fontSize: 13, maxWidth: 580 }}>Create your first opportunity to start the pipeline — pick a customer from Sales → Customers, assign a salesperson and set the target value.</div><button onClick={() => setShowForm(true)}>+ Create your first opportunity</button></div> : "No opportunities match the filters."} columns={[
        { key: "opportunity_number", header: "Number", minWidth: 180, render: (o) => <code>{o.opportunity_number ?? "—"}</code> },
        { key: "name", header: "Opportunity", minWidth: 230, render: (o) => <b>{o.name}</b> },
        { key: "customer_name", header: "Customer", minWidth: 190, render: (o) => o.customer_name ?? "—" },
        { key: "stage_name", header: "Stage", minWidth: 170, render: (o) => stagePill(o) },
        { key: "target_value", header: "Target", minWidth: 150, aggFunc: "sum", render: (o) => <>{o.target_value != null ? inr(o.target_value) : "—"}{o.stage_outcome === "won" && o.closed_amount != null && <><br /><span className="badge green" style={{ marginTop: 3, display: "inline-block" }}>Won {inr(o.closed_amount)}</span></>}</> },
        { key: "approval_status", header: "Approval", minWidth: 160, render: (o) => approvalBadge(o) },
        { key: "tentative_close_date", header: "Tentative close", minWidth: 175, render: (o) => { const overdue = !!o.tentative_close_date && o.stage_outcome !== "won" && o.stage_outcome !== "lost" && new Date(o.tentative_close_date) < new Date(); return <span style={overdue ? { color: "#dc1e2e", fontWeight: 600 } : undefined}>{fmtDate(o.tentative_close_date)}{overdue ? " · overdue" : ""}</span>; } },
        { key: "salesperson_name", header: "Salesperson", minWidth: 180, value: (o) => o.salesperson_name ?? o.lead_source_name, render: (o) => o.salesperson_name ?? o.lead_source_name ?? "—" },
        { key: "actions", header: "Actions", sortable: false, filter: false, render: (o) => <button className="small ghost" onClick={() => openDetail(o)}>Open</button> },
      ]} />

      {/* ── Create ── */}
      <Drawer open={showForm} title="New opportunity" onClose={() => setShowForm(false)}>
        <form onSubmit={create}>
          <div className="field">
            <label>Opportunity name</label>
            <input placeholder="e.g. L&T — Pump supply Q3" value={form.name} required onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="field">
            <label>Customer</label>
            <select value={form.customer_org_id} required onChange={(e) => setForm({ ...form, customer_org_id: e.target.value })}>
              <option value="">Select customer…</option>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </div>
          <div className="field-row">
            <div className="field">
              <label>Segment</label>
              <select value={form.segment_id} onChange={(e) => setForm({ ...form, segment_id: e.target.value, vertical_id: "" })}>
                <option value="">Select segment…</option>
                {segments.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Vertical</label>
              <select value={form.vertical_id} onChange={(e) => setForm({ ...form, vertical_id: e.target.value })}>
                <option value="">Select vertical…</option>
                {formVerticals.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </div>
          </div>
          <div className="field">
            <label>Main salesperson *</label>
            <select value={form.salesperson_id} required onChange={(e) => setForm({ ...form, salesperson_id: e.target.value })}>
              <option value="">Select salesperson…</option>
              {salespeople.map((u) => (
                <option key={u.id} value={u.id}>{u.name}{u.employee_code ? ` (${u.employee_code})` : ""}</option>
              ))}
            </select>
            <p className="muted">Their employee code goes into the opportunity number (O-EMP-FY-SA-SEG-NNNN).</p>
          </div>
          <div className="field">
            <label>Additional salespeople (any number)</label>
            <div style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: "8px 12px", maxHeight: 110, overflowY: "auto" }}>
              {salespeople.filter((u) => u.id !== form.salesperson_id).length === 0 && <span className="muted">No other salespeople</span>}
              {salespeople.filter((u) => u.id !== form.salesperson_id).map((u) => (
                <label key={u.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "3px 0", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={form.support_ids.includes(u.id)}
                    onChange={() => {
                      if (form.support_ids.includes(u.id)) {
                        setForm({ ...form, support_ids: form.support_ids.filter((x) => x !== u.id) });
                      } else {
                        setForm({ ...form, support_ids: [...form.support_ids, u.id] });
                      }
                    }}
                  />
                  <span>{u.name}{u.employee_code ? ` (${u.employee_code})` : ""}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label>Tentative closing date</label>
              <input type="date" value={form.tentative_close_date} onChange={(e) => setForm({ ...form, tentative_close_date: e.target.value })} />
            </div>
            <div className="field">
              <label>Stage</label>
              <select value={form.stage_id} onChange={(e) => setForm({ ...form, stage_id: e.target.value })}>
                <option value="">Select stage…</option>
                {stageMaster.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.percentage}%)</option>)}
              </select>
            </div>
          </div>
          <div className="field">
            <label>Description</label>
            <textarea rows={3} placeholder="About this opportunity" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <CustomFieldsInput
            entity="opportunity"
            value={form.custom_fields}
            onChange={(v) => setForm({ ...form, custom_fields: v })}
          />
          <p className="muted">The target value is the sum of the items you add after creating — the approval matrix applies automatically (under ₹3L auto, ₹3–5L vertical head, above ₹5L business head).</p>
          <div className="drawer-actions">
            <button type="button" className="ghost" onClick={() => setShowForm(false)}>Cancel</button>
            <button type="submit">Create opportunity</button>
          </div>
        </form>
      </Drawer>

      {/* ── Detail ── */}
      <Drawer open={detail !== null} title={detail ? detail.name : ""} onClose={() => setDetail(null)}>
        {detail && (
          <div style={{ display: "grid", gap: 20 }}>
            <div>
              <div className="muted" style={{ fontSize: 12, fontWeight: 600, textTransform: "uppercase" }}>Stage progress</div>
              <StageStepper stages={stageMaster} currentId={detail.stage_id} />
            </div>

            <AiInsights opportunityId={detail.id} />
            <DealBrief opportunityId={detail.id} />

            <div>
              <div className="muted" style={{ fontSize: 12, fontWeight: 600, textTransform: "uppercase" }}>Details</div>
              <p style={{ margin: "6px 0 0" }}>
                {detail.opportunity_number && <>Number: <b style={{ fontFamily: "monospace" }}>{detail.opportunity_number}</b><br /></>}
                {detail.customer_name && <>Customer: <b>{detail.customer_name}</b><br /></>}
                {detail.segment_name && <>Segment: {detail.segment_name}{detail.vertical_name ? ` / ${detail.vertical_name}` : ""}<br /></>}
                Stage: {stagePill(detail)}<br />
                {detail.target_value != null && <>Target: {inrFull(detail.target_value)}<br /></>}
                Approval: {approvalBadge(detail)}
                {detail.approver_name && detail.approval_status === "pending" && <> — waiting on {detail.approver_name}</>}<br />
                {detail.salesperson_name && <>Salesperson: {detail.salesperson_name}<br /></>}
                {detail.stage_outcome === "won" && detail.closed_amount != null && (
                  <>Closed (won): <span className="badge green">{inr(detail.closed_amount)}</span><br /></>
                )}
                {detail.tentative_close_date && <>Tentative close: {fmtDate(detail.tentative_close_date)}<br /></>}
                Lead source: {detail.lead_source_name ?? "—"}
              </p>
              {detail.description && <p className="muted">{detail.description}</p>}
              {(detail as unknown as { custom_fields?: CustomFieldValues }).custom_fields && (
                <div style={{ marginTop: 8 }}>
                  <CustomFieldsView
                    entity="opportunity"
                    values={(detail as unknown as { custom_fields?: CustomFieldValues }).custom_fields}
                  />
                </div>
              )}
            </div>

            {/* ── Chat-style history: remarks + stage/approval/quote events ── */}
            <div>
              <div className="muted" style={{ fontSize: 12, fontWeight: 600, textTransform: "uppercase", marginBottom: 6 }}>
                History &amp; discussion
              </div>
              <div style={{
                border: "1px solid #e2e8f0", borderRadius: 12, background: "#f8fafc",
                padding: 12, maxHeight: 320, overflowY: "auto", display: "grid", gap: 10,
              }}>
                {remarks.length === 0 && <span className="muted" style={{ fontSize: 12 }}>No history yet — post an update below.</span>}
                {remarks.map((m) => {
                  const mine = me?.id === m.user_id;
                  const systemLine = /^(Requested stage change|Stage change to|Value approval|Quotation )/.test(m.body);
                  return (
                    <div key={m.id} style={{ display: "flex", justifyContent: mine ? "flex-end" : "flex-start" }}>
                      <div style={{
                        maxWidth: "85%", borderRadius: 12, padding: "8px 12px", fontSize: 13,
                        background: systemLine ? "#fff7ed" : mine ? "#4338ca" : "#fff",
                        color: systemLine ? "#9a3412" : mine ? "#fff" : "#0f172a",
                        border: systemLine ? "1px dashed #fdba74" : mine ? "none" : "1px solid #e2e8f0",
                      }}>
                        <div style={{ fontSize: 11, opacity: 0.75, marginBottom: 2 }}>
                          {systemLine ? "system" : m.user_name} · {fmtWhen(m.created_at)}
                        </div>
                        <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.4 }}>{m.body}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
              <form onSubmit={sendRemark} style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <input
                  placeholder="Write an update, note, or follow-up…"
                  value={remarkDraft}
                  onChange={(e) => setRemarkDraft(e.target.value)}
                  style={{ flex: 1 }}
                />
                <button type="submit" className="small" disabled={!remarkDraft.trim()}>Send</button>
              </form>
              <p className="muted" style={{ margin: "4px 0 0" }}>Stage changes, approvals and quotations are logged here automatically.</p>
            </div>

            {/* ── Items: qty x price, drives the target value ── */}
            <div>
              <div className="muted" style={{ fontSize: 12, fontWeight: 600, textTransform: "uppercase", marginBottom: 6 }}>
                Items &amp; value
              </div>
              {oppItems.length > 0 && <>
                <DataGrid label="Opportunity items" rows={oppItems} rowKey={(it) => it.id} compact autoHeight columns={[
                  { key: "item_name", header: "Item", minWidth: 200, render: (it) => <>{it.item_name}{it.brand_name && <span className="muted" style={{ fontSize: 11 }}> · {it.brand_name}</span>}</> },
                  { key: "item_code", header: "Code", render: (it) => <code className="muted">{it.item_code ?? "—"}</code> },
                  { key: "qty", header: "Qty", aggFunc: "sum", render: (it) => editItem?.id === it.id ? <input aria-label={`Quantity for ${it.item_name}`} type="number" min="0" step="0.01" style={{ width: 80 }} value={editItem.qty} onChange={(e) => setEditItem({ ...editItem, qty: e.target.value })} /> : it.qty },
                  { key: "unit_price", header: "Price / nos", aggFunc: "sum", render: (it) => editItem?.id === it.id ? <input aria-label={`Unit price for ${it.item_name}`} type="number" min="0" step="0.01" style={{ width: 110 }} value={editItem.unit_price} onChange={(e) => setEditItem({ ...editItem, unit_price: e.target.value })} /> : inrFull(it.unit_price) },
                  { key: "line_total", header: "Total", aggFunc: "sum", render: (it) => <b>{inrFull(it.line_total)}</b> },
                  { key: "actions", header: "Actions", sortable: false, filter: false, minWidth: 155, render: (it) => editItem?.id === it.id ? <><button className="small" onClick={saveItemEdit}>Save</button> <button className="small ghost" onClick={() => setEditItem(null)}>Cancel</button></> : <><button className="small ghost" onClick={() => setEditItem({ id: it.id, qty: String(it.qty), unit_price: String(it.unit_price) })}>Edit</button> <button aria-label={`Remove ${it.item_name}`} className="small danger" onClick={() => removeItem(it.id)}>✕</button></> },
                ]} />
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 24, marginTop: 10 }}><b>Target value (sum of items)</b><b>{inrFull(itemsTotal)}</b></div>
              </>}
              <form onSubmit={addItem} style={{ marginTop: 8 }}>
                <div className="field-row">
                  <div className="field">
                    <label>Vertical</label>
                    <select value={itemForm.vertical_id} onChange={(e) => setItemForm({ vertical_id: e.target.value, brand_id: "", item_id: "", qty: itemForm.qty, unit_price: itemForm.unit_price })}>
                      <option value="">Any vertical</option>
                      {itemVerticals.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                    </select>
                  </div>
                  <div className="field">
                    <label>Brand</label>
                    <select value={itemForm.brand_id} onChange={(e) => setItemForm({ ...itemForm, brand_id: e.target.value, item_id: "" })}>
                      <option value="">Select brand…</option>
                      {itemBrands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                  </div>
                </div>
                <div className="field-row">
                  <div className="field">
                    <label>Item</label>
                    <select value={itemForm.item_id} required onChange={(e) => pickItem(e.target.value)}>
                      <option value="">Select item…</option>
                      {itemLeaves.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name}{i.item_code ? ` (${i.item_code})` : ""}{i.unit_price != null ? ` — ₹${i.unit_price}` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Qty (nos)</label>
                    <input type="number" min="0" step="0.01" required value={itemForm.qty} onChange={(e) => setItemForm({ ...itemForm, qty: e.target.value })} />
                  </div>
                  <div className="field">
                    <label>Price per nos (₹)</label>
                    <input type="number" min="0" step="0.01" required value={itemForm.unit_price} onChange={(e) => setItemForm({ ...itemForm, unit_price: e.target.value })} />
                  </div>
                </div>
                {itemForm.item_id && itemForm.qty && itemForm.unit_price && (
                  <p className="muted" style={{ margin: "4px 0 8px" }}>
                    Line total: <b>{inrFull(Number(itemForm.qty) * Number(itemForm.unit_price))}</b>
                  </p>
                )}
                <button type="submit" className="small">+ Add item</button>
              </form>
            </div>

            {/* ── Quotations ── */}
            <div>
              <CustomFieldsInput entity="quotation" value={quoteCustomFields} onChange={setQuoteCustomFields} />
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
                <div className="muted" style={{ fontSize: 12, fontWeight: 600, textTransform: "uppercase" }}>Quotations</div>
                <span style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8 }}>
                  <select aria-label="Quotation template" value={quoteTemplateID} onChange={(e) => setQuoteTemplateID(e.target.value)} disabled={quoteTemplates.length === 0}>
                    {quoteTemplates.length === 0 && <option value="">Default template</option>}
                    {quoteTemplates.map((template) => <option key={template.id} value={template.id}>{template.name} · v{template.version}{template.is_default ? " · default" : ""}</option>)}
                  </select>
                  <button className="small" onClick={createQuote} disabled={oppItems.length === 0} title={oppItems.length === 0 ? "Add items first" : "Create an immutable item and template snapshot"}>Create quote</button>
                </span>
              </div>
              <p className="muted" style={{ margin: "0 0 8px", fontSize: 11 }}>The selected template, items and prices are frozen on the new quotation. Later template edits do not change it.</p>
              {quotes.length === 0 ? (
                <p className="muted" style={{ margin: 0 }}>No quotations yet. Add items, choose a template, then create a quote.</p>
              ) : (
                <DataGrid label="Opportunity quotations" rows={quotes} rowKey={(q) => q.id} compact autoHeight columns={[
                  { key: "quote_number", header: "Quote #", minWidth: 180, render: (q) => <code>{q.quote_number}</code> },
                  { key: "template_name", header: "Template", minWidth: 190, render: (q) => <span className="muted">{q.template_name ?? "Standard quotation"}</span> },
                  { key: "status", header: "Status", render: (q) => <span className={`badge ${q.status === "accepted" ? "green" : "gray"}`}>{q.status}</span> },
                  { key: "total", header: "Total", aggFunc: "sum", render: (q) => inrFull(q.total) },
                  { key: "created_at", header: "Created", minWidth: 150, render: (q) => <span className="muted">{fmtDate(q.created_at)}</span> },
                  { key: "actions", header: "Actions", sortable: false, filter: false, minWidth: 155, render: (q) => <div style={{ display: "flex", gap: 5 }}><button className="small ghost" onClick={() => window.open(`/quote/${q.id}`, "_blank")}>View</button><button className="small ghost" disabled={downloadingQuote === q.id} onClick={() => void downloadQuote(q)}>{downloadingQuote === q.id ? "Preparing…" : "PDF"}</button></div> },
                ]} />
              )}
            </div>

            <div>
              <div className="muted" style={{ fontSize: 12, fontWeight: 600, textTransform: "uppercase", marginBottom: 6 }}>Stage history</div>
              {history.length === 0 ? (
                <p className="muted" style={{ margin: 0 }}>No stage changes yet.</p>
              ) : (
                <div style={{ display: "grid", gap: 8 }}>
                  {history.map((h) => (
                    <div key={h.id} style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: "8px 12px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span>{h.from_stage ?? "—"} → <b>{h.to_stage ?? "—"}</b></span>
                        {statusBadge(h.status)}
                        {h.closed_amount != null && h.status === "approved" && (
                          <span className="muted" style={{ fontSize: 12 }}>closed at ₹{Number(h.closed_amount).toLocaleString("en-IN")}</span>
                        )}
                        {h.status === "pending" && canDecide && (
                          <span style={{ marginLeft: "auto", whiteSpace: "nowrap" }}>
                            <button className="small" onClick={() => decide(h.id, "approved")}>Approve</button>{" "}
                            <button className="small danger" onClick={() => decide(h.id, "rejected")}>Reject</button>
                          </span>
                        )}
                      </div>
                      <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                        {h.requester_name ?? "—"} · {fmtWhen(h.created_at)}
                        {h.status !== "pending" && <> · {h.status} by {h.decider_name ?? "—"} · {fmtWhen(h.decided_at)}</>}
                      </div>
                      {h.remark && <div style={{ fontSize: 12, marginTop: 2 }}>{h.remark}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="muted" style={{ fontSize: 12, fontWeight: 600, textTransform: "uppercase", marginBottom: 6 }}>Approval audit trail</div>
              {approvalHistory.length === 0 ? (
                <p className="muted" style={{ margin: 0 }}>No configured workflow decisions recorded yet.</p>
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {approvalHistory.map((event, index) => (
                    <div key={event.id ?? index} style={{ borderLeft: "2px solid #94a3b8", paddingLeft: 12 }}>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>
                        {event.step_label || `Workflow step ${event.step_order}`} · <span className={`badge ${badge(event.action)}`}>{event.action}</span>
                      </div>
                      <div className="muted" style={{ fontSize: 12 }}>{event.actor_name || "System"} · {fmtWhen(event.created_at)}</div>
                      {event.remarks && <div style={{ fontSize: 12, marginTop: 3 }}>{event.remarks}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="muted" style={{ fontSize: 12, fontWeight: 600, textTransform: "uppercase", marginBottom: 6 }}>Contact persons</div>
              {contacts.length > 0 && <DataGrid label="Opportunity contacts" rows={contacts} rowKey={(c) => c.id} compact autoHeight columns={[
                { key: "name", header: "Name", minWidth: 170 }, { key: "role", header: "Role", render: (c) => c.role ?? "—" }, { key: "dept", header: "Dept", render: (c) => c.dept ?? "—" },
                { key: "email", header: "Email", minWidth: 190, render: (c) => c.email ?? "—" }, { key: "mobile", header: "Mobile", minWidth: 150, render: (c) => c.mobile ?? "—" },
                { key: "actions", header: "Actions", sortable: false, filter: false, render: (c) => <button aria-label={`Remove ${c.name}`} className="small danger" onClick={() => removeContact(c.id)}>✕</button> },
              ]} />}
              <form onSubmit={addContact} style={{ marginTop: 8 }}>
                <div className="field-row">
                  <div className="field"><label>Name</label><input value={contactForm.name} required onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })} /></div>
                  <div className="field"><label>Role</label><input placeholder="Decision maker" value={contactForm.role} onChange={(e) => setContactForm({ ...contactForm, role: e.target.value })} /></div>
                  <div className="field"><label>Dept</label><input value={contactForm.dept} onChange={(e) => setContactForm({ ...contactForm, dept: e.target.value })} /></div>
                </div>
                <div className="field-row">
                  <div className="field"><label>Email</label><input type="email" value={contactForm.email} onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })} /></div>
                  <div className="field"><label>Mobile</label><input value={contactForm.mobile} onChange={(e) => setContactForm({ ...contactForm, mobile: e.target.value })} /></div>
                </div>
                <button type="submit" className="small">+ Add contact</button>
              </form>
            </div>

            <div>
              <div className="muted" style={{ fontSize: 12, fontWeight: 600, textTransform: "uppercase", marginBottom: 6 }}>Documents</div>
              {docs.length > 0 && <DataGrid label="Opportunity documents" rows={docs} rowKey={(d) => d.id} compact autoHeight columns={[
                { key: "filename", header: "File", minWidth: 220 }, { key: "label", header: "Label", render: (d) => <span className="badge gray">{d.label}</span> },
                { key: "remark", header: "Remark", minWidth: 200, render: (d) => d.remark ?? "—" }, { key: "uploader_name", header: "By", minWidth: 170, render: (d) => d.uploader_name ?? "—" },
                { key: "actions", header: "Actions", sortable: false, filter: false, minWidth: 140, render: (d) => <><button className="small ghost" onClick={() => downloadDoc(d.id)}>View</button> <button aria-label={`Remove ${d.filename}`} className="small danger" onClick={() => removeDoc(d.id)}>✕</button></> },
              ]} />}
              <form onSubmit={uploadDoc} style={{ marginTop: 8 }}>
                <div className="field-row">
                  <div className="field"><label>Label</label><input placeholder="Invoice, quotation, PO, ID card…" value={docLabel} onChange={(e) => setDocLabel(e.target.value)} /></div>
                  <div className="field"><label>Remark</label><input value={docRemark} onChange={(e) => setDocRemark(e.target.value)} /></div>
                </div>
                <div className="field">
                  <label>File</label>
                  <input type="file" onChange={(e) => setDocFile(e.target.files?.[0] ?? null)} />
                </div>
                <button type="submit" className="small" disabled={!docFile || uploading}>{uploading ? "Uploading…" : "Upload document"}</button>
              </form>
            </div>

            <div>
              <div className="muted" style={{ fontSize: 12, fontWeight: 600, textTransform: "uppercase", marginBottom: 6 }}>Request stage change</div>
              {history.some((h) => h.status === "pending") ? (
                <p className="muted" style={{ margin: 0 }}>
                  A stage change is awaiting approval{canDecide ? " — you can decide it in the Stage history above." : " — your lead will review it."}
                </p>
              ) : (
              <form onSubmit={requestStage}>
                <div className="field-row">
                  <div className="field">
                    <label>Move to stage</label>
                    <select value={reqStageId} required onChange={(e) => setReqStageId(e.target.value)}>
                      <option value="">Select stage…</option>
                      {stageMaster.filter((s) => s.id !== detail.stage_id).map((s) => (
                        <option key={s.id} value={s.id}>{s.name} ({s.percentage}%)</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Remark</label>
                    <input placeholder="e.g. quotation submitted" value={reqRemark} onChange={(e) => setReqRemark(e.target.value)} />
                  </div>
                </div>
                <button type="submit" className="small">Send for approval</button>
                <p className="muted">The stage moves after your lead approves.</p>
              </form>
              )}
            </div>
          </div>
        )}
      </Drawer>
    </>
  );
}
