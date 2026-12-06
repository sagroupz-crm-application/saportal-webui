export type FieldDefinition = {
  name: string;
  label: string;
  type: "text" | "textarea" | "number" | "date" | "select" | "boolean" | "url" | "user";
  required: boolean;
  options?: string[];
  sort_order: number;
};

export type DynamicModule = {
  id: string;
  slug: string;
  singular_label: string;
  plural_label: string;
  icon: string;
  description: string;
  fields: FieldDefinition[];
  is_active: boolean;
  record_count: number;
  created_at: string;
  updated_at: string;
};

export type DynamicValue = string | number | boolean;
export type DynamicData = Record<string, DynamicValue>;
export type DynamicRecord = {
  id: string;
  module_id: string;
  owner_id?: string;
  owner_name?: string;
  status: string;
  data: DynamicData;
  created_at: string;
  updated_at: string;
};

export type AutomationRule = {
  id: string;
  module_id: string;
  module_name?: string;
  name: string;
  event: "create" | "update";
  condition_field: string;
  condition_operator: string;
  condition_value: string;
  action: "set_status" | "notify_owner";
  action_value: string;
  priority: number;
  is_active: boolean;
  created_at: string;
};

export type AutomationLog = {
  id: string;
  rule_name?: string;
  record_id: string;
  module?: string;
  event: string;
  result: string;
  message: string;
  created_at: string;
};

export type UserOption = { id: string; name: string; employee_code?: string; role?: string };
export type OrgOption = { id: string; name: string; parent_id?: string | null };
export type ProductOption = { id: string; name: string; level: number; item_code?: string; unit_price?: number };

export type OrderItem = {
  product_id?: string;
  item_name: string;
  item_code: string;
  quantity: number;
  unit_price: number;
};

export type SalesOrder = {
  id: string;
  order_number: string;
  customer_org_id?: string;
  customer_name?: string;
  project_id?: string;
  project_name?: string;
  owner_id?: string;
  owner_name?: string;
  status: string;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paid_amount: number;
  payment_status: string;
  notes: string;
  custom_fields?: Record<string, string | number | boolean | string[] | null>;
  created_at: string;
  updated_at: string;
  items?: OrderItem[];
};

export type ServiceOrder = {
  id: string;
  service_number: string;
  customer_org_id?: string;
  customer_name?: string;
  project_id?: string;
  project_name?: string;
  title: string;
  description: string;
  priority: string;
  status: string;
  required_skills: string[];
  scheduled_start?: string;
  scheduled_end?: string;
  assignee_id?: string;
  assignee_name?: string;
  location_text: string;
  latitude?: number;
  longitude?: number;
  resolution: string;
  created_at: string;
  updated_at: string;
};

export type Technician = {
  user_id: string;
  name: string;
  employee_code: string;
  skills: string[];
  matched_skills: number;
  proficiency: number;
  open_jobs: number;
  score: number;
};

export const money = (value: number) => `₹${Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
export const shortDate = (value?: string) => value ? new Date(value).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
