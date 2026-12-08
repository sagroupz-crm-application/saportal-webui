"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, ReactNode } from "react";
import { ChevronDown, LogOut, Menu, Search, Star, X } from "lucide-react";
import { api, getUser, logout, type SessionUser } from "@/lib/api";
import { PINS_EVENT, getFavorites, getRecents, isFavorite, pushRecent, toggleFavorite, type RecentPage } from "@/lib/pins";
import {
  ADMIN_MENU_KEYS, APP_MENU_KEYS, MENU_GROUPS, MENU_REGISTRY,
  canAccessPath, canSeeAdministration, canSeeMenu, type MenuItem,
} from "@/lib/menus";
import AppIcon from "@/components/AppIcon";
import Toaster from "@/components/Toaster";
import ApprovalCenter from "@/components/ApprovalCenter";
import NotificationBell from "@/components/NotificationBell";
import ThemeToggle from "@/components/ThemeToggle";
import { ConfirmHost } from "@/components/Confirm";
import { useLabels, type LabelMap } from "@/lib/labels";
import "../approval-center.css";
import "../announcements.css";
import "../requests.css";
import "../onboarding.css";

const MENU_LABEL_KEYS: Record<string, keyof LabelMap> = {
  opportunities: "opportunity", stages: "opportunity", organizations: "customer",
  visits: "visit", "internal-organizations": "internal_division", claims: "claim", "beat-plans": "beat_plan",
};

function localizedMenuLabel(item: MenuItem, labels: LabelMap) {
  const key = MENU_LABEL_KEYS[item.key];
  if (!key) return item.label;
  return item.key === "stages" ? `${labels[key].plural} Stages` : labels[key].plural;
}

type QuickAction = { key: string; label: string; hint: string; icon: string; href: string; menuKey: string };

type SearchRecord = { type: string; label: string; id: string; title: string; subtitle: string; href: string };

const RECORD_ICONS: Record<string, string> = { lead: "users", opportunity: "layers", customer: "org", user: "users" };

// One-click jumps surfaced at the top of the command palette. Each action
// inherits access control from the screen it belongs to.
const QUICK_ACTIONS: QuickAction[] = [
  { key: "qa-lead", label: "New lead", hint: "Capture and assign a prospect", icon: "users", href: "/leads", menuKey: "leads" },
  { key: "qa-opportunity", label: "New opportunity", hint: "Start a deal with products and value", icon: "layers", href: "/opportunities", menuKey: "opportunities" },
  { key: "qa-visit", label: "New field visit", hint: "Check in at a customer location", icon: "pin", href: "/visits", menuKey: "visits" },
  { key: "qa-claim", label: "New expense claim", hint: "Submit travel or local conveyance bills", icon: "receipt", href: "/claims", menuKey: "claims" },
  { key: "qa-goal", label: "Set my goal", hint: "Draft a performance goal for approval", icon: "flag", href: "/goals", menuKey: "goals" },
  { key: "qa-bug", label: "Report a bug", hint: "Log an application issue for triage", icon: "bug", href: "/bugs", menuKey: "bugs" },
];

type Workspace = {
  name: string;
  code: string;
  settings?: {
    features?: Record<string, boolean>;
    appearance?: { accent?: string; density?: string; navigation?: string };
  };
};

export default function AppLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [features, setFeatures] = useState<Record<string, boolean>>({});
  const [ready, setReady] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [workspaceAttempt, setWorkspaceAttempt] = useState(0);
  const [navOpen, setNavOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [favoriteKeys, setFavoriteKeys] = useState<string[]>([]);
  const [recents, setRecents] = useState<RecentPage[]>([]);
  const [records, setRecords] = useState<SearchRecord[]>([]);
  const [recordsLoading, setRecordsLoading] = useState(false);
  const searchSeq = useRef(0);
  const paletteInputRef = useRef<HTMLInputElement>(null);

  // Keep focus in the palette input whenever it opens (autoFocus alone can be
  // lost when a navigation immediately precedes the toggle).
  useEffect(() => { if (searchOpen) paletteInputRef.current?.focus(); }, [searchOpen]);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const labels = useLabels();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = !!target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault(); setSearchOpen((v) => !v); setLauncherOpen(false); setQuery("");
      } else if (e.key === "?" && !typing) {
        e.preventDefault(); setShortcutsOpen((v) => !v);
      } else if (e.key === "Escape") {
        setSearchOpen(false); setLauncherOpen(false); setProfileOpen(false); setNavOpen(false); setShortcutsOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Favorites + recents live in localStorage and sync across tabs.
  useEffect(() => {
    const sync = () => { setFavoriteKeys(getFavorites()); setRecents(getRecents()); };
    sync();
    window.addEventListener(PINS_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(PINS_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  // Track the current page in recents (skip query strings so highlights don't pollute it).
  useEffect(() => {
    if (!ready || !user) return;
    const item = MENU_REGISTRY.find((m) => pathname === m.href || pathname.startsWith(`${m.href}/`));
    if (item && canSeeMenu(user, item.key, features)) pushRecent(item.href, localizedMenuLabel(item, labels));
  }, [pathname, ready, user, features, labels]);

  useEffect(() => {
    const currentUser = getUser();
    if (!currentUser) { router.replace("/"); return; }
    let live = true;
    setReady(false);
    setUser(currentUser);
    const loadWorkspace = () => {
      setWorkspaceError(null);
      return api<{ data: Workspace }>("/api/v1/workspace")
        .then((r) => {
          if (!live) return;
          setWorkspace(r.data); setFeatures(r.data.settings?.features ?? {});
        })
        .catch((error) => {
          if (live) setWorkspaceError(error instanceof Error ? error.message : "Workspace settings could not be loaded.");
        })
        .finally(() => { if (live) setReady(true); });
    };
    loadWorkspace();
    const onSessionUserChanged = () => setUser(getUser());
    window.addEventListener("workspace-features-changed", loadWorkspace);
    window.addEventListener("session-user-changed", onSessionUserChanged);
    return () => {
      live = false;
      window.removeEventListener("workspace-features-changed", loadWorkspace);
      window.removeEventListener("session-user-changed", onSessionUserChanged);
    };
  }, [router, workspaceAttempt]);

  useEffect(() => { setNavOpen(false); setProfileOpen(false); }, [pathname]);
  useEffect(() => {
    if (user?.must_change_password && pathname !== "/security") router.replace("/security?password_change=required");
  }, [user?.must_change_password, pathname, router]);

  const apps = useMemo(() => user ? MENU_REGISTRY.filter((m) => APP_MENU_KEYS.includes(m.key) && canSeeMenu(user, m.key, features)).map((m) => ({ ...m, label: localizedMenuLabel(m, labels) })) : [], [user, features, labels]);
  const searchHits = useMemo(() => {
    if (!user) return [];
    const all = MENU_REGISTRY.filter((m) => canSeeMenu(user, m.key, features)).map((m) => ({ ...m, label: localizedMenuLabel(m, labels) }));
    const term = query.trim().toLowerCase();
    return (term ? all.filter((m) => `${m.label} ${m.description}`.toLowerCase().includes(term)) : all)
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [user, features, query, labels]);

  const actionHits = useMemo(() => {
    if (!user) return [];
    const term = query.trim().toLowerCase();
    return QUICK_ACTIONS.filter((a) => canSeeMenu(user, a.menuKey, features))
      .filter((a) => !term || `${a.label} ${a.hint}`.toLowerCase().includes(term));
  }, [user, features, query]);

  // Debounced record search (leads, opportunities, customers, users).
  const term = query.trim();
  useEffect(() => {
    if (!searchOpen || term.length < 2) { setRecords([]); setRecordsLoading(false); return; }
    const seq = ++searchSeq.current;
    setRecordsLoading(true);
    const timer = setTimeout(() => {
      api<{ data: SearchRecord[] }>(`/api/v1/search?q=${encodeURIComponent(term)}`)
        .then((r) => { if (searchSeq.current === seq) setRecords(r.data); })
        .catch(() => { if (searchSeq.current === seq) setRecords([]); })
        .finally(() => { if (searchSeq.current === seq) setRecordsLoading(false); });
    }, 250);
    return () => clearTimeout(timer);
  }, [term, searchOpen]);

  type PaletteEntry =
    | { kind: "recent"; recent: RecentPage }
    | { kind: "action"; action: QuickAction }
    | { kind: "record"; record: SearchRecord }
    | { kind: "screen"; screen: MenuItem & { label: string } };

  const paletteItems = useMemo<PaletteEntry[]>(() => {
    const recentEntries: PaletteEntry[] = term ? [] : recents
      .filter((r) => MENU_REGISTRY.some((m) => m.href === r.href))
      .slice(0, 4)
      .map((recent) => ({ kind: "recent", recent }) as const);
    return [
      ...recentEntries,
      ...actionHits.map((action) => ({ kind: "action", action }) as const),
      ...records.slice(0, 6).map((record) => ({ kind: "record", record }) as const),
      ...searchHits.slice(0, 12).map((screen) => ({ kind: "screen", screen }) as const),
    ];
  }, [actionHits, searchHits, records, recents, term]);

  useEffect(() => { setActiveIndex(0); }, [query, searchOpen]);

  function closePalette() {
    setSearchOpen(false); setLauncherOpen(false); setQuery(""); setActiveIndex(0);
  }

  function go(href: string, label?: string) {
    closePalette();
    if (label) pushRecent(href, label);
    router.push(href);
  }

  function paletteHref(item: PaletteEntry): { href: string; label: string } {
    switch (item.kind) {
      case "recent": return { href: item.recent.href, label: item.recent.label };
      case "action": return { href: item.action.href, label: item.action.label };
      case "record": return { href: item.record.href, label: item.record.title };
      case "screen": return { href: item.screen.href, label: item.screen.label };
    }
  }

  function onPaletteKeyDown(e: ReactKeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); setActiveIndex((i) => Math.min(i + 1, paletteItems.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActiveIndex((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter") {
      const item = paletteItems[activeIndex] ?? paletteItems[0];
      if (item) { const { href, label } = paletteHref(item); go(href, label); }
    }
  }

  if (user?.must_change_password) {
    if (pathname !== "/security") return <div className="app-loading"><img src="/logo.png" alt="SA Portal" /><span>Password change required…</span></div>;
    return <div className="app-frame">
      <header className="topbar"><Link href="/security" className="topbar-brand"><img src="/logo.png" alt="SA logo" /><span>SA Portal</span></Link><div className="workspace-identity"><strong>Password change required</strong><span>Other screens stay locked until you set a new password.</span></div><button className="ghost" onClick={() => void logout()}><LogOut size={16} /> Sign out</button></header>
      <main className="content">{children}</main><Toaster /><ConfirmHost />
    </div>;
  }
  if (!ready) return <div className="app-loading"><img src="/logo.png" alt="SA Portal" /><span>Preparing your workspace…</span></div>;
  if (workspaceError) return (
    <main className="standalone-state">
      <div className="empty-state route-state" role="alert">
        <AppIcon name="shield" size={28} />
        <h1>Workspace access could not be verified</h1>
        <p>{workspaceError} Navigation stays hidden until your current modules and permissions are available.</p>
        <div className="page-actions">
          <button onClick={() => setWorkspaceAttempt((n) => n + 1)}>Retry connection</button>
          <button className="ghost" onClick={logout}>Sign out</button>
        </div>
      </div>
      <Toaster />
    </main>
  );

  const appearance = workspace?.settings?.appearance ?? {};
  const accent = /^#[0-9a-f]{6}$/i.test(appearance.accent ?? "") ? appearance.accent : "#c81e32";
  const frameStyle = { "--brand": accent } as CSSProperties;
  const compact = appearance.navigation === "collapsed";
  const routeAllowed = user ? canAccessPath(user, pathname, features) : false;
  const hasApprovalCenter = Boolean(user && ["super_admin", "hr_admin", "md", "manager", "lead"].includes(user.role));

  return <div className={`app-frame${hasApprovalCenter ? " has-approval-center" : ""}`} style={frameStyle} data-density={appearance.density ?? "comfortable"}>
    <header className="topbar">
      <button className="topbar-icon mobile-menu" aria-label="Open navigation" onClick={() => setNavOpen(true)}><Menu size={20} /></button>
      <button className="topbar-icon app-launcher-trigger" aria-label="Open app launcher" title="Apps" onClick={() => { setLauncherOpen(true); setSearchOpen(false); }}><AppIcon name="grid" size={19} /></button>
      <Link href="/apps" className="topbar-brand"><img src="/logo.png" alt="SA logo" /><span>SA Portal</span></Link>
      <div className="workspace-divider" />
      <div className="workspace-identity"><strong>{workspace?.name ?? user?.workspace_name ?? "Workspace"}</strong><span>{workspace?.code ?? user?.workspace_code ?? ""}</span></div>
      <button className="search-btn" onClick={() => { setSearchOpen(true); setQuery(""); }} aria-label="Search screens">
        <Search size={17} /><span>Search screens and settings…</span><kbd>Ctrl K</kbd>
      </button>
      <ThemeToggle />
      {user && canSeeMenu(user, "notifications", features) && <NotificationBell />}
      {user && hasApprovalCenter && <ApprovalCenter userId={user.id} />}
      <button className="profile-trigger" onClick={() => setProfileOpen((v) => !v)} aria-expanded={profileOpen} aria-label="Open user menu">
        <span className="avatar">{(user?.first_name?.[0] ?? user?.name?.[0] ?? "S").toUpperCase()}</span>
        <span className="profile-copy"><strong>{user?.name}</strong><span>{(user?.role_name ?? user?.role ?? "").replaceAll("_", " ")}</span></span>
        <ChevronDown size={15} />
      </button>
      {profileOpen && <>
        <button className="popover-dismiss" aria-label="Close user menu" onClick={() => setProfileOpen(false)} />
        <div className="profile-menu">
          <div className="profile-menu-head"><strong>{user?.name}</strong><span>{user?.email}</span></div>
          <button onClick={() => router.push("/security")}><AppIcon name="shield" size={16} /> Security & MFA</button>
          {user && canSeeAdministration(user, features) && <button onClick={() => router.push("/administration")}><AppIcon name="gear" size={16} /> Administration</button>}
          <button onClick={() => void logout()}><LogOut size={16} /> Sign out</button>
        </div>
      </>}
    </header>

    <div className="shell">
      <aside className={`${navOpen ? "sidebar open" : "sidebar"}${compact ? " compact" : ""}`}>
        <div className="sidebar-mobile-head"><strong>Navigate</strong><button className="topbar-icon" aria-label="Close navigation" onClick={() => setNavOpen(false)}><X size={19} /></button></div>
        <nav aria-label="Primary navigation">
          {(() => {
            const favorites = apps.filter((m) => favoriteKeys.includes(m.key));
            if (!favorites.length) return null;
            return <div className="nav-group nav-favorites">
              <div className="nav-group-label"><Star size={11} /> Favorites</div>
              <div className="nav-group-items">{favorites.map((m) => {
                const active = pathname === m.href || pathname.startsWith(`${m.href}/`);
                return <Link key={m.href} href={m.href} onClick={() => setNavOpen(false)} className={active ? "active" : ""} aria-current={active ? "page" : undefined} title={compact ? m.label : undefined}>
                  <AppIcon name={m.icon} /><span>{m.label}</span>
                </Link>;
              })}</div>
            </div>;
          })()}
          {MENU_GROUPS.map((group) => {
            const items = apps.filter((m) => m.group === group);
            if (!items.length) return null;
            const isCollapsed = collapsed[group] ?? false;
            return <div className="nav-group" key={group}>
              <button className="nav-group-toggle" aria-expanded={!isCollapsed} onClick={() => setCollapsed((p) => ({ ...p, [group]: !isCollapsed }))}>
                <span>{group}</span><ChevronDown size={13} className={isCollapsed ? "collapsed" : ""} />
              </button>
              {!isCollapsed && <div className="nav-group-items">{items.map((m) => {
                const active = pathname === m.href || pathname.startsWith(`${m.href}/`);
                return <Link key={m.href} href={m.href} onClick={() => setNavOpen(false)} className={active ? "active" : ""} aria-current={active ? "page" : undefined} title={compact ? m.label : undefined}>
                  <AppIcon name={m.icon} /><span>{m.label}</span>
                </Link>;
              })}</div>}
            </div>;
          })}
        </nav>
        {user && canSeeAdministration(user, features) && <div className="sidebar-footer">
          <Link href="/administration" onClick={() => setNavOpen(false)} className={pathname.startsWith("/administration") ? "active" : ""}><AppIcon name="gear" /><span>Administration</span></Link>
        </div>}
      </aside>
      {navOpen && <button className="nav-overlay" aria-label="Close navigation" onClick={() => setNavOpen(false)} />}
      <main className="content">{routeAllowed ? children : (
        <div className="empty-state route-state" role="alert">
          <AppIcon name="shield" size={28} />
          <h1>Access restricted</h1>
          <p>Your role or workspace subscription does not include this screen. Use Administration to review access if you are a workspace administrator.</p>
          <button onClick={() => router.push("/apps")}>Back to my apps</button>
        </div>
      )}</main>
    </div>

    <Toaster /><ConfirmHost />

    {searchOpen && <div className="modal-backdrop" onClick={closePalette}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Command palette" onClick={(e) => e.stopPropagation()}>
        <div className="cmdk-input"><Search size={18} /><input ref={paletteInputRef} autoFocus aria-label="Search screens, records and actions" placeholder="Search pages, leads, opportunities, customers, people…" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onPaletteKeyDown} /></div>
        <div className="cmdk-list">
          {!term && recents.filter((r) => MENU_REGISTRY.some((m) => m.href === r.href)).slice(0, 4).length > 0 && <div className="cmdk-section">Recent</div>}
          {!term && recents.filter((r) => MENU_REGISTRY.some((m) => m.href === r.href)).slice(0, 4).map((r) => {
            const index = paletteItems.findIndex((p) => p.kind === "recent" && p.recent.href === r.href);
            return <button key={r.href} className={`cmdk-item${index === activeIndex ? " active" : ""}`} onClick={() => go(r.href, r.label)} onMouseEnter={() => setActiveIndex(index)}><AppIcon name="history" /><span><strong>{r.label}</strong><small>Recently visited</small></span><span className="cmdk-enter">↵</span></button>;
          })}
          {actionHits.length > 0 && <div className="cmdk-section">Quick actions</div>}
          {actionHits.map((a) => {
            const index = paletteItems.findIndex((p) => p.kind === "action" && p.action.key === a.key);
            return <button key={a.key} className={`cmdk-item${index === activeIndex ? " active" : ""}`} onClick={() => go(a.href, a.label)} onMouseEnter={() => setActiveIndex(index)}><AppIcon name={a.icon} /><span><strong>{a.label}</strong><small>{a.hint}</small></span><span className="cmdk-enter">↵</span></button>;
          })}
          {term.length >= 2 && <div className="cmdk-section">Records{recordsLoading ? " · searching…" : ""}</div>}
          {term.length >= 2 && records.slice(0, 6).map((rec) => {
            const index = paletteItems.findIndex((p) => p.kind === "record" && p.record.id === rec.id && p.record.type === rec.type);
            return <button key={`${rec.type}-${rec.id}`} className={`cmdk-item${index === activeIndex ? " active" : ""}`} onClick={() => go(rec.href, rec.title)} onMouseEnter={() => setActiveIndex(index)}><AppIcon name={RECORD_ICONS[rec.type] ?? "search"} /><span><strong>{rec.title}</strong><small>{rec.subtitle ? `${rec.label} · ${rec.subtitle}` : rec.label}</small></span><span className="cmdk-enter">↵</span></button>;
          })}
          {searchHits.length > 0 && <div className="cmdk-section">Screens</div>}
          {searchHits.slice(0, 12).map((m) => {
            const index = paletteItems.findIndex((p) => p.kind === "screen" && p.screen.key === m.key);
            const fav = isFavorite(m.key);
            return <div key={m.key} className={`cmdk-item${index === activeIndex ? " active" : ""}`} role="button" tabIndex={0} onClick={() => go(m.href, m.label)} onMouseEnter={() => setActiveIndex(index)} onKeyDown={(e) => { if (e.key === "Enter") go(m.href, m.label); }}>
              <AppIcon name={m.icon} />
              <span><strong>{m.label}</strong><small>{m.description}</small></span>
              <button type="button" className={`cmdk-star${fav ? " on" : ""}`} aria-label={fav ? `Unfavorite ${m.label}` : `Favorite ${m.label}`} title={fav ? "Remove from favorites" : "Add to favorites"} onClick={(e) => { e.stopPropagation(); toggleFavorite(m.key); }}><Star size={13} fill={fav ? "currentColor" : "none"} /></button>
              <span className="cmdk-enter">↵</span>
            </div>;
          })}
          {!paletteItems.length && <div className="cmdk-empty">{term.length >= 2 ? `No pages or records match “${query}”.` : `Nothing matches “${query}”. Try a screen name like “targets” or “payroll”.`}</div>}
        </div>
        <div className="cmdk-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> navigate</span><span><kbd>↵</kbd> open</span><span><kbd>esc</kbd> close</span><span><kbd>?</kbd> shortcuts</span><span style={{ marginLeft: "auto" }}>Ctrl K to toggle</span></div>
      </div>
    </div>}

    {shortcutsOpen && <div className="modal-backdrop" onClick={() => setShortcutsOpen(false)}>
      <div className="modal-card shortcut-sheet" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" onClick={(e) => e.stopPropagation()}>
        <div className="shortcut-head"><h2>Keyboard shortcuts</h2><button className="icon-button" aria-label="Close shortcuts" onClick={() => setShortcutsOpen(false)}><X size={17} /></button></div>
        <ul>
          <li><span>Open command palette (search pages, records, actions)</span><kbd>Ctrl</kbd><kbd>K</kbd></li>
          <li><span>Close menus, drawers and dialogs</span><kbd>Esc</kbd></li>
          <li><span>Show / hide this cheat sheet</span><kbd>?</kbd></li>
          <li><span>Navigate palette results</span><kbd>↑</kbd><kbd>↓</kbd></li>
          <li><span>Open the highlighted result</span><kbd>Enter</kbd></li>
          <li><span>Toggle dark / light mode</span><span className="shortcut-note">sun-moon icon in the top bar</span></li>
          <li><span>Favorite a screen</span><span className="shortcut-note">star it in the palette — it pins to the sidebar</span></li>
        </ul>
      </div>
    </div>}

    {launcherOpen && <div className="launcher-backdrop" onClick={() => setLauncherOpen(false)}>
      <div className="app-launcher" role="dialog" aria-modal="true" aria-label="Application launcher" onClick={(e) => e.stopPropagation()}>
        <div className="launcher-head"><div><h2>Apps</h2><p>{workspace?.name ?? "Your workspace"}</p></div><button className="icon-button" aria-label="Close app launcher" onClick={() => setLauncherOpen(false)}><X size={19} /></button></div>
        <div className="launcher-grid">
          {apps.map((m) => <button key={m.key} onClick={() => go(m.href, m.label)}><span className={`app-icon app-icon-${m.group.toLowerCase()}`}><AppIcon name={m.icon} size={22} /></span><span>{m.label}</span></button>)}
          {user && canSeeAdministration(user, features) && <button onClick={() => { setLauncherOpen(false); router.push("/administration"); }}><span className="app-icon app-icon-administration"><AppIcon name="gear" size={22} /></span><span>Administration</span></button>}
        </div>
      </div>
    </div>}
  </div>;
}
