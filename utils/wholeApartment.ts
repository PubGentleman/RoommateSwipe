/**
 * Whole-apartment renters (Errol, Dec 7 2026 11:37 PM ET "fix everything whole apartment flow").
 *
 * Pure helpers, no React, no network, shared by the web and the phone:
 *  - who is a whole-apartment renter, and which tabs they get
 *  - pets as has-pet FACTS (has_dogs | has_cats | has_both | has_other | no_pets), with old attitude values mapped safely
 *  - a listing's effective pet policy (a silent 'no_pets' default never overrides a Pet-friendly amenity)
 *  - must-haves mapped to amenities listings already have
 *  - Explore filtering/sorting for whole units, and inquiry status labels
 *
 * Fair housing: nothing here reads or asks about gender, religion, race, age or any other protected trait. The
 * service/support animal flag is NOT a pet and is never used in a filter, a score or anything a host sees.
 */

export type WholeTab = 'Explore' | 'Saved' | 'Inquiries' | 'Messages' | 'Profile';

/** Who counts as a whole-apartment renter: picked "Entire apartment" at sign-up, or a solo / partner search set to whole units. */
export function isWholeApartmentRenter(searchType?: string | null, listingPref?: string | null): boolean {
  if (searchType === 'entire_apartment') return true;
  if ((searchType === 'solo' || searchType === 'with_partner') && listingPref === 'entire_apartment') return true;
  return false;
}

/** Same, from a profileData / profile row object OR a full auth user object wrapping profileData. */
export function isWholeRenterProfile(p: any): boolean {
  const pd = p?.profileData;
  return isWholeApartmentRenter(
    pd?.apartment_search_type ?? p?.apartment_search_type ?? null,
    pd?.listing_type_preference ?? p?.listing_type_preference ?? null,
  );
}

/** True when the renter picked "A place with my group" (pre-formed group looking for a whole apartment). */
export function isGroupSeekerProfile(p: any): boolean {
  const pd = p?.profileData;
  const st = pd?.apartment_search_type ?? p?.apartment_search_type ?? null;
  return st === 'have_group';
}

/** True for either whole-apartment or pre-formed group seekers (no random roommate auto-matching, whole units only). */
export function isWholeOrGroupRenterProfile(p: any): boolean {
  return isWholeRenterProfile(p) || isGroupSeekerProfile(p);
}

/**
 * Solo whole-apartment mode (CTO-159, Errol Dec 27 2026): looking for a whole apartment for just themselves
 * (apartment_search_type 'entire_apartment', or solo / partner set to whole units). Group features (Groups tab,
 * group cards, group shortlist, roommate prompts) are hidden here. A whole-apartment search WITH a group
 * ('have_group', group size 2+) is NOT solo and keeps its Groups tab and group tools.
 */
export function isSoloWholeApartmentMode(p: any): boolean {
  if (!p) return false;
  return isWholeRenterProfile(p) && !isGroupSeekerProfile(p);
}

/** Single source of truth for showing Groups tabs, group CTAs and group/roommate widgets to a renter. */
export function shouldShowGroupFeatures(p: any): boolean {
  return !isSoloWholeApartmentMode(p);
}

/** Bedrooms needed, asked under "Find a whole apartment". Fair Housing: asks about the apartment, never about who is moving in. */
export type BedroomChoice = 1 | 2 | 3 | 4;
export const BEDROOM_CHOICES: { value: BedroomChoice; label: string }[] = [
  { value: 1, label: 'Studio / 1BR' },
  { value: 2, label: '2BR' },
  { value: 3, label: '3BR' },
  { value: 4, label: '4+ BR' },
];

/** "Applying with a group on Rhome?" under "Find a whole apartment". Default: searching on my own. */
export type WholeApartmentGroupChoice = 'on_my_own' | 'with_group';
export const WHOLE_APARTMENT_GROUP_CHOICES: { value: WholeApartmentGroupChoice; label: string }[] = [
  { value: 'on_my_own', label: 'Searching on my own' },
  { value: 'with_group', label: 'Team up with a group' },
];

/**
 * Whole-apartment answer -> stored intent (Errol, Dec 27 2026: couples and families searching on their own must not be
 * routed into group tools, and the app never asks about spouse, kids or family).
 * Searching on my own (default): apartment_search_type 'entire_apartment' (no Groups / roommate features).
 * Team up with a group: apartment_search_type 'have_group' (keeps Groups and group tools).
 * Bedrooms needed is saved as desired_bedrooms (1 = Studio / 1BR, 4 = 4+ BR) and never implies a group.
 */
export function wholeApartmentIntent(bedrooms: BedroomChoice | null, group: WholeApartmentGroupChoice = 'on_my_own'): {
  apartment_search_type: 'entire_apartment' | 'have_group';
  listing_type_preference: 'entire_apartment';
  desired_bedrooms?: number;
} {
  const base = {
    apartment_search_type: (group === 'with_group' ? 'have_group' : 'entire_apartment') as 'entire_apartment' | 'have_group',
    listing_type_preference: 'entire_apartment' as const,
  };
  return bedrooms == null ? base : { ...base, desired_bedrooms: bedrooms };
}

/** Phone tab bar for a whole-apartment renter (no Roommates, no Groups). */
export const WHOLE_RENTER_TABS: readonly WholeTab[] = ['Explore', 'Saved', 'Inquiries', 'Messages', 'Profile'];

/** Web sidebar for a whole-apartment renter. */
export const WHOLE_RENTER_WEB_NAV = [
  { key: 'WebDiscover', label: 'Discover' },
  { key: 'WebAIAssistant', label: 'Pi Daily Feed' },
  { key: 'WebSavedListings', label: 'Saved' },
  { key: 'WebMyApartments', label: 'My apartments' },
  { key: 'WebMessages', label: 'Messages' },
  { key: 'WebProfile', label: 'Profile' },
] as const;

/** Routes a whole-apartment renter doesn't see in their menus (still reachable if they switch type). */
export const WHOLE_RENTER_HIDDEN_WEB = ['WebRoommates', 'WebGroups', 'WebMyGroup', 'WebOpenGroups', 'WebGroupSwipe', 'WebApartmentGroup',
  'WebInviteRoommates', 'WebMatchesList', 'WebMatchPriorities', 'WebPiAutoMatchSettings', 'WebWhoLikedMe', 'WebLifestyleQuestions', 'WebMyInterests'];

/* ---------------------------------------------------------------- search type switch (Settings) ---------------- */
export type SearchChoice = 'entire_apartment' | 'with_roommates' | 'have_group';
export const SEARCH_CHOICES: { key: SearchChoice; label: string; desc: string }[] = [
  { key: 'entire_apartment', label: 'A whole apartment', desc: 'For me or my household. Explore shows whole units only.' },
  { key: 'with_roommates', label: 'A room with roommates', desc: 'Brings back the Roommates and Groups tabs.' },
  { key: 'have_group', label: 'A place with my group', desc: 'Brings back Groups and My Group.' },
];
/** The profile/user fields to write when the renter switches type. */
export function searchTypeUpdate(choice: SearchChoice): { apartment_search_type: SearchChoice; listing_type_preference: 'entire_apartment' | 'room' } {
  return { apartment_search_type: choice, listing_type_preference: choice === 'with_roommates' ? 'room' : 'entire_apartment' };
}
export function currentSearchChoice(searchType?: string | null, listingPref?: string | null): SearchChoice | null {
  if (isWholeApartmentRenter(searchType, listingPref)) return 'entire_apartment';
  if (searchType === 'have_group') return 'have_group';
  if (searchType === 'with_roommates' || listingPref === 'room') return 'with_roommates';
  return null;
}

/* ---------------------------------------------------------------- pets ------------------------------------------ */
export interface PetsChoice { dog: boolean; cat: boolean; other: boolean; none: boolean }

/** Has-pet FACT for profiles.pets. Returns null when nothing was picked (don't invent an answer). */
export function petsValueFor(c: PetsChoice): 'has_dogs' | 'has_cats' | 'has_both' | 'has_other' | 'no_pets' | null {
  if (c.dog && c.cat) return 'has_both';
  if (c.dog) return 'has_dogs';
  if (c.cat) return 'has_cats';
  if (c.other) return 'has_other';
  if (c.none) return 'no_pets';
  return null;
}
/** profiles.pet_type detail (comma list) so "dog + other" isn't lost. null when no pets / unknown. */
export function petTypeFor(c: PetsChoice): string | null {
  const kinds = [c.dog ? 'dog' : null, c.cat ? 'cat' : null, c.other ? 'other' : null].filter(Boolean);
  return kinds.length ? kinds.join(',') : null;
}

/**
 * Read a stored pets value back as has-pet facts. Old ATTITUDE values ('ok', 'none', 'pet_friendly', 'open_to_pets',
 * 'have_pets' without a kind) are mapped safely: we never turn "pets OK" into "has a dog", and "none" (= did not tick
 * "Pets ok" on the old web form) is NOT read as "has no pets". Unknown stays unknown.
 */
export function petsChoiceFrom(pets?: string | null, petType?: string | null): PetsChoice {
  const v = String(pets ?? '').toLowerCase();
  const kinds = String(petType ?? '').toLowerCase().split(',').map((s) => s.trim());
  const c: PetsChoice = { dog: false, cat: false, other: false, none: false };
  if (v === 'has_dogs') c.dog = true;
  else if (v === 'has_cats') c.cat = true;
  else if (v === 'has_both') { c.dog = true; c.cat = true; }
  else if (v === 'has_other') c.other = true;
  else if (v === 'no_pets') c.none = true;
  if (v.startsWith('has_')) { if (kinds.includes('dog')) c.dog = true; if (kinds.includes('cat')) c.cat = true; if (kinds.includes('other')) c.other = true; }
  return c;
}
export function petsLabel(pets?: string | null, petType?: string | null): string | null {
  const c = petsChoiceFrom(pets, petType);
  const k = [c.dog ? 'Dog' : null, c.cat ? 'Cat' : null, c.other ? 'Other pet' : null].filter(Boolean) as string[];
  if (k.length) return k.join(', ');
  return c.none ? 'No pets' : null;
}

/* ---------------------------------------------------------------- listing pet policy ---------------------------- */
const POLICY_ALLOWED = ['all_pets', 'cats_and_dogs', 'cats_only', 'dogs_only'];
const isPetFriendlyAmenity = (a: any) => { const s = String(a ?? '').toLowerCase(); return /pet/.test(s) && !/no.?pet/.test(s); };

/**
 * The listing's real pet policy. A stored 'no_pets' used to be the column default (the web form never wrote it), so a
 * Pet-friendly amenity wins over it: 'pets_ok' = pets allowed, kinds not specified. null = the listing doesn't say.
 */
export function effectivePetPolicy(policy?: string | null, amenities?: readonly any[] | null):
  'all_pets' | 'cats_and_dogs' | 'cats_only' | 'dogs_only' | 'pets_ok' | 'no_pets' | null {
  const p = String(policy ?? '').toLowerCase();
  if (POLICY_ALLOWED.includes(p)) return p as any;
  if ((amenities ?? []).some(isPetFriendlyAmenity)) return 'pets_ok';
  if (p === 'no_pets') return 'no_pets';
  return null;
}
/** For the "Pet Friendly" chip: any real allowed policy or a Pet-friendly amenity. */
export function listingAllowsPets(policy?: string | null, amenities?: readonly any[] | null): boolean {
  const e = effectivePetPolicy(policy, amenities);
  return e !== null && e !== 'no_pets';
}
/** Does this listing take this renter's pets? true / false / null (unknown). Renters with no pets always fit. */
export function petsFit(c: PetsChoice, policy?: string | null, amenities?: readonly any[] | null): boolean | null {
  if (!c.dog && !c.cat && !c.other) return true;
  const e = effectivePetPolicy(policy, amenities);
  if (e === null) return null;
  if (e === 'no_pets') return false;
  if (e === 'all_pets') return true;
  if (e === 'pets_ok') return c.other ? null : true;
  if (c.other) return null;
  if (e === 'cats_and_dogs') return true;
  if (e === 'cats_only') return !c.dog;
  if (e === 'dogs_only') return !c.cat;
  return null;
}
export const PET_POLICY_LABELS: Record<string, string> = {
  all_pets: 'All pets OK', cats_and_dogs: 'Cats and dogs OK', cats_only: 'Cats only', dogs_only: 'Dogs only', pets_ok: 'Pet-friendly', no_pets: 'No pets',
};

/* ---------------------------------------------------------------- must-haves ------------------------------------ */
/** Must-haves we can actually check, each mapped to amenity ids listings already store (constants/amenities.ts). */
export const MUST_HAVES: { key: string; label: string; ids: string[]; words: RegExp }[] = [
  { key: 'laundry', label: 'Laundry', ids: ['in_unit_laundry', 'in_building_laundry', 'washer_dryer_hookup', 'laundry_on_floor'], words: /laundry|washer/i },
  { key: 'elevator', label: 'Elevator', ids: ['elevator'], words: /elevator/i },
  { key: 'doorman', label: 'Doorman', ids: ['doorman'], words: /(?<!virtual[\s_-]*)doorman/i },
  { key: 'virtual_doorman', label: 'Virtual Doorman', ids: ['virtual_doorman'], words: /virtual[\s_-]*doorman/i },
  { key: 'outdoor', label: 'Outdoor space', ids: ['balcony', 'patio', 'rooftop'], words: /balcony|patio|roof|terrace|backyard|outdoor|yard/i },
  { key: 'dishwasher', label: 'Dishwasher', ids: ['dishwasher'], words: /dishwasher/i },
];
export const MUST_HAVE_KEYS = MUST_HAVES.map((m) => m.key);

export function listingHasMustHave(key: string, amenities?: readonly any[] | null): boolean {
  const m = MUST_HAVES.find((x) => x.key === key);
  if (!m) return false;
  return (amenities ?? []).some((a) => {
    const s = String(a ?? '');
    const id = s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    return m.ids.includes(id) || m.words.test(s);
  });
}
/** Which of the renter's must-haves the listing has / lacks. Unknown keys are ignored. */
export function mustHaveCheck(keys: readonly string[] | null | undefined, amenities?: readonly any[] | null): { has: string[]; missing: string[] } {
  const has: string[] = []; const missing: string[] = [];
  for (const k of keys ?? []) {
    const m = MUST_HAVES.find((x) => x.key === k);
    if (!m) continue;
    (listingHasMustHave(k, amenities) ? has : missing).push(m.label);
  }
  return { has, missing };
}

/* ---------------------------------------------------------------- Explore --------------------------------------- */
const WHOLE_ROOM_TYPES = ['entire', 'entire_unit', 'entire_apartment', 'entire_place', 'entire place', 'apartment', 'whole', 'studio'];
const ROOM_ROOM_TYPES = ['private', 'private_room', 'room', 'shared', 'shared_room'];
/** Same rule as utils/apartmentFit listingKindOf and the server (private.apt_is_whole). */
export function isWholeUnit(l: { roomType?: string | null; room_type?: string | null; roomTypeRaw?: string | null; listingType?: string | null; listing_type?: string | null }): boolean {
  const rt = String(l.roomTypeRaw ?? l.room_type ?? l.roomType ?? '').trim().toLowerCase();
  if (WHOLE_ROOM_TYPES.includes(rt)) return true;
  if (ROOM_ROOM_TYPES.includes(rt)) return false;
  const lt = String(l.listing_type ?? l.listingType ?? '').trim().toLowerCase();
  return lt === 'entire_apartment' || lt === 'entire';
}

/** 'Bed-Stuy' / 'bed_stuy' / 'Bed Stuy' compare equal (same rule as utils/apartmentFit). */
export const areaKey = (s: any) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

export interface WholeFilters {
  budgetMax?: number | null;
  /** Minimum bedrooms (0 = studio or bigger). null = any. */
  minBedrooms?: number | null;
  /** Neighborhood names (case-insensitive). Empty = any. */
  areas?: string[];
  /** Only places that take the renter's pets. */
  petsOk?: boolean;
  pets?: PetsChoice | null;
  /** Show rooms too (off by default for whole renters). */
  includeRooms?: boolean;
}
export interface WholeListingFacts {
  rent?: number | null; price?: number | null; bedrooms?: number | null; neighborhood?: string | null;
  petPolicy?: string | null; pet_policy?: string | null; amenities?: any[] | null; amenityIds?: any[] | null;
  roomType?: string | null; room_type?: string | null; roomTypeRaw?: string | null; listingType?: string | null; listing_type?: string | null;
}
export function passesWholeFilters(l: WholeListingFacts, f: WholeFilters): boolean {
  if (!f.includeRooms && !isWholeUnit(l)) return false;
  const rent = Number(l.rent ?? l.price);
  if (f.budgetMax && Number.isFinite(rent) && rent > 0 && rent > f.budgetMax) return false;
  if (f.minBedrooms != null && f.minBedrooms > 0) {
    const b = Number(l.bedrooms);
    if (!Number.isFinite(b) || b < f.minBedrooms) return false;
  }
  if (f.areas && f.areas.length) {
    const n = areaKey(l.neighborhood);
    if (!n || !f.areas.some((a) => areaKey(a) === n)) return false;
  }
  if (f.petsOk) {
    const am = (l.amenityIds && l.amenityIds.length ? l.amenityIds : l.amenities) ?? [];
    const pol = l.petPolicy ?? l.pet_policy ?? null;
    const fit = f.pets && (f.pets.dog || f.pets.cat || f.pets.other) ? petsFit(f.pets, pol, am) : (listingAllowsPets(pol, am) ? true : false);
    if (fit !== true) return false;
  }
  return true;
}

/** Sort by apartment fit: scored (high to low), then "add your budget" prompts, then mismatches. Stable. */
export function sortByFit<T>(items: readonly T[], fitOf: (x: T) => { status: string; score?: number } | null): T[] {
  const rank = (x: T) => {
    const f = fitOf(x);
    if (!f) return [3, 0];
    if (f.status === 'ok') return [0, -(f.score ?? 0)];
    if (f.status === 'need_data') return [1, 0];
    return [2, 0];
  };
  return items.map((x, i) => ({ x, i, r: rank(x) }))
    .sort((a, b) => a.r[0] - b.r[0] || a.r[1] - b.r[1] || a.i - b.i)
    .map((e) => e.x);
}

/* ---------------------------------------------------------------- prefs ----------------------------------------- */
export const LEASE_CHOICES = [
  { key: 'month_to_month', label: 'Month to month' },
  { key: '6_months', label: '6 months' },
  { key: '12_months', label: '12 months' },
  { key: '24_months', label: '24 months' },
];
/** What's still missing for a useful whole-apartment search (shown as a nudge, never blocks browsing). */
export function wholePrefsMissing(p: any): string[] {
  const out: string[] = [];
  if (!(Number(p?.budget_max) > 0)) out.push('budget');
  if (!p?.move_in_date) out.push('move-in date');
  if (p?.desired_bedrooms == null) out.push('bedrooms');
  if (p?.household_size == null) out.push('household size');
  return out;
}

/* ---------------------------------------------------------------- inquiries ------------------------------------- */
export type InquiryStatus = 'sent' | 'viewed' | 'replied' | 'tour_proposed' | 'tour_scheduled' | 'declined' | 'closed';
export const INQUIRY_STATUS_LABELS: Record<InquiryStatus, string> = {
  sent: 'Sent', viewed: 'Viewed', replied: 'Host replied', tour_proposed: 'Host suggested a time',
  tour_scheduled: 'Tour scheduled', declined: 'Declined', closed: 'Closed',
};
export const INQUIRY_STATUS_TONE: Record<InquiryStatus, 'neutral' | 'info' | 'success' | 'warning' | 'error'> = {
  sent: 'neutral', viewed: 'info', replied: 'info', tour_proposed: 'warning', tour_scheduled: 'success', declined: 'error', closed: 'neutral',
};
export const OPEN_STATUSES: InquiryStatus[] = ['sent', 'viewed', 'replied', 'tour_proposed', 'tour_scheduled'];
export function isOpenInquiry(s: string): boolean { return (OPEN_STATUSES as string[]).includes(s); }
export function inquiryStatusLabel(s: string): string { return (INQUIRY_STATUS_LABELS as any)[s] ?? s; }

/** What the renter can share with a host. Name is always shown (it's a chat). Nothing else leaves without a tick. */
export interface ShareChoice { move_in: boolean; household: boolean; pets: boolean; budget: boolean }
export const SHARE_ITEMS: { key: keyof ShareChoice; label: string }[] = [
  { key: 'move_in', label: 'Move-in date' },
  { key: 'household', label: 'How many people are moving in' },
  { key: 'pets', label: 'Pets' },
  { key: 'budget', label: 'Budget range' },
];
/** Preview of the summary the host will see (the server builds the real one from the renter's own profile). */
export function sharePreview(p: any, share: ShareChoice): string[] {
  const out: string[] = [];
  if (share.move_in && p?.move_in_date) out.push(`Move-in: ${fmtDate(p.move_in_date)}`);
  if (share.household && p?.household_size) out.push(`People moving in: ${p.household_size}`);
  if (share.pets) { const l = petsLabel(p?.pets, p?.pet_type); if (l) out.push(`Pets: ${l}`); }
  if (share.budget && Number(p?.budget_max) > 0) out.push(`Budget: ${budgetRange(p?.budget_min, p?.budget_max)}`);
  return out;
}
/** Lines for the host's renter summary from the stored snapshot. */
export function sharedSummaryLines(s: any): string[] {
  const out: string[] = [];
  if (s?.move_in_date) out.push(`Move-in ${fmtDate(s.move_in_date)}`);
  if (s?.household_size) out.push(`${s.household_size} ${Number(s.household_size) === 1 ? 'person' : 'people'}`);
  if (s?.pets) out.push(`Pets: ${s.pets}`);
  if (s?.budget_max) out.push(`Budget ${budgetRange(s.budget_min, s.budget_max)}`);
  return out;
}
const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
export function budgetRange(min?: any, max?: any): string {
  const a = Number(min); const b = Number(max);
  if (a > 0 && b > 0 && a <= b) return `${money(a)}–${money(b)}/mo`;
  if (b > 0) return `up to ${money(b)}/mo`;
  return '';
}
export function fmtDate(d: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d));
  if (!m) return String(d);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`;
}

/* ---------------------------------------------------------------- tour time picker (New York time) -------------- */
export const TOUR_SLOTS = [
  { key: '10:00', label: '10 AM' }, { key: '12:00', label: '12 PM' }, { key: '15:00', label: '3 PM' }, { key: '18:00', label: '6 PM' },
];
/** Next `n` New York calendar dates (YYYY-MM-DD) starting tomorrow. */
export function nextNyDates(n: number, now: Date = new Date()): string[] {
  const out: string[] = [];
  for (let i = 1; i <= n; i++) {
    const d = new Date(now.getTime() + i * 86400000);
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    out.push(parts);
  }
  return out;
}
export function nyDayLabel(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 17));
  return dt.toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric' });
}
/** "2026-12-10" + "18:30" (New York wall clock) -> ISO UTC string, or null when invalid. Handles DST. */
export function nyLocalToIso(date: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  let guess = Date.UTC(y, mo - 1, d, h + 5, mi);
  for (let i = 0; i < 3; i++) {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(new Date(guess)).reduce((a: any, p) => { a[p.type] = p.value; return a; }, {});
    const wall = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
    const want = Date.UTC(y, mo - 1, d, h, mi);
    if (wall === want) break;
    guess += want - wall;
  }
  return new Date(guess).toISOString();
}
export function fmtTourTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET';
}

/* ---------------------------------------------------------------- host inbox order (CTO-55) --------------------- */
/**
 * Cheap best-fit-first order for a host's open apartment inquiries, using only what the renter chose to share:
 * budget that covers the rent first, then budget unknown, then budget below the rent; ties go to whoever shared more,
 * then newest. No score is shown to anyone; this only orders the list. Fuller fit (pets vs policy, move-in vs
 * availability) is Wave 2.
 */
export function inquiryFitRank(r: { shared?: any; rent?: number | null }): number {
  const s = r.shared || {};
  const max = Number(s.budget_max); const rent = Number(r.rent);
  const budget = max > 0 && rent > 0 ? (max >= rent ? 0 : 2) : 1;
  const sharedCount = ['move_in_date', 'household_size', 'pets', 'budget_max'].filter((k) => s[k] != null && s[k] !== '').length;
  return budget * 10 + (4 - sharedCount);
}
export function sortInquiriesBestFit<T extends { shared?: any; rent?: number | null; createdAt: string }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => inquiryFitRank(a) - inquiryFitRank(b) || (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
}

/** Short pill label for the one-tap search-mode switcher. */
export function shortSearchModeLabel(searchType?: string | null, listingPref?: string | null): string {
  const c = currentSearchChoice(searchType, listingPref);
  if (c === 'entire_apartment') return 'Whole Apartment';
  if (c === 'with_roommates') return 'Roommates';
  if (c === 'have_group') return 'With My Group';
  return 'Set mode';
}

/** True when switching into roommate mode requires completing roommate lifestyle onboarding. */
export function needsLifestyleAfterSwitch(
  fromChoice: SearchChoice | null,
  toChoice: SearchChoice,
  profileData?: any,
  opts?: { onboardingStep?: string | null },
): boolean {
  if (toChoice !== 'with_roommates') return false;
  if (fromChoice === 'with_roommates') return false;
  if (opts?.onboardingStep === 'complete' || profileData?.onboarding_completed === true || profileData?.onboardingCompleted === true) {
    return false;
  }
  const prefs = profileData?.preferences ?? {};
  const hasAny = (v: any) => v !== undefined && v !== null && v !== '' && v !== 0;
  const hasLifestyle = [
    profileData?.cleanliness,
    profileData?.sleep_schedule,
    profileData?.sleepSchedule,
    profileData?.noise_tolerance,
    profileData?.noiseTolerance,
    profileData?.smoking,
    profileData?.pets,
    profileData?.guests,
    profileData?.drinking,
    profileData?.work_schedule,
    profileData?.workSchedule,
    profileData?.social_level,
    profileData?.socialLevel,
    profileData?.roommate_onboarding_completed,
    profileData?.roommateOnboardingCompleted,
    prefs?.cleanliness,
    prefs?.sleepSchedule,
    prefs?.sleep_schedule,
    prefs?.noiseTolerance,
    prefs?.noise_tolerance,
    prefs?.smoking,
    prefs?.pets,
    prefs?.guests,
    prefs?.guestPolicy,
    prefs?.drinking,
    prefs?.wakeTime,
    prefs?.sleepTime,
  ].some(hasAny);
  return !hasLifestyle;
}
/**
 * Can a listing be added to / shared with a group from its card?
 * Groups rent a whole place together, so the Group action only belongs on whole apartments / entire units,
 * or on a multi-room listing that still has 2+ rooms open. A single Private Room or Shared Room card never shows it.
 */
export function listingEligibleForGroup(l: {
  type?: string | null;
  roomType?: string | null;
  room_type?: string | null;
  roomTypeRaw?: string | null;
  listingType?: string | null;
  listing_type?: string | null;
  meta?: string | null;
  rooms?: ReadonlyArray<{ status?: string | null }> | null;
  openRoomsCount?: number | null;
  rooms_available?: number | null;
} | null | undefined): boolean {
  if (!l) return false;
  const label = String(l.type ?? '').trim().toLowerCase();
  const rt = String(l.roomTypeRaw ?? l.room_type ?? l.roomType ?? '').trim().toLowerCase();
  const isRoomCard =
    label === 'private room' || label === 'shared room' ||
    ROOM_ROOM_TYPES.includes(rt);
  if (isRoomCard) return false;
  const whole = isWholeUnit(l) || label === 'entire unit' || /entire|whole|studio/i.test(String(l.meta ?? ''));
  if (whole) return true;
  const openFromRows = Array.isArray(l.rooms) && l.rooms.length
    ? l.rooms.filter((r) => String(r?.status ?? 'open').toLowerCase() !== 'rented').length
    : null;
  const open = openFromRows ?? (typeof l.openRoomsCount === 'number' ? l.openRoomsCount : typeof l.rooms_available === 'number' ? l.rooms_available : 0);
  return open >= 2;
}
