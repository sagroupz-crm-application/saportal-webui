"use client";

export type RowAction = { key: string; label: string; onClick: () => void; danger?: boolean; disabled?: boolean };

export default function RowActions({ label, actions, menuActions = [] }: {
  label: string;
  actions: RowAction[];
  menuActions?: RowAction[];
}) {
  return <div className="row-actions">
    {actions.map((action) => <button type="button" className="small ghost" key={action.key} onClick={action.onClick} disabled={action.disabled}>{action.label}</button>)}
    {menuActions.length > 0 && <details className="row-menu">
      <summary className="small ghost" aria-label={`More actions for ${label}`}>⋯</summary>
      <div className="row-menu-popover" role="menu" aria-label={`Actions for ${label}`}>
        {menuActions.map((action) => <button type="button" role="menuitem" className={action.danger ? "danger-text" : ""} key={action.key} onClick={(e) => { action.onClick(); e.currentTarget.closest("details")?.removeAttribute("open"); }} disabled={action.disabled}>{action.label}</button>)}
      </div>
    </details>}
  </div>;
}
