"use client";

import { AlertCircle, RotateCcw } from "lucide-react";

export default function WorkspaceError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="empty-state route-state" role="alert">
      <AlertCircle size={28} aria-hidden="true" />
      <h2>This screen could not be loaded</h2>
      <p>Your data has not been changed. Try again, or return to the app directory if the problem continues.</p>
      <button type="button" onClick={reset}><RotateCcw size={15} /> Try again</button>
    </div>
  );
}
