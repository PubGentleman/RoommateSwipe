/**
 * Loads the real member, lifestyle and fit data behind the G1 card and Roommate Group Detail.
 * Public columns only. Host viewers never receive age, occupation, what-I-do or zodiac.
 */
import { supabase } from '../lib/supabase';
import { getGroupCard, type GroupCard } from './groupInviteService';
import { getUserProfile } from './profileService';
import { getGroupApartmentSuggestions, getGroupVotes } from './groupFeaturesService';
import { getShortlist } from './preformedGroupService';
import { buildRoommateProfile, buildUserForMatch } from '../screens/web/_matchMappers';
import { scoreRoommate } from '../utils/matchingAlgorithm';
import { whyYouMatch as scorerWhy, whatIDoLine } from '../utils/matchingCore';
import { memberFactsForViewer, viewerHidesMemberDemographics } from '../utils/groupCardMembers';
import { groupVibes, isRealUserId, lifestyleChips, stripHostMember, whyYouMatch, type G1Member } from '../utils/groupG1';

export interface G1Enrichment {
  card: GroupCard | null;
  members: G1Member[];
  vibes: string[];
  neighborhoods: string[];
  bedrooms: number | null;
  match: number | null;
  why: string | null;
  dealbreakers: number | null;
}

const PROFILE_COLS = 'user_id, photos, cleanliness, noise_tolerance, sleep_schedule, smoking, pets, has_pets, pets_okay, wfh, preferred_neighborhoods, desired_bedroom_count, desired_bedrooms';
const RENTER_PROFILE_COLS = PROFILE_COLS + ', zodiac_sign_selected, zodiac_show_opt_in';
const HOST_USER_COLS = 'id, role, display_name, avatar_url, bio, identity_verified, selfie_verified, preferred_neighborhoods';
const RENTER_USER_COLS = HOST_USER_COLS + ', age, occupation, what_i_do';

const profileCache = new Map<string, Promise<any>>();
function profileOf(id: string) {
  if (!profileCache.has(id)) profileCache.set(id, getUserProfile(id).catch(() => null));
  return profileCache.get(id)!;
}

export async function enrichMembers(base: G1Member[], viewer: any, host: boolean): Promise<{ members: G1Member[]; neighborhoods: string[]; bedrooms: number | null }> {
  const ids = base.map((m) => m.id).filter(isRealUserId);
  const users = new Map<string, any>();
  const profiles = new Map<string, any>();
  if (ids.length) {
    const [u, p] = await Promise.all([
      Promise.resolve(supabase.from('users').select(host ? HOST_USER_COLS : RENTER_USER_COLS).in('id', ids)).catch(() => ({ data: [] })),
      Promise.resolve(supabase.from('profiles').select(host ? PROFILE_COLS : RENTER_PROFILE_COLS).in('user_id', ids)).catch(() => ({ data: [] })),
    ]);
    ((u as any)?.data || []).forEach((r: any) => users.set(r.id, r));
    ((p as any)?.data || []).forEach((r: any) => profiles.set(r.user_id, r));
  }
  const hoodCount = new Map<string, number>();
  let bedrooms: number | null = null;
  const members = base.map((m) => {
    const u = users.get(m.id) || {};
    const p = profiles.get(m.id) || {};
    const hoods = [...(Array.isArray(p.preferred_neighborhoods) ? p.preferred_neighborhoods : []), ...(Array.isArray(u.preferred_neighborhoods) ? u.preferred_neighborhoods : [])];
    for (const h of new Set(hoods.filter((x: any) => typeof x === 'string' && x.trim()))) hoodCount.set(h, (hoodCount.get(h) || 0) + 1);
    const beds = Number(p.desired_bedroom_count ?? (Array.isArray(p.desired_bedrooms) ? p.desired_bedrooms[0] : p.desired_bedrooms));
    if (Number.isFinite(beds) && beds > 0 && beds <= 10) bedrooms = Math.max(bedrooms || 0, beds);
    const photo = m.photo || u.avatar_url || (Array.isArray(p.photos) ? p.photos.find((x: any) => typeof x === 'string' && x) : null) || null;
    const facts = memberFactsForViewer(host ? { id: 'host', role: 'host' } as any : viewer, { id: m.id, role: u.role || 'renter', age: u.age, occupation: u.occupation, bio: u.bio ?? m.bio });
    const chips = lifestyleChips(p);
    const out: G1Member = {
      ...m,
      name: m.name && m.name !== 'Member' ? m.name : (u.display_name || m.name || 'Member'),
      photo,
      verified: m.verified || u.identity_verified === true || u.selfie_verified === true,
      bio: facts.bio,
      lifestyle: chips.length ? chips : (m.lifestyle || []),
    };
    if (host) return stripHostMember(out);
    const sign = p.zodiac_show_opt_in && p.zodiac_sign_selected ? String(p.zodiac_sign_selected) : null;
    return {
      ...out,
      age: facts.age,
      occupation: facts.occupation,
      whatIDo: whatIDoLine(u) || null,
      zodiac: sign ? sign.charAt(0).toUpperCase() + sign.slice(1).toLowerCase() : null,
    };
  });
  const neighborhoods = [...hoodCount.entries()].sort((a, b) => b[1] - a[1]).map(([h]) => h).slice(0, 3);
  return { members, neighborhoods, bedrooms };
}

export async function fitFor(viewerId: string, members: G1Member[]) {
  const me = await profileOf(viewerId);
  if (!me?.user) return null;
  const viewer = buildUserForMatch(me.user, me.profile);
  const others = members.filter((m) => isRealUserId(m.id) && m.id !== viewerId);
  const rows = await Promise.all(others.map((m) => profileOf(m.id)));
  const fits = new Map<string, { score: number; dealbreaker: boolean }>();
  const reasons: string[] = [];
  rows.forEach((r: any) => {
    if (!r?.user) return;
    try {
      const res: any = scoreRoommate(viewer, buildRoommateProfile(r.user, r.profile));
      fits.set(r.user.id, { score: Math.round(Number(res?.score) || 0), dealbreaker: !!res?.dealbreaker });
      if (!res?.dealbreaker) reasons.push(...((scorerWhy(res) as any)?.reasons || []));
    } catch { /* skip unreadable profile */ }
  });
  if (!fits.size) return null;
  const list = [...fits.values()];
  return {
    fits,
    overall: Math.round(list.reduce((s, f) => s + f.score, 0) / list.length),
    dealbreakers: list.filter((f) => f.dealbreaker).length,
    why: whyYouMatch(reasons),
  };
}

const cache = new Map<string, { at: number; p: Promise<G1Enrichment> }>();

export function loadG1Enrichment(groupId: string, viewer: any, opts: { host?: boolean; fallback?: G1Member[]; withFit?: boolean; fresh?: boolean } = {}): Promise<G1Enrichment> {
  const host = !!opts.host || viewerHidesMemberDemographics(viewer);
  const withFit = !host && opts.withFit !== false && !!viewer?.id;
  const key = [groupId, viewer?.id || '', host ? 'h' : 'r', withFit ? 'f' : '', (opts.fallback || []).map((m) => m.id).join('.')].join('|');
  const hit = cache.get(key);
  if (!opts.fresh && hit && Date.now() - hit.at < 60000) return hit.p;
  const p = (async (): Promise<G1Enrichment> => {
    const card = isRealUserId(groupId) ? await getGroupCard(groupId).catch(() => null) : null;
    const fromCard: G1Member[] = (card?.members || []).map((m) => ({ id: m.id, name: m.name, photo: m.photo || null, role: m.role }));
    const base = fromCard.length ? fromCard : (opts.fallback || []).filter((m) => !m.anonymous);
    const e = await enrichMembers(base, viewer, host);
    let members = e.members;
    let match: number | null = null;
    let why: string | null = null;
    let dealbreakers: number | null = null;
    if (withFit && members.length) {
      const f = await fitFor(viewer.id, members).catch(() => null);
      if (f) {
        match = f.overall; why = f.why; dealbreakers = f.dealbreakers;
        members = members.map((m) => { const x = f.fits.get(m.id); return x ? { ...m, fit: x.score, dealbreaker: x.dealbreaker } : m; });
      }
    }
    return { card, members, vibes: groupVibes(members), neighborhoods: e.neighborhoods, bedrooms: e.bedrooms, match, why, dealbreakers };
  })();
  cache.set(key, { at: Date.now(), p });
  p.catch(() => cache.delete(key));
  return p;
}

export function clearG1Cache() { cache.clear(); }

export interface G1ShortlistItem { id: string; title: string; area: string | null; rent: number | null; photo: string | null; note: string | null }

/** Real shortlisted apartments when visible to the viewer; otherwise live listings that fit the group, labelled as such. */
export async function loadG1Shortlist(g: { id: string; city?: string | null; perPerson?: number | null; memberCount: number }, viewerId: string, kind: 'group' | 'preformed' | 'pi_auto' = 'group'): Promise<{ kind: 'shortlist' | 'fit'; items: G1ShortlistItem[] }> {
  if (!isRealUserId(g.id)) return { kind: 'shortlist', items: [] };
  try {
    if (kind === 'preformed') {
      const rows = await getShortlist(g.id).catch(() => []);
      const ids = rows.map((r) => r.listing_id).filter(Boolean).slice(0, 6);
      if (ids.length) {
        const { data } = await supabase.from('listings').select('id, title, neighborhood, city, rent, price, photos').in('id', ids);
        const items = ((data || []) as any[]).map((l) => {
          const votes = rows.find((r) => r.listing_id === l.id)?.vote_count || 0;
          return { id: l.id, title: l.title || 'Listing', area: l.neighborhood || l.city || null, rent: l.rent ?? l.price ?? null, photo: Array.isArray(l.photos) ? l.photos[0] || null : null, note: votes ? `${votes} interested` : null };
        });
        if (items.length) return { kind: 'shortlist', items: items.slice(0, 3) };
      }
    }
    const city = g.city ? String(g.city).split(',')[0].trim() : null;
    const [all, votes] = await Promise.all([
      getGroupApartmentSuggestions({ id: g.id, city, budget_max: g.perPerson ? Math.round(g.perPerson) : null, member_count: g.memberCount }),
      kind === 'group' && viewerId ? getGroupVotes(g.id, viewerId).catch(() => ({} as Record<string, any>)) : Promise.resolve({} as Record<string, any>),
    ]);
    const map = (l: any, note: string | null): G1ShortlistItem => ({ id: l.id, title: l.title, area: l.neighborhood || l.city, rent: l.rent, photo: l.photo, note });
    const short = all.filter((l) => (votes[l.id]?.yes || 0) > 0);
    if (short.length) return { kind: 'shortlist', items: short.slice(0, 3).map((l) => map(l, `${votes[l.id].yes} of ${g.memberCount} interested`)) };
    return { kind: 'fit', items: all.slice(0, 3).map((l) => map(l, l.matchScore ? `${Math.round(l.matchScore)}% group fit` : (l.bedrooms ? `${l.bedrooms} BR` : null))) };
  } catch {
    return { kind: 'shortlist', items: [] };
  }
}
