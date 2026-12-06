import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import {
  autoImportMapping, importBoolean, importDate, parseCSV, parseSpreadsheet,
  prepareImportRows, rowsFromMatrix, type BulkImportConfig,
} from "./bulk-import";
import { clientsImport, productsImport, ratesImport, usersImport } from "./bulk-import-configs";

describe("bulk import parsing", () => {
  it("parses quoted CSV delimiters, escaped quotes and embedded newlines", () => {
    const result = parseCSV('Client name,Contact person,Address\r\n"Acme, West","Nitin ""N"" Shah","Mumbai,\r\nMaharashtra"\r\n');
    expect(result.headers).toEqual(["Client name", "Contact person", "Address"]);
    expect(result.rows[0]["Client name"]).toBe("Acme, West");
    expect(result.rows[0]["Address"]).toBe("Mumbai,\nMaharashtra");
  });

  it("rejects duplicate or blank headings", () => {
    expect(() => rowsFromMatrix([["Name", "name"], ["Acme", "Other"]])).toThrow("more than once");
    expect(() => rowsFromMatrix([["Name", "", "Email"], ["Acme", "Other", "a@example.com"]])).toThrow("no heading");
  });

  it("reads a real XLSX workbook and normalizes Excel dates", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Holidays");
    sheet.addRow(["Holiday date", "Holiday"]);
    sheet.addRow([new Date(2027, 0, 26), "Republic Day"]);
    const buffer = await workbook.xlsx.writeBuffer();
    const bytes = new Uint8Array(buffer);
    const file = {
      name: "holidays.xlsx", size: bytes.byteLength,
      arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    } as File;
    const result = await parseSpreadsheet(file);
    expect(result.rows).toEqual([{ "Holiday date": "2027-01-26", Holiday: "Republic Day" }]);
  });

  it("keeps native import available without any AI request", async () => {
    const file = { name: "clients.csv", size: 11, text: async () => "Name\nAcme\n" } as File;
    const result = await parseSpreadsheet(file);
    expect(result.rows).toEqual([{ Name: "Acme" }]);
  });
});

describe("mapping and validation", () => {
  const fields: BulkImportConfig["fields"] = [
    { key: "name", label: "Client name", required: true, aliases: ["company"] },
    { key: "email", label: "Email", aliases: ["work email"] },
  ];
  const config: BulkImportConfig = {
    entity: "clients", title: "Clients", endpoint: "/unused", fields,
    uniqueGroups: [["name"]], existingKeys: { name: ["existing"] },
    buildPayload: (values) => {
      if (values.email && !values.email.includes("@")) throw new Error("Enter a valid email address.");
      return values;
    },
  };

  it("maps field labels, keys and aliases automatically", () => {
    expect(autoImportMapping(["Company", "Work email"], fields)).toEqual({ name: "Company", email: "Work email" });
  });

  it("separates valid, invalid, existing and duplicate rows", () => {
    const rows = prepareImportRows(config, [
      { Company: "New client", "Work email": "hello@example.com" },
      { Company: "", "Work email": "invalid" },
      { Company: "Existing", "Work email": "" },
      { Company: "Duplicate", "Work email": "" },
      { Company: "Duplicate", "Work email": "" },
    ], autoImportMapping(["Company", "Work email"], fields));
    expect(rows.map((row) => row.status)).toEqual(["ready", "invalid", "invalid", "invalid", "invalid"]);
    expect(rows[1].errors).toContain("Client name is required.");
    expect(rows[2].errors.join(" ")).toContain("already exists");
    expect(rows[3].errors.join(" ")).toContain("Duplicate name");
  });

  it("normalizes domain values while retaining strict validation", () => {
    expect(importBoolean("Yes")).toBe(true);
    expect(importBoolean("No", true)).toBe(false);
    expect(() => importBoolean("maybe")).toThrow("Yes or No");
    expect(importDate("26/01/2027", "Holiday")).toBe("2027-01-26");
    expect(() => importDate("2027-02-30", "Holiday")).toThrow("valid date");
  });
});

describe("master-specific create payloads", () => {
  it("resolves users by role, division and manager email without importing passwords", () => {
    const config = usersImport({
      roles: [{ id: "role-1", name: "Field Employee", base_role: "employee" }],
      orgs: [{ id: "org-1", name: "West" }],
      users: [{ id: "manager-1", name: "Lead", email: "lead@example.com" }],
      vehicles: [{ key: "car", label: "Company car" }],
    });
    const payload = config.buildPayload({ first_name: "Asha", last_name: "", email: "asha@example.com", username: "asha.rao", mobile: "", employee_code: "", role: "employee", division: "West", manager: "lead@example.com", vehicle: "Company car", shift: "" }, 2);
    expect(payload).toMatchObject({ role_id: "role-1", org_id: "org-1", manager_id: "manager-1", vehicle_type: "car", must_change_password: true });
    expect(payload).not.toHaveProperty("password");
  });

  it("enforces the product hierarchy and item pricing rules", () => {
    const config = productsImport([{ id: "segment", name: "Valves", level: 1 }, { id: "vertical", name: "Ball valves", level: 2, parent_id: "segment" }], []);
    const payload = config.buildPayload({ level: "Brand", parent: "Ball valves", name: "SA", head: "", item_code: "", unit_price: "", price_deviation: "", sort_order: "1" }, 2);
    expect(payload).toMatchObject({ level: 3, parent_id: "vertical", name: "SA" });
    expect(() => config.buildPayload({ level: "Item", parent: "Valves", name: "Wrong parent", head: "", item_code: "", unit_price: "", price_deviation: "", sort_order: "" }, 3)).toThrow("exactly one level above");
  });

  it("rejects an effective-dated rate that would otherwise overwrite history", () => {
    const config = ratesImport([{ vehicle: "car", effective_from: "2026-12-01" }], [{ key: "car" }]);
    const rows = prepareImportRows(config, [{ Vehicle: "car", "Rate per km": "20", "Effective from": "2026-12-01" }], { vehicle: "Vehicle", rate_per_km: "Rate per km", effective_from: "Effective from", km_cap_daily: "" });
    expect(rows[0].status).toBe("invalid");
    expect(rows[0].errors.join(" ")).toContain("already exists");
  });

  it("uses the existing client create shape", () => {
    const payload = clientsImport().buildPayload({ name: "Acme", contact_person: "Nitin", phone: "", email: "hello@acme.example", industry: "Manufacturing", address: "Mumbai" }, 2);
    expect(payload).toEqual({ name: "Acme", contact_person: "Nitin", phone: undefined, email: "hello@acme.example", industry: "Manufacturing", address: "Mumbai" });
  });
});
