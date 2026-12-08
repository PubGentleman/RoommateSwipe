/**
 * Host plan price text for the phone, always computed from the canonical tiers
 * (constants/hostPlansByType.ts <- supabase/functions/_shared/pricing.ts). Pure functions, unit tested.
 * Fixes (Dec 8 2026): the annual card re-multiplied a rounded per-month number ($20.83 x 12 = "$249.96/yr" instead of $249.90),
 * and the confirm sheet always said "charged $X today" with the monthly price whatever billing tab was chosen.
 */
import type { PurchaseConfig } from '../constants/purchaseConfig';

export type BillingCycle = 'monthly' | '3month' | 'annual';
export interface TierPrices { monthlyPrice: number; threeMonthPrice: number; annualPrice: number }

const cents = (n: number) => Math.round(n * 100);
/** "24.99", "149" (whole dollars keep no decimals), "1,099.90". */
export function fmtDollars(n: number): string {
  const whole = cents(n) % 100 === 0;
  return n.toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
}

/** What is charged each billing period, in dollars (exact, never re-multiplied from a rounded number). */
export function billedTotal(t: TierPrices, cycle: BillingCycle): number {
  if (cycle === '3month') return t.threeMonthPrice > 0 ? t.threeMonthPrice : t.monthlyPrice * 3;
  if (cycle === 'annual') return t.annualPrice > 0 ? t.annualPrice : t.monthlyPrice * 10;
  return t.monthlyPrice;
}

/** Per-month equivalent (rounded to cents) for the big number on the card. */
export function perMonth(t: TierPrices, cycle: BillingCycle): number {
  const total = billedTotal(t, cycle);
  const months = cycle === '3month' ? 3 : cycle === 'annual' ? 12 : 1;
  return Math.round((total / months) * 100) / 100;
}

/** Line under the price on a plan card. Empty for monthly. */
export function billedLine(t: TierPrices, cycle: BillingCycle): string {
  if (cycle === 'monthly') return '';
  const total = billedTotal(t, cycle);
  return cycle === '3month'
    ? `Billed $${fmtDollars(total)} every 3 months`
    : `Billed $${fmtDollars(total)}/yr (2 months free)`;
}

/** Savings vs paying monthly, as a whole percent (0 = no saving: show no badge). */
export function savingsPercent(t: TierPrices, cycle: '3month' | 'annual'): number {
  const full = t.monthlyPrice * (cycle === '3month' ? 3 : 12);
  const actual = billedTotal(t, cycle);
  if (full <= 0 || actual <= 0 || actual >= full) return 0;
  return Math.round(((full - actual) / full) * 100);
}

/** Confirm-sheet config for the billing tab the host actually picked. */
export function configForCycle(base: PurchaseConfig, t: TierPrices, cycle: BillingCycle): PurchaseConfig {
  if (!base || cycle === 'monthly') return base;
  const total = fmtDollars(billedTotal(t, cycle));
  const mo = fmtDollars(perMonth(t, cycle));
  return cycle === '3month'
    ? { ...base, price: `$${total}`, priceNote: `every 3 months ($${mo}/mo)`, disclaimer: `You will be charged $${total} today and every 3 months after.\nCancel anytime in Account Settings.` }
    : { ...base, price: `$${total}`, priceNote: `per year ($${mo}/mo, 2 months free)`, disclaimer: `You will be charged $${total} today and yearly after.\nCancel anytime in Account Settings.` };
}
