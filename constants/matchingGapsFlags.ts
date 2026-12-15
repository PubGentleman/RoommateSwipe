/**
 * Client switch for the matching-gaps build (see supabase/functions/_shared/matchingGapsFlags.ts).
 * Literal process.env read so Expo inlines it; only 'true' / 'false' are honored.
 */
import { MATCHING_GAPS_ENABLED as SHARED_DEFAULT, flagFromEnv } from '../supabase/functions/_shared/matchingGapsFlags.ts';

export const MATCHING_GAPS_ENABLED: boolean = flagFromEnv(process.env.EXPO_PUBLIC_MATCHING_GAPS_ENABLED, SHARED_DEFAULT);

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
