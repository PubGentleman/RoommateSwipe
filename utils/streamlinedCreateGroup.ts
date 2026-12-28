/**
 * Streamlined Create Group (Dec 27 2026): one screen that leads with picking renters already on Rhome.
 * Pure helpers shared by the web screen (and unit tests): profile pre-fill, default group name,
 * renter selection, search, external invite parsing, and invite dispatch after the group is created.
 */
import { formatGroupBudget } from './groupBudget';

export type GroupSizeChoice = 2 | 3 | 4;
export const GROUP_SIZE_CHOICES: { value: GroupSizeChoice; label: string }[] = [
  { value: 2, label: '2 people' },
  { value: 3, label: '3 people' },
  { value: 4, label: '4+ people' },
];

/** Vibe options for the optional collapsed section. "LGBTQ+" is intentionally absent (Fair Housing rule). */
export const GROUP_VIBE_OPTIONS = ['Quiet', 'Social', 'Creative', 'Pet-friendly', 'Foodie', 'Fitness', 'Clean', 'Early risers', 'Night owls'] as const;

export interface GroupBasics {
  city: string;
  budgetMin: string;
  budgetMax: string;
  neighborhoods: string[];
  moveIn: string;
}

export interface RenterCandidate {
  id: string;
  name: string;
  photo?: string | null;
  budgetMin?: number | null;
  budgetMax?: number | null;
  neighborhoods: string[];
  /** 'match' = mutual roommate match; 'chat' = renter 1:1 chat with messages; 'discover' = other discoverable Rhome renter (not connected). */
  source: 'match' | 'chat' | 'discover';
  /** Display-only (Fair Housing: never used for filtering). */
  occupation?: string | null;
}

/** True when the renter is a mutual match or an active renter chat, so invite_to_group accepts an in-app invite. */
export function isConnectedCandidate(c: Pick<RenterCandidate, 'source'> | undefined | null): boolean {
  return !!c && (c.source === 'match' || c.source === 'chat');
}

/**
 * Split selected renters into those who can get an instant in-app invite (matches & chats) and other Rhome renters the
 * server would reject ("You can only add renters you have matched or chatted with."). Unknown ids (e.g. the route match)
 * count as connected.
 */
export function splitSelectedByConnection(
  selected: readonly string[],
  known: readonly RenterCandidate[],
): { connected: string[]; others: string[] } {
  const byId = new Map(known.map((c) => [c.id, c]));
  const connected: string[] = [];
  const others: string[] = [];
  for (const id of [...new Set(selected.filter(Boolean))]) {
    const c = byId.get(id);
    if (c && c.source === 'discover') others.push(id);
    else connected.push(id);
  }
  return { connected, others };
}

/** Merge connected candidates first, then discoverable renters not already in the connected list. */
export function mergePickerRenters(connected: readonly RenterCandidate[], discoverable: readonly RenterCandidate[]): RenterCandidate[] {
  const seen = new Set(connected.map((c) => c.id));
  const out = [...connected];
  for (const d of discoverable) {
    if (!d?.id || seen.has(d.id)) continue;
    seen.add(d.id);
    out.push({ ...d, source: 'discover' });
  }
  return out;
}

export interface ExternalInvite {
  id: string;
  value: string;
  type: 'email' | 'phone';
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
const money = (v: unknown): string => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? String(Math.round(n)) : '';
};

export function neighborhoodsOf(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(str).filter(Boolean);
  if (typeof v === 'string' && v.trim()) return v.split(',').map((s) => s.trim()).filter(Boolean);
  return [];
}

/** City, budget, neighborhoods and move-in date from the signed-in renter's AuthContext user. */
export function prefillGroupBasics(user: any): GroupBasics {
  const p = user?.profileData || {};
  const city = str(user?.city) || str(p.city) || str(p.location) || '';
  const neighborhoods = neighborhoodsOf(p.preferred_neighborhoods?.length ? p.preferred_neighborhoods : (p.neighborhoods || user?.preferred_neighborhoods));
  if (!neighborhoods.length && str(p.neighborhood)) neighborhoods.push(str(p.neighborhood));
  const moveInRaw = str(p.moveInDate || p.move_in_date);
  // Only a real date (YYYY-MM-DD...) can be saved as move_in_date; timeline words like "asap" are left blank.
  const moveIn = /^\d{4}-\d{2}-\d{2}/.test(moveInRaw) ? moveInRaw.slice(0, 10) : '';
  return {
    city,
    budgetMin: money(p.budgetMin ?? p.budget_min),
    budgetMax: money(p.budgetMax ?? p.budget_max ?? p.budget),
    neighborhoods,
    moveIn,
  };
}

export function shortCity(city: string): string {
  const c = str(city);
  if (!c) return '';
  if (/^(new york|nyc|brooklyn|manhattan|queens|bronx|staten island)(\b|,)/i.test(c)) return 'NYC';
  return c.split(',')[0].trim();
}

/** "Williamsburg Group", else "NYC 3-Person Group", else "3-Person Group". */
export function defaultGroupName(b: { city?: string; neighborhoods?: string[] }, size: number): string {
  const hood = (b.neighborhoods || []).map(str).filter(Boolean)[0];
  if (hood) return `${hood} Group`;
  const city = shortCity(b.city || '');
  const n = size >= 4 ? '4+' : String(Math.max(2, size || 2));
  return city ? `${city} ${n}-Person Group` : `${n}-Person Group`;
}

export function resolveGroupName(typed: string, b: { city?: string; neighborhoods?: string[] }, size: number): string {
  return str(typed).slice(0, 100) || defaultGroupName(b, size);
}

export function budgetSummary(b: { budgetMin?: string; budgetMax?: string }): string {
  const lo = Number(b.budgetMin) || null;
  const hi = Number(b.budgetMax) || null;
  if (!lo && !hi) return 'Budget not set';
  return formatGroupBudget({ budget_min: lo, budget_max: hi });
}

export function candidateBudget(c: Pick<RenterCandidate, 'budgetMin' | 'budgetMax'>): string {
  const lo = c.budgetMin && c.budgetMin > 0 ? c.budgetMin : null;
  const hi = c.budgetMax && c.budgetMax > 0 ? c.budgetMax : null;
  if (!lo && !hi) return 'Budget not shared';
  return formatGroupBudget({ budget_min: lo, budget_max: hi });
}

export function candidateNeighborhoods(c: Pick<RenterCandidate, 'neighborhoods'>): string {
  const list = (c.neighborhoods || []).filter(Boolean);
  if (!list.length) return 'Neighborhoods flexible';
  return list.slice(0, 3).join(', ') + (list.length > 3 ? ` +${list.length - 3}` : '');
}

export function filterCandidates(list: readonly RenterCandidate[], query: string): RenterCandidate[] {
  const q = str(query).toLowerCase();
  if (!q) return [...list];
  return list.filter((c) => c.name.toLowerCase().includes(q) || (c.neighborhoods || []).some((n) => n.toLowerCase().includes(q)));
}

export function toggleSelection(selected: readonly string[], id: string): string[] {
  return selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
}

/** Initial selection: the renter passed in route params (matchedUserId), if any. */
export function initialSelection(matchedUserId?: string | null): string[] {
  return matchedUserId ? [matchedUserId] : [];
}

/** Make sure a renter passed via route params shows up even if they are not in the loaded list yet. */
export function withRouteRenter(list: readonly RenterCandidate[], matchedUserId?: string | null, matchedUserName?: string | null): RenterCandidate[] {
  if (!matchedUserId || list.some((c) => c.id === matchedUserId)) return [...list];
  return [{ id: matchedUserId, name: str(matchedUserName) || 'Your match', photo: null, neighborhoods: [], source: 'match' }, ...list];
}

export function parseExternalInvite(raw: string): { value: string; type: 'email' | 'phone' } | null {
  const v = str(raw);
  if (!v) return null;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return { value: v.toLowerCase(), type: 'email' };
  const digits = v.replace(/[^\d]/g, '');
  if (/^[+\d\s().-]+$/.test(v) && digits.length >= 10 && digits.length <= 15) return { value: v, type: 'phone' };
  return null;
}

/** Group capacity: chosen size, but never smaller than creator + selected renters (capped at 6). */
export function effectiveMaxMembers(size: GroupSizeChoice, selectedCount: number): number {
  const base = size >= 4 ? 4 : size;
  return Math.min(6, Math.max(base, selectedCount + 1));
}

export function createButtonLabel(selectedCount: number): string {
  if (selectedCount <= 0) return 'Create group';
  return `Create & invite ${selectedCount} renter${selectedCount === 1 ? '' : 's'}`;
}

export function buildGroupDescription(description: string, vibes: readonly string[], neighborhoods: readonly string[]): string | undefined {
  const parts: string[] = [];
  if (str(description)) parts.push(str(description));
  const v = vibes.filter((x) => x && !/lgbtq/i.test(x));
  if (v.length) parts.push(`Vibe: ${v.join(', ')}`);
  const n = neighborhoods.map(str).filter(Boolean);
  if (n.length) parts.push(`Neighborhoods: ${n.join(', ')}`);
  const out = parts.join('\n');
  return out ? out.slice(0, 500) : undefined;
}

export function parseNeighborhoodInput(text: string): string[] {
  return str(text).split(',').map((s) => s.trim()).filter(Boolean).slice(0, 10);
}

export interface InviteDispatchResult {
  invited: string[];
  failed: { id: string; message: string }[];
  externalSent: number;
  externalFailed: boolean;
}

/** After createGroup: invite every selected in-app renter, then any external email/phone invites. One failure never blocks the rest. */
export async function dispatchGroupInvites(
  groupId: string,
  renterIds: readonly string[],
  external: readonly ExternalInvite[],
  deps: {
    inviteToGroup: (groupId: string, inviteeId: string) => Promise<unknown>;
    sendGroupInvites?: (groupId: string, invites: { email?: string; phone?: string }[]) => Promise<unknown>;
  },
): Promise<InviteDispatchResult> {
  const invited: string[] = [];
  const failed: { id: string; message: string }[] = [];
  for (const id of [...new Set(renterIds.filter(Boolean))]) {
    try {
      await deps.inviteToGroup(groupId, id);
      invited.push(id);
    } catch (e: any) {
      failed.push({ id, message: String(e?.message || 'Could not send the invite') });
    }
  }
  let externalSent = 0;
  let externalFailed = false;
  if (external.length && deps.sendGroupInvites) {
    try {
      await deps.sendGroupInvites(groupId, external.map((x) => (x.type === 'email' ? { email: x.value } : { phone: x.value })));
      externalSent = external.length;
    } catch {
      externalFailed = true;
    }
  }
  return { invited, failed, externalSent, externalFailed };
}

export function inviteResultMessage(
  groupName: string,
  r: InviteDispatchResult,
  nameOf: (id: string) => string,
  shareLinkFor: readonly string[] = [],
): string {
  const parts = [`Created “${groupName}”`];
  if (r.invited.length) parts.push(`invite${r.invited.length === 1 ? '' : 's'} sent to ${r.invited.map(nameOf).join(', ')}`);
  if (r.externalSent) parts.push(`${r.externalSent} outside invite${r.externalSent === 1 ? '' : 's'} sent`);
  let msg = parts.join(' · ');
  if (r.failed.length) msg += `. Couldn't invite ${r.failed.map((f) => nameOf(f.id)).join(', ')} — try again from the group page`;
  if (r.externalFailed) msg += '. Outside invites could not be sent — share the invite link instead';
  if (shareLinkFor.length) {
    const names = shareLinkFor.map(nameOf).join(', ');
    msg += `. ${names} ${shareLinkFor.length === 1 ? 'isn\'t' : 'aren\'t'} a match or chat yet, so share your invite link with them from the group page`;
  }
  return msg;
}

export function groupInviteLink(code: string, origin?: string | null): string {
  const base = origin || 'https://rhomeapp.io';
  return `${base}/groups/accept?code=${encodeURIComponent(code)}`;
}
