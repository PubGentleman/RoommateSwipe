/**
 * One renter-card spec for phone and web (Legal review ~6:59 PM ET, §2; R5/R8).
 * - Host-facing surfaces never show occupation or age (or the "What I do" line).
 * - Renter-to-renter cards may show an optional "What I do" line that the renter writes and controls
 *   (users.what_i_do, migration 0970). It is never derived from `occupation`, never scored,
 *   never searched/filtered, and never sent to Pi (not in PI_ALLOWED_FIELDS).
 * Not a legal conclusion; Legal/counsel decide the final field list.
 */
export const WHAT_I_DO_MAX = 80;

/** Fields a renter sees on another renter's card (both platforms, same order). */
export const PEER_CARD_FIELDS = ['first_name', 'photo', 'neighborhood', 'budget', 'move_in', 'work_schedule', 'what_i_do', 'bio', 'interests', 'why_you_match'] as const;
/** Fields a host/agent/company sees about a renter. No age, occupation or what_i_do. */
export const HOST_CARD_FIELDS = ['first_initial', 'photo', 'neighborhood', 'budget', 'move_in', 'work_schedule', 'living_habits', 'adult_verified'] as const;
export const NEVER_ON_HOST_SURFACES = ['age', 'birthday', 'birthdate', 'occupation', 'what_i_do', 'gender', 'zodiac_sign'] as const;

/** The renter's own optional line, trimmed; empty → not shown. Reads ONLY what_i_do, never occupation. */
export function whatIDoLine(row: Record<string, any> | null | undefined): string | undefined {
  const p = row?.profile && typeof row.profile === 'object' ? row.profile : {};
  const raw = row?.what_i_do ?? p.what_i_do;
  if (typeof raw !== 'string') return undefined;
  const t = raw.replace(/\s+/g, ' ').trim();
  return t ? t.slice(0, WHAT_I_DO_MAX) : undefined;
}
