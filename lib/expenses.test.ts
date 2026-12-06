import { describe, expect, it } from "vitest";
import { clientLocationPatch, emptyExpenseDraft, expensePayload, localExpenseDate, mileagePreview, receiptSuggestionPatch, validateExpenseDraft } from "./expenses";

describe("expense drafts", () => {
  it("uses the workspace calendar date instead of the UTC date", () => {
    const justAfterLocalMidnight = new Date(2026, 11, 3, 0, 15);
    expect(localExpenseDate(justAfterLocalMidnight)).toBe("2026-12-03");
  });

  it("requires a purpose and valid positive amount", () => {
    const draft = emptyExpenseDraft();
    expect(validateExpenseDraft(draft)).toMatch(/Purpose/);
    draft.purpose = "Client lunch";
    expect(validateExpenseDraft(draft)).toMatch(/amount/);
    draft.amount = "450.50";
    expect(validateExpenseDraft(draft)).toBeNull();
  });

  it("validates manual mileage without accepting arbitrary reimbursement", () => {
    const draft = { ...emptyExpenseDraft("travel"), purpose: "Customer visit", km: "0" };
    expect(validateExpenseDraft(draft)).toMatch(/distance/);
    draft.km = "18.25";
    draft.amount = "999999";
    expect(validateExpenseDraft(draft)).toBeNull();
    expect(expensePayload(draft).km).toBe(18.25);
  });

  it("doubles round-trip distance and previews the effective rate", () => {
    const draft = { ...emptyExpenseDraft("travel"), purpose: "Customer visit", km: "12.5", vehicle: "car", round_trip: true };
    const preview = mileagePreview(draft, [{ vehicle: "car", rate_per_km: 12.5, km_cap_daily: 200, effective_from: "2026-01-01" }]);
    expect(preview).toEqual({ km: 25, rate: 12.5, amount: 312.5 });
  });

  it("normalizes route stops and blank notes", () => {
    const draft = { ...emptyExpenseDraft("travel"), purpose: "Site route", km: "30", route_stops: "Warehouse, Depot\nClient office", note: "" };
    const payload = expensePayload(draft);
    expect(payload.route_stops).toEqual(["Warehouse", "Depot", "Client office"]);
    expect(payload.note).toBeNull();
  });

  it("keeps AI receipt suggestions reviewable and excludes route fields", () => {
    const patch = receiptSuggestionPatch({ type: "food", spent_on: "2026-12-03", merchant: "Cafe", amount: 245.75, currency: "INR", purpose: "Client refreshments", confidence: 0.9, warnings: [] });
    expect(patch).toEqual({ type: "food", spent_on: "2026-12-03", merchant: "Cafe", amount: "245.75", currency: "INR", purpose: "Client refreshments" });
    expect(patch).not.toHaveProperty("km");
    expect(patch).not.toHaveProperty("client_id");
  });

  it("uses the selected client address without inventing a location", () => {
    expect(clientLocationPatch({ id: "client-1", name: "Acme", address: "10 MG Road", lat: 12.9, lng: 77.6 })).toEqual({ client_id: "client-1", end_location: "10 MG Road" });
    expect(clientLocationPatch({ id: "client-2", name: "No address" })).toEqual({ client_id: "client-2", end_location: "" });
    expect(clientLocationPatch()).toEqual({ client_id: "" });
  });
});
