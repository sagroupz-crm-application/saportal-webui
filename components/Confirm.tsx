"use client";

import { useEffect, useId, useRef, useState } from "react";

export type ConfirmOptions = {
  title: string;
  message?: string;
  impact?: string;
  confirmLabel?: string;
  danger?: boolean;
  typedConfirmation?: string;
};

type Request = ConfirmOptions & { resolve: (ok: boolean) => void };
let pending: Request | null = null;
let listeners: (() => void) = () => {};
function notify() { listeners(); }

export function confirmDialog(opts: ConfirmOptions): Promise<boolean> {
  if (pending) pending.resolve(false);
  return new Promise((ok) => { pending = { ...opts, resolve: ok }; notify(); });
}

export function ConfirmHost() {
  const [, force] = useState(0);
  const [typed, setTyped] = useState("");
  const dialog = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => { listeners = () => force((n) => n + 1); return () => { listeners = () => {}; }; }, []);
  useEffect(() => { setTyped(""); }, [pending?.title, pending?.typedConfirmation]);
  useEffect(() => {
    if (!pending) return;
    const previous = document.activeElement as HTMLElement | null;
    const frame = requestAnimationFrame(() => {
      const target = dialog.current?.querySelector<HTMLElement>("[autofocus], input:not([disabled]), button:not([disabled])");
      target?.focus();
    });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault(); event.stopPropagation();
        const request = pending; pending = null; setTyped(""); request?.resolve(false); notify();
        return;
      }
      if (event.key !== "Tab" || !dialog.current) return;
      const focusable = [...dialog.current.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex='-1'])")].filter((element) => element.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0]; const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("keydown", onKey, true); previous?.focus(); };
  }, [pending]);

  if (!pending) return null;
  const close = (ok: boolean) => {
    if (ok && pending?.typedConfirmation && typed !== pending.typedConfirmation) return;
    pending!.resolve(ok); pending = null; setTyped(""); notify();
  };
  const needsTyping = !!pending.typedConfirmation;
  const canConfirm = !needsTyping || typed === pending.typedConfirmation;

  return <div className="modal-backdrop" onClick={() => close(false)}>
    <div ref={dialog} className="modal-card confirm-dialog" onClick={(e) => e.stopPropagation()} role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={pending.message ? `${titleId}-description` : undefined}>
      <h3 id={titleId}>{pending.title}</h3>
      {pending.message && <p className="muted" id={`${titleId}-description`}>{pending.message}</p>}
      {pending.impact && <p className="confirm-impact">{pending.impact}</p>}
      {needsTyping && <div className="field"><label htmlFor={`${titleId}-confirmation`}>Type <strong>{pending.typedConfirmation}</strong> to confirm</label><input id={`${titleId}-confirmation`} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoFocus /></div>}
      <div className="drawer-actions" style={{ marginTop: 16 }}>
        <button type="button" className="ghost" onClick={() => close(false)} autoFocus={!needsTyping}>Cancel</button>
        <button type="button" className={pending.danger ? "danger" : ""} disabled={!canConfirm} onClick={() => close(true)}>{pending.confirmLabel ?? "Confirm"}</button>
      </div>
    </div>
  </div>;
}
