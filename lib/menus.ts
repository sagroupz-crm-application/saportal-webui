import type { Role, SessionUser } from "@/lib/api";

// One canonical registry drives navigation, app launcher, search and role access.
export type MenuItem = {
  key: string;
  href: string;
  label: string;
  icon: string;
  group: string;
  description: string;
};

export const MENU_REGISTRY: MenuItem[] = [
  { key: "dashboard", href: "/dashboard", label: "Overview", icon: "dashboard", group: "Workspace", description: "Your daily landing view — AI brief, goals, approvals and personalized dashboards." },
  { key: "announcements", href: "/announcements", label: "Announcements", icon: "megaphone", group: "Workspace", description: "Birthdays, anniversaries, appreciations and achievements shared with the whole company." },
  { key: "collaboration", href: "/collaboration", label: "Collaboration", icon: "collaboration", group: "Workspace", description: "Shared team spaces for existing tasks, schedules, checklists, conversations, files and activity." },
  { key: "leads", href: "/leads", label: "Leads", icon: "users", group: "Sales", description: "Capture, assign, qualify and convert prospects into customers and opportunities." },
  { key: "opportunities", href: "/opportunities", label: "Opportunities", icon: "layers", group: "Sales", description: "Manage deals, contacts, products, quotations and stage history." },
  { key: "products", href: "/products", label: "Product Master", icon: "tag", group: "Sales", description: "Configure segments, verticals, brands, items and pricing." },
  { key: "sales-targets", href: "/sales-targets", label: "Sales Targets", icon: "chart", group: "Sales", description: "Set annual salesperson targets by segment, vertical and brand with monthly splits and attainment dashboards." },
  { key: "organizations", href: "/organizations", label: "Customers", icon: "org", group: "Sales", description: "Maintain external customer companies and their parent groups." },
  { key: "accounts", href: "/accounts", label: "Account 360", icon: "org", group: "Sales", description: "One customer workspace for relationships, pipeline, quotations, orders and collaborative work." },
  { key: "sales-dashboard", href: "/sales-dashboard", label: "Sales Dashboard", icon: "chart", group: "Sales", description: "Pipeline, closures, stage funnel, outcomes and team performance with click-to-drill details." },

  { key: "orders", href: "/orders", label: "Orders & Payments", icon: "receipt", group: "Operations", description: "Track sales orders, collections and payment status." },
  { key: "service-orders", href: "/service-orders", label: "Service Dispatch", icon: "route", group: "Operations", description: "Plan service work and assign skilled technicians." },

  { key: "attendance", href: "/attendance", label: "Attendance", icon: "clock", group: "People", description: "Check-in, shifts, regularization and attendance approvals." },
  { key: "onboarding", href: "/onboarding", label: "Onboarding", icon: "usercheck", group: "People", description: "New-joiner registration — personal, education, experience, family and nominee details plus documents. HR validates and the real role activates." },
  { key: "referrals", href: "/referrals", label: "Referrals", icon: "users", group: "People", description: "Open positions, employee referrals and the requirement-to-hire pipeline with referral bonuses." },
  { key: "beat-plans", href: "/beat-plans", label: "Beat & Tasks", icon: "map", group: "People", description: "Schedule customer visits, assign collaborative work, and track task time." },
  { key: "visits", href: "/visits", label: "Field Visits", icon: "pin", group: "People", description: "Track visits, location, distance and visit approvals." },
  { key: "timesheets", href: "/timesheets", label: "Timesheets", icon: "calendar", group: "People", description: "Record project hours and submit weekly timesheets." },
  { key: "leaves", href: "/leaves", label: "Leaves & Holidays", icon: "sun", group: "People", description: "Leave requests, balances, policies and holiday calendars." },
  { key: "payroll", href: "/payroll", label: "Payroll", icon: "briefcase", group: "People", description: "Salary structures, attendance inputs and monthly payslips." },
  { key: "goals", href: "/goals", label: "Goals & Appraisal", icon: "flag", group: "People", description: "Performance goals with head and HR approval, quarterly reviews with marks and comments, and PLR salary revisions." },

  { key: "trips", href: "/trips", label: "Travel & Bills", icon: "plane", group: "Finance", description: "Submit travel, food, lodging and other expense bills." },
  { key: "claims", href: "/claims", label: "Expense Claims", icon: "receipt", group: "Finance", description: "Consolidate expenses and follow reimbursement approvals." },
  { key: "rates", href: "/rates", label: "Expense Rates", icon: "gauge", group: "Administration", description: "Configure vehicle rates and reimbursement rules." },

  { key: "reports", href: "/reports", label: "Reports", icon: "chart", group: "Insights", description: "Build, save, group and export operational reports." },
  { key: "ask-ai", href: "/ask-ai", label: "AI Assistant", icon: "sparkles", group: "Insights", description: "Ask questions and review contextual business insights." },
  { key: "notifications", href: "/notifications", label: "Notifications", icon: "bell", group: "Workspace", description: "Read notifications, mentions and approval updates." },
  { key: "bugs", href: "/bugs", label: "Report & Bug", icon: "bug", group: "Support", description: "Report application issues and track them through triage to closure." },
  { key: "requests", href: "/requests", label: "Requests", icon: "ticket", group: "Support", description: "Raise internal requests — travel tickets, advances, IT support, visiting cards — with multi-level approvals and automatic SLA escalation." },

  { key: "users", href: "/users", label: "Users", icon: "users", group: "Administration", description: "Create users, assign roles, managers, shifts and internal divisions." },
  { key: "clients", href: "/clients", label: "Client Master", icon: "org", group: "Administration", description: "Maintain client contacts used by visits, schedules and field work." },
  { key: "internal-organizations", href: "/internal-organizations", label: "Internal Divisions", icon: "org", group: "Administration", description: "Manage the company's divisions, sub-divisions and office attendance locations." },
  { key: "roles", href: "/roles", label: "Roles & Access", icon: "shield", group: "Administration", description: "Configure roles and menu-level access permissions." },
  { key: "stages", href: "/stages", label: "Opportunity Stages", icon: "flag", group: "Administration", description: "Define sales stages, probabilities and outcomes." },
  { key: "audit-logs", href: "/audit-logs", label: "Audit Logs", icon: "history", group: "Administration", description: "Review user activity and sensitive configuration changes." },
  { key: "settings", href: "/settings", label: "Business Rules", icon: "gear", group: "Administration", description: "Configure calendars, shifts, policies and approval bands." },
  { key: "client-setup", href: "/client-setup", label: "Workspace & Hierarchy", icon: "network", group: "Administration", description: "Manage modules, appearance, client profile and hierarchy." },
  { key: "quotation-templates", href: "/quotation-templates", label: "Quotation Templates", icon: "receipt", group: "Administration", description: "Design reusable quotation layouts, terms, branding and AI-assisted drafts." },
  { key: "custom-fields", href: "/custom-fields", label: "Custom Fields", icon: "fields", group: "Administration", description: "Add dynamic fields to business screens without code changes." },
  { key: "workflows", href: "/workflows", label: "Approval Workflows", icon: "workflow", group: "Administration", description: "Build client-specific, multi-step approval workflows." },
  { key: "automations", href: "/automations", label: "Automation Rules", icon: "workflow", group: "Administration", description: "Run event-based actions asynchronously with retries and auditable delivery logs." },
  { key: "modules", href: "/modules", label: "Module Builder", icon: "blocks", group: "Administration", description: "Create lightweight custom modules and dynamic records." },
];

export const MENU_GROUPS = ["Workspace", "Sales", "People", "Finance", "Operations", "Insights", "Support", "Administration"];

// Only task screens appear in the primary navigation. Configuration lives in
// the Administration app; notifications are available from the top bar.
export const APP_MENU_KEYS = [
  "dashboard", "announcements", "collaboration", "leads", "opportunities", "products", "sales-targets", "organizations", "accounts", "sales-dashboard",
  "attendance", "beat-plans", "visits", "timesheets", "leaves", "payroll", "goals", "onboarding", "referrals",
  "trips", "claims", "orders", "service-orders", "reports", "ask-ai", "bugs", "requests",
];

export const ADMIN_MENU_KEYS = [
  "users", "clients", "internal-organizations", "roles", "stages", "client-setup", "quotation-templates", "workflows", "automations", "custom-fields",
  "settings", "rates", "modules", "audit-logs",
];

// Every registered administration destination must have a visible home here.
// Keep this registry next to menu access so a new master cannot be omitted from
// the Administration landing page while remaining reachable only by direct URL.
export const ADMINISTRATION_SECTIONS = [
  { title: "People & access", keys: ["users", "roles"], help: "Manage identities, responsibilities and screen access." },
  { title: "Workspace setup", keys: ["client-setup", "internal-organizations", "settings", "clients", "stages", "quotation-templates"], help: "Configure modules, appearance, internal divisions, client contacts, sales documents and business policies." },
  { title: "Automation & customization", keys: ["workflows", "automations", "custom-fields", "modules"], help: "Adapt data, approvals and event-based actions without changing source code." },
  { title: "Finance & governance", keys: ["rates", "audit-logs"], help: "Maintain reimbursement rates and review system activity." },
];

const ALL: Role[] = ["super_admin", "hr_admin", "md", "manager", "lead", "marketing_user", "employee"];
const ADMINS: Role[] = ["super_admin", "hr_admin"];
const CLIENT_EDITORS: Role[] = ["super_admin", "hr_admin", "manager", "lead"];
const LEGACY_ROLES: Record<string, Role[]> = {
  dashboard: ALL, "sales-dashboard": ALL, collaboration: ALL, attendance: ALL, visits: ALL, timesheets: ALL,
  leads: ALL, opportunities: ALL, products: ALL, trips: ALL, claims: ALL,
  rates: ADMINS, organizations: ALL, accounts: ALL, orders: ALL, "service-orders": ALL,
  modules: ADMINS, users: ADMINS, clients: CLIENT_EDITORS, "internal-organizations": ADMINS, roles: ADMINS, stages: ADMINS,
  "audit-logs": ["super_admin", "hr_admin", "md", "manager"],
  settings: ["super_admin", "hr_admin", "md"], "client-setup": ADMINS,
  "quotation-templates": ADMINS, "custom-fields": ADMINS, workflows: ADMINS, automations: ADMINS, "ask-ai": ALL,
  reports: ALL, notifications: ALL, goals: ALL, "sales-targets": ALL,
};

export const MENU_FEATURES: Record<string, string> = {
  dashboard: "sales", "sales-dashboard": "sales", leads: "sales", opportunities: "sales", products: "sales", organizations: "sales", accounts: "sales", clients: "sales", stages: "sales", "quotation-templates": "sales",
  attendance: "attendance", timesheets: "timesheets", leaves: "leaves", payroll: "payroll",
  trips: "claims", claims: "claims", rates: "claims",
  visits: "field_tracking", "beat-plans": "field_tracking", collaboration: "field_tracking",
  orders: "operations", "service-orders": "operations",
  modules: "module_builder", automations: "module_builder",
  reports: "reports", "ask-ai": "ai", notifications: "notifications", "sales-targets": "sales",
};

export function canSeeMenu(user: SessionUser, key: string, features: Record<string, boolean>): boolean {
  const feature = MENU_FEATURES[key];
  if (feature && features[feature] === false) return false;
  // The legacy Client Master shares the backend editor roles and predates its
  // own menu key. Existing customer grants keep working; explicit grants also work.
  if (key === "clients" && !CLIENT_EDITORS.includes(user.role)) return false;
  if (user.menus) return user.menus.includes(key) || (key === "clients" && user.menus.includes("organizations"));
  return (LEGACY_ROLES[key] ?? ALL).includes(user.role);
}

export function canSeeAdministration(user: SessionUser, features: Record<string, boolean>): boolean {
  return ADMIN_MENU_KEYS.some((key) => canSeeMenu(user, key, features));
}

// Navigation visibility alone is not access control: direct URLs must use the
// same role and client-feature decision before a page can mount and fetch data.
export function canAccessPath(user: SessionUser, pathname: string, features: Record<string, boolean>): boolean {
  if (pathname === "/apps" || pathname === "/security") return true;
  if (pathname === "/administration") return canSeeAdministration(user, features);
  if (pathname === "/quote" || pathname.startsWith("/quote/")) return canSeeMenu(user, "opportunities", features);
  const item = MENU_REGISTRY.find((menu) => pathname === menu.href || pathname.startsWith(`${menu.href}/`));
  return item ? canSeeMenu(user, item.key, features) : false;
}
