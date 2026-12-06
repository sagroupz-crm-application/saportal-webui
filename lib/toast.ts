// Global toast store — toast.success/error/info() from anywhere; the Toaster
// component (mounted in the app layout) renders and auto-dismisses them.
export type ToastKind = "success" | "error" | "info";
export type Toast = { id: number; kind: ToastKind; message: string };

type Listener = (t: Toast[]) => void;
let listeners: Listener[] = [];
let toasts: Toast[] = [];
let seq = 0;

function emit() {
  for (const l of listeners) l([...toasts]);
}

export function subscribe(fn: Listener): () => void {
  listeners.push(fn);
  fn([...toasts]);
  return () => {
    listeners = listeners.filter((l) => l !== fn);
  };
}

export function dismiss(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

function push(kind: ToastKind, message: string, ttl = 4000) {
  const id = ++seq;
  toasts = [...toasts.slice(-3), { id, kind, message }]; // keep max 4
  emit();
  if (typeof window !== "undefined") {
    window.setTimeout(() => dismiss(id), ttl);
  }
}

export const toast = {
  success: (m: string) => push("success", m),
  error: (m: string) => push("error", m, 6000),
  info: (m: string) => push("info", m),
};
