"use client";

import { useCallback, useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export default function Drawer({ open, title, onClose, children, className = "" }: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  /** The caller owns its unsaved-changes guard so every close path prompts once. */
  dirty?: boolean;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const titleId = useId();
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  const requestClose = useCallback(() => { closeRef.current(); }, []);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = requestAnimationFrame(() => {
      const target = panel.current?.querySelector<HTMLElement>("[autofocus], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])");
      target?.focus();
    });
    const onKey = (e: KeyboardEvent) => {
      // A confirmation dialog owns the keyboard while it is open.
      if (document.querySelector('[role="alertdialog"]')) return;
      if (e.key === "Escape") { e.preventDefault(); void requestClose(); return; }
      if (e.key !== "Tab" || !panel.current) return;
      const focusable = [...panel.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])")].filter((el) => el.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0]; const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame); document.body.style.overflow = oldOverflow;
      window.removeEventListener("keydown", onKey); previous?.focus();
    };
  }, [open, requestClose]);

  if (!open) return null;
  return <>
    <div className="drawer-overlay" onClick={() => void requestClose()} />
    <div className={`drawer ${className}`.trim()} role="dialog" aria-modal="true" aria-labelledby={titleId} ref={panel}>
      <div className="drawer-head"><h2 id={titleId}>{title}</h2><button type="button" className="drawer-close" onClick={() => void requestClose()} aria-label={`Close ${title}`}><X size={19} /></button></div>
      <div className="drawer-body">{children}</div>
    </div>
  </>;
}
