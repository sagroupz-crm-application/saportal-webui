"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Building2, CheckSquare2, ChevronRight, ContactRound, FileText, HandCoins, RefreshCw, Search, UsersRound } from "lucide-react";
import { api, badge } from "@/lib/api";
import DataGrid from "@/components/grid/DataGrid";
import { accountMetrics, dedupeContacts, mapLimit, money, titleCase, type AccountContact, type AccountQuotation, type AccountRemark, type Customer, type Opportunity } from "@/lib/accounts";
import { formatDateTime, type BeatTask } from "@/lib/beat";
import type { SalesOrder } from "@/lib/operations";
import "./accounts.css";

type Tab = "overview" | "opportunities" | "contacts" | "quotations" | "orders" | "activity";
type ContactDTO = Omit<AccountContact, "project_name">;
type QuotationDTO = Omit<AccountQuotation, "project_id" | "project_name">;
type RemarkDTO = Omit<AccountRemark, "project_id" | "project_name">;
type Activity = { id: string; kind: string; title: string; body: string; at: string; href: string };

const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "opportunities", label: "Opportunities" },
  { id: "contacts", label: "Contacts" },
  { id: "quotations", label: "Quotations" },
  { id: "orders", label: "Orders" },
  { id: "activity", label: "Activity & Tasks" },
];

function when(value?: string) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function addressOf(customer: Customer) {
  return typeof customer.settings?.address === "string" ? customer.settings.address : "";
}

function statusPill(value: string) {
  const success = ["active", "approved", "auto", "paid", "completed", "done"].includes(value);
  const warning = ["pending", "partial", "in_progress", "confirmed", "dispatched"].includes(value);
  return <span className={`badge ${success ? "green" : warning ? "amber" : value === "rejected" || value === "cancelled" ? "red" : "gray"}`}>{titleCase(value)}</span>;
}

export default function AccountsPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<Tab>("overview");
  const [loadingCustomers, setLoadingCustomers] = useState(true);
  const [loadingAccount, setLoadingAccount] = useState(false);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [failures, setFailures] = useState<string[]>([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [tasks, setTasks] = useState<BeatTask[]>([]);
  const [contacts, setContacts] = useState<AccountContact[]>([]);
  const [quotations, setQuotations] = useState<AccountQuotation[]>([]);
  const [remarks, setRemarks] = useState<AccountRemark[]>([]);

  useEffect(() => {
    let live = true;
    setLoadingCustomers(true);
    api<{ data: Customer[] }>("/api/v1/organizations?kind=customer&limit=500")
      .then((response) => {
        if (!live) return;
        setCustomers(response.data);
        const requested = new URLSearchParams(window.location.search).get("customer");
        setSelectedId(requested ?? response.data[0]?.id ?? "");
        setLoadError("");
      })
      .catch((cause) => { if (live) setLoadError(cause instanceof Error ? cause.message : "Could not load customers."); })
      .finally(() => { if (live) setLoadingCustomers(false); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!selectedId || !customers.length) return;
    let live = true;
    const selectedCustomer = customers.find((customer) => customer.id === selectedId);
    if (!selectedCustomer) {
      setFailures(["The requested customer was not found or is not accessible in this workspace."]);
      setLoadingAccount(false);
      return;
    }

    setLoadingAccount(true);
    setLoadingDetails(false);
    setFailures([]);
    setLoadError("");
    setOpportunities([]);
    setOrders([]);
    setTasks([]);
    setContacts([]);
    setQuotations([]);
    setRemarks([]);

    const load = async () => {
      const params = new URLSearchParams({ customer_org_id: selectedId, limit: "200" });
      const [opportunityResult, orderResult, taskResult] = await Promise.allSettled([
        api<{ data: Opportunity[] }>(`/api/v1/projects?${params}`),
        api<{ data: SalesOrder[] }>(`/api/v1/orders?${params}`),
        api<{ data: BeatTask[] }>(`/api/v1/beat-tasks?customer_org_id=${encodeURIComponent(selectedId)}`),
      ]);
      if (!live) return;

      const problems: string[] = [];
      let accountOpportunities: Opportunity[] = [];
      if (opportunityResult.status === "fulfilled") {
        accountOpportunities = opportunityResult.value.data;
        setOpportunities(accountOpportunities);
      } else problems.push(`Opportunities: ${opportunityResult.reason instanceof Error ? opportunityResult.reason.message : "Unavailable"}`);
      if (orderResult.status === "fulfilled") setOrders(orderResult.value.data);
      else problems.push(`Orders: ${orderResult.reason instanceof Error ? orderResult.reason.message : "Unavailable"}`);
      if (taskResult.status === "fulfilled") setTasks(taskResult.value.data);
      else problems.push(`Collaborative tasks: ${taskResult.reason instanceof Error ? taskResult.reason.message : "Unavailable"}`);
      setFailures(problems);
      setLoadingAccount(false);

      if (opportunityResult.status !== "fulfilled") return;
      setLoadingDetails(accountOpportunities.length > 0);
      const details = await mapLimit(accountOpportunities, 4, async (opportunity) => {
        const [contactResult, quotationResult, remarkResult] = await Promise.allSettled([
          api<{ data: ContactDTO[] }>(`/api/v1/projects/${opportunity.id}/contacts`),
          api<{ data: QuotationDTO[] }>(`/api/v1/projects/${opportunity.id}/quotations`),
          api<{ data: RemarkDTO[] }>(`/api/v1/projects/${opportunity.id}/remarks`),
        ]);
        return { opportunity, contactResult, quotationResult, remarkResult };
      });
      if (!live) return;

      const nextContacts: AccountContact[] = [];
      const nextQuotations: AccountQuotation[] = [];
      const nextRemarks: AccountRemark[] = [];
      for (const detail of details) {
        const name = detail.opportunity.opportunity_number || detail.opportunity.name;
        if (detail.contactResult.status === "fulfilled") {
          nextContacts.push(...detail.contactResult.value.data.map((contact) => ({ ...contact, project_name: name })));
        } else problems.push(`Contacts for ${name}: unavailable`);
        if (detail.quotationResult.status === "fulfilled") {
          nextQuotations.push(...detail.quotationResult.value.data.map((quotation) => ({ ...quotation, project_id: detail.opportunity.id, project_name: name })));
        } else problems.push(`Quotations for ${name}: unavailable`);
        if (detail.remarkResult.status === "fulfilled") {
          nextRemarks.push(...detail.remarkResult.value.data.map((remark) => ({ ...remark, project_id: detail.opportunity.id, project_name: name })));
        } else problems.push(`History for ${name}: unavailable`);
      }
      setContacts(nextContacts);
      setQuotations(nextQuotations.sort((a, b) => b.created_at.localeCompare(a.created_at)));
      setRemarks(nextRemarks.sort((a, b) => b.created_at.localeCompare(a.created_at)));
      setFailures([...problems]);
      setLoadingDetails(false);
    };

    void load().catch((cause) => {
      if (!live) return;
      setFailures([cause instanceof Error ? cause.message : "The account workspace could not be loaded."]);
      setLoadingAccount(false);
      setLoadingDetails(false);
    });
    return () => { live = false; };
  }, [customers, reloadKey, selectedId]);

  const selected = customers.find((customer) => customer.id === selectedId);
  const visibleCustomers = useMemo(() => customers.filter((customer) => `${customer.name} ${addressOf(customer)}`.toLowerCase().includes(query.trim().toLowerCase())), [customers, query]);
  const metrics = useMemo(() => accountMetrics(opportunities, orders, tasks), [opportunities, orders, tasks]);
  const uniqueContacts = useMemo(() => dedupeContacts(contacts), [contacts]);
  const parentName = selected?.parent_id ? customers.find((customer) => customer.id === selected.parent_id)?.name : undefined;
  const opportunitiesUnavailable = failures.some((failure) => failure.startsWith("Opportunities:"));
  const ordersUnavailable = failures.some((failure) => failure.startsWith("Orders:"));
  const tasksUnavailable = failures.some((failure) => failure.startsWith("Collaborative tasks:"));
  const detailUnavailable = (prefix: string) => failures.some((failure) => failure.startsWith(prefix));

  const settings = useMemo(() => {
    if (!selected) return [];
    const internalOrContactFields = new Set(["address", "contact_person", "email", "phone", "source_lead_id"]);
    return Object.entries(selected.settings ?? {}).filter(([key, value]) => !internalOrContactFields.has(key) && ["string", "number", "boolean"].includes(typeof value) && String(value).trim()).slice(0, 8);
  }, [selected]);

  const activities = useMemo<Activity[]>(() => [
    ...remarks.map((remark) => ({ id: `remark-${remark.id}`, kind: "Customer note", title: remark.project_name, body: `${remark.user_name}: ${remark.body}`, at: remark.created_at, href: `/opportunities?highlight=${remark.project_id}` })),
    ...tasks.map((task) => ({ id: `task-${task.id}`, kind: "Collaborative task", title: task.title, body: `${titleCase(task.status)} · ${titleCase(task.priority)} priority${task.project_name ? ` · ${task.project_name}` : ""}`, at: task.updated_at, href: `/beat-plans?task=${task.id}` })),
  ].sort((a, b) => b.at.localeCompare(a.at)), [remarks, tasks]);

  function chooseCustomer(id: string) {
    setSelectedId(id);
    setActiveTab("overview");
    window.history.replaceState(null, "", `/accounts?customer=${encodeURIComponent(id)}`);
  }

  function kpi(value: number | string, label: string, unavailable: boolean, moneyValue = false, onSelect?: () => void) {
    const body = <><span>{label}</span><strong>{unavailable ? "—" : moneyValue ? money(Number(value)) : value}</strong>{unavailable && <small>Module unavailable</small>}</>;
    if (!onSelect || unavailable) return <div className="account-kpi">{body}</div>;
    return <button type="button" className="account-kpi account-kpi-clickable" onClick={onSelect} title={`Open ${label.toLowerCase()} details`}>{body}</button>;
  }

  return <div className="accounts-page">
    <div className="page-head page-head-actions">
      <div><div className="breadcrumb">Sales / Account 360</div><h1>Account 360</h1><div className="sub">A single, permission-aware view of each customer relationship—from first opportunity to collection and delivery work.</div></div>
      {selected && <button className="ghost account-refresh" onClick={() => setReloadKey((key) => key + 1)} disabled={loadingAccount || loadingDetails}><RefreshCw size={15} /> Refresh account</button>}
    </div>

    {loadError && <div className="error-banner" role="alert">{loadError}<button className="small ghost" onClick={() => window.location.reload()}>Retry</button></div>}

    <div className="account-layout">
      <aside className="account-directory" aria-label="Customer directory">
        <div className="account-directory-head"><div><UsersRound size={17} /><strong>Customers</strong></div><span>{customers.length}</span></div>
        <label className="account-search"><Search size={15} /><input type="search" aria-label="Search account customers" placeholder="Find a customer…" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <div className="account-list">
          {loadingCustomers && <div className="account-list-state">Loading customers…</div>}
          {!loadingCustomers && !visibleCustomers.length && <div className="account-list-state">{customers.length ? "No customers match your search." : "No customer companies yet."}<Link href="/organizations">Open customer master</Link></div>}
          {visibleCustomers.map((customer) => <button key={customer.id} className={`account-list-item ${selectedId === customer.id ? "selected" : ""}`} onClick={() => chooseCustomer(customer.id)} aria-pressed={selectedId === customer.id}>
            <span className="account-monogram">{customer.name.slice(0, 1).toUpperCase()}</span><span><strong>{customer.name}</strong><small>{addressOf(customer) || (customer.parent_id ? "Subsidiary / branch" : "Customer account")}</small></span><ChevronRight size={15} />
          </button>)}
        </div>
      </aside>

      <section className="account-workspace" aria-label="Selected customer workspace">
        {!selected && !loadingCustomers && <div className="account-empty"><Building2 size={30} /><h2>{customers.length ? "Select a customer" : "Start with a customer"}</h2><p>{failures[0] ?? (customers.length ? "Choose a company from the directory to see its complete relationship." : "Create an external customer before using Account 360.")}</p>{!customers.length && <Link className="button" href="/organizations">Open customer master</Link>}</div>}

        {selected && <>
          <header className="account-identity">
            <div className="account-identity-main"><span className="account-logo">{selected.name.slice(0, 2).toUpperCase()}</span><div><div className="account-title-line"><h2>{selected.name}</h2>{statusPill(selected.status)}</div><p>{addressOf(selected) || "No primary address provided"}</p><span className="account-since">Customer since {when(selected.created_at).split(",")[0]}</span></div></div>
            <Link className="ghost button" href="/organizations">Manage customer</Link>
          </header>

          {failures.length > 0 && <div className="warning-banner account-warning" role="status"><div><strong>Some account data is unavailable.</strong><span> Totals affected by these errors are hidden rather than estimated.</span><ul>{failures.slice(0, 3).map((failure) => <li key={failure}>{failure}</li>)}</ul>{failures.length > 3 && <small>+ {failures.length - 3} more module errors</small>}</div><button className="small ghost" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div>}

          <div className="account-kpis" aria-label="Customer key performance indicators">
            {kpi(metrics.openPipeline, "Open pipeline", opportunitiesUnavailable || loadingAccount, true, () => setActiveTab("opportunities"))}
            {kpi(metrics.wonValue, "Won value", opportunitiesUnavailable || loadingAccount, true, () => setActiveTab("opportunities"))}
            {kpi(metrics.openOpportunities, "Open opportunities", opportunitiesUnavailable || loadingAccount, false, () => setActiveTab("opportunities"))}
            {kpi(metrics.pendingApprovals, "Pending approvals", opportunitiesUnavailable || loadingAccount, false, () => setActiveTab("opportunities"))}
            {kpi(metrics.orderBalance, "Order balance", ordersUnavailable || loadingAccount, true, () => setActiveTab("orders"))}
            {kpi(metrics.openWork, "Open work", tasksUnavailable || loadingAccount, false, () => setActiveTab("activity"))}
          </div>

          <div className="account-tabs" role="tablist" aria-label="Account sections">{TABS.map((tab) => <button key={tab.id} role="tab" aria-selected={activeTab === tab.id} className={activeTab === tab.id ? "active" : ""} onClick={() => setActiveTab(tab.id)}>{tab.label}{tab.id === "opportunities" && !opportunitiesUnavailable && <span>{opportunities.length}</span>}{tab.id === "contacts" && <span>{uniqueContacts.length}</span>}{tab.id === "quotations" && <span>{quotations.length}</span>}{tab.id === "orders" && !ordersUnavailable && <span>{orders.length}</span>}{tab.id === "activity" && <span>{activities.length}</span>}</button>)}</div>

          <div className="account-tab-panel" role="tabpanel">
            {activeTab === "overview" && <div className="account-overview">
              <div className="account-overview-grid">
                <section className="account-card"><div className="account-card-head"><div><Building2 size={16} /><h3>Customer profile</h3></div></div><dl className="account-details"><div><dt>Customer group</dt><dd>{parentName ?? "Independent customer"}</dd></div><div><dt>Primary contact</dt><dd>{loadingDetails ? "Loading…" : uniqueContacts[0] ? <>{uniqueContacts[0].name}<small>{uniqueContacts[0].role || uniqueContacts[0].email || uniqueContacts[0].mobile || "Contact details available"}</small></> : "No contact recorded"}</dd></div>{settings.map(([key, value]) => <div key={key}><dt>{titleCase(key)}</dt><dd>{String(value)}</dd></div>)}</dl></section>
                <section className="account-card"><div className="account-card-head"><div><CheckSquare2 size={16} /><h3>Next best actions</h3></div></div><div className="account-actions-list">
                  {!opportunitiesUnavailable && <button onClick={() => setActiveTab("opportunities")}><span><strong>{metrics.pendingApprovals} approvals need attention</strong><small>Review customer opportunities and their current stage.</small></span><ChevronRight size={16} /></button>}
                  {!tasksUnavailable && <button onClick={() => setActiveTab("activity")}><span><strong>{metrics.openWork} open work items</strong><small>Follow assignments, checklists and scheduled customer work.</small></span><ChevronRight size={16} /></button>}
                  {!ordersUnavailable && <button onClick={() => setActiveTab("orders")}><span><strong>{money(metrics.orderBalance)} outstanding</strong><small>Review order collection status and payment progress.</small></span><ChevronRight size={16} /></button>}
                </div></section>
              </div>
              <section className="account-card"><div className="account-card-head"><div><FileText size={16} /><h3>Recent relationship activity</h3></div>{activities.length > 6 && <button className="link-button" onClick={() => setActiveTab("activity")}>View all</button>}</div>{loadingDetails && !activities.length ? <p className="muted">Loading relationship history…</p> : activities.length ? <div className="account-timeline">{activities.slice(0, 6).map((activity) => <Link href={activity.href} key={activity.id}><span className="account-activity-icon">{activity.kind === "Collaborative task" ? <CheckSquare2 size={15} /> : <FileText size={15} />}</span><div><small>{activity.kind} · {when(activity.at)}</small><strong>{activity.title}</strong><p>{activity.body}</p></div><ChevronRight size={15} /></Link>)}</div> : <div className="account-inline-empty">No notes or collaborative tasks are recorded for this customer yet.</div>}</section>
            </div>}

            {activeTab === "opportunities" && <DataGrid label="Customer opportunities" rows={opportunities} rowKey={(row) => row.id} loading={loadingAccount} autoHeight compact showToolbar exportFileName="account-opportunities.csv" empty={opportunitiesUnavailable ? "Opportunity data is currently unavailable." : "No opportunities are linked to this customer."} columns={[
              { key: "opportunity_number", header: "Opportunity", minWidth: 230, render: (row) => <Link className="table-primary" href={`/opportunities?highlight=${row.id}`}><strong>{row.opportunity_number || row.name}</strong><span className="cell-sub">{row.name}</span></Link> },
              { key: "stage_name", header: "Stage", render: (row) => <>{row.stage_name || "—"}{row.stage_pct != null && <span className="cell-sub">{row.stage_pct}%</span>}</> },
              { key: "target_value", header: "Value", render: (row) => <span className="amount-cell">{money(Number(row.target_value ?? 0))}</span> },
              { key: "salesperson_name", header: "Owner", value: (row) => row.salesperson_name ?? "" },
              { key: "approval_status", header: "Approval", render: (row) => statusPill(row.approval_status) },
              { key: "tentative_close_date", header: "Expected close", render: (row) => when(row.tentative_close_date).split(",")[0] },
            ]} />}

            {activeTab === "contacts" && <DataGrid label="Customer contacts" rows={uniqueContacts} rowKey={(row) => row.id} loading={loadingDetails || loadingAccount} autoHeight compact showToolbar exportFileName="account-contacts.csv" empty={detailUnavailable("Contacts") ? "Some contacts could not be loaded. Review the warning above." : "No contacts are recorded on this customer’s opportunities."} columns={[
              { key: "name", header: "Contact", render: (row) => <><strong>{row.name}</strong><span className="cell-sub">{row.role || row.dept || "Customer contact"}</span></> },
              { key: "email", header: "Email", value: (row) => row.email ?? "", render: (row) => row.email ? <a className="table-link" href={`mailto:${row.email}`}>{row.email}</a> : "—" },
              { key: "mobile", header: "Phone", value: (row) => row.mobile ?? "", render: (row) => row.mobile ? <a className="table-link" href={`tel:${row.mobile}`}>{row.mobile}</a> : "—" },
              { key: "project_name", header: "Related opportunity", render: (row) => <Link className="table-link" href={`/opportunities?highlight=${row.project_id}`}>{row.project_name}</Link> },
            ]} />}

            {activeTab === "quotations" && <DataGrid label="Customer quotations" rows={quotations} rowKey={(row) => row.id} loading={loadingDetails || loadingAccount} autoHeight compact showToolbar exportFileName="account-quotations.csv" empty={detailUnavailable("Quotations") ? "Some quotations could not be loaded. Review the warning above." : "No quotations have been issued to this customer."} columns={[
              { key: "quote_number", header: "Quotation", render: (row) => <Link className="table-primary" href={`/quote/${row.id}`}><strong>{row.quote_number}</strong><span className="cell-sub">{row.template_name || "Quotation"}</span></Link> },
              { key: "project_name", header: "Opportunity", render: (row) => <Link className="table-link" href={`/opportunities?highlight=${row.project_id}`}>{row.project_name}</Link> },
              { key: "status", header: "Status", render: (row) => statusPill(row.status) },
              { key: "total", header: "Total", render: (row) => <span className="amount-cell">{money(row.total)}</span> },
              { key: "created_at", header: "Created", render: (row) => when(row.created_at) },
            ]} />}

            {activeTab === "orders" && <><div className="account-section-actions"><p>Order value, collection progress and outstanding balance for this customer.</p><Link className="table-link" href="/orders">Open Orders & Payments</Link></div><DataGrid label="Customer orders" rows={orders} rowKey={(row) => row.id} loading={loadingAccount} autoHeight compact showToolbar exportFileName="account-orders.csv" empty={ordersUnavailable ? "Order data is currently unavailable." : "No sales orders are linked to this customer."} columns={[
              { key: "order_number", header: "Order", render: (row) => <><strong>{row.order_number}</strong><span className="cell-sub">{row.project_name || "Direct customer order"}</span></> },
              { key: "status", header: "Status", render: (row) => statusPill(row.status) },
              { key: "owner_name", header: "Owner", value: (row) => row.owner_name ?? "" },
              { key: "total", header: "Total", render: (row) => <span className="amount-cell">{money(row.total)}</span> },
              { key: "payment_status", header: "Collection", render: (row) => <><span className={`badge ${badge(row.payment_status)}`}>{titleCase(row.payment_status)}</span><span className="cell-sub">{money(row.paid_amount)} collected</span></> },
              { key: "created_at", header: "Created", render: (row) => when(row.created_at) },
            ]} /></>}

            {activeTab === "activity" && <div className="account-work-section"><div className="account-section-actions"><p>Project-linked tasks include ownership, schedule, checklist progress and tracked time. Select a task to collaborate in Beat & Tasks.</p><Link className="table-link" href="/beat-plans">Open Beat & Tasks</Link></div><DataGrid label="Customer collaborative tasks" rows={tasks} rowKey={(row) => row.id} loading={loadingAccount} autoHeight compact showToolbar exportFileName="account-tasks.csv" empty={tasksUnavailable ? "Task data is currently unavailable." : "No project-linked tasks are recorded for this customer."} columns={[
              { key: "title", header: "Task", minWidth: 230, render: (row) => <Link className="table-primary" href={`/beat-plans?task=${row.id}`}><strong>{row.title}</strong><span className="cell-sub">{row.project_name || "Customer work"}</span></Link> },
              { key: "status", header: "Status", render: (row) => statusPill(row.status) },
              { key: "priority", header: "Priority", render: (row) => titleCase(row.priority) },
              { key: "assignees", header: "Assigned to", value: (row) => row.assignees.map((person) => person.name).join(", "), render: (row) => row.assignees.map((person) => person.name).join(", ") || "—" },
              { key: "due_at", header: "Schedule", value: (row) => row.due_at ?? row.start_at ?? "", render: (row) => <>{formatDateTime(row.start_at)}<span className="cell-sub">Due {formatDateTime(row.due_at)}</span></> },
              { key: "checklist_total", header: "Progress", render: (row) => <>{row.checklist_done}/{row.checklist_total} checks<span className="cell-sub">{row.actual_hours.toFixed(1)} h tracked</span></> },
            ]} />
              <section className="account-card account-history"><div className="account-card-head"><div><ContactRound size={16} /><h3>Opportunity collaboration history</h3></div></div>{loadingDetails ? <p className="muted">Loading history…</p> : remarks.length ? <div className="account-timeline">{remarks.map((remark) => <Link href={`/opportunities?highlight=${remark.project_id}`} key={remark.id}><span className="account-activity-icon"><FileText size={15} /></span><div><small>{remark.project_name} · {when(remark.created_at)}</small><strong>{remark.user_name}</strong><p>{remark.body}</p></div><ChevronRight size={15} /></Link>)}</div> : <div className="account-inline-empty">{detailUnavailable("History") ? "Some history could not be loaded. Review the warning above." : "No opportunity notes are recorded for this customer."}</div>}</section>
            </div>}
          </div>
        </>}
      </section>
    </div>
  </div>;
}
