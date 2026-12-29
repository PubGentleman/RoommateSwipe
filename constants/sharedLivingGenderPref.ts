/**
 * Shared-living optional gender preference (Errol Brown, Dec 29 2026; Legal wording).
 * Applies ONLY to:
 *   1. Renters choosing roommates (roommate search & filters, renter-to-renter matching, and groups) — private, never shown on a profile.
 *   2. Live-in hosts renting a room in a home they live in and share (listing_type = 'room_in_host_home' AND live_in_attested = true).
 *
 * NEVER shown on whole-unit listings, separate apartments (including in the host's own two-family house),
 * non-live-in host listings or decks, Apartment Detail for those listings, general listing search/sort, ads/marketing, or AI payloads.
 */

export const SHARED_LIVING_CORAL = '#FF5A4A';

export type SharedLivingGenderChipKey = 'woman' | 'man' | 'nonbinary';

export type CanonicalGenderPreference =
  | 'any'
  | 'female_only'
  | 'male_only'
  | 'nonbinary_only'
  | 'women_and_nonbinary'
  | 'men_and_nonbinary'
  | 'women_and_men'
  | 'same_gender';

export const RENTER_GENDER_PREF_LABEL = 'Roommate gender preference (optional)';

export const RENTER_GENDER_PREF_HELPER =
  "Applies only to roommates and to rooms in a home where the host lives. If you choose a preference, you won't see people who haven't shared a gender, and they won't see you. Gender is self-reported, and we don't verify it. Skipping means no preference.";

export const GENDER_PREF_CHIP_LABELS: Record<'any' | SharedLivingGenderChipKey, string> = {
  any: 'Open to anyone',
  woman: 'Women',
  man: 'Men',
  nonbinary: 'Nonbinary people',
};

export function getGenderPrefChips(nonbinaryEnabled: boolean): ReadonlyArray<{ key: 'any' | SharedLivingGenderChipKey; label: string }> {
  const base: Array<{ key: 'any' | SharedLivingGenderChipKey; label: string }> = [
    { key: 'any', label: GENDER_PREF_CHIP_LABELS.any },
    { key: 'woman', label: GENDER_PREF_CHIP_LABELS.woman },
    { key: 'man', label: GENDER_PREF_CHIP_LABELS.man },
  ];
  if (nonbinaryEnabled) {
    base.push({ key: 'nonbinary', label: GENDER_PREF_CHIP_LABELS.nonbinary });
  }
  return base;
}

export const LISTING_TYPE_ROOM_IN_HOST_HOME = 'room_in_host_home' as const;
export const LISTING_TYPE_ROOM_IN_HOST_HOME_LABEL = 'Room in a home I live in';

export const HOST_SHARED_HOME_PREF_SECTION = 'Shared home preference (optional)';

export const LIVE_IN_ATTESTATION_VERSION = '2026-12-29.v1';

export const LIVE_IN_ATTESTATION_TEXT =
  "I live in this home, and the room shares a kitchen, bathroom or other living space with me. This isn't publicly assisted housing, such as NYCHA, Mitchell-Lama or a building with a tax exemption like 421-a.";

export const HOST_SHARED_HOME_PREF_HELPER =
  "Allowed only because you share your home. You can't state a preference about anything else, such as age, race, religion, family, disability or source of income.";

export const HOST_SHARED_HOME_FOOTNOTE =
  'The host lives here and shares the home. Gender preferences are allowed only for shared homes.';

export const REPORT_REASON_HOST_NOT_LIVE_IN = 'host_does_not_live_here';

/** Decode a canonical DB preference string into the selected multi-select chip keys. Empty array means 'Open to anyone'. */
export function decodeGenderPrefToChips(pref: string | null | undefined, nonbinaryEnabled = true): SharedLivingGenderChipKey[] {
  const p = String(pref ?? 'any').trim().toLowerCase();
  let chips: SharedLivingGenderChipKey[] = [];
  if (p === 'female_only') chips = ['woman'];
  else if (p === 'male_only') chips = ['man'];
  else if (p === 'nonbinary_only') chips = ['nonbinary'];
  else if (p === 'women_and_nonbinary') chips = ['woman', 'nonbinary'];
  else if (p === 'men_and_nonbinary') chips = ['man', 'nonbinary'];
  else if (p === 'women_and_men') chips = ['woman', 'man'];
  if (!nonbinaryEnabled) {
    chips = chips.filter((c) => c !== 'nonbinary');
  }
  return chips;
}

/** Encode selected multi-select chip keys into a canonical DB preference string. */
export function encodeChipsToGenderPref(
  chips: readonly SharedLivingGenderChipKey[],
  nonbinaryEnabled = true,
): Exclude<CanonicalGenderPreference, 'same_gender'> {
  const set = new Set(nonbinaryEnabled ? chips : chips.filter((c) => c !== 'nonbinary'));
  const w = set.has('woman');
  const m = set.has('man');
  const nb = nonbinaryEnabled && set.has('nonbinary');

  if (!w && !m && !nb) return 'any';
  if (nonbinaryEnabled && w && m && nb) return 'any';
  if (!nonbinaryEnabled && w && m) return 'any';

  if (w && nb) return 'women_and_nonbinary';
  if (m && nb) return 'men_and_nonbinary';
  if (w && m) return 'women_and_men';
  if (w) return 'female_only';
  if (m) return 'male_only';
  if (nb) return 'nonbinary_only';
  return 'any';
}

/** Toggle one chip key ('any' resets to 'any'). */
export function toggleGenderPrefChip(
  currentPref: string | null | undefined,
  tapped: 'any' | SharedLivingGenderChipKey,
  nonbinaryEnabled = true,
): Exclude<CanonicalGenderPreference, 'same_gender'> {
  if (tapped === 'any') return 'any';
  const cur = new Set(decodeGenderPrefToChips(currentPref, nonbinaryEnabled));
  if (cur.has(tapped)) cur.delete(tapped);
  else cur.add(tapped);
  return encodeChipsToGenderPref([...cur], nonbinaryEnabled);
}

/** The UI offers exactly one preference. Previously stored multi-select values remain valid in the database. */
export function selectSingleGenderPrefChip(
  tapped: 'any' | SharedLivingGenderChipKey,
  nonbinaryEnabled = true,
): 'any' | 'female_only' | 'male_only' | 'nonbinary_only' {
  if (tapped === 'woman') return 'female_only';
  if (tapped === 'man') return 'male_only';
  if (tapped === 'nonbinary' && nonbinaryEnabled) return 'nonbinary_only';
  return 'any';
}

/** Human-readable label for a canonical preference (null when 'any'). */
export function formatGenderPrefSelection(pref: string | null | undefined, nonbinaryEnabled = true): string | null {
  const chips = decodeGenderPrefToChips(pref, nonbinaryEnabled);
  if (chips.length === 0) return null;
  const order: SharedLivingGenderChipKey[] = ['woman', 'man', 'nonbinary'];
  const labels = order.filter((k) => chips.includes(k)).map((k) => GENDER_PREF_CHIP_LABELS[k]);
  return labels.length > 0 ? labels.join(', ') : null;
}

/**
 * Public chip shown ONLY on an eligible attested live-in shared-home listing.
 * Example: "Shared home · Host's preference: Women"
 * Returns null if the listing does not qualify or has no preference ('any').
 */
export function formatSharedHomePreferenceChip(args: {
  listingType?: string | null;
  liveInAttested?: boolean | null;
  hostLivesIn?: boolean | null;
  liveInPrefSuspended?: boolean | null;
  preferredTenantGender?: string | null;
  nonbinaryEnabled?: boolean;
}): string | null {
  if (
    (args.listingType !== LISTING_TYPE_ROOM_IN_HOST_HOME && args.listingType !== 'room') ||
    args.liveInAttested !== true ||
    args.hostLivesIn !== true ||
    args.liveInPrefSuspended === true
  ) {
    return null;
  }
  const chosen = formatGenderPrefSelection(args.preferredTenantGender, args.nonbinaryEnabled ?? true);
  if (!chosen) return null;
  return `Shared home · Host's preference: ${chosen}`;
}

/** Client-side check matching the server trigger: an attested live-in room, stored as room_in_host_home or room. */
export function isEligibleSharedHomeListing(listing: Record<string, any> | null | undefined): boolean {
  if (!listing) return false;
  const lt = listing.listing_type ?? listing.listingType ?? null;
  const attested = (listing.live_in_attested ?? listing.liveInAttested) === true;
  const livesIn = (listing.host_lives_in ?? listing.hostLivesIn) === true;
  const suspended = (listing.live_in_pref_suspended ?? listing.liveInPrefSuspended) === true;
  return (lt === LISTING_TYPE_ROOM_IN_HOST_HOME || lt === 'room') && attested && livesIn && !suspended;
}
