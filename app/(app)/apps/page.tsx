"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import AppIcon from "@/components/AppIcon";
import { api, getUser, type SessionUser } from "@/lib/api";
import { APP_MENU_KEYS, MENU_REGISTRY, canSeeAdministration, canSeeMenu } from "@/lib/menus";

export default function AppsPage() {
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [features, setFeatures] = useState<Record<string, boolean>>({});
  const [workspace, setWorkspace] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    setUser(getUser());
    api<{ data: { name: string; settings?: { features?: Record<string, boolean> } } }>("/api/v1/workspace")
      .then((r) => { setWorkspace(r.data.name); setFeatures(r.data.settings?.features ?? {}); })
      .catch(() => {});
  }, []);

  const apps = useMemo(() => {
    if (!user) return [];
    return MENU_REGISTRY.filter((m) => APP_MENU_KEYS.includes(m.key) && canSeeMenu(user, m.key, features))
      .filter((m) => `${m.label} ${m.description}`.toLowerCase().includes(query.toLowerCase()));
  }, [user, features, query]);

  return <div className="apps-page">
    <div className="apps-hero">
      <div>
        <div className="workspace-eyebrow">{workspace || user?.workspace_name || "Workspace"}</div>
        <h1>Your workspace</h1>
        <p>Open an app to manage daily work, or use search to find a screen.</p>
      </div>
      <label className="apps-search">
        <span className="sr-only">Search apps</span>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search apps and screens…" autoFocus />
      </label>
    </div>
    <div className="app-grid">
      {apps.map((app) => <button className="app-card" key={app.key} onClick={() => router.push(app.href)}>
        <span className={`app-icon app-icon-${app.group.toLowerCase()}`}><AppIcon name={app.icon} size={23} /></span>
        <span className="app-card-copy"><strong>{app.label}</strong><span>{app.description}</span></span>
        <span className="app-open" aria-hidden="true">→</span>
      </button>)}
      {user && canSeeAdministration(user, features) && !query && <button className="app-card" onClick={() => router.push("/administration")}>
        <span className="app-icon app-icon-administration"><AppIcon name="gear" size={23} /></span>
        <span className="app-card-copy"><strong>Administration</strong><span>Users, access, workflows, business rules and workspace setup.</span></span>
        <span className="app-open" aria-hidden="true">→</span>
      </button>}
    </div>
    {user && !apps.length && query && <div className="empty-state"><AppIcon name="grid" size={28} /><h2>No matching apps</h2><p>Try another name or clear your search.</p><button className="ghost" onClick={() => setQuery("")}>Clear search</button></div>}
  </div>;
}
