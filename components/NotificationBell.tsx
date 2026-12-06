"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import AppIcon from "@/components/AppIcon";
import { api } from "@/lib/api";

export default function NotificationBell() {
  const router = useRouter();
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    try {
      const res = await api<{ unread_count: number }>("/api/v1/notifications?limit=1");
      setUnread(Math.max(0, Number(res.unread_count) || 0));
    } catch {
      // Retain the last known count; the notifications page exposes request errors.
    }
  }, []);

  useEffect(() => {
    void load();
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    const changed = (event: Event) => {
      const count = (event as CustomEvent<number>).detail;
      if (Number.isInteger(count) && count >= 0) setUnread(count);
      else void load();
    };
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    window.addEventListener("notifications-changed", changed);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("notifications-changed", changed);
    };
  }, [load]);

  const label = unread ? `Notifications, ${unread} unread` : "Notifications, no unread messages";
  return <button className="topbar-icon notification-trigger" aria-label={label} title={label} onClick={() => router.push("/notifications")}>
    <AppIcon name="bell" size={19} />
    {unread > 0 && <span className="notification-count" aria-hidden="true">{unread > 99 ? "99+" : unread}</span>}
  </button>;
}
