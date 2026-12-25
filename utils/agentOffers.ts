/**
 * Strict opt-in check for renter `accept_agent_offers`.
 *
 * DB default and client fallbacks are `false` (no backfill on legacy rows).
 * Missing, null, undefined, or false values are excluded — only explicit `true` opts in.
 */
export function acceptsAgentOffers(value: unknown): boolean {
  return value === true;
}

/** Filters raw DB user rows to those with explicit `accept_agent_offers === true`. */
export function filterAcceptingAgentOffers<T extends { accept_agent_offers?: unknown }>(
  rows: readonly T[] | null | undefined,
): T[] {
  return (rows || []).filter((row) => row != null && acceptsAgentOffers(row.accept_agent_offers));
}

/** Filters mapped renter objects to those with explicit `acceptAgentOffers === true`. */
export function filterEligibleAgentRenters<T extends { acceptAgentOffers?: unknown }>(
  renters: readonly T[] | null | undefined,
): T[] {
  return (renters || []).filter((renter) => renter != null && acceptsAgentOffers(renter.acceptAgentOffers));
}
