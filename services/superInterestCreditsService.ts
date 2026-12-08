/**
 * Super Interests — client side (Errol, Dec 7 2026 6:18 PM ET).
 * Sending and balances are server-side (draft 75): send_super_interest spends the free weekly (renters: 1/week),
 * free monthly (Plus: 5/month) or a paid credit and inserts the super_interest card atomically. The recipient's
 * notification is created by a DB trigger (draft 76). Buying packs goes through Stripe Checkout on the web.
 */
import { supabase } from '../lib/supabase';
import { SUPER_INTEREST_PACKS, superInterestEnabled } from '../supabase/functions/_shared/renterMonetization.ts';

export type SuperInterestBalance = {
  plan: 'basic' | 'plus' | 'elite' | string;
  freeRemaining: number | null;
  freeAllowance: number | null;
  freePeriod: 'week' | 'month' | 'unlimited';
  resetsAt: string | null;
  paidCredits: number;
  unlimited: boolean;
};

export async function getMySuperInterestBalance(): Promise<SuperInterestBalance | null> {
  const { data, error } = await supabase.rpc('get_my_super_interest_balance');
  if (error) { console.warn('[superInterest] balance failed', error.message); return null; }
  const r = Array.isArray(data) ? data[0] : data;
  if (!r) return null;
  return {
    plan: r.plan, freeRemaining: r.free_remaining ?? null, freeAllowance: r.free_allowance ?? null,
    freePeriod: r.free_period, resetsAt: r.resets_at ?? null, paidCredits: Number(r.paid_credits) || 0, unlimited: !!r.unlimited,
  };
}

export type SendSuperInterestResult =
  | { ok: true; cardId: string; spentFrom: string; freeRemaining: number | null; paidCredits: number; unlimited: boolean }
  | { ok: false; outOfCredits: boolean; message: string };

export async function sendSuperInterestServer(recipientId: string): Promise<SendSuperInterestResult> {
  if (!superInterestEnabled()) return { ok: false, outOfCredits: false, message: 'Super Interests are coming soon.' };
  const { data, error } = await supabase.rpc('send_super_interest', { p_recipient_id: recipientId });
  if (error) return { ok: false, outOfCredits: (error as any).code === 'P0001', message: error.message || 'Could not send Super Interest.' };
  const r = Array.isArray(data) ? data[0] : data;
  if (!r?.interest_card_id) return { ok: false, outOfCredits: false, message: 'Could not send Super Interest.' };
  return {
    ok: true, cardId: String(r.interest_card_id), spentFrom: String(r.spent_from),
    freeRemaining: r.free_remaining ?? null, paidCredits: Number(r.paid_credits) || 0, unlimited: !!r.unlimited,
  };
}

export async function createSuperInterestPackCheckout(packId: string, successUrl: string, cancelUrl: string): Promise<string> {
  if (!superInterestEnabled()) throw new Error('Super Interests are coming soon.');
  if (!Object.prototype.hasOwnProperty.call(SUPER_INTEREST_PACKS, packId)) throw new Error('Unknown Super Interest pack.');
  const { data, error } = await supabase.functions.invoke('create-checkout-session', {
    body: { purchaseType: 'super_interest_pack', packId, successUrl, cancelUrl },
  });
  if (error) throw new Error((error as any)?.context?.error || (error as any)?.message || 'Checkout failed');
  if (!data?.url) throw new Error('Checkout session did not return a URL');
  return data.url as string;
}

export function superInterestBalanceLabel(b: SuperInterestBalance | null): string {
  if (!b) return '';
  if (b.unlimited) return 'Unlimited Super Interests';
  const free = b.freeRemaining ?? 0;
  const period = b.freePeriod === 'month' ? 'this month' : 'this week';
  const paid = b.paidCredits > 0 ? ` + ${b.paidCredits} bought` : '';
  return `${free} free ${period}${paid}`;
}
