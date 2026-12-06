import Link from "next/link";
import type { ReactNode } from "react";

export type AdminGroup = "People & access" | "Workspace setup" | "Automation & customization" | "Finance & governance";

export default function AdminPageHeader({ group, title, subtitle, action }: {
  group: AdminGroup;
  title: string;
  subtitle: ReactNode;
  action?: ReactNode;
}) {
  return <div className="page-head page-head-actions admin-page-header">
    <div>
      <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/administration">Administration</Link><span aria-hidden="true"> / </span><span>{group}</span></nav>
      <h1>{title}</h1>
      <div className="sub">{subtitle}</div>
    </div>
    {action && <div className="page-actions">{action}</div>}
  </div>;
}
