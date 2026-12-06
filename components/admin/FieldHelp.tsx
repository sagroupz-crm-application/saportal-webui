import type { ReactNode } from "react";

export default function FieldHelp({ children, error, id }: { children?: ReactNode; error?: string; id?: string }) {
  if (error) return <p className="field-error" id={id} role="alert">{error}</p>;
  return children ? <p className="field-help" id={id}>{children}</p> : null;
}
