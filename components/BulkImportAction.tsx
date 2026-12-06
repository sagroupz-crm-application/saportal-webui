"use client";

import { useState } from "react";
import { Upload } from "lucide-react";
import BulkImportDrawer from "./BulkImportDrawer";
import type { BulkImportConfig } from "@/lib/bulk-import";

export default function BulkImportAction({ config, onComplete, label = "Bulk upload", disabled = false }: {
  config: BulkImportConfig;
  onComplete: () => void | Promise<void>;
  label?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="ghost" disabled={disabled} onClick={() => setOpen(true)}><Upload size={15} />{label}</button>
    <BulkImportDrawer open={open} config={config} onClose={() => setOpen(false)} onComplete={onComplete} />
  </>;
}
