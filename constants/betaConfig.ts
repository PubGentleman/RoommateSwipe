export const BETA_MODE = true;

/**
 * Beta behavior (pricing change, Nov 30 2026 ~5:59 PM ET):
 *  - Renters: always free; in beta they keep every renter feature at $0 (no paid renter plans exist).
 *  - Hosts/agents/companies: beta NO LONGER silently upgrades everyone to Business. Each account
 *    keeps its own tier's limits at $0, with every per-event charge zeroed (see planLimits.ts).
 *    An explicit, labeled beta upgrade can be granted per account (users.beta_plan_override) —
 *    never implicitly.
 */
export function isBetaUnlocked(): boolean {
  return BETA_MODE;
}

export function effectiveRenterPlan(actualPlan: string): string {
  if (BETA_MODE) return 'elite';
  return actualPlan;
}

export function effectiveHostPlan(actualPlan: string, explicitBetaOverride?: string | null): string {
  if (BETA_MODE && explicitBetaOverride) return explicitBetaOverride;
  return actualPlan;
}

export function isAtLeastPlan(
  actualPlan: string | undefined | null,
  requiredPlan: 'plus' | 'elite' | 'starter' | 'pro' | 'business',
): boolean {
  const renterOrder: Record<string, number> = { basic: 0, free: 0, plus: 1, elite: 2 };
  const hostOrder: Record<string, number> = { free: 0, none: 0, starter: 1, pro: 2, business: 3 };

  const p = actualPlan || 'free';
  if (requiredPlan in renterOrder) {
    // Renter features are never paywalled in beta (renters are free).
    if (BETA_MODE) return true;
    return (renterOrder[p] ?? 0) >= (renterOrder[requiredPlan] ?? 0);
  }
  return (hostOrder[p.replace(/^(agent_|company_|host_)/, '')] ?? 0) >= (hostOrder[requiredPlan] ?? 0);
}
