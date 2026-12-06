"use client";

import { useEffect, useRef } from "react";
import { confirmDialog } from "@/components/Confirm";

export function useUnsavedChanges(dirty: boolean, message = "You have unsaved changes. Leave without saving?") {
  const prompt = useRef<() => Promise<boolean>>(async () => true);
  prompt.current = async () => !dirty || confirmDialog({ title: "Discard unsaved changes?", message, confirmLabel: "Discard changes", danger: true });

  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    const links = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as HTMLElement).closest<HTMLAnchorElement>("a[href]");
      if (!anchor || anchor.target === "_blank" || anchor.href === window.location.href) return;
      const target = new URL(anchor.href);
      if (target.origin !== window.location.origin) return;
      event.preventDefault();
      void prompt.current().then((ok) => { if (ok) window.location.href = anchor.href; });
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", links, true);
    return () => { window.removeEventListener("beforeunload", beforeUnload); document.removeEventListener("click", links, true); };
  }, [dirty]);

  return prompt.current;
}
