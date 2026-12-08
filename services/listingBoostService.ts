/**
 * Listing boosts — client side (Dec 7 2026 fix).
 * The client never writes boost state itself: spending a credit / free boost goes through the
 * SECURITY DEFINER RPC public.activate_listing_boost (draft 72), paid boosts and packs go through
 * Stripe Checkout + stripe-webhook. Any host can buy boosts (free plan too). Renters can't.
 */
import { supabase } from '../lib/supabase';
import { BOOST_TIERS, isBoostType, isListingBoostActive, type BoostType } from '../supabase/functions/_shared/boosts.ts';
import { getPlanLimits, type HostPlan } from '../constants/planLimits';

export type BoostBalance = { quick: number; standard: number; extended: number; freeBoostsRemaining: number };
const ZERO: BoostBalance = { quick: 0, standard: 0, extended: 0, freeBoostsRemaining: 0 };

export type ActivateResult =
  | { ok: true; expiresAt: string; creditsRemaining: number; freeBoostsRemaining: number }
  | { ok: false; message: string };

/** Server balance: boost credits from host_subscriptions + free boosts from users (draft-72 RPC). */
export async function getMyBoostBalance(): Promise<BoostBalance> {
  const { data, error } = await supabase.rpc('get_my_boost_balance');
  if (error) { console.warn('[listingBoost] balance failed', error.message); return { ...ZERO }; }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return { ...ZERO };
  return {
    quick: Number(row.quick) || 0,
    standard: Number(row.standard) || 0,
    extended: Number(row.extended) || 0,
    freeBoostsRemaining: Number(row.free_boosts_remaining) || 0,
  };
}

/** Spend one credit (or one free boost) and boost the caller's own listing — atomic on the server. */
export async function activateListingBoost(listingId: string, boostType: BoostType, source: 'credit' | 'free'): Promise<ActivateResult> {
  if (!listingId) return { ok: false, message: 'No listing selected.' };
  if (!isBoostType(boostType)) return { ok: false, message: 'Unknown boost type.' };
  const { data, error } = await supabase.rpc('activate_listing_boost', {
    p_listing_id: listingId, p_boost_type: boostType, p_source: source,
  });
  if (error) {
    const msg = String(error.message || '');
    return { ok: false, message: msg || 'Could not activate boost.' };
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.expires_at) return { ok: false, message: 'Boost did not activate. Please try again.' };
  return {
    ok: true,
    expiresAt: String(row.expires_at),
    creditsRemaining: Number(row.credits_remaining) || 0,
    freeBoostsRemaining: Number(row.free_boosts_remaining) || 0,
  };
}

/** Any host account can buy boosts, whatever the plan (Errol, Dec 7 2026). Renter purchases stay off. */
export function canPurchaseBoost(user: { role?: string | null } | null | undefined): boolean {
  return (user?.role ?? '') === 'host';
}

/**
 * How many listings can be boosted at once. Paid plans use their plan limit (-1 = unlimited -> 0 here,
 * meaning "no cap"); plans with no boost allowance (free) get 1 so a free host can still buy a boost.
 */
export function maxSimultaneousBoosts(plan: HostPlan | string): number {
  const n = getPlanLimits(plan as HostPlan).simultaneousBoosts;
  if (n < 0) return 0;
  return n > 0 ? n : 1;
}

/** Live boosts for this host, read from the real columns (expiry in the query, no cron). */
export async function getActiveBoostCount(hostId: string): Promise<number> {
  if (!hostId) return 0;
  const { count, error } = await supabase
    .from('listings')
    .select('id', { count: 'exact', head: true })
    .eq('host_id', hostId)
    .eq('boost_active', true)
    .gt('boost_expires_at', new Date().toISOString());
  if (error) { console.warn('[listingBoost] active count failed', error.message); return 0; }
  return count ?? 0;
}

export function boostedUntil(row: { boost_active?: boolean | null; boost_expires_at?: string | null } | null | undefined): number {
  return isListingBoostActive(row) ? Date.parse(String(row!.boost_expires_at)) : 0;
}

export { BOOST_TIERS };
