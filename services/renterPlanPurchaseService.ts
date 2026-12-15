/**
 * Web purchase of Rhome Plus / Elite through Stripe Checkout (create-checkout-session, plan renter_plus / renter_elite).
 * Never used on iOS/Android (App Store 3.1.1: in-app purchase only there). Price is decided by the server from pricing.ts.
 */
import { Platform } from 'react-native';
import { supabase } from '../lib/supabase';
import { RENTER_STORE_IDS } from '../constants/renterPaywall';
import type { PaidRenterTier } from '../supabase/functions/_shared/renterPaywall.ts';

export function renterCheckoutBody(tier: PaidRenterTier, origin: string) {
  return {
    purchaseType: 'subscription',
    plan: RENTER_STORE_IDS.stripeCheckoutPlan[tier],
    billingCycle: 'monthly',
    successUrl: `${origin}/payment/success?renter_plan=${tier}`,
    cancelUrl: `${origin}/plans`,
  };
}

export async function startRenterCheckout(tier: PaidRenterTier): Promise<string> {
  if (Platform.OS !== 'web') throw new Error('Use the in-app purchase on this device.');
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://rhomeapp.io';
  const { data, error } = await supabase.functions.invoke('create-checkout-session', { body: renterCheckoutBody(tier, origin) });
  if (error) {
    let msg = (error as any)?.message as string | undefined;
    try { const j = await (error as any)?.context?.json?.(); if (j?.error) msg = j.error; } catch { /* keep */ }
    throw new Error(msg || 'Checkout failed. You were not charged.');
  }
  if (!(data as any)?.url) throw new Error('Checkout did not return a link. You were not charged.');
  return (data as any).url as string;
}
