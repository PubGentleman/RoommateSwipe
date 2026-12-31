import { formatGroupBudget } from '../../../utils/groupBudget';
import { parseLocalDate } from '../../../utils/dateUtils';
import { safeInitials } from '../../../utils/displayName';
import { fromGroupRow, parseGroupDescription, type G1Group } from '../../../utils/groupG1';
import type { GroupCardListMember } from '../../deck/UnifiedCards';

/** "Sep 1" style move-in, or null when unknown. */
export function b5MoveIn(v: any): string | null {
  if (!v) return null;
  const s = String(v);
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) return s;
  const d = parseLocalDate(s);
  return d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : null;
}

export function b5Initials(name?: string | null): string {
  try { return safeInitials(name || '') || '?'; } catch { return (name || '?').slice(0, 2).toUpperCase(); }
}

export interface B5GroupSummary {
  id: string;
  name: string;
  subtitle: string | null;
  members: GroupCardListMember[];
  filledLabel: string;
  chips: string[];
  memberCount: number;
  maxMembers: number;
  openSpots: number;
}

function activeMembers(row: any): any[] {
  const rows = Array.isArray(row?.members) ? row.members : [];
  return rows
    .filter((m: any) => !m?.status || m.status === 'active')
    .slice()
    .sort((a: any, b: any) => String(a?.joined_at || '').localeCompare(String(b?.joined_at || '')));
}

/** Maps a groups row (or G1 model) to the Batch 5 list Group card fields. */
export function b5GroupSummary(row: any, opts: { discoverable?: boolean | null } = {}): B5GroupSummary {
  const members = activeMembers(row);
  const g: G1Group = row && Array.isArray(row.members) && row.memberCount != null && row.maxMembers != null && row.neighborhoods
    ? (row as G1Group)
    : fromGroupRow({ ...(row || {}), members, member_count: members.length || row?.member_count });
  const count = members.length || Number(g.memberCount) || 0;
  const max = Math.max(Number(g.maxMembers) || 0, count) || 0;
  const open = Math.max(0, max - count);
  const desc = parseGroupDescription(row?.description);
  const moveIn = b5MoveIn(g.moveIn);
  const bedrooms = g.bedrooms ? g.bedrooms + 'BR target' : null;
  const vibe = (g.bio && g.bio.trim()) || (desc.vibes && desc.vibes[0]) || (g.vibes && g.vibes[0]) || null;
  const second = bedrooms || vibe;
  const subParts = [moveIn ? 'Move-in ' + moveIn : null, second ? String(second) : null];
  if (opts.discoverable != null) subParts.push(opts.discoverable ? 'Discoverable to hosts' : 'Hidden from hosts');
  const subtitle = subParts.filter(Boolean).join(' · ') || null;
  const filledLabel = count + ' of ' + max + ' filled' + (open > 0 ? ' · ' + open + (open === 1 ? ' spot open' : ' spots open') : ' · Full');
  const budget = formatGroupBudget({ budget_min: g.budgetMin ?? null, budget_max: g.budgetMax ?? null });
  const hoods = (g.neighborhoods || []).filter(Boolean);
  const area = hoods.length ? hoods.slice(0, 3).join(', ') : (g.city || '');
  const listMembers: GroupCardListMember[] = (members.length ? members : (g.members || [])).map((m: any, i: number) => ({
    id: String(m.user_id || m.id || i),
    initials: b5Initials(m.name || m.display_name || m.user?.full_name || m.profile?.full_name || ''),
  }));
  return {
    id: String(g.id || row?.id || ''),
    name: g.name || 'Roommate group',
    subtitle,
    members: listMembers,
    filledLabel,
    chips: [budget && budget !== 'Budget TBD' ? budget + '/person' : '', area].filter(Boolean) as string[],
    memberCount: count,
    maxMembers: max,
    openSpots: open,
  };
}
