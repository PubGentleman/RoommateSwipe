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
}): Promise<Promotion> {
  const { data: promo, error } = await withTimeout(
    supabase
      .from('promotions')
      .insert({
        name: data.name,
        duration_months: data.duration_months,
        expires_at: data.expires_at || null,
        created_by: data.created_by,
      })
      .select('*')
      .single(),
    10000
  );
  if (error) throw new Error(error.message);
  return promo;
}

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
}): Promise<PromoCode> {
  const { data: code, error } = await withTimeout(
    supabase
      .from('promo_codes')
      .insert({
        code: data.code.toUpperCase().trim(),
        promotion_id: data.promotion_id,
        discount_type: 'subscription',
        discount_value: 0,
        duration_months: data.duration_months,
        max_uses: data.max_uses,
        expires_at: data.expires_at || null,
      })
      .select('*')
      .single(),
    10000
  );
  if (error) throw new Error(error.message);
  return code;
}

export async function generateBulkCodes(data: {
  promotion_id: string;
  count: number;
  prefix: string;
  duration_months: number;
  expires_at?: string | null;
}): Promise<PromoCode[]> {
  const codes: { code: string; promotion_id: string; discount_type: string; discount_value: number; duration_months: number; max_uses: number; expires_at: string | null }[] = [];
  const usedCodes = new Set<string>();

  for (let i = 0; i < data.count; i++) {
    let code = generateCodeWithPrefix(data.prefix);
    let attempts = 0;
    while (usedCodes.has(code) && attempts < 100) {
      code = generateCodeWithPrefix(data.prefix);
      attempts++;
    }
    usedCodes.add(code);
    codes.push({
      code,
      promotion_id: data.promotion_id,
      discount_type: 'subscription',
      discount_value: 0,
      duration_months: data.duration_months,
      max_uses: 1,
      expires_at: data.expires_at || null,
    });
  }

  const batchSize = 50;
  const results: PromoCode[] = [];
  for (let i = 0; i < codes.length; i += batchSize) {
    const batch = codes.slice(i, i + batchSize);
    const { data: inserted, error } = await withTimeout(
      supabase
        .from('promo_codes')
        .insert(batch)
        .select('*'),
      15000
    );
    if (error) throw new Error(error.message);
    results.push(...(inserted || []));
  }
  return results;
}

export async function updateCodeAssignment(codeId: string, assignedTo: string): Promise<void> {
  const { error } = await withTimeout(
    supabase
      .from('promo_codes')
      .update({ assigned_to: assignedTo })
      .eq('id', codeId),
    10000
  );
  if (error) throw new Error(error.message);
}

export async function togglePromotionActive(promotionId: string, isActive: boolean): Promise<void> {
  const { error: promoError } = await withTimeout(
    supabase
      .from('promotions')
      .update({ is_active: isActive })
      .eq('id', promotionId),
    10000
  );
  if (promoError) throw new Error(promoError.message);

  const { error: codesError } = await withTimeout(
    supabase
      .from('promo_codes')
      .update({ is_active: isActive })
      .eq('promotion_id', promotionId),
    10000
  );
  if (codesError) throw new Error(codesError.message);
}

export async function redeemPromoCode(code: string, userId: string, userEmail?: string): Promise<{ success: boolean; message: string; durationMonths?: number }> {
  const { data: promoCode, error: fetchError } = await withTimeout(
    supabase
      .from('promo_codes')
      .select('*')
      .eq('code', code.toUpperCase().trim())
      .maybeSingle(),
    10000
  );

  if (fetchError || !promoCode) {
    return { success: false, message: 'Invalid promo code.' };
  }

  if (!promoCode.is_active) {
    return { success: false, message: 'This code is no longer active.' };
  }

  if (promoCode.expires_at && new Date(promoCode.expires_at) < new Date()) {
    return { success: false, message: 'This code has expired.' };
  }

  if (promoCode.current_uses >= promoCode.max_uses) {
    return { success: false, message: 'This code has already been used the maximum number of times.' };
  }

  const { data: existing } = await withTimeout(
    supabase
      .from('promo_code_redemptions')
      .select('id')
      .eq('promo_code_id', promoCode.id)
      .eq('user_id', userId)
      .limit(1),
    10000
  );

  if (existing && existing.length > 0) {
    return { success: false, message: 'You have already used this code.' };
  }

  const { data: updated, error: updateError } = await withTimeout(
    supabase
      .from('promo_codes')
      .update({ current_uses: promoCode.current_uses + 1 })
      .eq('id', promoCode.id)
      .lt('current_uses', promoCode.max_uses)
      .select('id')
      .single(),
    10000
  );
  if (updateError || !updated) {
    return { success: false, message: 'This code has already been fully redeemed.' };
  }

  const { error: redemptionError } = await withTimeout(
    supabase
      .from('promo_code_redemptions')
      .insert({
        promo_code_id: promoCode.id,
        user_id: userId,
        user_email: userEmail || null,
      }),
    10000
  );
  if (redemptionError) {
    if (redemptionError.message?.includes('unique_promo_code_user')) {
      return { success: false, message: 'You have already used this code.' };
    }
    return { success: false, message: 'Failed to redeem code. Please try again.' };
  }

  return {
    success: true,
    message: `Code redeemed! You've been granted ${promoCode.duration_months} month${promoCode.duration_months > 1 ? 's' : ''} of premium access.`,
    durationMonths: promoCode.duration_months,
  };
}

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
