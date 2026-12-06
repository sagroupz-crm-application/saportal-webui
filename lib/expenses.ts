export type ExpenseDraft = {
  type: string;
  spent_on: string;
  purpose: string;
  merchant: string;
  amount: string;
  currency: string;
  payment_mode: string;
  vehicle: string;
  km: string;
  start_location: string;
  end_location: string;
  route_stops: string;
  round_trip: boolean;
  client_id: string;
  note: string;
};

export type MileageRate = {
  vehicle: string;
  rate_per_km: number;
  km_cap_daily: number;
  effective_from: string;
};

export type ExpenseClient = {
  id: string;
  name: string;
  address?: string | null;
  lat?: number | null;
  lng?: number | null;
};

export type ReceiptSuggestion = {
  type?: string | null;
  spent_on?: string | null;
  merchant?: string | null;
  amount?: number | null;
  currency?: string | null;
  purpose?: string | null;
  confidence: number;
  warnings: string[];
};

export function localExpenseDate(date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function emptyExpenseDraft(type = "meal"): ExpenseDraft {
  return {
    type, spent_on: localExpenseDate(), purpose: "", merchant: "",
    amount: "", currency: "INR", payment_mode: "personal_cash_card", vehicle: "car",
    km: "", start_location: "", end_location: "", route_stops: "", round_trip: false,
    client_id: "", note: "",
  };
}

export function validateExpenseDraft(draft: ExpenseDraft): string | null {
  if (!draft.purpose.trim()) return "Purpose is required for every expense.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.spent_on)) return "Enter a valid expense date.";
  if (draft.type === "travel") {
    const distance = Number(draft.km);
    if (!Number.isFinite(distance) || distance <= 0 || distance > 2000) return "Mileage distance must be greater than 0 and at most 2000 km.";
    if (!["car", "two_wheeler"].includes(draft.vehicle)) return "Select car or two wheeler for mileage.";
  } else {
    const amount = Number(draft.amount);
    if (!Number.isFinite(amount) || amount <= 0) return "Enter an amount greater than zero.";
  }
  return null;
}

export function mileagePreview(draft: ExpenseDraft, rates: MileageRate[]) {
  const oneWay = Number(draft.km);
  const rate = rates.find((item) => item.vehicle === draft.vehicle)?.rate_per_km ?? 0;
  const km = Number.isFinite(oneWay) && oneWay > 0 ? Math.round(oneWay * (draft.round_trip ? 2 : 1) * 100) / 100 : 0;
  return { km, rate, amount: Math.round(km * rate * 100) / 100 };
}

export function expensePayload(draft: ExpenseDraft) {
  return {
    type: draft.type,
    spent_on: draft.spent_on,
    purpose: draft.purpose.trim(),
    merchant: draft.merchant.trim(),
    amount: Number(draft.amount) || 0,
    currency: draft.currency,
    payment_mode: draft.payment_mode,
    vehicle: draft.vehicle,
    km: Number(draft.km) || 0,
    start_location: draft.start_location.trim(),
    end_location: draft.end_location.trim(),
    route_stops: draft.route_stops.split(/[,\n]/).map((stop) => stop.trim()).filter(Boolean),
    round_trip: draft.round_trip,
    client_id: draft.client_id || null,
    note: draft.note.trim() || null,
  };
}

// AI can propose fields but cannot save an expense or infer a route distance.
export function receiptSuggestionPatch(suggestion: ReceiptSuggestion): Partial<ExpenseDraft> {
  const patch: Partial<ExpenseDraft> = {};
  if (suggestion.type) patch.type = suggestion.type;
  if (suggestion.spent_on) patch.spent_on = suggestion.spent_on;
  if (suggestion.merchant) patch.merchant = suggestion.merchant;
  if (suggestion.amount && suggestion.amount > 0) patch.amount = String(suggestion.amount);
  if (suggestion.currency) patch.currency = suggestion.currency;
  if (suggestion.purpose) patch.purpose = suggestion.purpose;
  return patch;
}

export function clientLocationPatch(client?: ExpenseClient): Partial<ExpenseDraft> {
  if (!client) return { client_id: "" };
  return { client_id: client.id, end_location: client.address?.trim() || "" };
}
