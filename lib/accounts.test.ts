import { describe, expect, it } from "vitest";
import { accountMetrics, dedupeContacts, isOpenOpportunity, mapLimit, type AccountContact, type Opportunity } from "./accounts";
import type { SalesOrder } from "./operations";
import type { BeatTask } from "./beat";

const opportunity = (patch: Partial<Opportunity>): Opportunity => ({ id: crypto.randomUUID(), name: "Deal", status: "active", approval_status: "auto", ...patch });
const order = (patch: Partial<SalesOrder>): SalesOrder => ({ id: crypto.randomUUID(), order_number: "SO-1", status: "confirmed", subtotal: 100, discount: 0, tax: 0, total: 100, paid_amount: 0, payment_status: "unpaid", notes: "", created_at: "", updated_at: "", ...patch });
const task = (status: BeatTask["status"]): BeatTask => ({ id: crypto.randomUUID(), org_id: "org", title: "Work", status, priority: "normal", labels: [], estimated_minutes: 0, actual_hours: 0, recurrence: "none", creator_name: "", created_at: "", updated_at: "", assignees: [], checklist_total: 0, checklist_done: 0, comment_count: 0, attachment_count: 0, can_manage: true });

describe("Account 360 metrics", () => {
  it("separates open, won, approval, collection and work measures", () => {
    const opportunities = [
      opportunity({ target_value: 1000, stage_outcome: "open" }),
      opportunity({ target_value: 2000, closed_amount: 1800, stage_outcome: "won" }),
      opportunity({ target_value: 5000, stage_outcome: "lost" }),
      opportunity({ target_value: 3000, approval_status: "pending" }),
    ];
    expect(accountMetrics(opportunities, [order({ total: 500, paid_amount: 200 }), order({ total: 100, paid_amount: 150 })], [task("todo"), task("done"), task("cancelled")])).toEqual({
      openPipeline: 4000, wonValue: 1800, openOpportunities: 2, pendingApprovals: 1, orderBalance: 300, openWork: 1,
    });
  });

  it("treats missing outcomes as open and won value falls back to target", () => {
    expect(isOpenOpportunity(opportunity({}))).toBe(true);
    expect(accountMetrics([opportunity({ target_value: 750, stage_outcome: "won" })], [], []).wonValue).toBe(750);
  });
});

describe("Account 360 contact and request handling", () => {
  it("deduplicates copied contacts without hiding opportunity-specific name-only contacts", () => {
    const contact = (patch: Partial<AccountContact>): AccountContact => ({ id: crypto.randomUUID(), project_id: "p1", project_name: "One", name: "Aisha", ...patch });
    const rows = [contact({ email: "A@example.com" }), contact({ id: crypto.randomUUID(), project_id: "p2", email: "a@example.com" }), contact({ name: "No email" }), contact({ project_id: "p2", name: "No email" })];
    expect(dedupeContacts(rows)).toHaveLength(3);
  });

  it("keeps bounded concurrency and result ordering", async () => {
    let running = 0;
    let peak = 0;
    const result = await mapLimit([40, 5, 20, 1], 2, async (delay) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, delay));
      running--;
      return delay * 2;
    });
    expect(result).toEqual([80, 10, 40, 2]);
    expect(peak).toBeLessThanOrEqual(2);
  });
});
