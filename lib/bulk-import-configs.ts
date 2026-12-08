import { importBoolean, importChoice, importDate, importList, importNumber, normalizeImportLabel, type BulkImportConfig, type ImportValues } from "./bulk-import";

type Named = { id: string; name: string };
type RoleOption = Named & { base_role: string };
type OrgOption = Named & { parent_id?: string | null };
type UserOption = { id: string; name?: string; first_name?: string; last_name?: string; email?: string; employee_code?: string | null; username?: string };
type ProductOption = Named & { level: number; parent_id?: string | null };
type SettingOption = { key: string; label?: string };

const optional = (value: string) => value.trim() || undefined;
const validDateOpt = (value: string | undefined, label: string) => {
  const v = (value ?? "").trim();
  if (!v) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw new Error(`${label} must be YYYY-MM-DD.`);
  return v;
};
const keyOf = (values: ImportValues, fields: string[]) => fields.map((field) => normalizeImportLabel(values[field])).join("");
const choices = <T extends Named>(items: T[]) => items.map((item) => ({ value: item.id, label: item.name }));
const userName = (user: UserOption) => user.name ?? `${user.first_name ?? ""} ${user.last_name ?? ""}`.trim();

function uniqueExisting<T>(items: T[], fields: string[][], values: (item: T, field: string) => unknown): Record<string, string[]> {
  return Object.fromEntries(fields.map((group) => [group.join("|"), items.map((item) => keyOf(Object.fromEntries(group.map((field) => [field, String(values(item, field) ?? "")])), group)).filter((key) => key !== "" && key !== "")]));
}

export function usersImport({ roles, orgs, users, vehicles }: { roles: RoleOption[]; orgs: OrgOption[]; users: UserOption[]; vehicles: SettingOption[] }): BulkImportConfig {
  const roleChoices = roles.filter((role) => role.base_role !== "super_admin").map((role) => ({ value: role.id, label: role.name, aliases: [role.base_role] }));
  const managerChoices = users.map((user) => ({ value: user.id, label: userName(user), aliases: [user.email ?? "", user.employee_code ?? "", user.username ?? ""] }));
  return {
    entity: "users", title: "Bulk user onboarding", endpoint: "/api/v1/users",
    fields: [
      { key: "first_name", label: "First name", required: true, example: "Asha", aliases: ["given name"] },
      { key: "last_name", label: "Last name", example: "Rao", aliases: ["surname"] },
      { key: "email", label: "Email", required: true, example: "asha.rao@example.com", aliases: ["email address", "work email"] },
      { key: "username", label: "Username", required: true, example: "asha.rao", description: "3–64 letters, digits, dots, underscores or hyphens; unique." },
      { key: "mobile", label: "Mobile", example: "+91 9876543210", aliases: ["phone", "phone number"] },
      { key: "employee_code", label: "Employee code", example: "EMP1001", description: "Optional. Leave blank to use the configured number series." },
      { key: "role", label: "Role", required: true, example: roles[0]?.name ?? "Employee", description: "Existing role name or base role; Super Admin is not importable." },
      { key: "division", label: "Internal division", required: true, example: orgs[0]?.name ?? "SA Portal", aliases: ["organization", "department"] },
      { key: "manager", label: "Manager", example: users[0]?.email ?? "", description: "Optional existing manager name, email, username or employee code." },
      { key: "vehicle", label: "Vehicle", example: vehicles[0]?.key ?? "two_wheeler", description: "Existing vehicle key or label; used for field reimbursement." },
      { key: "shift", label: "Shift", example: "", description: "Optional configured shift key." },
      { key: "date_of_birth", label: "Date of birth", example: "1990-04-17", aliases: ["dob", "birthday"], description: "YYYY-MM-DD; drives birthday announcements." },
      { key: "date_of_joining", label: "Date of joining", example: "2022-07-04", aliases: ["joining date", "doj"], description: "YYYY-MM-DD; drives work-anniversary announcements." },
    ],
    uniqueGroups: [["email"], ["username"], ["employee_code"]],
    existingKeys: uniqueExisting(users, [["email"], ["username"], ["employee_code"]], (user, field) => user[field as keyof UserOption]),
    buildPayload: (v) => {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) throw new Error("Enter a valid email address.");
      if (!/^[a-zA-Z0-9._-]{3,64}$/.test(v.username.trim())) throw new Error("Username must use 3–64 letters, digits, dots, underscores or hyphens.");
      const roleId = importChoice(v.role, "Role", roleChoices);
      const baseRole = roles.find((role) => role.id === roleId)?.base_role;
      return {
        first_name: v.first_name.trim(), last_name: optional(v.last_name), email: v.email.trim(), username: v.username.trim(),
        mobile: optional(v.mobile), employee_code: optional(v.employee_code), role_id: roleId,
        org_id: importChoice(v.division, "Internal division", choices(orgs)),
        manager_id: v.manager ? importChoice(v.manager, "Manager", managerChoices) : undefined,
        vehicle_type: ["employee", "marketing_user"].includes(baseRole ?? "") && v.vehicle ? importChoice(v.vehicle, "Vehicle", vehicles.map((item) => ({ value: item.key, label: item.label ?? item.key }))) : undefined,
        shift_key: optional(v.shift), must_change_password: true,
        date_of_birth: validDateOpt(v.date_of_birth, "Date of birth"), date_of_joining: validDateOpt(v.date_of_joining, "Date of joining"),
      };
    },
    resultText: (response) => typeof response.temporary_password === "string" ? `One-time password: ${response.temporary_password}` : "Created",
  };
}

export function rolesImport(roles: RoleOption[]): BulkImportConfig {
  const baseRoles = ["hr_admin", "md", "manager", "lead", "marketing_user", "employee"].map((value) => ({ value, label: value.replaceAll("_", " ") }));
  return {
    entity: "roles", title: "Bulk role onboarding", endpoint: "/api/v1/roles",
    fields: [
      { key: "name", label: "Role name", required: true, example: "Regional Sales Executive" },
      { key: "description", label: "Description", example: "Owns regional field sales and client visits" },
      { key: "base_role", label: "Base role", required: true, example: "employee", description: "hr_admin, md, manager, lead, marketing_user or employee. Its permission template is applied; review menus afterward." },
      { key: "menus", label: "Menus", example: "dashboard, opportunities, visits", description: "Optional comma-separated menu keys. Defaults to dashboard." },
    ],
    uniqueGroups: [["name"]], existingKeys: uniqueExisting(roles, [["name"]], (role, field) => role[field as keyof RoleOption]),
    buildPayload: (v) => ({ name: v.name.trim(), description: optional(v.description), base_role: importChoice(v.base_role, "Base role", baseRoles), menus: v.menus ? importList(v.menus) : ["dashboard"] }),
  };
}

export function clientsImport(existing: Named[] = []): BulkImportConfig {
  return {
    entity: "clients", title: "Bulk client onboarding", endpoint: "/api/v1/clients",
    fields: [
      { key: "name", label: "Client name", required: true, example: "Acme Industries" },
      { key: "contact_person", label: "Contact person", example: "Nitin Shah" },
      { key: "phone", label: "Phone", example: "+91 9876543210" },
      { key: "email", label: "Email", example: "nitin@acme.example" },
      { key: "industry", label: "Industry", example: "Manufacturing" },
      { key: "address", label: "Address", example: "Mumbai, Maharashtra" },
    ],
    uniqueGroups: [["name"]], existingKeys: uniqueExisting(existing, [["name"]], (item) => item.name),
    buildPayload: (v) => {
      if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) throw new Error("Enter a valid contact email address.");
      return { name: v.name.trim(), contact_person: optional(v.contact_person), phone: optional(v.phone), email: optional(v.email), industry: optional(v.industry), address: optional(v.address) };
    },
  };
}

export function customersImport(customers: OrgOption[]): BulkImportConfig {
  const statuses = [{ value: "active" }, { value: "inactive" }];
  return {
    entity: "customers", title: "Bulk customer onboarding", endpoint: "/api/v1/organizations",
    fields: [
      { key: "name", label: "Customer name", required: true, example: "Acme Industries" },
      { key: "parent", label: "Parent customer", example: "", description: "Optional existing customer company name." },
      { key: "address", label: "Billing address", example: "Mumbai, Maharashtra" },
      { key: "status", label: "Status", example: "active", description: "Active or Inactive; defaults to Active." },
    ],
    uniqueGroups: [["name", "parent"]], existingKeys: uniqueExisting(customers, [["name", "parent"]], (customer, field) => field === "name" ? customer.name : customers.find((item) => item.id === customer.parent_id)?.name),
    buildPayload: (v) => ({ name: v.name.trim(), kind: "customer", parent_id: v.parent ? importChoice(v.parent, "Parent customer", choices(customers)) : undefined, settings: v.address ? { address: v.address.trim() } : {}, status: importChoice(v.status, "Status", statuses, "active") }),
  };
}

export function divisionsImport(divisions: OrgOption[]): BulkImportConfig {
  const parentChoices = choices(divisions);
  return {
    entity: "internal_divisions", title: "Bulk division onboarding", endpoint: "/api/v1/organizations",
    fields: [
      { key: "name", label: "Division name", required: true, example: "Western Sales" },
      { key: "parent", label: "Parent division", required: true, example: divisions[0]?.name ?? "SA Portal", description: "Existing internal division. Parent rows must precede newly imported children." },
      { key: "address", label: "Office address", example: "Andheri East, Mumbai" },
      { key: "latitude", label: "Latitude", example: "19.1136" },
      { key: "longitude", label: "Longitude", example: "72.8697" },
      { key: "radius", label: "Geofence radius (m)", example: "200" },
      { key: "status", label: "Status", example: "active" },
    ],
    uniqueGroups: [["name", "parent"]], existingKeys: uniqueExisting(divisions, [["name", "parent"]], (division, field) => field === "name" ? division.name : divisions.find((item) => item.id === division.parent_id)?.name),
    buildPayload: (v) => {
      const latitude = importNumber(v.latitude, "Latitude", { min: -90, max: 90, optional: true });
      const longitude = importNumber(v.longitude, "Longitude", { min: -180, max: 180, optional: true });
      if ((latitude == null) !== (longitude == null)) throw new Error("Latitude and longitude must be provided together.");
      const radius = importNumber(v.radius, "Geofence radius", { min: 10, max: 100000, optional: true });
      const settings: Record<string, unknown> = {};
      if (v.address) settings.address = v.address.trim();
      if (latitude != null) settings.office_lat = latitude;
      if (longitude != null) settings.office_lng = longitude;
      if (radius != null) settings.geofence_radius_m = radius;
      return { name: v.name.trim(), kind: "internal", parent_id: importChoice(v.parent, "Parent division", parentChoices), settings, status: importChoice(v.status, "Status", [{ value: "active" }, { value: "inactive" }], "active") };
    },
  };
}

export function productsImport(products: ProductOption[], users: UserOption[]): BulkImportConfig {
  const levels = [{ value: "1", label: "Segment" }, { value: "2", label: "Vertical" }, { value: "3", label: "Brand" }, { value: "4", label: "Item" }];
  const parentChoices = products.map((product) => ({ value: product.id, label: product.name, aliases: [`${product.name} ${product.level}`] }));
  const headChoices = users.map((user) => ({ value: user.id, label: userName(user), aliases: [user.employee_code ?? "", user.email ?? ""] }));
  return {
    entity: "products", title: "Bulk product onboarding", endpoint: "/api/v1/products",
    fields: [
      { key: "level", label: "Level", required: true, example: "Item", description: "Segment, Vertical, Brand or Item. Parent rows must already exist." },
      { key: "parent", label: "Parent product", example: "Industrial Valves", description: "Required below Segment; must be exactly one level above." },
      { key: "name", label: "Product name", required: true, example: "Ball valve DN50 PN16" },
      { key: "head", label: "Head", example: "", description: "Optional existing user name, employee code or email for Segment/Vertical." },
      { key: "item_code", label: "Item code", example: "BV-DN50-PN16", description: "Item level only." },
      { key: "unit_price", label: "Unit price", example: "12500", description: "Item level only; numeric INR value without currency." },
      { key: "price_deviation", label: "Price deviation (%)", example: "5", description: "Item level only; 0–100." },
      { key: "sort_order", label: "Sort order", example: "1" },
    ],
    buildPayload: (v) => {
      const level = Number(importChoice(v.level, "Level", levels));
      if (level > 1 && !v.parent) throw new Error("Parent product is required below Segment level.");
      const parentId = v.parent ? importChoice(v.parent, "Parent product", parentChoices) : null;
      const parent = products.find((item) => item.id === parentId);
      if (level === 1 && parentId) throw new Error("A Segment cannot have a product parent.");
      if (parent && parent.level !== level - 1) throw new Error("Parent product must be exactly one level above.");
      return {
        level, parent_id: parentId, name: v.name.trim(),
        head_user_id: level <= 2 && v.head ? importChoice(v.head, "Head", headChoices) : null,
        item_code: level === 4 ? optional(v.item_code) ?? null : null,
        unit_price: level === 4 ? importNumber(v.unit_price, "Unit price", { min: 0, optional: true }) : null,
        price_deviation: level === 4 ? importNumber(v.price_deviation, "Price deviation", { min: 0, max: 100, optional: true }) : null,
        sort_order: importNumber(v.sort_order, "Sort order", { integer: true, optional: true }) ?? 0, is_active: true,
      };
    },
  };
}

export function stagesImport(stages: Named[] = []): BulkImportConfig {
  const outcomes = ["open", "won", "lost", "on_hold", "cancelled"].map((value) => ({ value, label: value.replaceAll("_", " ") }));
  return {
    entity: "stages", title: "Bulk stage onboarding", endpoint: "/api/v1/stage-master",
    fields: [
      { key: "name", label: "Stage name", required: true, example: "Technical evaluation" },
      { key: "percentage", label: "Probability (%)", required: true, example: "50" },
      { key: "sort_order", label: "Sort order", example: "4" },
      { key: "outcome", label: "Outcome", example: "open", description: "open, won, lost, on_hold or cancelled." },
      { key: "colour", label: "Colour", example: "#2563eb", description: "Six-digit hex colour." },
    ],
    uniqueGroups: [["name"]], existingKeys: uniqueExisting(stages, [["name"]], (stage) => stage.name),
    buildPayload: (v) => {
      const outcome = importChoice(v.outcome, "Outcome", outcomes, "open");
      const colour = v.colour.trim() || "#2563eb";
      if (!/^#[0-9a-fA-F]{6}$/.test(colour)) throw new Error("Colour must be a six-digit hex value such as #2563eb.");
      return { name: v.name.trim(), percentage: importNumber(v.percentage, "Probability", { min: 0, max: 100 }), sort_order: importNumber(v.sort_order, "Sort order", { min: 0, integer: true, optional: true }) ?? 0, outcome, colour, is_terminal: ["won", "lost", "cancelled"].includes(outcome), required_fields: [], allowed_roles: [] };
    },
  };
}

export function ratesImport(rates: { vehicle: string; effective_from: string }[], vehicles: SettingOption[]): BulkImportConfig {
  return {
    entity: "expense_rates", title: "Bulk expense-rate onboarding", endpoint: "/api/v1/expense-rates",
    fields: [
      { key: "vehicle", label: "Vehicle", required: true, example: vehicles[0]?.key ?? "car", description: "Existing configured vehicle key or label." },
      { key: "rate_per_km", label: "Rate per km", required: true, example: "12.50" },
      { key: "km_cap_daily", label: "Daily km cap", example: "200" },
      { key: "effective_from", label: "Effective from", required: true, example: "2026-12-01", description: "YYYY-MM-DD. An existing vehicle/date combination is rejected, never overwritten." },
    ],
    uniqueGroups: [["vehicle", "effective_from"]],
    existingKeys: uniqueExisting(rates, [["vehicle", "effective_from"]], (rate, field) => field === "vehicle" ? rate.vehicle : rate.effective_from.slice(0, 10)),
    buildPayload: (v) => ({ vehicle: importChoice(v.vehicle, "Vehicle", vehicles.map((item) => ({ value: item.key, label: item.label ?? item.key }))), rate_per_km: importNumber(v.rate_per_km, "Rate per km", { min: 0 }), km_cap_daily: importNumber(v.km_cap_daily, "Daily km cap", { min: 1, optional: true }) ?? 200, effective_from: importDate(v.effective_from, "Effective from") }),
  };
}

export function leavePoliciesImport(types: { name: string; code: string }[] = []): BulkImportConfig {
  return {
    entity: "leave_policies", title: "Bulk leave-policy onboarding", endpoint: "/api/v1/leaves/types",
    fields: [
      { key: "name", label: "Policy name", required: true, example: "Earned Leave" },
      { key: "code", label: "Unique code", required: true, example: "EL" },
      { key: "accrual_per_year", label: "Annual entitlement", required: true, example: "12" },
      { key: "accrual_mode", label: "Credit frequency", example: "monthly", description: "Monthly or Annual." },
      { key: "notice_days", label: "Advance notice days", example: "2" },
      { key: "min_days", label: "Minimum request days", example: "0.5" },
      { key: "max_consecutive_days", label: "Maximum consecutive days", example: "" },
      { key: "carry_forward", label: "Allow carry forward", example: "Yes" },
      { key: "max_carry", label: "Maximum carry forward", example: "6" },
      { key: "allow_negative", label: "Allow negative balance", example: "No" },
      { key: "working_days", label: "Working weekdays", example: "1,2,3,4,5,6", description: "Comma-separated numbers: Monday 1 through Sunday 7." },
      { key: "session_options", label: "Allowed sessions", example: "full,first_half,second_half" },
    ],
    uniqueGroups: [["code"]], existingKeys: uniqueExisting(types, [["code"]], (type) => type.code),
    buildPayload: (v) => {
      const workingDays = (v.working_days ? importList(v.working_days) : ["1", "2", "3", "4", "5", "6"]).map((day) => importNumber(day, "Working weekday", { min: 1, max: 7, integer: true })!);
      if (!workingDays.length) throw new Error("Select at least one working weekday.");
      const sessions = v.session_options ? importList(v.session_options).map((value) => importChoice(value, "Session", [{ value: "full" }, { value: "first_half" }, { value: "second_half" }])) : ["full", "first_half", "second_half"];
      if (!sessions.length) throw new Error("Select at least one leave session.");
      const carry = importBoolean(v.carry_forward, false);
      return {
        name: v.name.trim(), code: v.code.trim().toUpperCase(), accrual_per_year: importNumber(v.accrual_per_year, "Annual entitlement", { min: 0 }),
        accrual_mode: importChoice(v.accrual_mode, "Credit frequency", [{ value: "monthly" }, { value: "annual" }], "monthly"),
        notice_days: importNumber(v.notice_days, "Advance notice", { min: 0, integer: true, optional: true }) ?? 0,
        min_days: importNumber(v.min_days, "Minimum request", { min: 0, optional: true }) ?? 0.5,
        max_consecutive_days: importNumber(v.max_consecutive_days, "Maximum consecutive days", { min: 1, integer: true, optional: true }),
        carry_forward: carry, max_carry: importNumber(v.max_carry, "Maximum carry forward", { min: 0, optional: true }) ?? 0,
        allow_negative: importBoolean(v.allow_negative, false), working_days: [...new Set(workingDays)], session_options: [...new Set(sessions)],
      };
    },
  };
}

export function holidaysImport(holidays: { day: string }[] = []): BulkImportConfig {
  return {
    entity: "holidays", title: "Bulk holiday onboarding", endpoint: "/api/v1/leaves/holidays",
    fields: [
      { key: "day", label: "Date", required: true, example: "2027-01-26", aliases: ["holiday date"] },
      { key: "name", label: "Holiday name", required: true, example: "Republic Day" },
      { key: "is_optional", label: "Optional", example: "No", description: "Yes for an optional holiday; No for a company holiday." },
    ],
    uniqueGroups: [["day"]], existingKeys: uniqueExisting(holidays, [["day"]], (holiday) => holiday.day.slice(0, 10)),
    buildPayload: (v) => ({ day: importDate(v.day, "Holiday date"), name: v.name.trim(), is_optional: importBoolean(v.is_optional, false) }),
  };
}
