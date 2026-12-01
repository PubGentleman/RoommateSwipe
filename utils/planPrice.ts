/**
 * Display prices for legacy plan ids, always taken from the single source of truth
 * (supabase/functions/_shared/pricing.ts). Use these instead of literal "$19.99"-style strings.
 */
import { PLANS, resolvePlanId, priceLabel, RENTER_PAID_PLANS_ENABLED, type AccountType, type PlanDef } from '../supabase/functions/_shared/pricing.ts';

export { RENTER_PAID_PLANS_ENABLED };

export function canonicalPlan(legacyId: string, type?: AccountType): PlanDef {
  return PLANS[resolvePlanId(legacyId, type)];
}
/** Monthly price in dollars (0 for free; 0 for contract-only). */
export function monthlyDollars(legacyId: string, type?: AccountType): number {
  return (canonicalPlan(legacyId, type).monthlyCents ?? 0) / 100;
}
/** Annual price in dollars (10 × monthly). */
export function annualDollars(legacyId: string, type?: AccountType): number {
  return (canonicalPlan(legacyId, type).annualCents ?? 0) / 100;
}
/** "$24.99/mo", "Free" or "Annual contract (quote)". */
export function monthlyPriceLabel(legacyId: string, type?: AccountType): string {
  return priceLabel(canonicalPlan(legacyId, type));
}
