/**
 * 24-Hour Pass + message credits — client side (Errol, Dec 7 2026 9:02 PM ET; draft 98).
 * Balances, pass expiry and spending are server-side: get_my_renter_addons (read), send_message_request (spends a
 * pass conversation, else 1 credit, and sends the first message), undo_last_swipe (unlimited with an active pass),
 * send_super_interest (spends pass Super Interests after the free ones). Grants happen only in stripe-webhook.
 */
import { supabase } from '../lib/supabase';
import { MESSAGE_CREDIT_PACKS, renterDayPassEnabled, messageCreditsEnabled } from '../supabase/functions/_shared/renterMonetization.ts';

export type RenterAddons = {
  messageCredits: number;
  passActive: boolean;
  passExpiresAt: string | null;
  passSecondsLeft: number;
  passSuperInterestsLeft: number;
  passConversationsLeft: number;
  passUnlimitedUndo: boolean;
  undosUsedToday: number;
  undoLimit: number | null;
  undoUnlimited: boolean;
};

export function mapRenterAddons(r: any): RenterAddons | null {
  if (!r) return null;
  return {
    messageCredits: Number(r.message_credits) || 0,
    passActive: !!r.pass_active,
    passExpiresAt: r.pass_expires_at ?? null,
    passSecondsLeft: Number(r.pass_seconds_left) || 0,
    passSuperInterestsLeft: Number(r.pass_super_interests_left) || 0,
    passConversationsLeft: Number(r.pass_conversations_left) || 0,
    passUnlimitedUndo: !!r.pass_unlimited_undo,
    undosUsedToday: Number(r.undos_used_today) || 0,
    undoLimit: r.undo_limit == null ? null : Number(r.undo_limit),
    undoUnlimited: !!r.undo_unlimited,
  };
}

export async function getMyRenterAddons(): Promise<RenterAddons | null> {
  const { data, error } = await supabase.rpc('get_my_renter_addons');
  if (error) { console.warn('[renterAddons] read failed', error.message); return null; }
  return mapRenterAddons(Array.isArray(data) ? data[0] : data);
}

/** "5h 12m left" style label for the pass. */
export function passTimeLeftLabel(seconds: number): string {
  if (!seconds || seconds <= 0) return 'Expired';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h > 0 ? `${h}h ${m}m left` : `${Math.max(1, m)}m left`;
}

async function checkout(body: Record<string, unknown>): Promise<string> {
  const { data, error } = await supabase.functions.invoke('create-checkout-session', { body });
  if (error) throw new Error((error as any)?.context?.error || (error as any)?.message || 'Checkout failed');
  if (!data?.url) throw new Error('Checkout session did not return a URL');
  return data.url as string;
}

export async function createDayPassCheckout(successUrl: string, cancelUrl: string): Promise<string> {
  if (!renterDayPassEnabled()) throw new Error('The 24-Hour Pass is not on sale right now.');
  return checkout({ purchaseType: 'undo_pass', successUrl, cancelUrl });
}

export async function createMessageCreditCheckout(packId: string, successUrl: string, cancelUrl: string): Promise<string> {
  if (!messageCreditsEnabled()) throw new Error('Message credits are not on sale right now.');
  if (!Object.prototype.hasOwnProperty.call(MESSAGE_CREDIT_PACKS, packId)) throw new Error('Unknown message credit pack.');
  return checkout({ purchaseType: 'message_credit', packId, successUrl, cancelUrl });
}

export type SendMessageRequestResult =
  | { ok: true; matchId: string; messageId: string; spentFrom: 'pass' | 'credit'; messageCredits: number; passConversationsLeft: number }
  | { ok: false; code: 'no_credits' | 'already_connected' | 'refused'; message: string };

/** Message someone you haven't matched with. The server spends a pass conversation first, then 1 credit. */
export async function sendMessageRequest(recipientId: string, content: string): Promise<SendMessageRequestResult> {
  const { data, error } = await supabase.rpc('send_message_request', { p_recipient_id: recipientId, p_content: content });
  if (error) {
    const code = (error as any).code;
    const msg = error.message || 'Could not send the message.';
    if (code === 'P0003') return { ok: false, code: 'already_connected', message: msg };
    if (code === 'P0001' && /No message credits/i.test(msg)) return { ok: false, code: 'no_credits', message: msg };
    return { ok: false, code: 'refused', message: msg };
  }
  const r = Array.isArray(data) ? data[0] : data;
  if (!r?.match_id) return { ok: false, code: 'refused', message: 'Could not send the message.' };
  return {
    ok: true, matchId: String(r.match_id), messageId: String(r.message_id), spentFrom: r.spent_from,
    messageCredits: Number(r.message_credits) || 0, passConversationsLeft: Number(r.pass_conversations_left) || 0,
  };
}
