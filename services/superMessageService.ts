/**
 * Client service for Rhome Super messages (all 4 surfaces: mobile web, desktop web, iOS, Android).
 * Calls security-definer RPCs on Supabase and routes pack purchases through RevenueCat (native)
 * or Stripe Checkout (web) when super_message_charging_enabled is true.
 */
import { Platform } from 'react-native';
import { supabase } from '../lib/supabase';
import type { SuperMessagePackId } from '../constants/superMessageCopy';

export interface SuperMessageBalance {
  plan: string;
  role: string;
  weeklyAllowance: number;
  weeklyUsed: number;
  weeklyRemaining: number;
  packCredits: number;
  totalRemaining: number;
  dailyUsed: number;
  dailyLimit: number;
  dailyRemaining: number;
  weeklyResetsAt: string | null;
  dailyResetsAt: string | null;
  chargingEnabled: boolean;
  enabled: boolean;
  acceptSuperMessages: boolean;
}

export interface SendSuperMessageResult {
  ok: boolean;
  delivered?: boolean;
  status?: 'delivered' | 'undelivered';
  code?: string;
  superMessageId?: string;
  creditReturned?: boolean;
  dailyUsed?: number;
  dailyLimit?: number;
  dailyRemaining?: number;
  weeklyRemaining?: number;
  packCredits?: number;
  totalRemaining?: number;
  message?: string;
}

export interface SuperMessageRequestItem {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar: string | null;
  senderRole: string;
  senderNeighborhood: string | null;
  senderMoveIn: string | null;
  recipientUserId: string | null;
  recipientGroupId: string | null;
  recipientGroupName: string | null;
  listingId: string | null;
  listingTitle: string | null;
  listingRent: number | null;
  listingNeighborhood: string | null;
  listingPhoto: string | null;
  note: string;
  createdAt: string;
}

export interface SentSuperMessageItem {
  id: string;
  recipientUserId: string | null;
  recipientGroupId: string | null;
  listingId: string | null;
  note: string;
  status: 'delivered' | 'undelivered' | 'replied' | string;
  creditReturned: boolean;
  matchId: string | null;
  createdAt: string;
}

export type PackPurchaseOutcome =
  | { status: 'success'; added: number; newBalance: number }
  | { status: 'failed_no_charge'; message?: string }
  | { status: 'unconfirmed'; message?: string }
  | { status: 'redirected'; checkoutUrl: string }
  | { status: 'cancelled' };

export async function getMySuperMessageBalance(): Promise<SuperMessageBalance | null> {
  const { data, error } = await (supabase as any).rpc('get_my_super_message_balance');
  if (error) {
    console.warn('[superMessage] balance failed:', error.message);
    return null;
  }
  const r = Array.isArray(data) ? data[0] : data;
  if (!r) return null;
  return {
    plan: String(r.plan || 'free'),
    role: String(r.role || 'renter'),
    weeklyAllowance: Number(r.weekly_allowance) || 0,
    weeklyUsed: Number(r.weekly_used) || 0,
    weeklyRemaining: Number(r.weekly_remaining) || 0,
    packCredits: Number(r.pack_credits) || 0,
    totalRemaining: Number(r.total_remaining) || 0,
    dailyUsed: Number(r.daily_used) || 0,
    dailyLimit: Number(r.daily_limit) || 5,
    dailyRemaining: Number(r.daily_remaining) || 0,
    weeklyResetsAt: r.weekly_resets_at ?? null,
    dailyResetsAt: r.daily_resets_at ?? null,
    chargingEnabled: Boolean(r.charging_enabled),
    enabled: r.enabled !== false,
    acceptSuperMessages: r.accept_super_messages !== false,
  };
}

export async function sendSuperMessage(input: {
  recipientUserId?: string | null;
  recipientGroupId?: string | null;
  listingId?: string | null;
  note?: string;
}): Promise<SendSuperMessageResult> {
  const { data, error } = await (supabase as any).rpc('send_super_message', {
    p_recipient_user_id: input.recipientUserId ?? null,
    p_recipient_group_id: input.recipientGroupId ?? null,
    p_listing_id: input.listingId ?? null,
    p_note: input.note ?? '',
  });
  if (error) {
    return { ok: false, code: 'rpc_error', message: error.message || 'Could not send Super message.' };
  }
  const r = (data || {}) as Record<string, any>;
  return {
    ok: Boolean(r.ok),
    delivered: r.delivered,
    status: r.status,
    code: r.code,
    superMessageId: r.super_message_id,
    creditReturned: Boolean(r.credit_returned),
    dailyUsed: r.daily_used != null ? Number(r.daily_used) : undefined,
    dailyLimit: r.daily_limit != null ? Number(r.daily_limit) : undefined,
    dailyRemaining: r.daily_remaining != null ? Number(r.daily_remaining) : undefined,
    weeklyRemaining: r.weekly_remaining != null ? Number(r.weekly_remaining) : undefined,
    packCredits: r.pack_credits != null ? Number(r.pack_credits) : undefined,
    totalRemaining: r.total_remaining != null ? Number(r.total_remaining) : undefined,
    message: r.message,
  };
}

export async function respondSuperMessage(input: {
  superMessageId: string;
  action: 'reply' | 'ignore' | 'block' | 'report';
  reportReason?: string;
  reportDetails?: string;
}): Promise<{ ok: boolean; matchId?: string; message?: string }> {
  const { data, error } = await (supabase as any).rpc('respond_super_message', {
    p_super_message_id: input.superMessageId,
    p_action: input.action,
    p_report_reason: input.reportReason ?? null,
    p_report_details: input.reportDetails ?? null,
  });
  if (error) return { ok: false, message: error.message };
  const r = (data || {}) as Record<string, any>;
  return { ok: Boolean(r.ok), matchId: r.match_id ?? undefined, message: r.message };
}

export async function setAcceptSuperMessages(accept: boolean): Promise<boolean> {
  const { data, error } = await (supabase as any).rpc('set_accept_super_messages', { p_accept: accept });
  if (error) throw new Error(error.message || 'Could not update Super message preference.');
  return Boolean(data);
}

export async function listMySuperMessageRequests(): Promise<SuperMessageRequestItem[]> {
  const { data, error } = await (supabase as any).rpc('list_my_super_message_requests');
  if (error || !Array.isArray(data)) return [];
  return data.map((r: any) => ({
    id: String(r.id),
    senderId: String(r.sender_id),
    senderName: String(r.sender_name || 'Member'),
    senderAvatar: r.sender_avatar ?? null,
    senderRole: String(r.sender_role || 'renter'),
    senderNeighborhood: r.sender_neighborhood ?? null,
    senderMoveIn: r.sender_move_in ?? null,
    recipientUserId: r.recipient_user_id ?? null,
    recipientGroupId: r.recipient_group_id ?? null,
    recipientGroupName: r.recipient_group_name ?? null,
    listingId: r.listing_id ?? null,
    listingTitle: r.listing_title ?? null,
    listingRent: r.listing_rent != null ? Number(r.listing_rent) : null,
    listingNeighborhood: r.listing_neighborhood ?? null,
    listingPhoto: r.listing_photo ?? null,
    note: String(r.note || ''),
    createdAt: String(r.created_at),
  }));
}

export async function listMySentSuperMessages(): Promise<SentSuperMessageItem[]> {
  const { data, error } = await (supabase as any).rpc('list_my_sent_super_messages');
  if (error || !Array.isArray(data)) return [];
  return data.map((r: any) => ({
    id: String(r.id),
    recipientUserId: r.recipient_user_id ?? null,
    recipientGroupId: r.recipient_group_id ?? null,
    listingId: r.listing_id ?? null,
    note: String(r.note || ''),
    status: String(r.status || 'delivered'),
    creditReturned: Boolean(r.credit_returned),
    matchId: r.match_id ?? null,
    createdAt: String(r.created_at),
  }));
}

/**
 * Initiates a Super message pack purchase (inert unless super_message_charging_enabled is true).
 * - Web: Supabase Edge Function create-super-message-checkout -> Stripe Checkout
 * - iOS / Android: RevenueCat consumable product (super_message_3 / super_message_10)
 */
export async function purchaseSuperMessagePack(
  packId: SuperMessagePackId,
  chargingEnabled: boolean
): Promise<PackPurchaseOutcome> {
  if (!chargingEnabled) {
    return { status: 'failed_no_charge', message: 'Super message packs are not live during beta.' };
  }

  // Re-check the live server flag immediately before opening any payment flow.
  try {
    const { data, error } = await (supabase as any).rpc('get_public_feature_flags');
    const map: Record<string, unknown> | null = Array.isArray(data)
      ? Object.fromEntries(data.map((r: any) => [String(r.key), r.value]))
      : data && typeof data === 'object' ? data : null;
    const flag = map?.super_message_charging_enabled;
    if (error || (flag !== true && flag !== 'true')) {
      return { status: 'failed_no_charge', message: 'Super message packs are not live during beta.' };
    }
  } catch {
    return { status: 'failed_no_charge', message: 'Super message packs are not live during beta.' };
  }

  if (Platform.OS === 'web') {
    try {
      const origin = typeof window !== 'undefined' && window.location?.origin ? window.location.origin : 'https://rhomeapp.io';
      const { data, error } = await supabase.functions.invoke('create-super-message-checkout', {
        body: {
          packId,
          successUrl: `${origin}/messages?super_pack_success=1`,
          cancelUrl: `${origin}/messages?super_pack_cancelled=1`,
        },
      });
      if (error) {
        // Network or unknown state -> unconfirmed copy (never falsely claim no charge unless confirmed)
        return { status: 'failed_no_charge', message: error.message };
      }
      if (data?.url) {
        return { status: 'redirected', checkoutUrl: String(data.url) };
      }
      return { status: 'failed_no_charge' };
    } catch {
      return { status: 'unconfirmed' };
    }
  }

  // Native iOS / Android via RevenueCat consumable purchase
  try {
    const PurchasesMod: any = await import('react-native-purchases');
    const Purchases = PurchasesMod?.default ?? PurchasesMod;
    if (!Purchases?.getProducts) {
      return { status: 'failed_no_charge' };
    }
    const products = await Purchases.getProducts([packId]);
    const product = Array.isArray(products) ? products[0] : null;
    if (!product) {
      return { status: 'failed_no_charge' };
    }
    await Purchases.purchaseStoreProduct(product);
    const updated = await getMySuperMessageBalance();
    const added = packId === 'super_message_10' ? 10 : 3;
    return { status: 'success', added, newBalance: updated?.totalRemaining ?? added };
  } catch (err: any) {
    if (err?.userCancelled) return { status: 'cancelled' };
    const code = String(err?.code ?? '');
    // StoreKit / Play explicit decline or invalid payment -> confirmed no charge
    if (code === 'PURCHASE_NOT_ALLOWED_ERROR' || code === 'PAYMENT_NOT_ALLOWED_ERROR' || code === 'PRODUCT_NOT_AVAILABLE_FOR_PURCHASE_ERROR') {
      return { status: 'failed_no_charge' };
    }
    // Deferred / Ask to Buy / pending / unknown -> unconfirmed wording per Legal #9
    return { status: 'unconfirmed' };
  }
}
