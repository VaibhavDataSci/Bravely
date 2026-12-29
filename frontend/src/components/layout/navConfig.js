import { LayoutDashboard, Target, Mic, Users, Code2, TrendingUp, MessagesSquare, Trophy } from 'lucide-react';

// `match` lists the first path segment(s) that belong to each destination.
export const PRIMARY_NAV = [
  { id: 'dashboard', label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard, accent: 'var(--bv-brand)', match: ['dashboard'] },
  { id: 'interview', label: 'Interview', href: '/solo-select', icon: Target, accent: 'var(--bv-interview)', match: ['solo-select', 'solo-session', 'mock', 'mock-room'] },
  { id: 'daily', label: 'Daily practice', href: '/daily-practice', icon: Mic, accent: 'var(--bv-daily)', match: ['daily-practice'] },
  { id: 'peer', label: 'Peer practice', href: '/peer-practice', icon: Users, accent: 'var(--bv-peer)', match: ['peer-practice', 'p2p'] },
  { id: 'group', label: 'Group discussion', href: '/group-lobby', icon: MessagesSquare, accent: 'var(--bv-peer)', match: ['group-lobby', 'group-room'] },
  { id: 'coding', label: 'Coding', href: '/coding', icon: Code2, accent: 'var(--bv-coding)', match: ['coding'] },
  { id: 'play', label: 'Play', href: '/play', icon: Trophy, accent: 'var(--bv-brand)', match: ['play'] },
];

export const SECONDARY_NAV = [
  { id: 'growth', label: 'Reports', href: '/report', icon: TrendingUp, accent: 'var(--bv-growth)', match: ['report'] },
];

const ALL = [...PRIMARY_NAV, ...SECONDARY_NAV];
const FALLBACK = { id: 'app', label: 'Bravely', accent: 'var(--bv-brand)', match: [] };

export const sectionOf = (pathname) => pathname.split('/')[1] || 'dashboard';

export function navFor(pathname) {
  const section = sectionOf(pathname);
  return ALL.find((item) => item.match.includes(section)) || FALLBACK;
}
