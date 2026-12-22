/**
 * Hosts with a roommate profile (Errol, Dec 14 2026: "yes" to the host roommate-profile switch).
 *
 * A host (users.role = 'host') who switches to renter mode can turn on "Show my roommate profile" (users.roommate_profile_visible,
 * draft 191, default false). While it is on they are a roommate candidate exactly like a renter: the Roommates deck, Pi matching,
 * group suggestions and the matching Edge Functions include them. Their own listing(s) are never suggested back to them.
 *
 * Pure helpers shared by the app and the Edge Functions (no imports, so Deno and the app bundle both load it).
 * Rollout switch: HOST_ROOMMATE_PROFILE_ENABLED in ./featureFlags.ts. While it is false nothing here changes any query
 * (role = 'renter' as before) and the switch is hidden, so this code can ship before draft 191 is applied.
 */

export type RoleRow = { role?: string | null; roommate_profile_visible?: boolean | null };

/** PostgREST filter for "renter, or host who opted in". Used with query.or(...). */
export const ROOMMATE_CANDIDATE_OR_FILTER = 'role.eq.renter,and(role.eq.host,roommate_profile_visible.is.true)';

/**
 * Restrict a users query to roommate candidates. With the switch on: renters plus opted-in hosts; off: renters only (old behavior).
 * Generic over the query builder so it works with supabase-js in the app and in Deno.
 */
export function applyRoommateCandidateRoles<Q>(query: Q, enabled: boolean): Q {
  const q = query as any;
  return (enabled ? q.or(ROOMMATE_CANDIDATE_OR_FILTER) : q.eq('role', 'renter')) as Q;
}

/** Same rule as ROOMMATE_CANDIDATE_OR_FILTER, for rows already in memory. */
export function isRoommateCandidateRole(row: RoleRow | null | undefined, enabled: boolean): boolean {
  if (!row) return false;
  if (row.role === 'renter') return true;
  return enabled && row.role === 'host' && row.roommate_profile_visible === true;
}

/**
 * The small "Also hosting" tag on a roommate card. Only hosts who opted in reach a roommate deck (the server filter), so a host
 * role on a deck row is enough; an explicit roommate_profile_visible = false always hides it.
 */
export function isAlsoHosting(row: RoleRow | null | undefined): boolean {
  return !!row && row.role === 'host' && row.roommate_profile_visible !== false;
}

/** Drop listings owned by any of these users (the viewer, or every member of a group). Rows without a host_id are kept. */
export function excludeOwnListings<T extends { host_id?: string | null; hostId?: string | null }>(listings: readonly T[], ownerIds: readonly (string | null | undefined)[]): T[] {
  const owners = new Set(ownerIds.filter((x): x is string => !!x));
  if (owners.size === 0) return [...listings];
  return listings.filter((l) => {
    const h = l.host_id ?? l.hostId;
    return !h || !owners.has(String(h));
  });
}

/** "Your listing already finds you roommates..." shows when any of the host's own non-archived listings says they live there. */
export const HOST_LIVES_IN_TIP = 'Your listing already finds you roommates. Turn this on only if you\'re also looking for a new place.';
export function shouldShowHostLivesInTip(listings: readonly { host_lives_in?: boolean | null; is_archived?: boolean | null }[]): boolean {
  return listings.some((l) => l.host_lives_in === true && l.is_archived !== true);
}

/** Listings the "Pause my listing" choice would pause: live ones only (active, not paused, not rented, not archived). */
export function liveListingIds(listings: readonly { id: string; is_active?: boolean | null; is_paused?: boolean | null; is_rented?: boolean | null; is_archived?: boolean | null }[]): string[] {
  return listings.filter((l) => l.is_active !== false && !l.is_paused && !l.is_rented && !l.is_archived).map((l) => l.id);
}

export type RoommateProfileStep = 'photo' | 'budget' | 'neighborhoods' | 'lifestyle';

/**
 * What the host still has to fill in before their roommate card can be shown. Mirrors what the deck needs to show and score a card:
 * at least one photo (the deck drops cards with none), a budget, where they want to live, and the lifestyle basics.
 * An empty array means complete.
 */
export function roommateProfileMissingSteps(profile: Record<string, any> | null | undefined, avatarUrl?: string | null): RoommateProfileStep[] {
  const p = profile || {};
  const out: RoommateProfileStep[] = [];
  const photos = Array.isArray(p.photos) ? p.photos.filter(Boolean) : [];
  if (photos.length === 0 && !avatarUrl) out.push('photo');
  // The native Apartment preferences screen saves the budget as budget_per_person_min / budget_per_person_max.
  const budgetSet = [p.budget_max, p.budget_min, p.budget_per_person_max, p.budget_per_person_min].some((v) => Number(v) > 0);
  if (!budgetSet) out.push('budget');
  const hoods = Array.isArray(p.preferred_neighborhoods) ? p.preferred_neighborhoods.filter(Boolean) : [];
  if (hoods.length === 0 && !p.neighborhood) out.push('neighborhoods');
  const lifestyleSet = [p.cleanliness, p.sleep_schedule, p.guest_policy, p.noise_tolerance].some((v) => v !== null && v !== undefined && v !== '');
  if (!lifestyleSet) out.push('lifestyle');
  return out;
}

/**
 * PAYWALL HOOK (renter plans branch, RENTER_PAYWALL_ENABLED, OFF): an opted-in host counts as a renter for every roommate gate
 * (swiping and matching, roommate 1:1 chats, groups, Pi, phone/email sharing). Their host plan does not cover those features.
 * The paywall's roommate-gate check should call this instead of testing role === 'renter'. Renter-to-host contact is never gated.
 */
export function countsAsRenterForRoommateGates(user: { role?: string | null; roommateProfileVisible?: boolean | null; roommate_profile_visible?: boolean | null } | null | undefined): boolean {
  if (!user) return false;
  if (user.role === 'renter') return true;
  return user.role === 'host' && (user.roommateProfileVisible === true || user.roommate_profile_visible === true);
}

/** Edge Functions: the shared constant, or HOST_ROOMMATE_PROFILE_ENABLED=true in the function's env (for a staged rollout). */
export function hostRoommateServerEnabled(constant: boolean, envValue?: string | null): boolean {
  return constant === true || String(envValue ?? '').trim().toLowerCase() === 'true';
}

/** True when a Postgres / PostgREST error says a column or function does not exist yet (draft 191 not applied). */
export function isNotAppliedYetError(err: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!err) return false;
  return err.code === '42703' || err.code === 'PGRST202' || err.code === '42883' || /roommate_profile_visible|set_my_roommate_profile_visible/.test(String(err.message || ''));
}
