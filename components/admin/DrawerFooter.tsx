export default function DrawerFooter({ onCancel, submitLabel, busy = false, disabled = false }: {
  onCancel: () => void;
  submitLabel: string;
  busy?: boolean;
  disabled?: boolean;
}) {
  return <div className="drawer-actions">
    <button type="button" className="ghost" onClick={onCancel} disabled={busy}>Cancel</button>
    <button type="submit" disabled={busy || disabled}>{busy ? "Saving…" : submitLabel}</button>
  </div>;
}
