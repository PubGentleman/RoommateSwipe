import { supabase } from '../lib/supabase';

/**
 * Opens the Stripe customer portal (cards, invoices, cancel) through the create-billing-portal-session function.
 * Stripe holds the cards; Rhome never stores payment methods (there is no users.payment_methods column).
 * Returns the portal URL; callers decide how to navigate. Throws a readable Error on failure.
 */
export async function createBillingPortalUrl(returnUrl: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke('create-billing-portal-session', { body: { returnUrl } });
  if (error) {
    // surface the function's own message when it sent one
    let msg = error.message;
    try { const j = await (error as any).context?.json?.(); if (j?.error) msg = j.error; } catch { /* keep default */ }
    throw new Error(msg || 'Could not open the billing portal');
  }
  const url = (data as any)?.url as string | undefined;
  if (!url) throw new Error('No portal URL returned');
  return url;
}

export async function openBillingPortal(): Promise<void> {
  const returnUrl = typeof window !== 'undefined' ? window.location.href : 'https://rhomeapp.io/settings';
  const url = await createBillingPortalUrl(returnUrl);
  if (typeof window !== 'undefined') window.location.href = url;
}
