/**
 * Group apartment sharing service (Dec 28 2026). Shared by mobile web, desktop web, native iOS and native Android.
 *
 * - Sends a listing into a roommate group's chat as a text message with metadata { kind, listing_id } (no schema change).
 * - Loads listing cards, the viewer's saved apartments (saved_listings table, merged with device-local saves),
 *   and the viewer's active roommate groups.
 * - Per-member preferences live in the member's own users.privacy_settings JSON (owner-only, merged on write):
 *   the last save destination and "Share all my likes with this group" per group (off unless explicitly true).
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { fetchMyUserRow } from '../lib/publicColumns';
import { getMyGroups, sendGroupMessage } from './groupService';
import { getSavedListingIds } from './savedListingService';
import { getBlockedUserIds } from './moderationService';
import { StorageService } from '../utils/storage';
import {
  LISTING_SHARE_KIND, listingShareFallbackText, listingShareMetadata, mapSharedListing, type SharedListing,
} from '../utils/groupListingShare';
import { parseTransitSearchQuery, transitSearchMatch } from '../utils/transitSearch';
import { busSearchMatch, loadBusStops, parseBusRouteQuery } from '../utils/busSearch';
import { citiBikeSearchMatch, loadCitiBikeStationsForSearch, parseCitiBikeQuery } from '../utils/citiBikeSearch';

export interface ShareGroup {
  id: string;
  name: string;
  memberCount: number;
}

const LISTING_COLS = 'id, title, rent, bedrooms, neighborhood, city, photos, host_id, coordinates, transit_info, is_active, is_paused, is_rented, is_archived';

async function blockedIdsFor(userId: string | null | undefined): Promise<Set<string>> {
  if (!userId) return new Set();
  try {
    const a = await getBlockedUserIds(userId);
    let b: string[] = [];
    try {
      const { data } = await supabase.from('blocked_users').select('blocker_id').eq('blocked_id', userId);
      b = (data || []).map((r: any) => String(r.blocker_id));
    } catch { /* reverse lookup is best effort */ }
    return new Set([...(a || []), ...b].map(String));
  } catch {
    return new Set();
  }
}

/** Listings by id, keyed by lowercase id. Missing rows are simply absent (callers show "no longer available"). */
export async function fetchSharedListings(ids: string[], viewerId?: string | null): Promise<Record<string, SharedListing>> {
  const uniq = [...new Set(ids.filter(Boolean).map((x) => String(x).toLowerCase()))];
  if (!uniq.length) return {};
  const out: Record<string, SharedListing> = {};
  const blocked = await blockedIdsFor(viewerId);
  for (let i = 0; i < uniq.length; i += 100) {
    const chunk = uniq.slice(i, i + 100);
    const { data, error } = await supabase.from('listings').select(LISTING_COLS).in('id', chunk);
    if (error) throw new Error(error.message);
    for (const row of (data || []) as any[]) {
      const l = mapSharedListing(row);
      if (l.hostId && blocked.has(String(l.hostId))) l.availability = 'blocked';
      out[l.id.toLowerCase()] = l;
    }
  }
  return out;
}

/** Active roommate groups the user belongs to (not inquiry groups, not archived). */
export async function getMyShareGroups(userId: string): Promise<ShareGroup[]> {
  if (!userId) return [];
  const rows: any[] = await getMyGroups(userId);
  return (rows || [])
    .filter((g) => g && !g.is_archived && (g.type ?? 'roommate') === 'roommate' && (!g.status || g.status !== 'archived'))
    .map((g) => ({
      id: String(g.id),
      name: g.name || 'Roommate group',
      memberCount: Array.isArray(g.members) ? g.members.filter((m: any) => !m?.status || m.status === 'active').length : Number(g.member_count || 0),
    }));
}

/** The viewer's saved apartments: saved_listings table plus device-local saves, no result cap and no bedroom filter. */
export async function getMySavedListingIds(userId: string): Promise<string[]> {
  const ids: string[] = [];
  const add = (list: any[]) => { for (const x of list || []) { const s = String(x).toLowerCase(); if (s && !ids.includes(s)) ids.push(s); } };
  try { add(await getSavedListingIds(userId)); } catch { /* fall back to local */ }
  try { add(await StorageService.getSavedProperties(userId)); } catch { /* ignore */ }
  return ids;
}

export async function getMySavedListings(userId: string): Promise<SharedListing[]> {
  const ids = await getMySavedListingIds(userId);
  if (!ids.length) return [];
  const map = await fetchSharedListings(ids, userId);
  return ids.map((id) => map[id]).filter(Boolean) as SharedListing[];
}

const TRANSIT_PAGE = 500;
const TRANSIT_MAX_ROWS = 5000;

/** Every active, not-rented listing, read in pages (transit search filters by distance on the client). Read-only. */
async function fetchAllActiveListings(): Promise<any[]> {
  const rows: any[] = [];
  for (let from = 0; from < TRANSIT_MAX_ROWS; from += TRANSIT_PAGE) {
    const { data, error } = await supabase
      .from('listings')
      .select(LISTING_COLS + ', address, description')
      .eq('is_active', true)
      .eq('is_rented', false)
      .order('created_at', { ascending: false })
      .range(from, from + TRANSIT_PAGE - 1);
    if (error) throw new Error(error.message);
    const page = (data || []) as any[];
    rows.push(...page);
    if (page.length < TRANSIT_PAGE) break;
  }
  return rows;
}

function rowTextMatches(row: any, q: string): boolean {
  const needle = q.toLowerCase();
  return [row?.title, row?.address, row?.city, row?.neighborhood].some((x) => String(x ?? '').toLowerCase().includes(needle));
}

/** Search all live listings by title, address, neighborhood or city, or by subway line / station. */
export async function searchListingsForGroup(query: string, viewerId?: string | null, limit = 40): Promise<SharedListing[]> {
  const cq = parseCitiBikeQuery(query);
  if (cq) {
    const docks = await loadCitiBikeStationsForSearch();
    const rows = await fetchAllActiveListings();
    const blocked = await blockedIdsFor(viewerId);
    return rows
      .map((row) => ({ listing: mapSharedListing(row) }))
      .filter(({ listing }) => listing.availability === 'available' && !(listing.hostId && blocked.has(String(listing.hostId))))
      .map((v) => ({ ...v, hit: citiBikeSearchMatch(v.listing, docks) }))
      .filter((v) => v.hit)
      .sort((a, b) => a.hit!.meters - b.hit!.meters)
      .slice(0, limit)
      .map((v) => v.listing);
  }
  const bq = parseBusRouteQuery(query);
  if (bq) {
    const data = await loadBusStops();
    const rows = await fetchAllActiveListings();
    const blocked = await blockedIdsFor(viewerId);
    return rows
      .map((row) => ({ listing: mapSharedListing(row) }))
      .filter(({ listing }) => listing.availability === 'available' && !(listing.hostId && blocked.has(String(listing.hostId))))
      .map((v) => ({ ...v, hit: busSearchMatch(v.listing, bq, data) }))
      .filter((v) => v.hit)
      .sort((a, b) => a.hit!.meters - b.hit!.meters)
      .slice(0, limit)
      .map((v) => v.listing);
  }
  const tq = parseTransitSearchQuery(query);
  if (tq) {
    const rows = await fetchAllActiveListings();
    const blocked = await blockedIdsFor(viewerId);
    const visible = rows
      .map((row) => ({ row, listing: mapSharedListing(row) }))
      .filter(({ listing }) => listing.availability === 'available' && !(listing.hostId && blocked.has(String(listing.hostId))));
    const q = query.trim();
    const hits: Array<{ row: any; listing: SharedListing }> = [];
    const rest: Array<{ row: any; listing: SharedListing }> = [];
    const scored = visible
      .map((v) => ({ ...v, hit: transitSearchMatch(v.listing, tq) }))
      .filter((v) => v.hit || (tq.kind === 'station' && rowTextMatches(v.row, q)));
    const near = scored.filter((v) => v.hit).sort((a, b) => a.hit!.meters - b.hit!.meters);
    const textOnly = scored.filter((v) => !v.hit);
    return [...near, ...textOnly].slice(0, limit).map((v) => v.listing);
  }
  let req = supabase
    .from('listings')
    .select(LISTING_COLS)
    .eq('is_active', true)
    .eq('is_rented', false)
    .order('created_at', { ascending: false })
    .limit(limit);
  const q = query.trim().replace(/[%,()]/g, ' ').trim();
  if (q) req = req.or('title.ilike.%' + q + '%,address.ilike.%' + q + '%,city.ilike.%' + q + '%,neighborhood.ilike.%' + q + '%');
  const { data, error } = await req;
  if (error) throw new Error(error.message);
  const blocked = await blockedIdsFor(viewerId);
  return ((data || []) as any[])
    .map(mapSharedListing)
    .filter((l) => l.availability === 'available' && !(l.hostId && blocked.has(String(l.hostId))));
}

/** Post a listing card into a group's chat. */
export async function sendListingToGroup(userId: string, groupId: string, listing: { id: string; title?: string | null; rent?: number | null; neighborhood?: string | null; city?: string | null }) {
  if (!userId) throw new Error('Please sign in to share a listing.');
  if (!groupId) throw new Error('Pick a group first.');
  const text = listingShareFallbackText(listing);
  const saved = await sendGroupMessage(userId, groupId, text, 'text', listingShareMetadata(listing.id));
  if (!saved) throw new Error('Could not share this listing. Please try again.');
  return saved;
}

// ---- per-member preferences in users.privacy_settings -------------------------------------------

export const LAST_SAVE_TARGET_KEY = 'group_save_last_target';
export const SHARE_LIKES_KEY = 'group_share_all_likes';
export const MY_SAVES = 'my_saves';

type Settings = Record<string, any>;

function asSettings(v: unknown): Settings {
  return v && typeof v === 'object' && !Array.isArray(v) ? { ...(v as Settings) } : {};
}

/** Active membership check for group chat listing cards. */
export async function isActiveGroupMember(groupId: string | null | undefined, viewerId: string | null | undefined): Promise<boolean> {
  if (!groupId || !viewerId) return false;
  try {
    const { data, error } = await supabase
      .from('group_members')
      .select('id, status')
      .eq('group_id', groupId)
      .eq('user_id', viewerId)
      .eq('status', 'active')
      .limit(1);
    if (error) return false;
    return Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
}

async function readServerSettings(): Promise<Settings> {
  const { data, error } = await fetchMyUserRow();
  if (error) throw new Error(error.message || 'Could not load privacy settings.');
  if (!data) throw new Error('Could not load privacy settings.');
  return asSettings((data as any)?.privacy_settings);
}

function cacheKey(userId: string) { return '@rhome/group_share_prefs_' + userId; }

async function readCached(userId: string): Promise<Settings | null> {
  try {
    const raw = await AsyncStorage.getItem(cacheKey(userId));
    return raw ? asSettings(JSON.parse(raw)) : null;
  } catch { return null; }
}

async function writeCached(userId: string, s: Settings) {
  try { await AsyncStorage.setItem(cacheKey(userId), JSON.stringify(s)); } catch { /* cache only */ }
}

/** Preferences, from the server when reachable, else the last cached copy. */
export async function loadGroupSharePrefs(userId: string): Promise<Settings> {
  try {
    const s = await readServerSettings();
    await writeCached(userId, s);
    return s;
  } catch {
    return (await readCached(userId)) || {};
  }
}

async function mergeSettings(userId: string, patch: (s: Settings) => Settings): Promise<Settings> {
  const current = await readServerSettings();
  const next = patch(current);
  const { error } = await supabase.from('users').update({ privacy_settings: next }).eq('id', userId);
  if (error) throw new Error(error.message);
  await writeCached(userId, next);
  return next;
}

export function lastSaveTargetFrom(settings: Settings): string {
  const v = settings?.[LAST_SAVE_TARGET_KEY];
  return typeof v === 'string' && v ? v : MY_SAVES;
}

export async function getLastSaveTarget(userId: string): Promise<string> {
  return lastSaveTargetFrom(await loadGroupSharePrefs(userId));
}

export async function setLastSaveTarget(userId: string, target: string): Promise<void> {
  await mergeSettings(userId, (s) => ({ ...s, [LAST_SAVE_TARGET_KEY]: target || MY_SAVES }));
}

/** Off by default: only an explicit true counts. */
export function shareAllLikesFrom(settings: Settings, groupId: string): boolean {
  const m = settings?.[SHARE_LIKES_KEY];
  return !!(m && typeof m === 'object' && m[groupId] === true);
}

export async function getShareAllLikes(userId: string, groupId: string): Promise<boolean> {
  return shareAllLikesFrom(await loadGroupSharePrefs(userId), groupId);
}

export async function setShareAllLikes(userId: string, groupId: string, on: boolean): Promise<void> {
  await mergeSettings(userId, (s) => ({
    ...s,
    [SHARE_LIKES_KEY]: { ...asSettings(s[SHARE_LIKES_KEY]), [groupId]: !!on },
  }));
}

/** Groups (among the given ones) this member chose to auto-share saves with. */
export function autoShareGroupIdsFrom(settings: Settings, groupIds: string[]): string[] {
  return groupIds.filter((g) => shareAllLikesFrom(settings, g));
}

export const IS_WEB = Platform.OS === 'web';
export { LISTING_SHARE_KIND };
