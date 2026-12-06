import type { BeatTask } from "./beat";
import type { SalesOrder } from "./operations";

export type Customer = {
  id: string;
  name: string;
  kind: "customer";
  parent_id: string | null;
  status: string;
  settings: Record<string, unknown>;
  created_at: string;
};

export type Opportunity = {
  id: string;
  customer_org_id?: string;
  name: string;
  description?: string;
  target_value?: number;
  tentative_close_date?: string;
  status: string;
  stage_name?: string;
  stage_pct?: number;
  stage_outcome?: string;
  closed_amount?: number;
  opportunity_number?: string;
  salesperson_name?: string;
  approval_status: string;
};

export type AccountContact = {
  id: string;
  project_id: string;
  project_name: string;
  name: string;
  email?: string;
  mobile?: string;
  role?: string;
  dept?: string;
};

export type AccountQuotation = {
  id: string;
  project_id: string;
  project_name: string;
  quote_number: string;
  status: string;
  total: number;
  created_at: string;
  template_name?: string;
};

export type AccountRemark = {
  id: string;
  project_id: string;
  project_name: string;
  body: string;
  created_at: string;
  user_name: string;
};

export function isOpenOpportunity(opportunity: Opportunity) {
  return !["won", "lost"].includes(opportunity.stage_outcome ?? "");
}

export function accountMetrics(opportunities: Opportunity[], orders: SalesOrder[], tasks: BeatTask[]) {
  return {
    openPipeline: opportunities.filter(isOpenOpportunity).reduce((sum, item) => sum + Number(item.target_value ?? 0), 0),
    wonValue: opportunities.filter((item) => item.stage_outcome === "won").reduce((sum, item) => sum + Number(item.closed_amount ?? item.target_value ?? 0), 0),
    openOpportunities: opportunities.filter(isOpenOpportunity).length,
    pendingApprovals: opportunities.filter((item) => item.approval_status === "pending").length,
    orderBalance: orders.reduce((sum, order) => sum + Math.max(0, Number(order.total) - Number(order.paid_amount)), 0),
    openWork: tasks.filter((task) => !["done", "cancelled"].includes(task.status)).length,
  };
}

export function dedupeContacts(contacts: AccountContact[]) {
  const seen = new Set<string>();
  return contacts.filter((contact) => {
    const key = (contact.email || contact.mobile || `${contact.name}:${contact.project_id}`).trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Bound fan-out when an account has many opportunities. A failing item rejects
// normally so the caller can label the affected data instead of inventing it.
export async function mapLimit<T, R>(items: T[], limit: number, mapper: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  const concurrency = Math.max(1, Math.floor(limit));
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await mapper(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

export function money(value: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);
}

export function titleCase(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}
