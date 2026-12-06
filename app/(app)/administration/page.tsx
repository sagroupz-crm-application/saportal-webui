"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AppIcon from "@/components/AppIcon";
import { api, getUser, type SessionUser } from "@/lib/api";
import { ADMINISTRATION_SECTIONS, ADMIN_MENU_KEYS, MENU_FEATURES, MENU_REGISTRY, canSeeMenu } from "@/lib/menus";
import { useLabels } from "@/lib/labels";

export default function AdministrationPage() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [features, setFeatures] = useState<Record<string, boolean>>({});
  const labels = useLabels();
  useEffect(() => {
    setUser(getUser());
    api<{ data: { settings?: { features?: Record<string, boolean> } } }>("/api/v1/workspace")
      .then((r) => setFeatures(r.data.settings?.features ?? {})).catch(() => {});
  }, []);
  // Permission controls visibility in Administration; module entitlements control
  // whether the resulting destination is available and are shown explicitly.
  const allowed = useMemo(() => new Set(user ? ADMIN_MENU_KEYS.filter((key) => canSeeMenu(user, key, {})) : []), [user]);

  return <div>
    <div className="page-head page-head-actions">
      <div><div className="breadcrumb">Workspace / Administration</div><h1>Administration</h1><div className="sub">One place for setup, access control and client-specific customization.</div></div>
      <Link className="button ghost" href="/apps"><AppIcon name="grid" /> All apps</Link>
    </div>
    <div className="admin-sections">
      {ADMINISTRATION_SECTIONS.map((section) => {
        const items = MENU_REGISTRY.filter((m) => section.keys.includes(m.key) && allowed.has(m.key)).map((item) => {
          if (item.key === "stages") return { ...item, label: `${labels.opportunity.plural} Stages` };
          if (item.key === "internal-organizations") return { ...item, label: labels.internal_division.plural };
          return item;
        });
        if (!items.length) return null;
        return <section className="admin-section" key={section.title}>
          <div className="section-head"><div><h2>{section.title}</h2><p>{section.help}</p></div></div>
          <div className="admin-link-grid">{items.map((item) => {
            const feature = MENU_FEATURES[item.key];
            const locked = !!feature && features[feature] === false;
            const content = <><span className="admin-link-icon"><AppIcon name={item.icon} size={20} /></span><span><strong>{item.label}</strong><span>{item.description}</span>{locked && <span className="workspace-lock">Disabled by workspace · enable the {feature.replaceAll("_", " ")} module in Workspace & Hierarchy.</span>}</span><span className="admin-link-arrow" aria-hidden="true">{locked ? "🔒" : "→"}</span></>;
            return locked ? <div className="admin-link locked" aria-disabled="true" key={item.key}>{content}</div> : <Link href={item.href} className="admin-link" key={item.key}>{content}</Link>;
          })}</div>
        </section>;
      })}
    </div>
  </div>;
}
