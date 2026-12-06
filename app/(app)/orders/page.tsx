"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Drawer from "@/components/Drawer";
import { CustomFieldsInput, CustomFieldsView, type CustomFieldValues } from "@/components/CustomFields";
import { api, badge, download, getUser } from "@/lib/api";
import { money, shortDate, type OrderItem, type OrgOption, type ProductOption, type SalesOrder, type UserOption } from "@/lib/operations";
import { toast } from "@/lib/toast";
import DataGrid from "@/components/grid/DataGrid";

const emptyItem = (): OrderItem => ({ item_name: "", item_code: "", quantity: 1, unit_price: 0 });
type Payment = { id: string; amount: number; method: string; reference: string; collected_by?: string; collected_at: string; notes: string };

export default function OrdersPage() {
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [orgs, setOrgs] = useState<OrgOption[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [customer, setCustomer] = useState("");
  const [owner, setOwner] = useState("");
  const [notes, setNotes] = useState("");
  const [discount, setDiscount] = useState(0);
  const [tax, setTax] = useState(0);
  const [items, setItems] = useState<OrderItem[]>([emptyItem()]);
  const [customFields, setCustomFields] = useState<CustomFieldValues>({});
  const [orderKey, setOrderKey] = useState("");
  const [detail, setDetail] = useState<SalesOrder | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [paymentOrder, setPaymentOrder] = useState<SalesOrder | null>(null);
  const [payment, setPayment] = useState({ amount: 0, method: "cash", reference: "", notes: "", key: "" });
  const canManage = !["employee", "marketing_user"].includes(getUser()?.role ?? "");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const search = new URLSearchParams({ limit: "200" }); if (query) search.set("q", query); if (statusFilter) search.set("status", statusFilter);
      const response = await api<{ data: SalesOrder[] }>(`/api/v1/orders?${search}`); setOrders(response.data); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load orders"); }
    finally { setLoading(false); }
  }, [query, statusFilter]);
  useEffect(() => { const timer = setTimeout(load, 250); return () => clearTimeout(timer); }, [load]);
  useEffect(() => {
    api<{ data: OrgOption[] }>("/api/v1/organizations?kind=customer&limit=500").then((r) => setOrgs(r.data)).catch(() => {});
    api<{ data: ProductOption[] }>("/api/v1/products").then((r) => setProducts(r.data.filter((p) => p.level === 4))).catch(() => {});
    api<{ data: UserOption[] }>("/api/v1/users?limit=500").then((r) => setUsers(r.data)).catch(() => {});
  }, []);

  const subtotal = useMemo(() => items.reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unit_price || 0), 0), [items]);
  const total = Math.max(0, subtotal - Number(discount || 0) + Number(tax || 0));
  const orderValue = orders.reduce((sum, order) => sum + order.total, 0);
  const paidValue = orders.reduce((sum, order) => sum + order.paid_amount, 0);

  function openCreate() { setCustomer(""); setOwner(""); setNotes(""); setDiscount(0); setTax(0); setItems([emptyItem()]); setCustomFields({}); setOrderKey(crypto.randomUUID()); setCreateOpen(true); }
  function updateItem(index: number, patch: Partial<OrderItem>) { setItems((current) => current.map((item, i) => i === index ? { ...item, ...patch } : item)); }
  function selectProduct(index: number, productId: string) {
    const product = products.find((p) => p.id === productId); if (!product) { updateItem(index, { product_id: undefined }); return; }
    updateItem(index, { product_id: product.id, item_name: product.name, item_code: product.item_code ?? "", unit_price: Number(product.unit_price ?? 0) });
  }
  async function createOrder(e: React.FormEvent) {
    e.preventDefault(); setSaving(true);
    try {
      const response = await api<{ data: { order_number: string } }>("/api/v1/orders", { method: "POST", body: JSON.stringify({ customer_org_id: customer || undefined, owner_id: canManage && owner ? owner : undefined, notes, custom_fields: customFields, discount: Number(discount), tax: Number(tax), items, idempotency_key: orderKey }) });
      toast.success(`Order ${response.data.order_number} created.`); setCreateOpen(false); load();
    } catch { /* toast */ }
    finally { setSaving(false); }
  }
  async function showDetail(order: SalesOrder) {
    try {
      const [full, paymentList] = await Promise.all([api<{ data: SalesOrder }>(`/api/v1/orders/${order.id}`), api<{ data: Payment[] }>(`/api/v1/payments?order_id=${order.id}&limit=100`)]);
      setDetail(full.data); setPayments(paymentList.data);
    } catch { /* toast */ }
  }
  function openPayment(order: SalesOrder) { setDetail(null); setPaymentOrder(order); setPayment({ amount: Math.max(0, order.total - order.paid_amount), method: "cash", reference: "", notes: "", key: crypto.randomUUID() }); }
  async function collectPayment(e: React.FormEvent) {
    e.preventDefault(); if (!paymentOrder) return; setSaving(true);
    try {
      await api(`/api/v1/orders/${paymentOrder.id}/payments`, { method: "POST", body: JSON.stringify({ amount: Number(payment.amount), method: payment.method, reference: payment.reference, notes: payment.notes, idempotency_key: payment.key }) });
      toast.success("Payment collected and order balance updated."); setPaymentOrder(null); load();
    } catch { /* toast */ }
    finally { setSaving(false); }
  }
  async function updateStatus(order: SalesOrder, status: string) {
    try { await api(`/api/v1/orders/${order.id}`, { method: "PATCH", body: JSON.stringify({ status }) }); toast.success(`Order moved to ${status.replaceAll("_", " ")}.`); setDetail(null); load(); } catch { /* toast */ }
  }

  return <>
    <div className="page-head page-head-actions"><div><h1>Orders &amp; Payments</h1><div className="sub">Field-ready order capture, item snapshots, collection tracking and auditable payment history.</div></div><div className="page-actions"><button className="ghost" onClick={() => download("/api/v1/orders/export", "sales-orders.csv")}>Export CSV</button><button onClick={openCreate}>+ New order</button></div></div>
    {error && <div className="error-banner">{error}<button className="small ghost" onClick={load}>Retry</button></div>}
    <div className="stat-grid operations-stats"><div className="stat-card"><div className="value">{orders.length}</div><div className="label">Orders in view</div></div><div className="stat-card"><div className="value">{money(orderValue)}</div><div className="label">Order value</div></div><div className="stat-card"><div className="value">{money(paidValue)}</div><div className="label">Collected</div></div><div className="stat-card"><div className="value">{money(orderValue - paidValue)}</div><div className="label">Outstanding</div></div></div>
    <div className="panel filter-panel"><div className="toolbar"><input className="search-input" placeholder="Search order or customer…" value={query} onChange={(e) => setQuery(e.target.value)} /><select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}><option value="">All order statuses</option>{["draft", "confirmed", "dispatched", "completed", "cancelled"].map((s) => <option key={s}>{s}</option>)}</select><button className="ghost" onClick={() => { setQuery(""); setStatusFilter(""); }}>Clear filters</button></div></div>
    <DataGrid label="Sales orders" rows={orders} rowKey={(order) => order.id} loading={loading} empty="No orders match this view." showToolbar columns={[
      { key: "order_number", header: "Order", render: (order) => <button className="link-button" onClick={() => showDetail(order)}>{order.order_number}</button> },
      { key: "customer_name", header: "Customer", value: (order) => order.customer_name ?? "", render: (order) => order.customer_name ?? "—" },
      { key: "owner_name", header: "Owner", value: (order) => order.owner_name ?? "", render: (order) => order.owner_name ?? "—" },
      { key: "status", header: "Status", render: (order) => <span className={`badge ${badge(order.status)}`}>{order.status}</span> },
      { key: "total", header: "Total", render: (order) => money(order.total) },
      { key: "payment_status", header: "Collection", render: (order) => { const balance = Math.max(0, order.total - order.paid_amount); return <div className="collection-cell"><span className={`badge ${order.payment_status === "paid" ? "green" : balance > 0 && order.paid_amount > 0 ? "amber" : "gray"}`}>{order.payment_status.replaceAll("_", " ")}</span><span>{money(order.paid_amount)} / {money(order.total)}</span></div>; } },
      { key: "created_at", header: "Created", render: (order) => shortDate(order.created_at) },
      { key: "actions", header: "Actions", render: (order) => <div className="row-actions"><button className="small ghost" onClick={() => showDetail(order)}>Details</button>{order.status !== "cancelled" && order.total > order.paid_amount && <button className="small" onClick={() => openPayment(order)}>Collect</button>}</div>, sortable: false, filter: false, minWidth: 170 },
    ]} />

    <Drawer open={createOpen} title="Create sales order" onClose={() => setCreateOpen(false)}><form onSubmit={createOrder}>
      <div className="drawer-section"><h3>Order context</h3><div className="dynamic-field-grid"><div className="field"><label>Customer organization</label><select value={customer} onChange={(e) => setCustomer(e.target.value)}><option value="">No customer selected</option>{orgs.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}</select></div>{canManage && <div className="field"><label>Order owner</label><select value={owner} onChange={(e) => setOwner(e.target.value)}><option value="">Current user</option>{users.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}</select></div>}</div></div>
      <div className="drawer-section"><div className="section-head"><div><h3>Items</h3><p>Product price and identity are snapshotted when the order is saved.</p></div><button type="button" className="small ghost" onClick={() => setItems([...items, emptyItem()])}>+ Add item</button></div>
        {items.map((item, index) => <div className="order-item" key={index}><div className="field-builder-head"><strong>Item {index + 1}</strong>{items.length > 1 && <button type="button" className="small ghost" onClick={() => setItems(items.filter((_, i) => i !== index))}>Remove</button>}</div><div className="field"><label>Product master item</label><select value={item.product_id ?? ""} onChange={(e) => selectProduct(index, e.target.value)}><option value="">Custom item</option>{products.map((product) => <option key={product.id} value={product.id}>{product.item_code ? `${product.item_code} · ` : ""}{product.name}</option>)}</select></div><div className="dynamic-field-grid"><div className="field"><label>Item name *</label><input required value={item.item_name} onChange={(e) => updateItem(index, { item_name: e.target.value })} /></div><div className="field"><label>Item code</label><input value={item.item_code} onChange={(e) => updateItem(index, { item_code: e.target.value })} /></div><div className="field"><label>Quantity *</label><input required min="0.001" step="any" type="number" value={item.quantity} onChange={(e) => updateItem(index, { quantity: Number(e.target.value) })} /></div><div className="field"><label>Unit price *</label><input required min="0" step="any" type="number" value={item.unit_price} onChange={(e) => updateItem(index, { unit_price: Number(e.target.value) })} /></div></div><div className="line-total">Line total <strong>{money(item.quantity * item.unit_price)}</strong></div></div>)}
      </div>
      <div className="drawer-section"><h3>Totals and notes</h3><div className="dynamic-field-grid"><div className="field"><label>Discount</label><input min="0" type="number" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} /></div><div className="field"><label>Tax</label><input min="0" type="number" value={tax} onChange={(e) => setTax(Number(e.target.value))} /></div></div><div className="field"><label>Notes</label><textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></div><div className="order-totals"><span>Subtotal <b>{money(subtotal)}</b></span><span>Discount <b>− {money(discount)}</b></span><span>Tax <b>{money(tax)}</b></span><span className="grand-total">Order total <b>{money(total)}</b></span></div></div>
      <CustomFieldsInput entity="order" value={customFields} onChange={setCustomFields} />
      <div className="drawer-actions"><button type="button" className="ghost" onClick={() => setCreateOpen(false)}>Cancel</button><button type="submit" disabled={saving}>{saving ? "Creating…" : "Create order"}</button></div>
    </form></Drawer>

    <Drawer open={Boolean(detail)} title={detail?.order_number ?? "Order details"} onClose={() => setDetail(null)}>{detail && <div className="detail-stack"><div className="detail-summary"><div><span>Total</span><strong>{money(detail.total)}</strong></div><div><span>Paid</span><strong>{money(detail.paid_amount)}</strong></div><div><span>Balance</span><strong>{money(detail.total - detail.paid_amount)}</strong></div></div><div className="drawer-section"><h3>Order information</h3><dl className="detail-list"><div><dt>Customer</dt><dd>{detail.customer_name ?? "—"}</dd></div><div><dt>Owner</dt><dd>{detail.owner_name ?? "—"}</dd></div><div><dt>Status</dt><dd><span className={`badge ${badge(detail.status)}`}>{detail.status}</span></dd></div><div><dt>Notes</dt><dd>{detail.notes || "—"}</dd></div></dl><CustomFieldsView entity="order" values={detail.custom_fields} /></div><div className="drawer-section"><h3>Item snapshot</h3>{detail.items?.map((item, i) => <div className="detail-item" key={i}><div><strong>{item.item_name}</strong><span>{item.item_code || "Custom"} · {item.quantity} × {money(item.unit_price)}</span></div><b>{money(item.quantity * item.unit_price)}</b></div>)}</div><div className="drawer-section"><h3>Payment history</h3>{payments.length === 0 ? <p className="muted">No payments collected.</p> : payments.map((p) => <div className="detail-item" key={p.id}><div><strong>{money(p.amount)} · {p.method.replaceAll("_", " ")}</strong><span>{shortDate(p.collected_at)} · {p.collected_by ?? "Unknown"}{p.reference ? ` · ${p.reference}` : ""}</span></div></div>)}</div>{canManage && detail.status !== "cancelled" && <div className="field"><label>Update order status</label><select value={detail.status} onChange={(e) => updateStatus(detail, e.target.value)}>{["draft", "confirmed", "dispatched", "completed", "cancelled"].map((s) => <option key={s}>{s}</option>)}</select></div>}{detail.status !== "cancelled" && detail.paid_amount < detail.total && <button onClick={() => openPayment(detail)}>Collect payment</button>}</div>}</Drawer>

    <Drawer open={Boolean(paymentOrder)} title={`Collect payment${paymentOrder ? ` · ${paymentOrder.order_number}` : ""}`} onClose={() => setPaymentOrder(null)}><form onSubmit={collectPayment}>{paymentOrder && <><div className="balance-callout"><span>Outstanding balance</span><strong>{money(paymentOrder.total - paymentOrder.paid_amount)}</strong></div><div className="field"><label>Amount *</label><input autoFocus required min="0.01" max={paymentOrder.total - paymentOrder.paid_amount} step="0.01" type="number" value={payment.amount} onChange={(e) => setPayment({ ...payment, amount: Number(e.target.value) })} /></div><div className="dynamic-field-grid"><div className="field"><label>Method *</label><select value={payment.method} onChange={(e) => setPayment({ ...payment, method: e.target.value })}>{["cash", "bank_transfer", "upi", "card", "cheque", "other"].map((m) => <option key={m} value={m}>{m.replaceAll("_", " ")}</option>)}</select></div><div className="field"><label>Reference</label><input value={payment.reference} onChange={(e) => setPayment({ ...payment, reference: e.target.value })} placeholder="Transaction / cheque number" /></div></div><div className="field"><label>Collection notes</label><textarea rows={3} value={payment.notes} onChange={(e) => setPayment({ ...payment, notes: e.target.value })} /></div><p className="field-help">The submission has a unique key, so retrying after a network failure cannot collect twice.</p><div className="drawer-actions"><button type="button" className="ghost" onClick={() => setPaymentOrder(null)}>Cancel</button><button disabled={saving} type="submit">{saving ? "Recording…" : "Record payment"}</button></div></>}</form></Drawer>
  </>;
}
