import { supabase } from '../lib/supabase';
import { withTimeout } from '../utils/asyncHelpers';

export interface Promotion {
  id: string;
  name: string;
  duration_months: number;
  created_at: string;
  created_by: string | null;
  expires_at: string | null;
  is_active: boolean;
  total_codes?: number;
  redeemed_count?: number;
}

export interface PromoCode {
  id: string;
  code: string;
  promotion_id: string | null;
  discount_type: string;
  discount_value: number;
  duration_months: number;
  max_uses: number;
  current_uses: number;
  is_active: boolean;
  expires_at: string | null;
  assigned_to: string | null;
  created_at: string;
}

export interface PromoCodeRedemption {
  id: string;
  promo_code_id: string;
  user_id: string;
  redeemed_at: string;
  user_email: string | null;
}

const SAFE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function generateRandomCode(length: number): string {
  let result = '';
  for (let i = 0; i < length; i++) {
    result += SAFE_CHARS.charAt(Math.floor(Math.random() * SAFE_CHARS.length));
  }
  return result;
}

function generateCodeWithPrefix(prefix: string): string {
  const suffix = generateRandomCode(4);
  return prefix ? `${prefix}-${suffix}` : generateRandomCode(8);
}

export async function createPromotion(data: {
  name: string;
  duration_months: number;
  expires_at?: string | null;
  created_by: string;
}): Promise<Promotion> { throw new Error('Promo codes have been replaced by offer links.'); }

export async function getPromotions(): Promise<Promotion[]> {
  const { data, error } = await withTimeout(
    supabase
      .from('promotions')
      .select('*')
      .order('created_at', { ascending: false }),
    10000
  );
  if (error) throw new Error(error.message);

  const promos = data || [];
  const promoIds = promos.map((p: Promotion) => p.id);

  if (promoIds.length === 0) return promos;

  const { data: codes } = await withTimeout(
    supabase
      .from('promo_codes')
      .select('promotion_id, current_uses')
      .in('promotion_id', promoIds),
    10000
  );

  const statsMap: Record<string, { total: number; redeemed: number }> = {};
  (codes || []).forEach((c: { promotion_id: string; current_uses: number }) => {
    if (!statsMap[c.promotion_id]) statsMap[c.promotion_id] = { total: 0, redeemed: 0 };
    statsMap[c.promotion_id].total++;
    if (c.current_uses > 0) statsMap[c.promotion_id].redeemed++;
  });

  return promos.map((p: Promotion) => ({
    ...p,
    total_codes: statsMap[p.id]?.total || 0,
    redeemed_count: statsMap[p.id]?.redeemed || 0,
  }));
}

export async function getPromotionCodes(promotionId: string): Promise<(PromoCode & { redeemed_by_email?: string; redeemed_at?: string })[]> {
  const { data: codes, error } = await withTimeout(
    supabase
      .from('promo_codes')
      .select('*')
      .eq('promotion_id', promotionId)
      .order('created_at', { ascending: true }),
    10000
  );
  if (error) throw new Error(error.message);

  const codeIds = (codes || []).map((c: PromoCode) => c.id);
  if (codeIds.length === 0) return codes || [];

  const { data: redemptions } = await withTimeout(
    supabase
      .from('promo_code_redemptions')
      .select('promo_code_id, user_email, redeemed_at')
      .in('promo_code_id', codeIds),
    10000
  );

  const redemptionMap: Record<string, { user_email: string | null; redeemed_at: string }> = {};
  (redemptions || []).forEach((r: { promo_code_id: string; user_email: string | null; redeemed_at: string }) => {
    redemptionMap[r.promo_code_id] = { user_email: r.user_email, redeemed_at: r.redeemed_at };
  });

  return (codes || []).map((c: PromoCode) => ({
    ...c,
    redeemed_by_email: redemptionMap[c.id]?.user_email || undefined,
    redeemed_at: redemptionMap[c.id]?.redeemed_at || undefined,
  }));
}

export async function createSinglePromoCode(data: {
  code: string;
  promotion_id: string;
  duration_months: number;
  max_uses: number;
  expires_at?: string | null;
}): Promise<PromoCode> { throw new Error('Promo codes have been replaced by offer links.'); }

export async function generateBulkCodes(data: {
  promotion_id: string;
  count: number;
  prefix: string;
  duration_months: number;
  expires_at?: string | null;
}): Promise<PromoCode[]> { throw new Error('Promo codes have been replaced by offer links.'); }

export async function updateCodeAssignment(codeId: string, assignedTo: string): Promise<void> { throw new Error('Promo codes have been replaced by offer links.'); }

export async function togglePromotionActive(promotionId: string, isActive: boolean): Promise<void> { throw new Error('Promo codes have been replaced by offer links.'); }

export async function redeemPromoCode(code: string, userId: string, userEmail?: string): Promise<{ success: boolean; message: string; durationMonths?: number }> { return { success: false, message: 'Promo codes have been replaced by offer links.' }; }

export function generateCSVContent(codes: (PromoCode & { redeemed_by_email?: string; redeemed_at?: string })[]): string {
  const header = 'Code,Assigned To,Status,Redeemed By,Redeemed Date';
  const rows = codes.map((c) => {
    const status = c.current_uses > 0 ? 'Redeemed' : (c.is_active ? 'Available' : 'Disabled');
    const assignedTo = (c.assigned_to || '').replace(/,/g, ';');
    const redeemedBy = (c.redeemed_by_email || '').replace(/,/g, ';');
    const redeemedDate = c.redeemed_at ? new Date(c.redeemed_at).toLocaleDateString() : '';
    return `${c.code},${assignedTo},${status},${redeemedBy},${redeemedDate}`;
  });
  return [header, ...rows].join('\n');
}
