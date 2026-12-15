/**
 * Client switch for the matching-gaps build (see supabase/functions/_shared/matchingGapsFlags.ts).
 * Literal process.env read so Expo inlines it; only 'true' / 'false' are honored.
 */
import { MATCHING_GAPS_ENABLED as SHARED_DEFAULT, HOST_MATCH_ALERTS_ENABLED as SHARED_ALERTS_DEFAULT, flagFromEnv } from '../supabase/functions/_shared/matchingGapsFlags.ts';

export const MATCHING_GAPS_ENABLED: boolean = flagFromEnv(process.env.EXPO_PUBLIC_MATCHING_GAPS_ENABLED, SHARED_DEFAULT);

/** Shows the host "Strong renter matches" notification switch. Client override: EXPO_PUBLIC_HOST_MATCH_ALERTS_ENABLED=true. */
export const HOST_MATCH_ALERTS_ENABLED: boolean = flagFromEnv(process.env.EXPO_PUBLIC_HOST_MATCH_ALERTS_ENABLED, SHARED_ALERTS_DEFAULT);

/** The switch shows for hosts (role host, or a dual account in host mode) only while HOST_MATCH_ALERTS_ENABLED is on. */
export function showHostMatchAlertsPref(user: { role?: string | null; activeMode?: string | null } | null | undefined, enabled: boolean = HOST_MATCH_ALERTS_ENABLED): boolean {
  if (!enabled || !user) return false;
  return user.role === 'host' || user.activeMode === 'host';
}

/** Settings row for the switch (same copy on app and web). */
export const HOST_MATCH_ALERTS_PREF = {
  key: 'hostMatchAlerts',
  label: 'Strong renter matches',
  description: 'One daily summary when new renters look like a great fit for your listing',
} as const;

/** Columns added by draft 193. Stripped from every write while the flag is off, so this code can ship before the migration. */
export const MATCHING_GAPS_PROFILE_COLUMNS = ['budget_no_limit', 'lease_flexible'] as const;
export const MATCHING_GAPS_LISTING_COLUMNS = ['lease_terms_offered', 'ideal_renter_prefs'] as const;

/** Removes draft-193 columns from a write payload while the flag is off (returns the same object, mutated). */
export function stripMatchingGapsColumns<T extends Record<string, any>>(row: T, kind: 'profile' | 'listing', enabled: boolean = MATCHING_GAPS_ENABLED): T {
  if (enabled || !row) return row;
  const cols: readonly string[] = kind === 'profile' ? MATCHING_GAPS_PROFILE_COLUMNS : MATCHING_GAPS_LISTING_COLUMNS;
  for (const c of cols) delete (row as any)[c];
  return row;
}

/**
 * Adds the draft-193 renter columns to a `users` + embedded `profile:profiles(...)` select (host views), only while the flag is on.
 * Both columns are granted to authenticated by draft 193 (not private: a host may see "No budget limit" / "Flexible on lease").
 */
export function withGapsProfileColumns(select: string, enabled: boolean = MATCHING_GAPS_ENABLED): string {
  if (!enabled) return select;
  return select.replace(/profile:profiles\(([^)]*)\)/, (_m, cols) => `profile:profiles(${cols}, budget_no_limit, lease_flexible)`);
}
