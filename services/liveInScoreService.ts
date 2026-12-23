/**
 * Live-in host matching: batched "You & the host" / "You & them" score cache and learning signals.
 * Kept apart from liveInHostService (which writes the profile) so listing / interest / discover services can import it
 * without pulling in profileService.
 */
import { supabase } from '../lib/supabase';
import { LIVE_IN_HOST_MATCHING_ENABLED } from '../constants/liveInHostFlag';
import type { HouseholdScorePayload, LiveInEvent } from '../supabase/functions/_shared/liveInHost';

export const LIVE_IN_FN = 'livein-host-score';

/* ------------------------------------------------------------------ scores (batched, cached) -------------------------------- */

type Entry = { status: 'loading' | 'ready'; value: HouseholdScorePayload | null };
const cache = new Map<string, Entry>();
const listeners = new Set<() => void>();
let renterQueue = new Set<string>();
let hostQueue = new Map<string, { listing_id: string; renter_id: string }>();
let timer: ReturnType<typeof setTimeout> | null = null;

function emit() { for (const l of [...listeners]) l(); }
export function subscribeLiveInScores(fn: () => void): () => void { listeners.add(fn); return () => { listeners.delete(fn); }; }
export function getCachedScore(key: string): Entry | undefined { return cache.get(key); }
export const hostPairKey = (listingId: string, renterId: string) => listingId + ':' + renterId;

async function flush() {
  timer = null;
  const listingIds = [...renterQueue]; renterQueue = new Set();
  const pairs = [...hostQueue.values()]; hostQueue = new Map();
  const jobs: Promise<void>[] = [];
  if (listingIds.length) {
    jobs.push(callFn({ action: 'renter_scores', listing_ids: listingIds }).then((scores) => {
      for (const id of listingIds) cache.set('l:' + id, { status: 'ready', value: scores?.[id] ?? null });
    }));
  }
  if (pairs.length) {
    jobs.push(callFn({ action: 'host_scores', pairs }).then((scores) => {
      for (const p of pairs) { const k = hostPairKey(p.listing_id, p.renter_id); cache.set('h:' + k, { status: 'ready', value: scores?.[k] ?? null }); }
    }));
  }
  await Promise.all(jobs);
  emit();
}

/** Seconds before expiry at which we refresh instead of sending a token the function may reject. */
const REFRESH_SKEW_S = 60;

/**
 * Signed-in user's access token, refreshed when it is expired or about to expire.
 * Returns null when nobody is signed in, so we never call the function with the anon key
 * (the function answers that with 401 "Invalid or expired token").
 */
export async function liveInAccessToken(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    const session = data?.session;
    if (!session?.access_token) return null;
    const exp = typeof session.expires_at === 'number' ? session.expires_at : 0;
    if (exp && exp - Math.floor(Date.now() / 1000) <= REFRESH_SKEW_S) {
      const refreshed = await supabase.auth.refreshSession();
      return refreshed.data?.session?.access_token ?? null;
    }
    return session.access_token;
  } catch {
    return null;
  }
}

function statusOf(error: unknown): number | undefined {
  const ctx: any = (error as any)?.context;
  return typeof ctx?.status === 'number' ? ctx.status : undefined;
}

async function callFn(body: Record<string, unknown>): Promise<Record<string, HouseholdScorePayload | null> | null> {
  try {
    let token = await liveInAccessToken();
    if (!token) return null;
    let res = await supabase.functions.invoke(LIVE_IN_FN, { body, headers: { Authorization: `Bearer ${token}` } });
    if (res.error && statusOf(res.error) === 401) {
      // Token rejected (expired, or its session was revoked). Refresh once and retry; otherwise give up quietly.
      const refreshed = await supabase.auth.refreshSession().catch(() => null);
      token = refreshed?.data?.session?.access_token ?? null;
      if (!token) return null;
      res = await supabase.functions.invoke(LIVE_IN_FN, { body, headers: { Authorization: `Bearer ${token}` } });
    }
    if (res.error || !res.data) return null;
    return (res.data as any).scores ?? null;
  } catch {
    return null;
  }
}

function schedule() { if (!timer) timer = setTimeout(() => { flush(); }, 40); }

/** Renter side: queue a listing for "You & the host". Only call for listings whose host lives in. */
export function requestRenterHostScore(listingId: string, enabled: boolean = LIVE_IN_HOST_MATCHING_ENABLED): void {
  if (!enabled || !listingId) return;
  const k = 'l:' + listingId;
  if (cache.has(k)) return;
  cache.set(k, { status: 'loading', value: null });
  renterQueue.add(listingId);
  if (renterQueue.size >= 50) { if (timer) clearTimeout(timer); flush(); } else schedule();
}

/** Host side: queue an interested renter for "You & them" on one of my listings. */
export function requestHostRenterScore(listingId: string, renterId: string, enabled: boolean = LIVE_IN_HOST_MATCHING_ENABLED): void {
  if (!enabled || !listingId || !renterId) return;
  const key = hostPairKey(listingId, renterId);
  if (cache.has('h:' + key)) return;
  cache.set('h:' + key, { status: 'loading', value: null });
  hostQueue.set(key, { listing_id: listingId, renter_id: renterId });
  if (hostQueue.size >= 90) { if (timer) clearTimeout(timer); flush(); } else schedule();
}

/** Test / screenshot seam: seed or clear cached scores. */
export function __setLiveInScore(key: string, value: HouseholdScorePayload | null) { cache.set(key, { status: 'ready', value }); emit(); }
export function __resetLiveInScores() { cache.clear(); renterQueue = new Set(); hostQueue = new Map(); if (timer) { clearTimeout(timer); timer = null; } }

/* ------------------------------------------------------------------ learning signals --------------------------------------- */

const viewedBreakdowns = new Set<string>();
export function markHostBreakdownViewed(listingId: string) { if (listingId) viewedBreakdowns.add(listingId); }
export function wasHostBreakdownViewed(listingId: string) { return viewedBreakdowns.has(listingId); }
/** A renter's own interest / save: worth sending only when this listing showed a "You & the host" score. */
export function hostScoreShownFor(listingId: string): boolean { return !!cache.get('l:' + listingId)?.value; }

/**
 * Fire-and-forget learning signal. The server decides whether it is a lifestyle signal (liveInSignalType) and only stores
 * household-category features, so apartment-fit reactions are never counted twice.
 */
export function recordLiveInSignal(
  input: { event: LiveInEvent; listingId?: string | null; cardId?: string | null },
  enabled: boolean = LIVE_IN_HOST_MATCHING_ENABLED,
): Promise<boolean> {
  if (!enabled) return Promise.resolve(false);
  const isHost = input.event === 'host_accept' || input.event === 'host_decline';
  if (isHost && !input.cardId) return Promise.resolve(false);
  if (!isHost && (!input.listingId || !hostScoreShownFor(input.listingId))) return Promise.resolve(false);
  const body: Record<string, unknown> = { action: 'signal', event: input.event };
  if (input.listingId) { body.listing_id = input.listingId; body.breakdown_viewed = wasHostBreakdownViewed(input.listingId); }
  if (input.cardId) body.card_id = input.cardId;
  return liveInAccessToken()
    .then((token) => (token ? supabase.functions.invoke(LIVE_IN_FN, { body, headers: { Authorization: `Bearer ${token}` } }) : null))
    .then((res: any) => !!res?.data?.recorded)
    .catch(() => false);
}
