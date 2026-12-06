"use client";

import { useEffect, useState } from "react";
import { subscribe, dismiss, type Toast } from "@/lib/toast";

const ICONS: Record<Toast["kind"], string> = {
  success: "✓",
  error: "✕",
  info: "ℹ",
};

// Toaster renders global toast notifications in the bottom-right corner.
export default function Toaster() {
  const [items, setItems] = useState<Toast[]>([]);

  useEffect(() => subscribe(setItems), []);

  if (items.length === 0) return null;
  return (
    <div className="toaster" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`} onClick={() => dismiss(t.id)}>
          <span className="toast-icon">{ICONS[t.kind]}</span>
          <span className="toast-msg">{t.message}</span>
        </div>
      ))}
    </div>
  );
}
