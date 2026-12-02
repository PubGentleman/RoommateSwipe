import { supabase } from '../lib/supabase';
import { fetchAdminNames } from './adminNames';

import { fetchOwnUserRowIfSelf } from '../lib/publicColumns';
import { AFFILIATE_PROGRAM_ENABLED } from '../constants/noLicenseFlags';

/**
 * The affiliate program (70% share of a subscription's first month) is ON HOLD until counsel clears it
 * (Legal memo row 12; Errol, Dec 1 2026). Every write/payout/email path below throws, and the two signup/upgrade
 * hooks are silent no-ops, while AFFILIATE_PROGRAM_ENABLED is false. Reading your own affiliate record returns null.
 */
export function assertAffiliateProgramEnabled(): void {
  if (!AFFILIATE_PROGRAM_ENABLED) throw new Error('The affiliate program is on hold.');
}
export interface Affiliate {
  id: string;
  user_id: string;
  affiliate_code: string;
  paypal_email: string | null;
  payout_method: 'paypal' | 'bank_transfer' | 'in_app_credit' | null;
  status: 'active' | 'suspended' | 'terminated';
  total_referrals: number;
  total_earned: number;
  terms_accepted_at: string;
  created_at: string;
}

export interface AffiliateReferral {
  id: string;
  affiliate_id: string;
  referred_user_id: string;
  referred_name: string | null;
  plan: string;
  plan_monthly_cost: number;
  commission: number;
  status: 'pending' | 'qualified' | 'forfeited' | 'paid';
  forfeited_reason: string | null;
  signup_at: string;
  qualification_date: string | null;
  paid_at: string | null;
  payout_id: string | null;
  created_at: string;
}

export type AffiliatePayoutMethod = 'paypal' | 'bank_transfer' | 'in_app_credit';

export type AffiliatePayoutEmailStatus = 'queued' | 'sent' | 'failed' | 'abandoned';

export interface AffiliatePayout {
  id: string;
  affiliate_id?: string;
  method: AffiliatePayoutMethod | null;
  destination?: string | null;
  reference: string;
  amount: number;
  notes?: string | null;
  paid_at: string;
  created_at?: string;
  referral_count?: number;
  latest_email_status?: AffiliatePayoutEmailStatus | null;
  latest_email_at?: string | null;
}

export const COMMISSION_TABLE: Record<string, { label: string; monthlyCost: number; commission: number }> = {
  plus: { label: 'Renter Plus', monthlyCost: 14.99, commission: 10.49 },
  elite: { label: 'Renter Elite', monthlyCost: 29.99, commission: 20.99 },
  starter: { label: 'Host Starter', monthlyCost: 19.99, commission: 13.99 },
  pro: { label: 'Host Pro', monthlyCost: 49.99, commission: 34.99 },
  business: { label: 'Host Business', monthlyCost: 99.99, commission: 69.99 },
  agent_starter: { label: 'Agent Starter', monthlyCost: 49.00, commission: 34.30 },
  agent_pro: { label: 'Agent Pro', monthlyCost: 99.00, commission: 69.30 },
  agent_business: { label: 'Agent Business', monthlyCost: 149.00, commission: 104.30 },
};

export function calculateCommission(planMonthlyCost: number): number {
  return Math.round(planMonthlyCost * 0.70 * 100) / 100;
}

function generateReferralCode(userName: string): string {
  const raw = (userName || 'USER').split(' ')[0].toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8) || 'USER';
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let random = '';
  for (let i = 0; i < 4; i++) {
    random += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `RS-${raw}-${random}`;
}

export async function getAffiliateForUser(userId: string): Promise<Affiliate | null> {
  if (!AFFILIATE_PROGRAM_ENABLED) return null;
  const { data, error } = await supabase
    .from('affiliates')
    .select('*')
    .eq('user_id', userId)
    .single();
  if (error || !data) return null;
  return data as Affiliate;
}

export async function applyForAffiliate(userId: string, userName: string): Promise<Affiliate> {
  assertAffiliateProgramEnabled();
  let code = generateReferralCode(userName);
  let attempts = 0;
  while (attempts < 5) {
    const { data: existing } = await supabase
      .from('affiliates')
      .select('id')
      .eq('affiliate_code', code)
      .single();
    if (!existing) break;
    code = generateReferralCode(userName);
    attempts++;
  }

  const { data, error } = await supabase
    .from('affiliates')
    .insert({
      user_id: userId,
      affiliate_code: code,
      status: 'active',
      payout_method: null,
      paypal_email: null,
      total_referrals: 0,
      total_earned: 0,
      terms_accepted_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data as Affiliate;
}

export async function updatePayoutSettings(
  affiliateId: string,
  method: 'paypal' | 'bank_transfer' | 'in_app_credit',
  email?: string
): Promise<void> {
  assertAffiliateProgramEnabled();
  const updates: Record<string, unknown> = { payout_method: method };
  if (method === 'paypal' && email) {
    updates.paypal_email = email;
  }
  const { error } = await supabase
    .from('affiliates')
    .update(updates)
    .eq('id', affiliateId);
  if (error) throw new Error(error.message);
}

export async function updateAffiliatePayoutMethod(
  affiliateId: string,
  method: 'paypal' | 'bank_transfer' | 'in_app_credit',
  paypalEmail?: string | null
): Promise<void> {
  assertAffiliateProgramEnabled();
  const updates: Record<string, unknown> = { payout_method: method };
  if (method === 'paypal') {
    const trimmed = (paypalEmail || '').trim();
    if (!trimmed) throw new Error('PayPal email is required');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) throw new Error('Enter a valid email address');
    updates.paypal_email = trimmed;
  } else {
    updates.paypal_email = null;
  }
  const { error } = await supabase
    .from('affiliates')
    .update(updates)
    .eq('id', affiliateId);
  if (error) throw new Error(error.message);
}

export async function updatePaypalEmail(affiliateId: string, paypalEmail: string): Promise<void> {
  assertAffiliateProgramEnabled();
  const { error } = await supabase
    .from('affiliates')
    .update({ paypal_email: paypalEmail, payout_method: 'paypal' })
    .eq('id', affiliateId);
  if (error) throw new Error(error.message);
}

export async function getAffiliateReferrals(affiliateId: string): Promise<AffiliateReferral[]> {
  const { data, error } = await supabase
    .from('affiliate_referrals')
    .select('*')
    .eq('affiliate_id', affiliateId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) return [];
  return (data || []) as AffiliateReferral[];
}

export interface AffiliatePayoutEmail {
  id: string;
  payout_id: string;
  affiliate_id: string;
  recipient_email: string;
  subject: string;
  status: AffiliatePayoutEmailStatus;
  provider_message_id?: string | null;
  attempts: number;
  sent_at: string | null;
  last_attempt_at: string | null;
  error: string | null;
  created_at: string;
}

export interface RecordPayoutInput {
  affiliateId: string;
  method: AffiliatePayoutMethod;
  reference: string;
  amount: number;
  destination?: string | null;
  notes?: string | null;
  paidAt?: string;
  referralIds?: string[];
}

export interface RecordPayoutResult {
  payout: AffiliatePayout;
  emailQueued: boolean;
  emailSent: boolean;
  emailMessage?: string;
}

export async function recordAffiliatePayout(input: RecordPayoutInput): Promise<RecordPayoutResult> {
  assertAffiliateProgramEnabled();
  const trimmedRef = (input.reference || '').trim();
  if (!input.affiliateId) throw new Error('affiliateId is required');
  if (!trimmedRef) throw new Error('reference is required');
  if (!Number.isFinite(input.amount) || input.amount < 0) throw new Error('amount must be a positive number');
  if (!['paypal', 'bank_transfer', 'in_app_credit'].includes(input.method)) {
    throw new Error('Invalid payout method');
  }

  const paidAt = input.paidAt || new Date().toISOString();

  const { data: payoutRow, error: insertError } = await supabase
    .from('affiliate_payouts')
    .insert({
      affiliate_id: input.affiliateId,
      method: input.method,
      destination: input.destination ?? null,
      reference: trimmedRef,
      amount: Math.round(input.amount * 100) / 100,
      notes: input.notes ?? null,
      paid_at: paidAt,
    })
    .select()
    .single();

  if (insertError || !payoutRow) {
    throw new Error(insertError?.message || 'Could not record payout');
  }

  const referralIds = (input.referralIds || []).filter(Boolean);
  if (referralIds.length) {
    const { error: refError } = await supabase
      .from('affiliate_referrals')
      .update({ status: 'paid', paid_at: paidAt, payout_id: payoutRow.id })
      .in('id', referralIds)
      .eq('affiliate_id', input.affiliateId);
    if (refError) {
      console.error('[Affiliate] Failed to link referrals to payout:', refError.message);
    }
  }

  const { data: aff } = await supabase
    .from('affiliates')
    .select('total_earned')
    .eq('id', input.affiliateId)
    .single();
  await supabase
    .from('affiliates')
    .update({ total_earned: Math.round(((aff?.total_earned || 0) + input.amount) * 100) / 100 })
    .eq('id', input.affiliateId);

  const payout: AffiliatePayout = {
    id: payoutRow.id,
    affiliate_id: payoutRow.affiliate_id,
    method: payoutRow.method,
    destination: payoutRow.destination,
    reference: payoutRow.reference,
    amount: Math.round((payoutRow.amount || 0) * 100) / 100,
    notes: payoutRow.notes,
    paid_at: payoutRow.paid_at,
    created_at: payoutRow.created_at,
    referral_count: referralIds.length,
  };

  let emailQueued = false;
  let emailSent = false;
  let emailMessage: string | undefined;
  try {
    const { data: invokeData, error: invokeError } = await supabase.functions.invoke(
      'send-affiliate-payout-receipt',
      { body: { payoutId: payout.id } }
    );
    if (invokeError) {
      emailMessage = invokeError.message;
    } else {
      emailQueued = !!(invokeData as any)?.queued;
      emailSent = !!(invokeData as any)?.sent;
      emailMessage = (invokeData as any)?.message;
    }
  } catch (err: any) {
    emailMessage = err?.message || 'Could not send receipt email';
  }

  return { payout, emailQueued, emailSent, emailMessage };
}

export interface AdminPayoutRow extends AffiliatePayout {
  affiliate_code?: string | null;
  affiliate_user_id?: string | null;
}

export async function getRecentAffiliatePayouts(limit = 50): Promise<AdminPayoutRow[]> {
  const { data, error } = await supabase
    .from('affiliate_payouts')
    .select('id, affiliate_id, method, destination, reference, amount, notes, paid_at, created_at, affiliates(affiliate_code, user_id), affiliate_referrals(id)')
    .order('paid_at', { ascending: false })
    .limit(limit);

  if (error || !data) return [];

  return (data as Array<any>).map((row) => ({
    id: row.id,
    affiliate_id: row.affiliate_id,
    method: row.method,
    destination: row.destination,
    reference: row.reference || row.id,
    amount: Math.round((row.amount || 0) * 100) / 100,
    notes: row.notes,
    paid_at: row.paid_at,
    created_at: row.created_at,
    referral_count: Array.isArray(row.affiliate_referrals) ? row.affiliate_referrals.length : 0,
    affiliate_code: row.affiliates?.affiliate_code ?? null,
    affiliate_user_id: row.affiliates?.user_id ?? null,
  }));
}

export interface VoidAffiliatePayoutInput {
  payoutId: string;
  reason: string;
  voidedByUserId?: string | null;
  voidedByName?: string | null;
}

export async function voidAffiliatePayout(input: VoidAffiliatePayoutInput | string, legacyReason?: string): Promise<void> {
  assertAffiliateProgramEnabled();
  const params: VoidAffiliatePayoutInput = typeof input === 'string'
    ? { payoutId: input, reason: legacyReason || '' }
    : input;

  const payoutId = params.payoutId;
  const reason = (params.reason || '').trim();
  if (!payoutId) throw new Error('payoutId is required');
  if (!reason) throw new Error('A reason is required to void a payout');

  const { data: payout, error: payoutErr } = await supabase
    .from('affiliate_payouts')
    .select('id, affiliate_id, amount, method, reference, destination, notes, paid_at, affiliates(affiliate_code), affiliate_referrals(id)')
    .eq('id', payoutId)
    .single();
  if (payoutErr || !payout) throw new Error(payoutErr?.message || 'Payout not found');

  const referralCount = Array.isArray((payout as any).affiliate_referrals)
    ? (payout as any).affiliate_referrals.length
    : 0;
  const affiliateCode = (payout as any).affiliates?.affiliate_code ?? null;

  const { data: sentReceipt } = await supabase
    .from('affiliate_payout_emails')
    .select('id')
    .eq('payout_id', payoutId)
    .eq('status', 'sent')
    .limit(1)
    .maybeSingle();
  const hadSentReceipt = !!sentReceipt;

  const reversedAmount = Math.round((payout.amount || 0) * 100) / 100;
  const reversedReference = (payout as any).reference || payout.id;
  const reversedAffiliateId = payout.affiliate_id;

  const { error: voidInsertErr } = await supabase
    .from('affiliate_payout_voids')
    .insert({
      payout_id: payout.id,
      affiliate_id: payout.affiliate_id,
      affiliate_code: affiliateCode,
      voided_by: params.voidedByUserId ?? null,
      voided_by_name: params.voidedByName ?? null,
      reason,
      amount: payout.amount || 0,
      method: (payout as any).method ?? null,
      reference: reversedReference,
      destination: (payout as any).destination ?? null,
      notes: (payout as any).notes ?? null,
      referral_count: referralCount,
      original_paid_at: (payout as any).paid_at ?? null,
    });
  if (voidInsertErr) throw new Error(voidInsertErr.message);

  const { error: refError } = await supabase
    .from('affiliate_referrals')
    .update({ status: 'qualified', paid_at: null, payout_id: null })
    .eq('payout_id', payoutId);
  if (refError) throw new Error(refError.message);

  const { data: aff } = await supabase
    .from('affiliates')
    .select('total_earned')
    .eq('id', payout.affiliate_id)
    .single();
  const newTotal = Math.max(0, Math.round(((aff?.total_earned || 0) - (payout.amount || 0)) * 100) / 100);
  await supabase
    .from('affiliates')
    .update({ total_earned: newTotal })
    .eq('id', payout.affiliate_id);

  const { error: delError } = await supabase
    .from('affiliate_payouts')
    .delete()
    .eq('id', payoutId);
  if (delError) throw new Error(delError.message);

  if (hadSentReceipt) {
    try {
      const { error: invokeError } = await supabase.functions.invoke(
        'send-affiliate-payout-void-notice',
        {
          body: {
            affiliateId: reversedAffiliateId,
            reference: reversedReference,
            amount: reversedAmount,
          },
        }
      );
      if (invokeError) {
        console.error('[Affiliate] Void notice invoke returned error:', invokeError.message);
      }
    } catch (err: any) {
      console.error('[Affiliate] Failed to send void notice:', err?.message || err);
    }
  }
}

export interface AffiliatePayoutVoidRow {
  id: string;
  payout_id: string;
  affiliate_id: string;
  affiliate_code: string | null;
  voided_by: string | null;
  voided_by_name: string | null;
  reason: string;
  amount: number;
  method: AffiliatePayoutMethod | string | null;
  reference: string;
  destination: string | null;
  notes: string | null;
  referral_count: number;
  original_paid_at: string | null;
  voided_at: string;
}

export async function getRecentAffiliatePayoutVoids(limit = 20): Promise<AffiliatePayoutVoidRow[]> {
  const { data, error } = await supabase
    .from('affiliate_payout_voids')
    .select('*')
    .order('voided_at', { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return (data as Array<any>).map((row) => ({
    id: row.id,
    payout_id: row.payout_id,
    affiliate_id: row.affiliate_id,
    affiliate_code: row.affiliate_code ?? null,
    voided_by: row.voided_by ?? null,
    voided_by_name: row.voided_by_name ?? null,
    reason: row.reason || '',
    amount: Math.round((row.amount || 0) * 100) / 100,
    method: row.method ?? null,
    reference: row.reference || '',
    destination: row.destination ?? null,
    notes: row.notes ?? null,
    referral_count: row.referral_count || 0,
    original_paid_at: row.original_paid_at ?? null,
    voided_at: row.voided_at,
  }));
}
export async function resendPayoutReceiptEmail(payoutId: string): Promise<{
  sent: boolean;
  queued: boolean;
  message?: string;
}> {
  assertAffiliateProgramEnabled();
  if (!payoutId) throw new Error('payoutId is required');
  const { data, error } = await supabase.functions.invoke('send-affiliate-payout-receipt', {
    body: { payoutId },
  });
  if (error) throw new Error(error.message || 'Could not resend receipt');
  return {
    sent: !!(data as any)?.sent,
    queued: !!(data as any)?.queued,
    message: (data as any)?.message,
  };
}

export async function getLatestPayoutReceipt(payoutId: string): Promise<AffiliatePayoutEmail | null> {
  if (!payoutId) return null;
  const { data, error } = await supabase
    .from('affiliate_payout_emails')
    .select('*')
    .eq('payout_id', payoutId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;
  return data as AffiliatePayoutEmail;
}

export async function getReferralsByPayoutId(payoutId: string): Promise<AffiliateReferral[]> {
  const { data, error } = await supabase
    .from('affiliate_referrals')
    .select('*')
    .eq('payout_id', payoutId)
    .order('paid_at', { ascending: false });
  if (error || !data) return [];
  return data as AffiliateReferral[];
}

export async function getAffiliatePayoutHistory(affiliateId: string): Promise<AffiliatePayout[]> {
  const { data, error } = await supabase
    .from('affiliate_payouts')
    .select('id, amount, method, reference, paid_at, affiliate_referrals(id), affiliate_payout_emails(status, sent_at, last_attempt_at, created_at)')
    .eq('affiliate_id', affiliateId)
    .order('paid_at', { ascending: false });

  if (error || !data) return [];

  return (data as Array<{
    id: string;
    amount: number | null;
    method: AffiliatePayout['method'];
    reference: string | null;
    paid_at: string;
    affiliate_referrals?: Array<{ id: string }> | null;
    affiliate_payout_emails?: Array<{
      status: AffiliatePayoutEmailStatus;
      sent_at: string | null;
      last_attempt_at: string | null;
      created_at: string;
    }> | null;
  }>).map((row) => {
    const emails = Array.isArray(row.affiliate_payout_emails) ? row.affiliate_payout_emails : [];
    const latest = emails
      .slice()
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0];
    return {
      id: row.id,
      paid_at: row.paid_at,
      amount: Math.round((row.amount || 0) * 100) / 100,
      method: row.method,
      reference: row.reference || row.id,
      referral_count: Array.isArray(row.affiliate_referrals) ? row.affiliate_referrals.length : 0,
      latest_email_status: latest?.status ?? null,
      latest_email_at: latest?.sent_at || latest?.last_attempt_at || latest?.created_at || null,
    };
  });
}

export interface AdminPayoutEmailRow extends AffiliatePayoutEmail {
  payout_amount: number;
  payout_paid_at: string;
  payout_reference: string;
  affiliate_code: string | null;
  recipient_name: string | null;
}

export async function getAdminPayoutEmails(
  filter: 'attention' | 'all' = 'attention'
): Promise<AdminPayoutEmailRow[]> {
  let query = supabase
    .from('affiliate_payout_emails')
    .select(`
      id, payout_id, affiliate_id, recipient_email, subject, status,
      attempts, sent_at, last_attempt_at, error, created_at, provider_message_id,
      affiliate_payouts!inner(amount, paid_at, reference),
      affiliates!inner(affiliate_code, user_id)
    `)
    .order('created_at', { ascending: false })
    .limit(200);

  if (filter === 'attention') {
    query = query.in('status', ['failed', 'abandoned', 'queued']);
  }

  const { data, error } = await query;
  if (error || !data) return [];

  const userIds = Array.from(
    new Set(
      (data as any[])
        .map((r) => r.affiliates?.user_id)
        .filter((v): v is string => !!v)
    )
  );

  let nameMap: Record<string, string | null> = {};
  if (userIds.length) {
    const staffNames = await fetchAdminNames(userIds);   // staff-only names (draft 23); a direct users select cannot read full_name
    nameMap = Object.fromEntries(Object.values(staffNames).map((u) => [u.id, u.full_name]));
  }

  return (data as any[]).map((row) => ({
    id: row.id,
    payout_id: row.payout_id,
    affiliate_id: row.affiliate_id,
    recipient_email: row.recipient_email,
    subject: row.subject,
    status: row.status,
    attempts: row.attempts,
    sent_at: row.sent_at,
    last_attempt_at: row.last_attempt_at,
    error: row.error,
    created_at: row.created_at,
    provider_message_id: row.provider_message_id,
    payout_amount: Math.round((row.affiliate_payouts?.amount || 0) * 100) / 100,
    payout_paid_at: row.affiliate_payouts?.paid_at || row.created_at,
    payout_reference: row.affiliate_payouts?.reference || row.payout_id,
    affiliate_code: row.affiliates?.affiliate_code || null,
    recipient_name: row.affiliates?.user_id ? nameMap[row.affiliates.user_id] || null : null,
  }));
}

export function getPayoutYears(payouts: AffiliatePayout[]): number[] {
  const years = new Set<number>();
  for (const p of payouts) {
    const y = new Date(p.paid_at).getFullYear();
    if (!Number.isNaN(y)) years.add(y);
  }
  years.add(new Date().getFullYear());
  return Array.from(years).sort((a, b) => b - a);
}

export function filterPayoutsByYear(payouts: AffiliatePayout[], year: number): AffiliatePayout[] {
  return payouts.filter((p) => new Date(p.paid_at).getFullYear() === year);
}

const PAYOUT_METHOD_LABELS: Record<string, string> = {
  paypal: 'PayPal',
  bank_transfer: 'Bank transfer',
  in_app_credit: 'In-app credit',
};

function payoutMethodLabel(m: AffiliatePayout['method']): string {
  return (m && PAYOUT_METHOD_LABELS[m]) || '—';
}

function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildPayoutSummarySubject(year: number): string {
  return `Rhome ${year} Payout Summary`;
}

export function buildPayoutSummaryFilename(year: number, ext: 'html' | 'pdf' = 'html'): string {
  return `Rhome ${year} Payout Summary.${ext}`;
}

export function buildPayoutSummaryHtml(
  affiliate: Pick<Affiliate, 'affiliate_code' | 'payout_method' | 'paypal_email'>,
  year: number,
  payouts: AffiliatePayout[]
): string {
  const yearPayouts = filterPayoutsByYear(payouts, year)
    .slice()
    .sort((a, b) => new Date(a.paid_at).getTime() - new Date(b.paid_at).getTime());

  const totalPaid = yearPayouts.reduce((sum, p) => sum + (p.amount || 0), 0);
  const payoutCount = yearPayouts.length;
  const referralCount = yearPayouts.reduce((sum, p) => sum + (p.referral_count || 0), 0);

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthlyTotals = new Array(12).fill(0) as number[];
  for (const p of yearPayouts) {
    const idx = new Date(p.paid_at).getMonth();
    monthlyTotals[idx] += p.amount || 0;
  }

  const methodLine = affiliate.payout_method === 'paypal' && affiliate.paypal_email
    ? `PayPal · ${escapeHtml(affiliate.paypal_email)}`
    : escapeHtml(payoutMethodLabel(affiliate.payout_method ?? null));

  const monthlyRows = monthNames
    .map((name, i) => {
      const amt = monthlyTotals[i];
      const cls = amt > 0 ? 'm-amt has' : 'm-amt';
      return `<tr><td class="m-name">${name}</td><td class="${cls}">$${amt.toFixed(2)}</td></tr>`;
    })
    .join('');

  const payoutRows = yearPayouts.length
    ? yearPayouts
        .map((p) => {
          const date = new Date(p.paid_at).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
          return `<tr>
            <td>${escapeHtml(date)}</td>
            <td>${escapeHtml(payoutMethodLabel(p.method))}</td>
            <td class="ref">${escapeHtml(p.reference)}</td>
            <td class="num">${p.referral_count ?? 0}</td>
            <td class="num amt">$${(p.amount || 0).toFixed(2)}</td>
          </tr>`;
        })
        .join('')
    : `<tr><td colspan="5" class="empty">No payouts in ${year}.</td></tr>`;

  const generatedOn = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(buildPayoutSummarySubject(year))}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111827; margin: 0; padding: 32px; background: #f9fafb; }
  .page { max-width: 760px; margin: 0 auto; background: #ffffff; border-radius: 16px; padding: 36px; box-shadow: 0 4px 24px rgba(15, 23, 42, 0.06); }
  .brand { font-size: 22px; font-weight: 800; letter-spacing: 0.5px; color: #f59e0b; }
  .title { font-size: 26px; font-weight: 800; margin: 8px 0 4px; color: #0f172a; }
  .meta { color: #6b7280; font-size: 13px; }
  .totals { display: flex; gap: 14px; margin: 24px 0 28px; flex-wrap: wrap; }
  .stat { flex: 1; min-width: 160px; border: 1px solid #e5e7eb; border-radius: 12px; padding: 16px; background: #f9fafb; }
  .stat-label { font-size: 11px; font-weight: 700; color: #6b7280; letter-spacing: 0.6px; text-transform: uppercase; }
  .stat-value { font-size: 22px; font-weight: 800; margin-top: 6px; color: #0f172a; }
  .stat-value.money { color: #16a34a; }
  h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.6px; color: #6b7280; margin: 24px 0 10px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { padding: 10px 8px; border-bottom: 1px solid #f1f5f9; text-align: left; vertical-align: top; }
  th { font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; color: #6b7280; }
  .num { text-align: right; }
  .amt { font-weight: 700; color: #16a34a; }
  .ref { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: #475569; word-break: break-all; }
  .empty { text-align: center; color: #6b7280; padding: 24px 8px; }
  .monthly { width: 100%; }
  .monthly td { padding: 6px 8px; border-bottom: 1px solid #f1f5f9; font-size: 13px; }
  .m-name { color: #475569; width: 60%; }
  .m-amt { text-align: right; color: #94a3b8; }
  .m-amt.has { color: #0f172a; font-weight: 700; }
  .footer { margin-top: 28px; font-size: 12px; color: #94a3b8; text-align: center; }
  @media print {
    body { background: #ffffff; padding: 0; }
    .page { box-shadow: none; border-radius: 0; padding: 24px; }
  }
</style>
</head>
<body>
  <div class="page">
    <div class="brand">Rhome</div>
    <div class="title">${year} Payout Summary</div>
    <div class="meta">Affiliate code <strong>${escapeHtml(affiliate.affiliate_code)}</strong> · Payout method ${methodLine} · Generated ${escapeHtml(generatedOn)}</div>

    <div class="totals">
      <div class="stat">
        <div class="stat-label">Total paid in ${year}</div>
        <div class="stat-value money">$${totalPaid.toFixed(2)}</div>
      </div>
      <div class="stat">
        <div class="stat-label">Payouts</div>
        <div class="stat-value">${payoutCount}</div>
      </div>
      <div class="stat">
        <div class="stat-label">Referrals paid</div>
        <div class="stat-value">${referralCount}</div>
      </div>
    </div>

    <h2>Monthly totals</h2>
    <table class="monthly">
      <tbody>${monthlyRows}</tbody>
    </table>

    <h2>Payout breakdown</h2>
    <table>
      <thead>
        <tr><th>Date</th><th>Method</th><th>Reference</th><th class="num">Referrals</th><th class="num">Amount</th></tr>
      </thead>
      <tbody>${payoutRows}</tbody>
    </table>

    <div class="footer">This summary is for your records. Reach out to support@rhomeapp.io with any questions about your ${year} payouts.</div>
  </div>
</body>
</html>`;
}

export function getNextPayoutDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  let next: Date;
  if (d < 1) {
    next = new Date(y, m, 1);
  } else if (d < 15) {
    next = new Date(y, m, 15);
  } else {
    next = new Date(y, m + 1, 1);
  }
  return next.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function getDaysRemaining(qualificationDate: string | null): number {
  if (!qualificationDate) return 0;
  const now = new Date();
  const qual = new Date(qualificationDate);
  const diff = Math.ceil((qual.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(0, diff);
}

export async function processReferralCommission(
  userId: string,
  plan: string
): Promise<void> {
  if (!AFFILIATE_PROGRAM_ENABLED) return;
  const { data: userData } = await fetchOwnUserRowIfSelf(userId);

  if (!userData?.referred_by_code) return;

  const { data: affiliate } = await supabase
    .from('affiliates')
    .select('*')
    .eq('affiliate_code', userData.referred_by_code)
    .eq('status', 'active')
    .single();

  if (!affiliate) return;

  const { data: existingReferral } = await supabase
    .from('affiliate_referrals')
    .select('id')
    .eq('referred_user_id', userId)
    .single();

  if (existingReferral) return;

  const planKey = plan.replace(/^(agent_|company_)/, '').toLowerCase();
  const planInfo = COMMISSION_TABLE[plan] || COMMISSION_TABLE[planKey];
  const monthlyCost = planInfo?.monthlyCost || 0;
  const commission = planInfo?.commission || calculateCommission(monthlyCost);

  if (commission <= 0) return;

  const qualificationDate = new Date();
  qualificationDate.setDate(qualificationDate.getDate() + 31);

  const { error: insertError } = await supabase
    .from('affiliate_referrals')
    .insert({
      affiliate_id: affiliate.id,
      referred_user_id: userId,
      plan,
      plan_monthly_cost: monthlyCost,
      commission,
      status: 'pending',
      signup_at: new Date().toISOString(),
      qualification_date: qualificationDate.toISOString(),
    });

  if (insertError) {
    console.error('[Affiliate] Failed to insert referral:', insertError.message);
    return;
  }

  await supabase
    .from('affiliates')
    .update({
      total_referrals: (affiliate.total_referrals || 0) + 1,
    })
    .eq('id', affiliate.id);
}

export interface AffiliateWithUnpaid {
  affiliate: Affiliate;
  user: { id: string; full_name: string | null; email: string | null };
  qualifiedReferrals: AffiliateReferral[];
  totalOwed: number;
}

export async function getAffiliatesWithUnpaidReferrals(): Promise<AffiliateWithUnpaid[]> {
  const { data: referrals, error } = await supabase
    .from('affiliate_referrals')
    .select('*')
    .eq('status', 'qualified')
    .is('payout_id', null)
    .order('qualification_date', { ascending: true });

  if (error || !referrals || referrals.length === 0) return [];

  const affiliateIds = Array.from(new Set(referrals.map((r) => r.affiliate_id)));

  const { data: affiliates } = await supabase
    .from('affiliates')
    .select('*')
    .in('id', affiliateIds);

  if (!affiliates || affiliates.length === 0) return [];

  const userIds = affiliates.map((a) => a.user_id);
  const staffNames = await fetchAdminNames(userIds);   // staff-only names and e-mail (draft 23)
  const userMap = new Map(Object.values(staffNames).map((u) => [u.id, u]));

  return affiliates
    .map((a: any) => {
      const aff = a as Affiliate;
      const matching = (referrals as AffiliateReferral[]).filter((r) => r.affiliate_id === aff.id);
      const total = Math.round(matching.reduce((s, r) => s + (r.commission || 0), 0) * 100) / 100;
      const u = userMap.get(aff.user_id) || { id: aff.user_id, full_name: null, email: null };
      return {
        affiliate: aff,
        user: { id: u.id, full_name: u.full_name, email: u.email },
        qualifiedReferrals: matching,
        totalOwed: total,
      };
    })
    .filter((row) => row.qualifiedReferrals.length > 0)
    .sort((a, b) => {
      const aMissing = a.affiliate.payout_method ? 1 : 0;
      const bMissing = b.affiliate.payout_method ? 1 : 0;
      if (aMissing !== bMissing) return aMissing - bMissing;
      return b.totalOwed - a.totalOwed;
    });
}

export async function notifyAffiliateMissingPayoutMethod(
  affiliateId: string,
  adminUserId: string
): Promise<void> {
  assertAffiliateProgramEnabled();
  const { data: aff, error } = await supabase
    .from('affiliates')
    .select('user_id')
    .eq('id', affiliateId)
    .single();
  if (error || !aff?.user_id) throw new Error('Could not find affiliate');

  const { error: insertError } = await supabase.from('notifications_log').insert({
    title: 'Choose a payout method',
    body: 'You have referral commissions ready. Pick PayPal, bank transfer, or in-app credit so we can pay you.',
    target: 'user',
    target_users: [aff.user_id],
    deep_link: 'rhome://affiliate/dashboard',
    sent_at: new Date().toISOString(),
    created_by: adminUserId,
  });
  if (insertError) throw new Error(insertError.message);
}

export interface EmailPayoutSummaryResult {
  sent: boolean;
  recipient?: string;
  message?: string;
  sent_at?: string;
}

export interface AffiliatePayoutSummaryEmail {
  id: string;
  affiliate_id: string;
  year: number;
  recipient_email: string;
  sent_at: string;
  created_at: string;
}

export interface AdminAffiliateSummaryEmailRow extends AffiliatePayoutSummaryEmail {
  affiliate_code: string | null;
  recipient_name: string | null;
}

export async function getAffiliateSummaryEmails(
  affiliateId: string
): Promise<AffiliatePayoutSummaryEmail[]> {
  if (!affiliateId) return [];
  const { data, error } = await supabase
    .from('affiliate_payout_summary_emails')
    .select('id, affiliate_id, year, recipient_email, sent_at, created_at')
    .eq('affiliate_id', affiliateId)
    .order('sent_at', { ascending: false });
  if (error || !data) return [];
  return data as AffiliatePayoutSummaryEmail[];
}

/**
 * Returns a map of year -> ISO timestamp of the most recent summary email for
 * that year. Used to render the "Last emailed: <date>" hint under each year
 * chip on the affiliate dashboard.
 */
export function buildLastSummaryEmailMap(
  rows: AffiliatePayoutSummaryEmail[]
): Record<number, string> {
  const map: Record<number, string> = {};
  for (const r of rows) {
    const existing = map[r.year];
    if (!existing || new Date(r.sent_at).getTime() > new Date(existing).getTime()) {
      map[r.year] = r.sent_at;
    }
  }
  return map;
}

export async function getAdminAffiliateSummaryEmails(): Promise<AdminAffiliateSummaryEmailRow[]> {
  const { data, error } = await supabase
    .from('affiliate_payout_summary_emails')
    .select(`
      id, affiliate_id, year, recipient_email, sent_at, created_at,
      affiliates!inner(affiliate_code, user_id)
    `)
    .order('sent_at', { ascending: false })
    .limit(200);
  if (error || !data) return [];

  const userIds = Array.from(
    new Set(
      (data as any[])
        .map((r) => r.affiliates?.user_id)
        .filter((v): v is string => !!v)
    )
  );
  let nameMap: Record<string, string | null> = {};
  if (userIds.length) {
    const staffNames = await fetchAdminNames(userIds);   // staff-only names (draft 23); a direct users select cannot read full_name
    nameMap = Object.fromEntries(Object.values(staffNames).map((u) => [u.id, u.full_name]));
  }

  return (data as any[]).map((row) => ({
    id: row.id,
    affiliate_id: row.affiliate_id,
    year: row.year,
    recipient_email: row.recipient_email,
    sent_at: row.sent_at,
    created_at: row.created_at,
    affiliate_code: row.affiliates?.affiliate_code || null,
    recipient_name: row.affiliates?.user_id ? nameMap[row.affiliates.user_id] || null : null,
  }));
}

export async function emailPayoutSummary(
  affiliateId: string,
  year: number
): Promise<EmailPayoutSummaryResult> {
  assertAffiliateProgramEnabled();
  if (!affiliateId) throw new Error('affiliateId is required');
  if (!Number.isFinite(year)) throw new Error('year is required');

  const { data, error } = await supabase.functions.invoke('send-affiliate-payout-summary', {
    body: { affiliateId, year },
  });
  if (error) throw new Error(error.message || 'Could not email summary');
  const payload = (data || {}) as { success?: boolean; sent?: boolean; recipient?: string; message?: string; sent_at?: string };
  if (payload.success === false) {
    throw new Error(payload.message || 'Could not email summary');
  }
  return {
    sent: !!payload.sent,
    recipient: payload.recipient,
    message: payload.message,
    sent_at: payload.sent_at,
  };
}

// The shared `buildPayoutSummaryHtml(affiliate, year, payouts)` used by the
// dashboard / PDF export already lives above. The scheduled
// `send-affiliate-yearly-summary` edge function inlines an equivalent
// template in Deno (it can't import the app's supabase client), so no extra
// wrapper is needed here.

export async function saveReferralCode(userId: string, code: string): Promise<void> {
  if (!AFFILIATE_PROGRAM_ENABLED) return;
  const trimmed = code.trim().toUpperCase();
  if (!trimmed) return;

  const { data: existingUser } = await fetchOwnUserRowIfSelf(userId);

  if (existingUser?.referred_by_code) return;

  const { data: affiliate } = await supabase
    .from('affiliates')
    .select('id, user_id')
    .eq('affiliate_code', trimmed)
    .single();

  if (!affiliate) return;
  if (affiliate.user_id === userId) return;

  await supabase
    .from('users')
    .update({ referred_by_code: trimmed })
    .eq('id', userId);
}
