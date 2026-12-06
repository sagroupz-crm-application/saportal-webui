export default function WorkspaceLoading() {
  return (
    <div className="route-loading" role="status" aria-live="polite">
      <span className="loading-spinner" aria-hidden="true" />
      <span>Loading your workspace…</span>
    </div>
  );
}
