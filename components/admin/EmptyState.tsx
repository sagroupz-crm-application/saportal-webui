import type { ReactNode } from "react";
import AppIcon from "@/components/AppIcon";

export default function EmptyState({ icon = "fields", title, message, action }: {
  icon?: string;
  title: string;
  message: string;
  action?: ReactNode;
}) {
  return <div className="empty-state admin-empty-state">
    <span className="admin-empty-icon"><AppIcon name={icon} size={22} /></span>
    <h2>{title}</h2>
    <p>{message}</p>
    {action}
  </div>;
}
