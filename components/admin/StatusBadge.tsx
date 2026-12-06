export default function StatusBadge({ active, activeLabel = "Active", inactiveLabel = "Inactive" }: {
  active: boolean;
  activeLabel?: string;
  inactiveLabel?: string;
}) {
  return <span className={`badge ${active ? "green" : "gray"}`}>{active ? activeLabel : inactiveLabel}</span>;
}
