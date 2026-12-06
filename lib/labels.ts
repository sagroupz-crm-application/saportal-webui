import { useEffect, useState } from "react";
import { api, getUser } from "@/lib/api";

export type LabelKey = "opportunity" | "customer" | "visit" | "segment" | "vertical" | "internal_division" | "lead" | "manager" | "employee" | "claim" | "beat_plan";
export type LabelValue = { singular: string; plural: string };
export type LabelMap = Record<LabelKey, LabelValue>;

export const DEFAULT_LABELS: LabelMap = {
  opportunity: { singular: "Opportunity", plural: "Opportunities" },
  customer: { singular: "Customer", plural: "Customers" },
  visit: { singular: "Visit", plural: "Visits" },
  segment: { singular: "Segment", plural: "Segments" },
  vertical: { singular: "Vertical", plural: "Verticals" },
  internal_division: { singular: "Internal Division", plural: "Internal Divisions" },
  lead: { singular: "Lead", plural: "Leads" },
  manager: { singular: "Manager", plural: "Managers" },
  employee: { singular: "Employee", plural: "Employees" },
  claim: { singular: "Expense Claim", plural: "Expense Claims" },
  beat_plan: { singular: "Beat Plan", plural: "Beat Plans" },
};

let cachedScope = "";
let cachedLabels: LabelMap = DEFAULT_LABELS;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function notify() { listeners.forEach((listener) => listener()); }

async function loadLabels(scope: string, force = false) {
  if (!scope || typeof window === "undefined") return;
  if (!force && cachedScope === scope) return;
  if (loading) return loading;
  loading = api<{ data: LabelMap }>("/api/v1/admin/labels").then((response) => {
    cachedScope = scope;
    cachedLabels = { ...DEFAULT_LABELS, ...response.data };
    notify();
  }).catch(() => {
    // Safe, generic terminology keeps the application usable during a brief
    // configuration-service outage; no values are shared between workspaces.
  }).finally(() => { loading = null; });
  return loading;
}

export function invalidateLabels() {
  cachedScope = "";
  cachedLabels = DEFAULT_LABELS;
  loading = null;
  notify();
}

export function useLabels(): LabelMap {
  const scope = getUser()?.org_id ?? "";
  const [labels, setLabels] = useState<LabelMap>(() => cachedScope === scope ? cachedLabels : DEFAULT_LABELS);
  useEffect(() => {
    const update = () => setLabels(cachedScope === scope ? cachedLabels : DEFAULT_LABELS);
    listeners.add(update);
    update();
    void loadLabels(scope);
    return () => { listeners.delete(update); };
  }, [scope]);
  return labels;
}

export function useLabel(key: LabelKey, plural = true): string {
  const labels = useLabels();
  return plural ? labels[key].plural : labels[key].singular;
}
