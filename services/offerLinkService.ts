/**
 * CTO-245: admin offer links. Server-authoritative replacement for the client-side redemption in
 * promoCodeService.redeemPromoCode. The client only sends the code; the database checks the link,
 * locks it, and creates the gift grant.
 */
import { supabase } from '../lib/supabase';
import { withTimeout } from '../utils/asyncHelpers';
import { normalizeOfferCode } from '../utils/offerLink';

export type OfferPlan = 'plus' | 'elite' | 'starter' | 'pro' | 'business';
export type OfferDurationUnit = 'day' | 'week' | 'month';
export type OfferPreviewState = 'valid' | 'expired' | 'used_up' | 'off' | 'not_found';

export interface OfferLinkPreview {
  state: OfferPreviewState;
  plan?: OfferPlan;
  audience?: 'renter' | 'host';
  duration_value?: number;
  duration_unit?: OfferDurationUnit;
  new_accounts_only?: boolean;
  expires_at?: string | null;
}

export type OfferRedeemStatus =
  | 'granted' | 'already_redeemed' | 'unauthenticated' | 'not_found' | 'expired' | 'used_up' | 'off'
  | 'new_accounts_only' | 'wrong_audience' | 'unverified' | 'account_ineligible' | 'rate_limited' | 'invalid_code' | 'error';

export interface OfferRedeemResult {
  status: OfferRedeemStatus;
  plan?: OfferPlan;
  audience?: 'renter' | 'host';
  duration_value?: number;
  duration_unit?: OfferDurationUnit;
  starts_at?: string | null;
  ends_at?: string | null;
  pending_start?: boolean;
  start_mode?: 'billing_launch' | 'immediate';
}

export interface CreateOfferLinkInput {
  plan: OfferPlan;
  durationValue: number;
  durationUnit: OfferDurationUnit;
  /** 1 = one-time, N = limited, null = unlimited. */
  maxUses: number | null;
  expiresAt?: string | null;
  newAccountsOnly?: boolean;
  alias?: string | null;
  label?: string | null;
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await withTimeout(Promise.resolve(supabase.rpc(fn, args ?? {})), 10000, fn);
  if (error) throw new Error(error.message);
  return data as T;
}

export async function getOfferLinkPreview(code: string): Promise<OfferLinkPreview> {
  const clean = normalizeOfferCode(code);
  if (!clean) return { state: 'not_found' };
  return rpc<OfferLinkPreview>('get_offer_link_preview', { p_code: clean });
}

export async function redeemOfferLink(code: string): Promise<OfferRedeemResult> {
  const clean = normalizeOfferCode(code);
  if (!clean) return { status: 'invalid_code' };
  try {
    return await rpc<OfferRedeemResult>('redeem_offer_link', { p_code: clean });
  } catch {
    return { status: 'error' };
  }
}

export async function trackOfferLinkEvent(
  code: string,
  event: 'click' | 'preview',
  visitorId?: string | null,
  platform?: 'web' | 'ios' | 'android' | null,
): Promise<void> {
  const clean = normalizeOfferCode(code);
  if (!clean) return;
  try {
    await rpc('track_offer_link_event', { p_code: clean, p_event: event, p_visitor_id: visitorId ?? null, p_platform: platform ?? null });
  } catch { /* analytics must never block the page */ }
}

export async function getMyEffectivePlan(): Promise<any> {
  return rpc('get_my_effective_plan');
}

// ---- Admin (super-admin only; the database enforces it) ----
export async function adminCreateOfferLink(input: CreateOfferLinkInput): Promise<any> {
  return rpc('admin_create_offer_link', {
    p_plan: input.plan,
    p_duration_value: input.durationValue,
    p_duration_unit: input.durationUnit,
    p_max_uses: input.maxUses,
    p_expires_at: input.expiresAt ?? null,
    p_new_accounts_only: !!input.newAccountsOnly,
    p_alias: input.alias ?? null,
    p_label: input.label ?? null,
  });
}

export async function adminSetOfferLinkActive(linkId: string, active: boolean): Promise<any> {
  return rpc('admin_set_offer_link_active', { p_link_id: linkId, p_active: active });
}

export async function adminListOfferLinks(limit = 100, offset = 0): Promise<any> {
  return rpc('admin_list_offer_links', { p_limit: limit, p_offset: offset });
}

export async function adminOfferLinkRedemptions(linkId: string): Promise<any> {
  return rpc('admin_offer_link_redemptions', { p_link_id: linkId });
}

// ---- CTO-245 step 2: admin settings, billing launch, revoke, and the user's own gifts ----
export interface OfferLinkSettings {
  status: string;
  gift_start_mode: 'billing_launch' | 'immediate';
  billing_launched_at: string | null;
  new_account_days: number;
}
export async function adminGetOfferLinkSettings(): Promise<OfferLinkSettings> {
  return rpc<OfferLinkSettings>('admin_get_offer_link_settings');
}
export async function adminSetBillingLaunchedAt(at: string | null): Promise<any> {
  return rpc('admin_set_billing_launched_at', { p_at: at });
}
export async function adminSetOfferNewAccountDays(days: number): Promise<any> {
  return rpc('admin_set_offer_new_account_days', { p_days: days });
}
export type OfferRevokeReason = 'mistake' | 'misuse' | 'fraud' | 'terms_violation' | 'other';
export async function adminRevokePlanGrant(grantId: string, reason: OfferRevokeReason, note: string | null = null): Promise<any> {
  return rpc('admin_revoke_plan_grant', { p_grant_id: grantId, p_reason: reason, p_note: reason === 'other' ? note : null });
}
export interface MyOfferGift {
  grant_id: string;
  plan: OfferPlan;
  audience: 'renter' | 'host';
  duration_value: number;
  duration_unit: OfferDurationUnit;
  starts_at: string | null;
  ends_at: string | null;
  pending: boolean;
  revoked_at: string | null;
  created_at: string;
}
export async function getMyOfferGifts(): Promise<{ status: string; gifts: MyOfferGift[]; billing_launched_at: string | null; gift_start_mode: string }> {
  return rpc('get_my_offer_gifts');
}
