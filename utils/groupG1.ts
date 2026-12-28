/**
 * G1 Roommate Group Card + Roommate Group Detail model (Wave 2 Batch 2B, Dec 27 2026).
 * Pure helpers shared by mobile web, desktop web, native iOS and native Android.
 * Only real data is shown: missing facts are left out instead of invented.
 */
import { firstNameOf, memberFactsForViewer, spotsFilledLabel, viewerHidesMemberDemographics } from './groupCardMembers';
import { formatGroupBudget } from './groupBudget';
import { displayNameOf } from './displayName';
import { parseLocalDate } from './dateUtils';
import { mentionsProtectedCharacteristic } from '../supabase/functions/_shared/matching/fairHousing';

export const G1 = {
  canvas: '#F2F3F5',
  card: '#FFFFFF',
  ink: '#111111',
  muted: '#4A4F55',
  coral: '#FF5A4A',
  onCoral: '#111111',
  link: '#C62F28',
  coralTint: '#FFE9E6',
  amber: '#FFB000',
  amberTint: '#FFF1D6',
  amberInk: '#8A4B00',
  scrim: 'rgba(17,17,17,0.82)',
  check: '#1D6FE0',
  tile: '#2A2A2A',
  hairline: 'rgba(17,17,17,0.07)',
  outline: '#D1D5DB',
} as const;

export type G1Variant = 'swipe' | 'open' | 'mine' | 'host' | 'summary';

export interface G1Member {
  id: string;
  name: string;
  photo: string | null;
  role?: string | null;
  verified?: boolean;
  bio?: string | null;
  lifestyle?: string[];
  fit?: number | null;
  dealbreaker?: boolean;
  /** Renter-to-renter only. Always null on host views. */
  age?: number | null;
  occupation?: string | null;
  whatIDo?: string | null;
  zodiac?: string | null;
  anonymous?: boolean;
}

export interface G1Group {
  id: string;
  name: string;
  members: G1Member[];
  memberCount: number;
  maxMembers: number;
  /** Per-person budget bounds unless budgetIsCombined. */
  budgetMin?: number | null;
  budgetMax?: number | null;
  budgetIsCombined?: boolean;
  moveIn?: string | null;
  neighborhoods: string[];
  city?: string | null;
  bedrooms?: number | null;
  totalRent?: number | null;
  bio?: string | null;
  vibes: string[];
  match?: number | null;
  why?: string | null;
  dealbreakers?: number | null;
  typeLabel?: string | null;
  needsReplacement?: boolean;
  roomsNeeded?: number | null;
  isAdmin?: boolean;
  archived?: boolean;
  /** True when the source row had no capacity, so the live card's capacity should win. */
  maxUnknown?: boolean;
}

export interface G1Fact { key: string; icon: string; label: string; value: string; sub?: string | null; stacked?: boolean }

const HOST_BLOCKED_KEYS = [
  'age', 'birthday', 'birthdate', 'birth_date', 'date_of_birth', 'dob', 'occupation', 'occupationTypes', 'occupation_types',
  'zodiac', 'zodiacSign', 'zodiac_sign', 'zodiac_sign_selected', 'what_i_do', 'whatIDo', 'gender', 'fit', 'dealbreaker',
];

const HOST_UNSAFE_TEXT = /\b(students?|professionals?|young|seniors?|retire[de]|occupation|works? as|works? in|job|employer|nurse|teacher|designer|engineer|lawyer|doctor|bartender|chef|grad school|campus)\b/i;

/** True when free text is safe to show on a host-facing group view. */
export function hostSafeText(text: unknown): string | null {
  const t = typeof text === 'string' ? text.trim() : '';
  if (!t) return null;
  if (HOST_UNSAFE_TEXT.test(t)) return null;
  try { if (mentionsProtectedCharacteristic(t)) return null; } catch { return null; }
  return t;
}

/** Removes every demographic field a host must never see. */
export function stripHostMember<T extends Record<string, any>>(m: T): T {
  const out: any = { ...m };
  for (const k of HOST_BLOCKED_KEYS) delete out[k];
  if ('bio' in out) out.bio = hostSafeText(out.bio);
  if (Array.isArray(out.lifestyle)) out.lifestyle = out.lifestyle.filter((x: unknown) => !!hostSafeText(x));
  return out as T;
}

export function isHostView(variant: G1Variant | 'renter', viewer?: any): boolean {
  return variant === 'host' || (!!viewer && viewerHidesMemberDemographics(viewer));
}

/** Applies the viewer boundary to a whole group. */
export function groupForViewer(g: G1Group, host: boolean): G1Group {
  if (!host) return g;
  const clean: any = { ...g };
  for (const k of HOST_BLOCKED_KEYS) delete clean[k];
  return {
    ...clean,
    members: (g.members || []).map((m) => stripHostMember(m)),
    bio: hostSafeText(g.bio),
    vibes: (g.vibes || []).filter((v) => !!hostSafeText(v)),
    why: hostSafeText(g.why),
    dealbreakers: null,
  };
}

export function spotsLeft(g: Pick<G1Group, 'memberCount' | 'maxMembers'>): number {
  return Math.max(0, (Number(g.maxMembers) || 0) - (Number(g.memberCount) || 0));
}

export function spotsLabel(g: Pick<G1Group, 'memberCount' | 'maxMembers' | 'needsReplacement'>): string {
  const n = spotsLeft(g);
  if (n <= 0) return 'Full';
  if (g.needsReplacement) return `Looking for ${n} replacement${n === 1 ? '' : 's'}`;
  return `${n} spot${n === 1 ? '' : 's'} open`;
}

export function identityLine(g: G1Group, variant: G1Variant): string {
  const base = spotsFilledLabel(g.memberCount, g.maxMembers);
  if (variant === 'mine' && g.roomsNeeded) return `${base} · ${g.roomsNeeded} room${g.roomsNeeded === 1 ? '' : 's'} needed`;
  return base;
}

const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
const pos = (v: unknown): number | null => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };

export function budgetFigures(g: Pick<G1Group, 'budgetMin' | 'budgetMax' | 'budgetIsCombined' | 'maxMembers' | 'memberCount'>) {
  const lo = pos(g.budgetMin);
  const hi = pos(g.budgetMax);
  const top = hi ?? lo;
  if (top == null) return null;
  const people = Math.max(1, Number(g.maxMembers) || Number(g.memberCount) || 1);
  const combined = g.budgetIsCombined ? top : top * people;
  const perPerson = g.budgetIsCombined ? top / people : top;
  return { combined, perPerson, range: formatGroupBudget({ budget_min: lo, budget_max: hi }) };
}

export function moveInLabel(v?: string | null): string {
  if (!v) return 'Flexible';
  const s = String(v);
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) return s;
  const d = parseLocalDate(s);
  return d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Flexible';
}

export function areaList(g: Pick<G1Group, 'neighborhoods' | 'city'>): string[] {
  const list = Array.from(new Set((g.neighborhoods || []).map((x) => String(x || '').trim()).filter(Boolean)));
  if (list.length) return list.slice(0, 4);
  return g.city ? [String(g.city)] : [];
}

export function lookingFor(g: G1Group): { value: string; sub: string | null } | null {
  const b = budgetFigures(g);
  const rent = pos(g.totalRent) ?? b?.combined ?? null;
  const beds = pos(g.bedrooms);
  if (beds) return { value: `${beds} BR`, sub: rent ? `total rent ${money(rent)}/mo` : null };
  if (pos(g.totalRent)) return { value: `total rent ${money(Number(g.totalRent))}/mo`, sub: null };
  const people = Math.max(1, Number(g.maxMembers) || 0);
  return { value: `Home for ${people}`, sub: rent ? `up to ${money(rent)}/mo` : null };
}

export function cardFacts(g: G1Group, variant: G1Variant): G1Fact[] {
  const b = budgetFigures(g);
  const areas = areaList(g);
  const area = areas.length ? areas.join(' · ') : 'Area not set';
  if (variant === 'mine') {
    const rows: G1Fact[] = [
      { key: 'range', icon: 'dollar-sign', label: 'Budget range', value: b ? `${b.range}/mo` : 'Budget TBD' },
      { key: 'members', icon: 'users', label: 'Members', value: `${g.memberCount}/${g.maxMembers}` },
      { key: 'move', icon: 'calendar', label: 'Move-in', value: moveInLabel(g.moveIn) },
      { key: 'area', icon: 'map-pin', label: 'Searching in', value: area, stacked: areas.length > 1 },
    ];
    if (pos(g.bedrooms) || pos(g.totalRent)) {
      const lf = lookingFor(g)!;
      rows.push({ key: 'looking', icon: 'home', label: 'Looking for', value: lf.value, sub: lf.sub });
    }
    return rows;
  }
  const lf = lookingFor(g);
  const rows: G1Fact[] = [
    b
      ? { key: 'budget', icon: 'dollar-sign', label: 'Combined budget', value: `${money(b.combined)}/mo`, sub: `~${money(b.perPerson)}/person` }
      : { key: 'budget', icon: 'dollar-sign', label: 'Combined budget', value: 'Budget TBD' },
    { key: 'move', icon: 'calendar', label: 'Move-in', value: moveInLabel(g.moveIn) },
    { key: 'area', icon: 'map-pin', label: 'Target neighborhoods', value: area, stacked: true },
  ];
  if (lf) rows.push({ key: 'looking', icon: 'home', label: 'Looking for', value: lf.value, sub: lf.sub });
  return rows;
}

export function detailFacts(g: G1Group): G1Fact[] {
  const base = cardFacts(g, 'open');
  const b = budgetFigures(g);
  const [budget, move, area, looking] = base;
  const n = spotsLeft(g);
  const rows: G1Fact[] = [budget];
  if (b) rows.push({ key: 'range', icon: 'dollar-sign', label: 'Budget range', value: `${b.range}/mo`, sub: g.budgetIsCombined ? null : 'per person' });
  rows.push(area, move, { key: 'spots', icon: 'users', label: 'Spots left', value: n > 0 ? spotsLabel(g) : 'Full', sub: `${g.memberCount} of ${g.maxMembers} filled` });
  if (looking) rows.push(looking);
  return rows;
}

/** Splits the "Vibe:" / "Neighborhoods:" lines that Create Group stores inside the description. */
export function parseGroupDescription(raw?: string | null): { bio: string | null; vibes: string[]; neighborhoods: string[] } {
  const vibes: string[] = [];
  const neighborhoods: string[] = [];
  const body: string[] = [];
  for (const line of String(raw || '').split('\n')) {
    const v = line.match(/^\s*Vibe:\s*(.+)$/i);
    const n = line.match(/^\s*Neighborhoods:\s*(.+)$/i);
    if (v) vibes.push(...v[1].split(',').map((s) => s.trim()).filter(Boolean));
    else if (n) neighborhoods.push(...n[1].split(',').map((s) => s.trim()).filter(Boolean));
    else if (line.trim()) body.push(line.trim());
  }
  const bio = body.join(' ').trim();
  const contact = /[\w.+-]+@[\w-]+\.[\w.]+/.test(bio) || /(\+?\d[\d\s().-]{7,}\d)/.test(bio);
  return { bio: bio && !contact ? bio : null, vibes, neighborhoods };
}

/** Lifestyle chips from public profile columns. */
export function lifestyleChips(p: any, max = 5): string[] {
  if (!p || typeof p !== 'object') return [];
  const out: string[] = [];
  const c = Number(p.cleanliness);
  if (p.cleanliness != null && c >= 4.5) out.push('Very tidy');
  else if (p.cleanliness != null && c >= 3.5) out.push('Tidy');
  const sleep = String(p.sleep_schedule || '').toLowerCase();
  if (sleep === 'early_bird' || sleep.includes('early')) out.push('Early riser');
  else if (sleep === 'night_owl' || sleep.includes('night')) out.push('Night owl');
  if (p.smoking === false || p.smoking === 'no' || p.smoking === 'never') out.push('No smoking');
  const noise = Number(p.noise_tolerance);
  if (p.noise_tolerance != null && noise > 0 && noise <= 2) out.push('Quiet');
  const pets = String(p.pets ?? '').toLowerCase();
  if (p.has_pets === true || pets.startsWith('has_')) out.push('Has pets');
  else if (pets === 'no_pets' || p.pets_okay === false) out.push('No pets');
  else if (pets === 'pet_friendly' || p.pets_okay === true) out.push('Pet-friendly');
  if (p.wfh === true || p.wfh === 'yes') out.push('Works from home');
  return Array.from(new Set(out)).slice(0, max);
}

/** Group vibes: chips shared by at least two members, else the most common ones. */
export function groupVibes(members: { lifestyle?: string[] }[], own: string[] = [], max = 5): string[] {
  const counts = new Map<string, number>();
  for (const m of members) for (const l of m.lifestyle || []) counts.set(l, (counts.get(l) || 0) + 1);
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const shared = ranked.filter(([, n]) => n >= 2).map(([k]) => k);
  const picked = shared.length ? shared : ranked.map(([k]) => k);
  const plural = (s: string) => (s === 'Early riser' ? 'Early risers' : s === 'Night owl' ? 'Night owls' : s);
  return Array.from(new Set([...own, ...picked.map(plural)])).slice(0, max);
}

export function whyYouMatch(reasons: string[]): string | null {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r0 of reasons) {
    const r = String(r0 || '').trim().replace(/\.$/, '');
    if (!r || seen.has(r.toLowerCase()) || /not enough/i.test(r)) continue;
    try { if (mentionsProtectedCharacteristic(r)) continue; } catch { continue; }
    if (/\b(occupation|job title|employer|works? as|profession)\b/i.test(r)) continue;
    seen.add(r.toLowerCase());
    out.push(r);
    if (out.length === 3) break;
  }
  return out.length ? `${out.join(', ')}.` : null;
}

export function dealbreakerLine(count: number | null | undefined): string | null {
  if (count == null) return null;
  if (count <= 0) return 'No dealbreaker conflicts with this group';
  return count === 1 ? '1 possible dealbreaker with this group' : `${count} possible dealbreakers with this group`;
}

export function rosterNames(members: { name?: string | null; anonymous?: boolean }[]): string {
  return members.filter((m) => !m.anonymous).map((m) => firstNameOf(m.name)).join(', ');
}

export type MosaicTile = { kind: 'member'; member: G1Member } | { kind: 'more'; count: number } | { kind: 'open' };

/** Mosaic layout: equal columns up to 3 members, 2x2 grid for 4, first 4 + "+N" beyond. */
export function mosaicRows(members: G1Member[], open: number): MosaicTile[][] {
  const list = members || [];
  const tiles: MosaicTile[] = list.slice(0, 4).map((member) => ({ kind: 'member' as const, member }));
  if (list.length > 4) tiles.push({ kind: 'more', count: list.length - 4 });
  if (open > 0 || tiles.length === 0) tiles.push({ kind: 'open' });
  if (tiles.length <= 4 && list.length <= 3) return [tiles];
  const half = Math.ceil(tiles.length / 2);
  return [tiles.slice(0, half), tiles.slice(half)];
}

/** Placeholder tiles when only a member count is known. */
export function anonymousMembers(groupId: string, count: number, photos: (string | null | undefined)[] = []): G1Member[] {
  return Array.from({ length: Math.max(0, Math.min(count, 12)) }, (_, i) => ({
    id: `${groupId}:anon:${i}`, name: `Member ${i + 1}`, photo: photos[i] || null, anonymous: true,
  }));
}

export function isRealUserId(id: unknown): id is string {
  return typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

export function toMember(m: any, viewer?: any): G1Member {
  const id = String(m?.id || m?.user_id || m?.userId || '');
  const name = String(m?.name || m?.display_name || displayNameOf(m?.user, '') || 'Member');
  const photo = m?.photo || m?.avatar_url || m?.user?.avatar_url || (Array.isArray(m?.photos) ? m.photos[0] : null) || null;
  const facts = memberFactsForViewer(viewer, { id, role: 'renter', age: m?.age, occupation: m?.occupation, bio: m?.bio });
  const hide = viewerHidesMemberDemographics(viewer);
  return {
    id, name, photo, role: m?.role ?? null, verified: !!m?.verified, bio: facts.bio,
    lifestyle: Array.isArray(m?.lifestyle) ? m.lifestyle : [],
    age: facts.age, occupation: facts.occupation,
    whatIDo: hide ? null : (m?.whatIDo || null), zodiac: hide ? null : (m?.zodiac || null),
    anonymous: !!m?.anonymous,
  };
}

/** Normalizes a groups row (snake_case) or a native Group (camelCase). */
export function fromGroupRow(row: any, members?: G1Member[]): G1Group {
  const r = row || {};
  const desc = parseGroupDescription(r.description);
  const rows = Array.isArray(r.members) ? r.members.filter((m: any) => !m?.status || m.status === 'active') : [];
  const count = Number(r.member_count ?? r.memberCount ?? rows.length) || 0;
  const max = Number(r.max_members ?? r.maxMembers ?? 4) || 4;
  const hoods = [
    ...(Array.isArray(r.preferred_neighborhoods) ? r.preferred_neighborhoods : []),
    ...(Array.isArray(r.neighborhoods) ? r.neighborhoods : []),
    ...desc.neighborhoods,
  ];
  const city = r.preferredLocation || [r.city, r.state].filter(Boolean).join(', ') || null;
  const own = rows.filter((m: any) => m && (m.user_id || m.id)).map((m: any) => toMember({ ...m, id: m.user_id || m.id }));
  const list = members && members.length ? members : own.length ? own : anonymousMembers(String(r.id || ''), count);
  return {
    id: String(r.id || ''),
    name: r.name || 'Roommate group',
    members: list,
    memberCount: count,
    maxMembers: Math.max(max, count),
    budgetMin: pos(r.budget_min ?? r.budgetMin ?? r.budget),
    budgetMax: pos(r.budget_max ?? r.budgetMax),
    moveIn: r.move_in_date ?? r.moveInDate ?? null,
    neighborhoods: hoods,
    city,
    bedrooms: pos(r.bedrooms ?? r.desired_bedrooms ?? r.listing?.bedrooms),
    totalRent: pos(r.apartmentPrice ?? r.listing?.rent),
    bio: desc.bio,
    vibes: desc.vibes,
    typeLabel: r.type === 'pi_auto' ? 'Pi Matched' : 'Friends',
    archived: !!(r.is_archived ?? r.isArchived),
    maxUnknown: !(r.max_members ?? r.maxMembers),
  };
}

export function fromOpenListing(o: any, viewer?: any): G1Group {
  const members = (o.members || []).map((m: any, i: number) => toMember({ ...m, id: m.user_id || `${o.id}:m:${i}` }, viewer));
  const max = Number(o.maxSize) || 4;
  const count = Math.max(0, max - (Number(o.spotsOpen) || 0));
  return {
    id: String(o.id),
    name: o.groupName || o.name || (o.groupType === 'pi_auto' ? 'Pi matched group' : 'Roommate group'),
    members: members.length ? members : anonymousMembers(String(o.id), count),
    memberCount: count,
    maxMembers: max,
    budgetMin: pos(o.budgetMin),
    budgetMax: pos(o.budgetMax),
    budgetIsCombined: !!o.budgetIsCombined,
    moveIn: o.moveInDate ?? null,
    neighborhoods: Array.isArray(o.neighborhoods) ? o.neighborhoods : [],
    city: o.city || null,
    bedrooms: pos(o.desiredBedrooms),
    bio: null,
    vibes: [],
    match: pos(o.compatibility) ? Math.round(o.compatibility) : null,
    why: o.piTake || null,
    typeLabel: o.groupType === 'pi_auto' ? 'Pi Matched' : 'Friends',
    needsReplacement: !!o.needsReplacement,
  };
}

export function fromPreformed(g: any, members: any[]): G1Group {
  const joined = (members || []).filter((m) => !m.status || m.status === 'joined');
  const count = joined.length || Number(g?.member_count) || 0;
  const max = Number(g?.group_size) || Math.max(count, 1);
  const list = joined.map((m) => toMember({ id: m.user_id || m.id, name: String(m.name || 'Member').replace(' (Group Lead)', ''), role: m.user_id && m.user_id === g?.group_lead_id ? 'admin' : 'member' }));
  return {
    id: String(g?.id || ''),
    name: g?.name || 'Roommate group',
    members: list.length ? list : anonymousMembers(String(g?.id || ''), count),
    memberCount: count,
    maxMembers: Math.max(max, count),
    budgetMin: pos(g?.combined_budget_min),
    budgetMax: pos(g?.combined_budget_max),
    budgetIsCombined: true,
    moveIn: g?.move_in_date ?? null,
    neighborhoods: Array.isArray(g?.preferred_neighborhoods) ? g.preferred_neighborhoods : [],
    city: g?.city || null,
    bedrooms: pos(g?.desired_bedroom_count),
    bio: null,
    vibes: [],
    typeLabel: 'Friends',
    needsReplacement: !!g?.needs_replacement,
  };
}

/** Factual one-line summary used only when the group has no public description. */
export function summaryLine(g: G1Group): string {
  const n = g.memberCount;
  const who = n === 1 ? '1 roommate' : `${n} roommates`;
  const areas = areaList(g);
  const open = spotsLeft(g);
  const where = areas.length ? ` looking in ${areas.slice(0, 2).join(' and ')}` : ' looking for a place together';
  const tail = open > 0 ? `, with room for ${open} more.` : '.';
  return `${who}${where}${tail}`;
}

/** Native host browse / matches shape (groupId, budgetMin, location, lifestyleTags). */
export function fromHostGroup(h: any): G1Group {
  const id = String(h?.groupId || h?.id || '');
  const count = Number(h?.memberCount) || 0;
  const named: G1Member[] = (Array.isArray(h?.members) ? h.members : []).filter((m: any) => m && (m.id || m.user_id)).map((m: any) => stripHostMember({
    id: String(m.id || m.user_id), name: m.name || m.display_name || 'Member', photo: m.photo || m.photos?.[0] || m.avatar_url || null,
    bio: m.bio || null, verified: !!m.verified, lifestyle: Array.isArray(m.lifestyle) ? m.lifestyle : [],
  }));
  const g = fromGroupRow({
    id, name: h?.name, description: h?.description, member_count: count, max_members: h?.maxMembers,
    budget_min: h?.budgetMin, budget_max: h?.budgetMax, move_in_date: h?.moveInDate,
    neighborhoods: h?.neighborhoods, preferredLocation: h?.location || h?.city, bedrooms: h?.bedrooms,
  }, named.length ? named : anonymousMembers(id, count, h?.memberPhotos || []));
  return groupForViewer({
    ...g,
    budgetIsCombined: !!h?.budgetIsCombined,
    vibes: Array.from(new Set([...(Array.isArray(h?.lifestyleTags) ? h.lifestyleTags : []), ...g.vibes])).slice(0, 5),
    match: pos(h?.match), why: h?.why || null, typeLabel: h?.typeLabel || 'Pre-formed',
  }, true);
}
