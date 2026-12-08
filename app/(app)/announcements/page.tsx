"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, getUser } from "@/lib/api";
import EmptyState from "@/components/admin/EmptyState";
import Drawer from "@/components/Drawer";
import DrawerFooter from "@/components/admin/DrawerFooter";

type AnnouncementType = "birthday" | "work_anniversary" | "appreciation" | "achievement";

type Announcement = {
  id: string;
  type: AnnouncementType;
  title: string;
  message: string;
  subject_user_id?: string | null;
  subject_name?: string | null;
  posted_by?: string | null;
  posted_by_name?: string | null;
  created_at: string;
};

type UpcomingEvent = {
  user_id: string;
  name: string;
  type: AnnouncementType;
  event_date: string;
  days_until: number;
  turns: number;
};

type AnnouncementSettings = {
  birthday_enabled: boolean;
  work_anniversary_enabled: boolean;
  remind_hour: number;
};

type UserOpt = { id: string; name?: string; first_name?: string; last_name?: string; employee_code?: string };

const TYPE_META: Record<AnnouncementType, { label: string; emoji: string; badge: string }> = {
  birthday: { label: "Birthday", emoji: "🎂", badge: "blue" },
  work_anniversary: { label: "Work anniversary", emoji: "🎉", badge: "green" },
  appreciation: { label: "Appreciation", emoji: "🏆", badge: "amber" },
  achievement: { label: "Achievement", emoji: "⭐", badge: "purple" },
};
const MANUAL_TYPES: AnnouncementType[] = ["appreciation", "achievement"];
const ADMIN_ROLES = ["super_admin", "hr_admin"];

const fmt = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const userName = (u: UserOpt) => u.name || `${u.first_name ?? ""} ${u.last_name ?? ""}`.trim() || u.employee_code || "User";

export default function AnnouncementsPage() {
  const user = getUser();
  const isAdmin = !!user && ADMIN_ROLES.includes(user.role);

  const [items, setItems] = useState<Announcement[]>([]);
  const [upcoming, setUpcoming] = useState<UpcomingEvent[]>([]);
  const [settings, setSettings] = useState<AnnouncementSettings | null>(null);
  const [users, setUsers] = useState<UserOpt[]>([]);
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [form, setForm] = useState<{ type: AnnouncementType; title: string; message: string; subject_user_id: string }>({ type: "appreciation", title: "", message: "", subject_user_id: "" });
  const [draftSettings, setDraftSettings] = useState<AnnouncementSettings | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ data: Announcement[]; upcoming?: UpcomingEvent[] }>("/api/v1/announcements?limit=100&upcoming=1");
      setItems(res.data);
      setUpcoming(res.upcoming ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load announcements"); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { api<{ data: UserOpt[] }>("/api/v1/users?limit=500").then((r) => setUsers(r.data)).catch(() => {}); }, []);
  useEffect(() => { if (isAdmin) api<{ data: AnnouncementSettings }>("/api/v1/announcement-settings").then((r) => setSettings(r.data)).catch(() => {}); }, [isAdmin]);

  const today = useMemo(() => {
    const key = (d: Date) => `${d.getMonth()}-${d.getDate()}`;
    const k = key(new Date());
    return upcoming.filter((e) => e.days_until === 0 || key(new Date(e.event_date)) === k);
  }, [upcoming]);
  const soon = useMemo(() => upcoming.filter((e) => e.days_until > 0).sort((a, b) => a.days_until - b.days_until).slice(0, 6), [upcoming]);
  const visible = useMemo(() => (filter ? items.filter((a) => a.type === filter) : items), [items, filter]);

  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      await api("/api/v1/announcements", { method: "POST", body: JSON.stringify({ type: form.type, title: form.title, message: form.message, subject_user_id: form.subject_user_id || undefined }) });
      setShowForm(false); setNotice("Posted to the announcements feed."); setForm({ type: "appreciation", title: "", message: "", subject_user_id: "" });
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Post failed"); } finally { setBusy(false); }
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault(); if (!draftSettings) return; setBusy(true); setError(null);
    try {
      const res = await api<{ data: AnnouncementSettings }>("/api/v1/announcement-settings", { method: "PUT", body: JSON.stringify(draftSettings) });
      setSettings(res.data); setShowSettings(false); setNotice("Reminder settings saved.");
    } catch (err) { setError(err instanceof Error ? err.message : "Save failed"); } finally { setBusy(false); }
  }

  return <>
    <div className="page-head page-head-actions">
      <div>
        <h1>Announcements</h1>
        <div className="sub">Birthdays, anniversaries, appreciations and achievements — everyone sees what is worth celebrating.</div>
      </div>
      <div className="page-actions">
        {isAdmin && <button className="ghost" onClick={() => { setDraftSettings(settings ?? { birthday_enabled: true, work_anniversary_enabled: true, remind_hour: 9 }); setShowSettings(true); }}>Reminder settings</button>}
        <button onClick={() => setShowForm(true)}>+ Post appreciation</button>
      </div>
    </div>

    {error && <div className="error-banner" role="alert">{error}<button className="link-button" onClick={() => setError(null)}>Dismiss</button></div>}
    {notice && <div className="success-banner" role="status">{notice}<button className="link-button" onClick={() => setNotice(null)}>Dismiss</button></div>}

    {(today.length > 0 || soon.length > 0) && <div className="anniv-strip">
      {today.map((e) => <div className="anniv-chip today" key={`${e.user_id}-${e.type}`}>
        <span className="anniv-emoji">{TYPE_META[e.type].emoji}</span>
        <div><b>{e.name}</b><small>{TYPE_META[e.type].label} — {e.type === "birthday" ? `turns ${e.turns} today!` : `${e.turns} years today!`}</small></div>
      </div>)}
      {soon.map((e) => <div className="anniv-chip" key={`${e.user_id}-${e.type}`}>
        <span className="anniv-emoji">{TYPE_META[e.type].emoji}</span>
        <div><b>{e.name}</b><small>{TYPE_META[e.type].label} in {e.days_until}d</small></div>
      </div>)}
    </div>}

    <div className="toolbar">
      <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter by type">
        <option value="">All types</option>
        {Object.entries(TYPE_META).map(([k, v]) => <option key={k} value={k}>{v.emoji} {v.label}</option>)}
      </select>
      <button className="ghost" onClick={() => void load()}>Refresh</button>
    </div>

    {!loading && !visible.length && <EmptyState icon="bell" title="No announcements yet" message="Post the first appreciation or achievement — birthdays and anniversaries appear here automatically." action={<button onClick={() => setShowForm(true)}>+ Post</button>} />}

    <div className="anniv-feed">
      {visible.map((a) => <article className="anniv-card" key={a.id}>
        <span className="anniv-card-emoji" aria-hidden>{TYPE_META[a.type].emoji}</span>
        <div className="anniv-card-body">
          <div className="anniv-card-meta">
            <span className={`badge ${TYPE_META[a.type].badge}`}>{TYPE_META[a.type].label}</span>
            <span className="muted">{fmt(a.created_at)}</span>
          </div>
          <h3>{a.title}</h3>
          {a.message && <p>{a.message}</p>}
          <small className="muted">
            {a.subject_name ? `For ${a.subject_name} · ` : ""}{a.posted_by_name ? `Posted by ${a.posted_by_name}` : "Posted automatically"}
          </small>
        </div>
      </article>)}
    </div>

    <Drawer open={showForm} title="Post to announcements" onClose={() => setShowForm(false)}><form onSubmit={save}>
      <div className="field-row">
        <div className="field"><label>Type<span className="required-mark">*</span></label>
          <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as AnnouncementType })}>
            {MANUAL_TYPES.map((t) => <option key={t} value={t}>{TYPE_META[t].emoji} {TYPE_META[t].label}</option>)}
          </select></div>
        <div className="field"><label>Person (optional)</label>
          <select value={form.subject_user_id} onChange={(e) => setForm({ ...form, subject_user_id: e.target.value })}>
            <option value="">— select —</option>
            {users.map((u) => <option key={u.id} value={u.id}>{userName(u)}</option>)}
          </select></div>
      </div>
      <div className="field"><label>Title</label><input maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Great quarter, Karthik!" /></div>
      <div className="field"><label>Message<span className="required-mark">*</span></label><textarea required minLength={2} rows={5} maxLength={1000} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="What are you celebrating? Everyone in the company sees this post." /></div>
      <DrawerFooter onCancel={() => setShowForm(false)} submitLabel="Post" busy={busy} />
    </form></Drawer>

    <Drawer open={showSettings} title="Reminder settings" onClose={() => setShowSettings(false)}>
      {draftSettings && <form onSubmit={saveSettings}>
        <p className="muted">Daily reminders are posted automatically and emailed to all employees. Choose which ones run and the hour they fire.</p>
        <div className="field"><label className="anniv-toggle"><input type="checkbox" checked={draftSettings.birthday_enabled} onChange={(e) => setDraftSettings({ ...draftSettings, birthday_enabled: e.target.checked })} /> 🎂 Birthday reminders</label></div>
        <div className="field"><label className="anniv-toggle"><input type="checkbox" checked={draftSettings.work_anniversary_enabled} onChange={(e) => setDraftSettings({ ...draftSettings, work_anniversary_enabled: e.target.checked })} /> 🎉 Work anniversary reminders</label></div>
        <div className="field"><label>Send at hour (0–23)<span className="required-mark">*</span></label><input type="number" min={0} max={23} required value={draftSettings.remind_hour} onChange={(e) => setDraftSettings({ ...draftSettings, remind_hour: Number(e.target.value) })} /><small className="muted">Server local time. 9 means the check runs at 09:00.</small></div>
        <DrawerFooter onCancel={() => setShowSettings(false)} submitLabel="Save settings" busy={busy} />
      </form>}
    </Drawer>
  </>;
}
