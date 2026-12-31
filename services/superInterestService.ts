import { supabase } from '../lib/supabase';
import { sendSuperInterestServer } from './superInterestCreditsService';
import { RENTER_PAYWALL_ENABLED } from '../constants/renterPaywall';
import { BETA_MODE } from '../constants/betaConfig';

/**
 * Sends a Super message through the server function (draft 75). The server spends a free weekly/monthly or a paid
 * credit atomically and inserts the card; a DB trigger (draft 76) creates the recipient's notification.
 * Nothing here writes interest_cards, notifications or usage_tracking from the client.
 */
export const SUPER_LIKE_OUT_OF_QUOTA_MESSAGE = "You've used your Super messages for today — check back tomorrow.";
export const SUPER_INTEREST_BUY_MORE_MESSAGE = 'No Super messages left. View Super message packs in Settings › Super messages.';

/**
 * Out-of-quota copy for web Super Like / Super message. While renters are free (RENTER_PAYWALL_ENABLED OFF or
 * BETA_MODE true) this is plain language and never points to packs, boosts or upgrades. The purchase pointer is
 * only kept when the paid renter paywall is ON and beta is off.
 */
export function superInterestOutOfQuotaMessage(
  paywallEnabled: boolean = RENTER_PAYWALL_ENABLED,
  betaMode: boolean = BETA_MODE,
): string {
  if (!paywallEnabled || betaMode) return SUPER_LIKE_OUT_OF_QUOTA_MESSAGE;
  return SUPER_INTEREST_BUY_MORE_MESSAGE;
}

export async function sendSuperInterest(userId: string, recipientId: string, score?: number | null) {
  if (!userId) throw new Error('Not authenticated');
  const res = await sendSuperInterestServer(recipientId, score);
  if (!res.ok) {
    throw new Error(res.outOfCredits ? superInterestOutOfQuotaMessage() : res.message);
  }

  let match: any = null;
  try {
    ({ data: match } = await supabase
    .from('matches')
    .select('*')
    .or(`and(user_id_1.eq.${userId},user_id_2.eq.${recipientId}),and(user_id_1.eq.${recipientId},user_id_2.eq.${userId})`)
    .eq('status', 'matched')
    .maybeSingle());
  } catch { match = null; }

  return { interestCard: { id: res.cardId }, match, spentFrom: res.spentFrom, balance: res };
}

export async function getSuperInterestsSentThisMonth(userId: string) {
  if (!userId) return 0;

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const { count } = await supabase
    .from('interest_cards')
    .select('*', { count: 'exact', head: true })
    .eq('sender_id', userId)
    .eq('action', 'super_interest')
    .gte('created_at', monthStart.toISOString());

  return count || 0;
}

export async function getReceivedSuperInterests(userId: string) {
  if (!userId) return [];

  const { data } = await supabase
    .from('interest_cards')
    .select('*, sender:users!sender_id(id, display_name, avatar_url, age, occupation, city)')
    .eq('recipient_id', userId)
    .eq('action', 'super_interest')
    .order('created_at', { ascending: false });

  return data || [];
}
