/**
 * Pi Daily Feed data loader (CTO-61). Reads live inventory through the existing services and builds picks + cards.
 * Every source fails soft (empty list) so the feed still renders.
 */
import { supabase } from '../lib/supabase';
import { fetchMyProfileRow, fetchMyUserRow } from '../lib/publicColumns';
import { getSwipeDeck } from './discoverService';
import { getListings } from './listingService';
import { getOpenGroups } from './groupJoinService';
import { getSavedListingIds } from './savedListingService';
import { getMyRoommateGroups } from './groupService';
import { fetchListingRooms } from './listingRoomsService';
import {
  buildActionCards, buildDailyPicks, buildFilterNudge, buildIcebreaker, computeRentSplit, viewerPrefsFromRows,
  type PiActionCard, type PiDailyPick, type RentSplit,
} from './piDailyFeedModel';
import { sortListingsByFit, sortedByFitInputsFromProfile, sortedByFitListingOf } from '../utils/sortedByFit';

export interface PiDailyFeedData {
  picks: PiDailyPick[];
  cards: PiActionCard[];
  activeListingCount: number;
  learningOptIn: boolean;
  savedListingIds: string[];
  viewerProfile: any;
  budget: { budgetMin: number | null; budgetMax: number | null; budgetNoLimit: boolean | null };
}

async function soft<T>(p: Promise<T>, fallback: T): Promise<T> {
  try { return await p; } catch { return fallback; }
}

async function rentSplitForMyGroup(userId: string): Promise<{ split: RentSplit; groupId: string | null } | null> {
  const groups: any[] = await soft(getMyRoommateGroups(userId) as Promise<any[]>, []);
  for (const g of groups ?? []) {
    const listing = Array.isArray(g.listing) ? g.listing[0] : g.listing;
    const total = Number(listing?.rent ?? 0);
    if (!listing?.id || !(total > 0)) continue;
    const members = (Array.isArray(g.members) ? g.members : []).filter((m: any) => !m.status || m.status === 'active');
    const rooms = await soft(fetchListingRooms(String(listing.id)), [] as any[]);
    let split: RentSplit | null = null;
    if (rooms.length >= 2) {
      split = computeRentSplit(total, rooms.map((r: any) => ({ label: r.label, sizeSqft: r.size_sqft })));
    } else if (members.length >= 2) {
      split = computeRentSplit(total, members.map((_: any, i: number) => ({ label: `SHARE ${String.fromCharCode(65 + i)}` })));
    }
    if (split) return { split, groupId: g.id ? String(g.id) : null };
  }
  return null;
}

export async function loadPiDailyFeed(userId: string, opts: { city?: string | null; dismissed?: string[] } = {}): Promise<PiDailyFeedData> {
  const [{ data: profile }, { data: me }] = await Promise.all([
    soft(fetchMyProfileRow(), { data: null } as any),
    soft(fetchMyUserRow(), { data: null } as any),
  ]);
  const viewer = viewerPrefsFromRows(profile, me);
  const learningOptIn = me?.pi_chat_learning_opt_in === true;
  const city = opts.city ?? me?.city ?? undefined;

  const [deck, groups, listingPage, savedIds, rentSplit] = await Promise.all([
    soft(getSwipeDeck(userId, city || undefined, undefined, 'normal', { ignoreSessionSeen: true }) as Promise<any[]>, []),
    soft(getOpenGroups(userId, city ? { city } : undefined) as Promise<any[]>, []),
    soft(getListings({ ...(city ? { city } : {}), pageSize: 40, excludeHostId: userId }), { data: [], hasMore: false }),
    soft(getSavedListingIds(userId), [] as string[]),
    rentSplitForMyGroup(userId),
  ]);
  const listings = (listingPage?.data ?? []).filter((l: any) => String(l.host_id ?? '') !== userId);

  const fitInputs = sortedByFitInputsFromProfile(profile);
  const ranked = sortListingsByFit(listings, fitInputs, (l: any) => sortedByFitListingOf(l));
  const fitById = new Map(ranked.map((r) => [String(r.item.id), r]));

  const picks = buildDailyPicks({
    deck,
    groups,
    listings: ranked.map((r) => r.item),
    viewer,
    listingFitScore: (l) => fitById.get(String(l.id))?.score ?? null,
    listingFitReason: (l) => { const f = fitById.get(String(l.id)); return f && f.score != null ? f.reason : null; },
  });

  const savedListings = savedIds.length ? listings.filter((l: any) => savedIds.includes(String(l.id))) : [];
  // Saved listings not on the first page: fetch them directly (own saves only). Learning stays off by default.
  if (savedIds.length > savedListings.length) {
    const missing = savedIds.filter((id) => !savedListings.some((l: any) => String(l.id) === id)).slice(0, 50);
    if (missing.length) {
      const { data } = await soft(Promise.resolve(supabase.from('listings').select('id, rent, neighborhood, room_type, amenities').in('id', missing)) as any, { data: [] } as any);
      for (const r of (data ?? []) as any[]) savedListings.push(r);
    }
  }
  const nudge = buildFilterNudge(savedListings, learningOptIn);

  let icebreaker: { data: any; targetUserId: string; targetName?: string | null } | null = null;
  const roommatePick = picks.find((p) => p.kind === 'roommate');
  if (roommatePick) {
    const data = buildIcebreaker(profile, roommatePick.raw?.profile ?? {}, roommatePick.title);
    if (data) icebreaker = { data, targetUserId: roommatePick.id, targetName: roommatePick.title };
  }

  const cards = buildActionCards({
    picks,
    activeListingCount: listings.length,
    rentSplit,
    nudge,
    learningOptIn,
    icebreaker,
    dismissed: opts.dismissed ?? [],
  });

  return {
    picks,
    cards,
    activeListingCount: listings.length,
    learningOptIn,
    savedListingIds: savedIds,
    viewerProfile: profile,
    budget: {
      budgetMin: profile?.budget_min != null ? Number(profile.budget_min) : null,
      budgetMax: viewer.budgetMax ?? null,
      budgetNoLimit: viewer.budgetNoLimit ?? null,
    },
  };
}
