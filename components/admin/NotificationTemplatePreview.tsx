import type { CSSProperties } from "react";
import { Mail, MessageCircle } from "lucide-react";
import type { NotificationChannel, NotificationTemplateContent } from "@/lib/notificationTemplates";
import styles from "./NotificationTemplates.module.css";

const samples: Record<string, string> = {
  recipient_name: "Alex Morgan",
  recipient_email: "alex@example.invalid",
  notification_title: "Leave request requires approval",
  notification_body: "A team member submitted a request for your review.",
  notification_kind: "approval",
  channel: "email",
  portal_url: "https://portal.example.invalid/approvals",
  approval_url: "https://portal.example.invalid/approval/sample-token",
};

function render(value: string, channel: NotificationChannel) {
  return value.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (match, key: string) => key === "channel" ? channel : samples[key] ?? match);
}

export default function NotificationTemplatePreview({ content, channel }: { content: NotificationTemplateContent; channel: NotificationChannel }) {
  const accent = /^#[0-9A-Fa-f]{6}$/.test(content.accent_color) ? content.accent_color : "#17212B";
  const subject = render(content.subject, channel).trim() || "SA Portal: Leave request requires approval";
  const body = render(content.body_text, channel).trim();
  const footer = render(content.footer_note, channel).trim();
  const button = content.button_label.trim() || "Review notification";
  const link = "https://portal.example.invalid/approval/sample-token";

  if (channel === "whatsapp") return <div className={styles.phonePreview} aria-label="Sample WhatsApp notification">
    <div className={styles.phoneHeader}><MessageCircle size={18} /><div><b>SA Portal</b><small>Representative WhatsApp preview</small></div></div>
    <div className={styles.chatArea}>
      <div className={styles.chatBubble}>
        <div className={styles.whatsAppBody}>{body}</div>
        <div className={styles.whatsAppLink}>Review and approve/reject securely: {link}</div>
        {footer && <div className={styles.whatsAppFooter}>{footer}</div>}
        <div className={styles.automated}>This is an automated SA Portal notification.</div>
      </div>
    </div>
    <p className={styles.sampleNote}>Sample only. Karix/Meta may require an approved business message template and recipient opt-in.</p>
  </div>;

  return <div className={styles.emailPreview} aria-label="Sample email notification">
    <div className={styles.emailHeader} style={{ "--template-accent": accent } as CSSProperties}>
      <strong>{content.header_label || "SA Portal"}</strong><span>Business workspace notification</span>
    </div>
    <div className={styles.emailBody}>
      <div className={styles.emailMeta}><Mail size={15} /><span>Representative email preview</span></div>
      <h3>{subject}</h3>
      <div className={styles.emailMessage}>{body}</div>
      <span className={styles.emailButton} style={{ "--template-accent": accent } as CSSProperties}>{button}</span>
      <p className={styles.secureNote}>The secure link expires and can be used once. The recipient confirms the decision in a browser.</p>
      {footer && <p className={styles.emailFooter}>{footer}</p>}
      <p className={styles.automated}>Automated notification from SA Portal. Please do not reply to this email.</p>
    </div>
  </div>;
}
