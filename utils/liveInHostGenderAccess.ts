/**
 * Live-in host gender access (Errol, Dec 24 2026).
 *
 * A host may see and filter renters by gender ONLY when BOTH are true:
 *  1. the host's Settings toggle is ON (profiles.live_in_host_gender_opt_in, default false), AND
 *  2. the CURRENTLY SELECTED listing qualifies as a live-in room rental:
 *     host_lives_in === true, room / shared room, individual host (never agent / broker / company),
 *     and the not-publicly-assisted attestation is recorded.
 * The listing gate is the existing fair-housing gate (hostGenderPreferenceAllowed in housingRules.ts); it is not weakened.
 * Everyone else (non-resident hosts, agents, brokers, companies, whole-unit listings, live-in hosts with the toggle OFF)
 * gets no gender at all.
 */
import { hostGenderPreferenceAllowed, type ListingGateInput } from '../supabase/functions/_shared/matching/housingRules.ts';
import { normalizeSelfGender } from '../supabase/functions/_shared/matching/deck.ts';

export type HostViewer = { role?: string | null; hostType?: string | null; host_type?: string | null } | null | undefined;

/** Individual host account (not agent, broker or company). */
export function isIndividualHostAccount(viewer: HostViewer): boolean {
  if (!viewer || viewer.role !== 'host') return false;
  const ht = viewer.hostType ?? viewer.host_type ?? 'individual';
  return ht === 'individual';
}

export type ListingLike = Record<string, any> | null | undefined;

/** Listing-level live-in gate for the host who owns it. */
export function listingQualifiesForLiveInGender(listing: ListingLike, viewer: HostViewer): boolean {
  if (!listing || !isIndividualHostAccount(viewer)) return false;
  const roomType = listing.room_type ?? listing.roomType ?? null;
  const listingType = listing.listing_type ?? listing.listingType ?? null;
  // Whole-unit listings never qualify, whichever column says so.
  if (roomType === 'entire' || listingType === 'entire_apartment') return false;
  const input: ListingGateInput = {
    roomType: roomType ?? (listingType === 'room' ? 'room' : null),
    hostLivesIn: (listing.host_lives_in ?? listing.hostLivesIn) === true,
    hostType: 'individual',
    notPubliclyAssistedAttested: !!(listing.not_publicly_assisted_attested_at ?? listing.notPubliclyAssistedAttested),
  };
  return hostGenderPreferenceAllowed(input);
}

/** Settings toggle is shown only to an individual host with at least one qualifying live-in room listing. */
export function hostGenderSettingsToggleAvailable(viewer: HostViewer, listings: ListingLike[]): boolean {
  return isIndividualHostAccount(viewer) && (listings || []).some((l) => listingQualifiesForLiveInGender(l, viewer));
}

/** Gender display + filter chips on Browse renters / renter detail: Settings ON and the selected listing qualifies. */
export function liveInHostGenderActive(args: { viewer: HostViewer; settingsOptIn: unknown; selectedListing: ListingLike }): boolean {
  return args.settingsOptIn === true && listingQualifiesForLiveInGender(args.selectedListing, args.viewer);
}

export type HostGenderFilter = 'any' | 'woman' | 'man' | 'nonbinary';
export const HOST_GENDER_FILTER_CHIPS: ReadonlyArray<{ key: HostGenderFilter; label: string }> = [
  { key: 'any', label: 'Any' },
  { key: 'woman', label: 'Female' },
  { key: 'man', label: 'Male' },
  { key: 'nonbinary', label: 'Non-binary' },
];

/**
 * Filter renters by the chosen chip. 'any' keeps everyone. A specific choice keeps only renters whose shared gender matches;
 * blank, "Prefer not to say" and self-described values are skipped (same rule as the roommate preference).
 * When gender access is not active the filter is ignored completely.
 */
export function applyHostGenderFilter<T extends { genderLabel?: string | null }>(rows: T[], filter: HostGenderFilter, active: boolean): T[] {
  if (!active || filter === 'any') return rows;
  const want = filter === 'woman' ? 'Female' : filter === 'man' ? 'Male' : 'Non-binary';
  return rows.filter((r) => r.genderLabel === want);
}

/** Label for a gender value returned by the server for an eligible live-in host (null = show nothing). */
export function hostVisibleGenderLabel(gender: unknown): 'Female' | 'Male' | 'Non-binary' | null {
  const g = normalizeSelfGender(gender);
  return g === 'woman' ? 'Female' : g === 'man' ? 'Male' : g === 'nonbinary' ? 'Non-binary' : null;
}
