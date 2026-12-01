import { supabase } from '../lib/supabase';
import {
  TOP_UP_BUNDLES, activeTopUps, effectiveLimits, topUpsEnabled, dailyActionAllowed,
  type TopUpPurchase, type LimitKey, type DailyAction,
} from '../supabase/functions/_shared/topUps.ts';

export const TOP_UPS_ENABLED = topUpsEnabled(process.env.EXPO_PUBLIC_TOP_UPS_ENABLED);
export { TOP_UP_BUNDLES };

function mapRow(r: any): TopUpPurchase {
  return { id: r.id, bundleId: r.bundle_id, grants: r.grants ?? {}, purchasedAt: r.purchased_at, expiresAt: r.expires_at, status: r.status, used: r.used ?? {} };
}

export async function getMyTopUps(userId: string): Promise<TopUpPurchase[]> {
  const { data, error } = await supabase.from('top_up_purchases').select('*').eq('user_id', userId).order('purchased_at', { ascending: false }).limit(50);
  if (error) throw error;
  return (data ?? []).map(mapRow);
}

export function activeBalance(purchases: TopUpPurchase[], now = new Date()) {
  return activeTopUps(purchases, now);
}

export function limitsWithTopUps(base: Record<LimitKey, number>, purchases: TopUpPurchase[], now = new Date()) {
  return effectiveLimits(base, purchases, now);
}

/** Starts a Stripe (test mode) Checkout for a fixed-price bundle. Returns the hosted URL. */
export async function startTopUpCheckout(bundleId: string, returnBase: string): Promise<{ url: string; expiresAt: string }> {
  if (!TOP_UPS_ENABLED) throw new Error('Top-ups are not available');
  const { data, error } = await supabase.functions.invoke('create-topup-checkout', {
    body: { bundleId, acceptedTerms: true, successUrl: `${returnBase}?topup=success`, cancelUrl: `${returnBase}?topup=cancel` },
  });
  if (error) throw new Error(error.message);
  if (data?.error) throw new Error(data.error);
  return { url: data.url, expiresAt: data.expiresAt };
}

/** Per-day claim/outreach limit (server: consume_daily_action RPC). */
export async function consumeDailyAction(kind: DailyAction): Promise<boolean> {
  const { data, error } = await supabase.rpc('consume_daily_action', { p_kind: kind });
  if (error) return false; // fail closed
  return data === true;
}
export { dailyActionAllowed };
