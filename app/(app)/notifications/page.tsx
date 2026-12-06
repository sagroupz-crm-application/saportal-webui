"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import DataGrid from "@/components/grid/DataGrid";

type Notification = {
  id: string;
  kind: string;
  title: string;
  body?: string;
  link?: string;
  read_at?: string;
  created_at: string;
};

export default function NotificationsPage() {
  const [items, setItems] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [unreadOnly, setUnreadOnly] = useState(false);

  async function load() {
    try {
      const res = await api<{ data: Notification[]; unread_count: number }>(
        `/api/v1/notifications${unreadOnly ? "?unread=1" : ""}`,
      );
      setItems(res.data);
      setUnread(res.unread_count);
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed to load");
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unreadOnly]);

  async function markRead(id?: string) {
    try {
      await api("/api/v1/notifications/read", {
        method: "POST",
        body: JSON.stringify(id ? { id } : { all: true }),
      });
      await load();
      window.dispatchEvent(new Event("notifications-changed"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed");
    }
  }

  return (
    <>
      <h1>Notifications {unread > 0 && <span className="badge red">{unread} unread</span>}</h1>
      {error && <p className="error">{error}</p>}
      <div className="toolbar">
        <label className="muted">
          <input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} /> Unread only
        </label>
        <button className="ghost" onClick={() => markRead()}>Mark all read</button>
      </div>
      <DataGrid
        label="Notifications"
        rows={items}
        rowKey={(notification) => notification.id}
        empty="No notifications."
        showToolbar
        rowClass={(notification) => notification.read_at ? "app-grid-row-read" : "app-grid-row-unread"}
        columns={[
          { key: "title", header: "Title", render: (notification) => <span style={{ fontWeight: notification.read_at ? 400 : 600 }}>{notification.title}</span> },
          { key: "body", header: "Message", value: (notification) => notification.body ?? "", render: (notification) => notification.body ?? "—", minWidth: 240 },
          { key: "kind", header: "Type", render: (notification) => notification.kind.replace("_", " ") },
          { key: "created_at", header: "When", render: (notification) => new Date(notification.created_at).toLocaleString() },
          { key: "actions", header: "", render: (notification) => !notification.read_at ? <button className="small ghost" onClick={() => markRead(notification.id)}>Mark read</button> : null, sortable: false, filter: false, width: 120 },
        ]}
      />
    </>
  );
}
