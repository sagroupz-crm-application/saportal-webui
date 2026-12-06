export type NotificationChannel = "email" | "whatsapp";

export type NotificationTemplateContent = {
  subject: string;
  body_text: string;
  accent_color: string;
  header_label: string;
  footer_note: string;
  button_label: string;
};

export type NotificationTemplate = {
  id: string;
  channel: NotificationChannel;
  kind: string;
  name: string;
  description: string;
  content: NotificationTemplateContent;
  is_default: boolean;
  is_active: boolean;
  status: "active" | "inactive";
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
  creator_name: string;
  updater_name: string;
};

export type NotificationTemplateVersion = {
  id: string;
  template_id: string;
  version: number;
  name: string;
  description: string;
  content: NotificationTemplateContent;
  creator_name: string;
  created_at: string;
};

export const DEFAULT_NOTIFICATION_CONTENT: NotificationTemplateContent = {
  subject: "Action required: {{notification_title}}",
  body_text: "Hello {{recipient_name}},\n\n{{notification_title}}\n\n{{notification_body}}",
  accent_color: "#17212B",
  header_label: "SA Portal",
  footer_note: "Please review this notification at your earliest convenience.",
  button_label: "Review notification",
};

export const NOTIFICATION_KINDS = [
  ["all", "All notification kinds"],
  ["approval", "Approvals"],
  ["attendance_approval", "Attendance approvals"],
  ["leave_status", "Leave status"],
  ["claim_status", "Expense claim status"],
  ["visit_decision", "Visit decisions"],
  ["follow_up", "Follow-ups"],
  ["mention", "Mentions"],
  ["reminder", "Reminders"],
  ["automation", "Automation"],
  ["task", "Tasks"],
] as const;

export const NOTIFICATION_PLACEHOLDERS = [
  ["recipient_name", "Recipient name"],
  ["notification_title", "Notification title"],
  ["notification_body", "Original message"],
  ["recipient_email", "Recipient email"],
  ["notification_kind", "Notification kind"],
  ["channel", "Delivery channel"],
  ["portal_url", "Portal URL"],
  ["approval_url", "Secure approval URL"],
] as const;
