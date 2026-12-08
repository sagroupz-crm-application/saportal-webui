import {
  BarChart3, Bell, Blocks, BriefcaseBusiness, Bug, Building2, CalendarDays,
  Clock3, Flag, Gauge, Grid3X3, History, Layers3, LayoutDashboard,
  ListPlus, Map, MapPin, Megaphone, Network, Plane, ReceiptText, Route, Settings2,
  ShieldCheck, Sparkles, Sun, Tags, Ticket, UserCheck, Users, UsersRound, Workflow,
} from "lucide-react";

const ICONS = {
  dashboard: LayoutDashboard, grid: Grid3X3, layers: Layers3, tag: Tags,
  org: Building2, receipt: ReceiptText, route: Route, clock: Clock3,
  map: Map, pin: MapPin, calendar: CalendarDays, sun: Sun,
  briefcase: BriefcaseBusiness, plane: Plane, gauge: Gauge,
  users: Users, collaboration: UsersRound, shield: ShieldCheck, flag: Flag, history: History,
  gear: Settings2, network: Network, fields: ListPlus,
  workflow: Workflow, blocks: Blocks, chart: BarChart3, bug: Bug, ticket: Ticket,
  usercheck: UserCheck,
  sparkles: Sparkles, bell: Bell, megaphone: Megaphone,
};

export default function AppIcon({ name, size = 18 }: { name: string; size?: number }) {
  const Icon = ICONS[name as keyof typeof ICONS] ?? Grid3X3;
  return <Icon size={size} strokeWidth={1.8} aria-hidden="true" />;
}
