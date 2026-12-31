/**
 * Renter profile boosts — client side (Errol, Dec 7 2026).
 * Buying goes through Stripe Checkout (create-checkout-session, purchaseType 'profile_boost', renter accounts only).
 * The boost itself is written only by the webhook via apply_paid_profile_boost (draft 74); clients can't write `boosts` (draft 73).
 * A profile boost is live only while is_active AND expires_at > now(): every read filters on that in the query.
 */
import { Platform } from 'react-native';
import { supabase } from '../lib/supabase';
import {
  PROFILE_BOOST_TIERS, renterProfileBoostEnabled, superInterestEnabled,
} from '../supabase/functions/_shared/renterMonetization.ts';
import type { BoostType } from '../supabase/functions/_shared/boosts.ts';

export function isProfileBoostLive(): boolean {
  return renterProfileBoostEnabled();
}
export function isSuperInterestLive(): boolean {
  return superInterestEnabled();
}

/** Native apps have no checkout and no outside-purchase pointer (iOS 3.1.1). */
// iOS: no text may point renters to an outside purchase (App Store 3.1.1 / 3.1.3). Renters are free (product rule).
export const NATIVE_BUY_NOTE = 'Not available in the app yet.';
export const isWeb = () => Platform.OS === 'web';

export type MyProfileBoost = { isBoosted: boolean; expiresAt: string | null };

export async function getMyProfileBoost(): Promise<MyProfileBoost> {
  const { data, error } = await supabase.rpc('get_my_profile_boost');
  if (error) { console.warn('[profileBoost] status failed', error.message); return { isBoosted: false, expiresAt: null }; }
  const row = Array.isArray(data) ? data[0] : data;
  return { isBoosted: !!row?.is_boosted, expiresAt: row?.expires_at ?? null };
}

/**
 * User ids with a live profile boost, read straight from `boosts` with the expiry in the query
 * (is_active = true AND expires_at > now()). RLS already hides expired boosts of other people.
 */
export async function fetchLiveProfileBoostUserIds(): Promise<Set<string>> {
  const { data, error } = await supabase
    .from('boosts')
    .select('user_id')
    .eq('is_active', true)
    .gt('expires_at', new Date().toISOString());
  if (error) { console.warn('[profileBoost] live boosts query failed', error.message); return new Set(); }
  return new Set((data || []).map((r: any) => String(r.user_id)));
}

/**
 * Boost vs Super: live profile boosts with their expiry, so decks and search can show
 * the "Boosted · 18h left" pill to the people seeing the profile. Same filter as above.
 */
export async function fetchLiveProfileBoostExpiries(): Promise<Map<string, string>> {
  const { data, error } = await supabase
    .from('boosts')
    .select('user_id, expires_at')
    .eq('is_active', true)
    .gt('expires_at', new Date().toISOString());
  if (error) { console.warn('[profileBoost] live boosts query failed', error.message); return new Map(); }
  const m = new Map<string, string>();
  for (const r of (data || []) as any[]) {
    const id = String(r.user_id);
    const prev = m.get(id);
    if (!prev || new Date(r.expires_at) > new Date(prev)) m.set(id, String(r.expires_at));
  }
  return m;
}

/** Milliseconds left on a live boost, or null when unknown. */
export function boostMsLeft(expiresAt: string | null | undefined): number | null {
  if (!expiresAt) return null;
  const t = new Date(expiresAt).getTime();
  return Number.isFinite(t) ? t - Date.now() : null;
}

/** Stable: live-boosted people first, keeping the incoming order inside each group. */
export function orderLiveBoostedFirst<T>(items: T[], idOf: (item: T) => string, live: Set<string>): T[] {
  const boosted: T[] = []; const rest: T[] = [];
  for (const i of items) (live.has(String(idOf(i))) ? boosted : rest).push(i);
  return [...boosted, ...rest];
}

export async function createProfileBoostCheckout(boostType: BoostType, successUrl: string, cancelUrl: string): Promise<string> {
  if (!isProfileBoostLive()) throw new Error('Profile boosts are coming soon.');
  if (!PROFILE_BOOST_TIERS[boostType]) throw new Error('Unknown profile boost.');
  const { data, error } = await supabase.functions.invoke('create-checkout-session', {
    body: { purchaseType: 'profile_boost', boostType, successUrl, cancelUrl },
  });
  if (error) throw new Error((error as any)?.context?.error || (error as any)?.message || 'Checkout failed');
  if (!data?.url) throw new Error('Checkout session did not return a URL');
  return data.url as string;
}
