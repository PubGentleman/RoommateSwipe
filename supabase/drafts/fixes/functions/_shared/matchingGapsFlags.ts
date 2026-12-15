/**
 * Host-to-renter matching gaps (Errol approved the build Dec 15 2026; preview branch matching-gaps-1215, draft 193 NOT applied).
 * Kept in its own file (not featureFlags.ts) so it can merge next to the other Dec 14-15 branches without conflicts.
 *
 * MATCHING_GAPS_ENABLED       default FALSE until draft 193 is applied in production. While false:
 *                             - the new renter "Your move" step / section and the host "Lease terms offered" + "Ideal renter" fields are hidden;
 *                             - no query selects or writes the new columns (profiles.budget_no_limit, profiles.lease_flexible,
 *                               listings.lease_terms_offered, listings.ideal_renter_prefs);
 *                             - the pets fixes, move-in closeness and the Pi host matchmaker ranking still run (they only read live columns).
 *                             Client override: EXPO_PUBLIC_MATCHING_GAPS_ENABLED=true. Edge Function override: env MATCHING_GAPS_ENABLED=true.
 * HOST_MATCH_ALERTS_ENABLED   default FALSE. notify-host-match-alerts returns early while false (env HOST_MATCH_ALERTS_ENABLED=true turns it on).
 *                             Needs draft 193 (host_match_alert_digests / host_match_alert_seen) and a cron schedule, neither created.
 */
export const MATCHING_GAPS_ENABLED = false;
export const HOST_MATCH_ALERTS_ENABLED = false;

/** A renter counts as a "high match" for a listing at or above this host-side fit score (0-100). */
export const HOST_MATCH_ALERT_MIN_SCORE = 80;
/** At most one digest per listing per this many hours (also enforced by the digest table's primary key per day). */
export const HOST_MATCH_ALERT_INTERVAL_HOURS = 24;

/** 'true' / 'false' (any case) override the default; anything else keeps it. Same rule as constants/noLicenseFlags.ts. */
export function flagFromEnv(envValue: string | undefined | null, dflt: boolean): boolean {
  const v = typeof envValue === 'string' ? envValue.trim().toLowerCase() : '';
  if (v === 'true' || v === '1' || v === 'yes' || v === 'on') return true;
  if (v === 'false' || v === '0' || v === 'no' || v === 'off') return false;
  return dflt;
}
