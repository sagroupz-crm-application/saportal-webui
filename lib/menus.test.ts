import { describe, expect, it } from "vitest";
import type { SessionUser } from "./api";
import { ADMINISTRATION_SECTIONS, ADMIN_MENU_KEYS, canAccessPath, canSeeMenu, MENU_FEATURES } from "./menus";

const admin: SessionUser = {
  id: "admin-1",
  org_id: "org-1",
  name: "Workspace Admin",
  email: "admin@example.com",
  role: "super_admin",
};

describe("Administration master registry", () => {
  it("shows every permitted administration destination exactly once", () => {
    const cards = ADMINISTRATION_SECTIONS.flatMap((section) => section.keys);
    expect([...cards].sort()).toEqual([...ADMIN_MENU_KEYS].sort());
    expect(new Set(cards).size).toBe(cards.length);
    expect(ADMINISTRATION_SECTIONS.find((section) => section.title === "Workspace setup")?.keys).toContain("internal-organizations");
  });
});

describe("collaboration access", () => {
  it("follows field tracking entitlement and explicit role grants", () => {
    expect(MENU_FEATURES.collaboration).toBe("field_tracking");
    expect(canSeeMenu(admin, "collaboration", { field_tracking: true })).toBe(true);
    expect(canSeeMenu(admin, "collaboration", { field_tracking: false })).toBe(false);
    expect(canAccessPath(admin, "/collaboration", { field_tracking: true })).toBe(true);
    expect(canSeeMenu({ ...admin, menus: ["beat-plans"] }, "collaboration", { field_tracking: true })).toBe(false);
    expect(canSeeMenu({ ...admin, menus: ["collaboration"] }, "collaboration", { field_tracking: true })).toBe(true);
  });
});

describe("Account 360 access", () => {
  it("uses sales entitlement and explicit role grants", () => {
    expect(MENU_FEATURES.accounts).toBe("sales");
    expect(canSeeMenu(admin, "accounts", { sales: true })).toBe(true);
    expect(canSeeMenu(admin, "accounts", { sales: false })).toBe(false);
    expect(canAccessPath(admin, "/accounts", { sales: true })).toBe(true);
    expect(canSeeMenu({ ...admin, menus: ["opportunities"] }, "accounts", { sales: true })).toBe(false);
    expect(canSeeMenu({ ...admin, menus: ["accounts"] }, "accounts", { sales: true })).toBe(true);
  });
});

describe("lead lifecycle access", () => {
  it("uses the sales feature for navigation and direct routes", () => {
    expect(MENU_FEATURES.leads).toBe("sales");
    expect(canSeeMenu(admin, "leads", { sales: true })).toBe(true);
    expect(canSeeMenu(admin, "leads", { sales: false })).toBe(false);
    expect(canAccessPath(admin, "/leads", { sales: true })).toBe(true);
    expect(canAccessPath(admin, "/leads", { sales: false })).toBe(false);
  });

  it("honors explicit role menu grants", () => {
    const user = { ...admin, menus: ["opportunities"] };
    expect(canSeeMenu(user, "leads", { sales: true })).toBe(false);
    expect(canSeeMenu({ ...user, menus: ["leads"] }, "leads", { sales: true })).toBe(true);
  });
});

describe("module builder workspace entitlement", () => {
  it("is independent from orders and service operations", () => {
    const features = { operations: false, module_builder: true };

    expect(canSeeMenu(admin, "orders", features)).toBe(false);
    expect(canSeeMenu(admin, "service-orders", features)).toBe(false);
    expect(canSeeMenu(admin, "modules", features)).toBe(true);
    expect(canSeeMenu(admin, "automations", features)).toBe(true);
  });

  it("locks module builder and its automation APIs navigation together", () => {
    const features = { operations: true, module_builder: false };

    expect(canSeeMenu(admin, "orders", features)).toBe(true);
    expect(canSeeMenu(admin, "modules", features)).toBe(false);
    expect(canSeeMenu(admin, "automations", features)).toBe(false);
  });

  it("keeps module builder enabled for existing workspaces without the new flag", () => {
    expect(canSeeMenu(admin, "modules", { operations: false })).toBe(true);
    expect(canSeeMenu(admin, "automations", { operations: false })).toBe(true);
  });

  it("uses distinct backend feature keys", () => {
    expect(MENU_FEATURES.orders).toBe("operations");
    expect(MENU_FEATURES["service-orders"]).toBe("operations");
    expect(MENU_FEATURES.modules).toBe("module_builder");
    expect(MENU_FEATURES.automations).toBe("module_builder");
  });
});


describe("direct route access", () => {
  const employee: SessionUser = {
    id: "employee-1",
    org_id: "org-1",
    name: "Employee",
    email: "employee@example.com",
    role: "employee",
  };

  it("blocks privileged screens before their page components mount", () => {
    expect(canAccessPath(employee, "/users", {})).toBe(false);
    expect(canAccessPath(employee, "/rates", {})).toBe(false);
    expect(canAccessPath(employee, "/administration", {})).toBe(false);
    expect(canAccessPath(employee, "/modules", {})).toBe(false);
  });

  it("keeps employee work, security and dynamic permitted routes available", () => {
    expect(canAccessPath(employee, "/opportunities", {})).toBe(true);
    expect(canAccessPath(employee, "/security", {})).toBe(true);
    expect(canAccessPath(employee, "/apps", {})).toBe(true);
    expect(canAccessPath(admin, "/modules/custom-records", {})).toBe(true);
  });

  it("applies client feature switches to direct URLs", () => {
    expect(canAccessPath(admin, "/modules", { module_builder: false })).toBe(false);
    expect(canAccessPath(admin, "/orders", { operations: false })).toBe(false);
    expect(canAccessPath(admin, "/orders", { operations: true })).toBe(true);
    expect(canAccessPath(admin, "/clients", { sales: true })).toBe(true);
    expect(canAccessPath(admin, "/clients", { sales: false })).toBe(false);
  });

  it("inherits existing customer grants for client editors without opening writes to employees", () => {
    expect(canAccessPath({ ...admin, menus: ["organizations"] }, "/clients", {})).toBe(true);
    expect(canAccessPath({ ...admin, menus: ["opportunities"] }, "/clients", {})).toBe(false);
    expect(canAccessPath({ ...employee, menus: ["organizations"] }, "/clients", {})).toBe(false);
  });
});


describe("protected route fallback", () => {
  const employee: SessionUser = {
    id: "employee-2",
    org_id: "org-1",
    name: "Employee Two",
    email: "employee.two@example.com",
    role: "employee",
  };

  it("denies unregistered legacy pages and permits quotation details through sales access", () => {
    expect(canAccessPath(employee, "/clients", {})).toBe(false);
    expect(canAccessPath(employee, "/unknown-protected-page", {})).toBe(false);
    expect(canAccessPath(employee, "/quote/quote-1", {})).toBe(true);
    expect(canAccessPath(employee, "/quote/quote-1", { sales: false })).toBe(false);
  });
});
