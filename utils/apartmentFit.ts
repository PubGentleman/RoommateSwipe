/**
 * Apartment fit (Dec 7 2026, Errol's "yes" at 11:09 PM ET): how well ONE listing fits what ONE renter told us they need.
 *
 * Pure and deterministic: no network, no AI (its only import is the pure pets module). The same file runs on the web, on the phone and inside the
 * match-groups-to-listings edge function (Deno), so every surface computes the same number.
 *
 * Privacy / fair housing (hard rules):
 * - Inputs are ONLY the renter's stated needs (budget, move-in date, preferred areas, own commute minutes, pets they have,
 *   room type / bedrooms wanted, lease length, renter type) and the listing's facts (rent, type, bedrooms, available date,
 *   neighborhood, pet policy, lease term, Walk Score / Transit Score).
 * - No personal or protected trait is ever read: `fitNeedsFromProfile` copies an allow-list of fields, so gender, age,
 *   religion, race, zodiac, photos, names, bios etc. can't reach the scorer even if the caller passes a whole profile row.
 * - The result is computed on the renter's own device from their own data and is never stored or sent anywhere, so hosts
 *   and other renters can't see it. The group version stores only the group's aggregate number and a yes/no flag.
 */

import { petFactsFromRow, listingPetCheck, groupPetCheck, hasPet, PET_CONFLICT_GROUP_LABEL, type PetFacts, type PetKind } from '../supabase/functions/_shared/matching/pets';
// Matching gaps (Dec 15 2026): shared pure helpers for No-limit budgets, two-sided move-in closeness, lease terms offered + flexibility
// and the listing's ideal-renter preferences. All pure (no network, no AI), same as pets.
import { budgetAnswerOf, moveBasicsFromRow } from '../supabase/functions/_shared/matching/moveBasics';
import { moveInCloseness, leaseFit, listingLeaseTerms } from '../supabase/functions/_shared/matching/listingFit';
import { idealRenterFit, type IdealRenterPrefs, type RenterLifestyle } from '../supabase/functions/_shared/matching/idealRenter';
import { bestRoomFor, type ListingRoom } from '../supabase/functions/_shared/roomsForRent';

export type RenterKind = 'room' | 'whole' | 'group' | 'any';
export type ListingKind = 'room' | 'whole';

export interface FitNeeds {
  kind: RenterKind;
  /** Max monthly rent the renter can pay for their own share (room / group) or for the whole unit (whole). */
  budgetMax: number | null;
  /** YYYY-MM-DD */
  moveInDate: string | null;
  preferredAreas: string[];
  /** 'private' | 'shared' wanted (room renters). */
  roomType: 'private' | 'shared' | null;
  /** Bedrooms needed (whole-apartment renters). */
  bedroomsNeeded: number | null;
  /** People renting together (group renters, incl. the renter). */
  groupSize: number | null;
  hasDogs: boolean;
  hasCats: boolean;
  /** Another kind of pet (not a dog or cat). Optional so older callers still type-check. */
  hasOther?: boolean;
  /** Full pet facts (pets they have, okay with pets, allergy, service animal). When absent, hasDogs / hasCats are used. */
  pets?: PetFacts;
  /** Months of lease the renter wants (1 = month to month). */
  leaseMonths: number | null;
  /** Matching gaps: the renter chose "No limit" on the budget slider (budgetMax is then null). */
  budgetNoLimit?: boolean;
  /** Matching gaps: open to other lease lengths. null / undefined = not answered. */
  leaseFlexible?: boolean | null;
  /** The renter's OWN lifestyle answers, for the listing's ideal-renter preferences. Added by the caller on the renter's device
   *  (useMyApartmentFit); fitNeedsFromProfile never fills it, so group / server callers skip the factor. */
  lifestyle?: RenterLifestyle | null;
}

export interface FitListing {
  rent: number | null;
  /** listings.room_type ('entire' | 'private' | 'shared' | ...) */
  roomType?: string | null;
  /** listings.listing_type ('room' | 'entire_apartment') */
  listingType?: string | null;
  bedrooms?: number | null;
  availableDate?: string | null;
  neighborhood?: string | null;
  petPolicy?: string | null;
  /** listings.home_pet_kinds: pets that live in the home (host / existing roommates). */
  homePetKinds?: string[] | null;
  /** True when existing roommates are known to have pets (existing_roommates.pets). */
  homePetsKnown?: boolean | null;
  amenities?: string[] | null;
  leaseTerm?: string | null;
  walkScore?: number | null;
  transitScore?: number | null;
  /** listings.lease_terms_offered (draft 193). When empty, leaseTerm is the only term. */
  leaseTermsOffered?: string[] | null;
  /** listings.ideal_renter_prefs (draft 193); only used when the host does not live in. */
  idealRenterPrefs?: IdealRenterPrefs | null;
  hostLivesIn?: boolean | null;
  /**
   * Rooms for rent (draft 195): the listing's room rows. Only passed when ROOMS_FOR_RENT_ENABLED is on. For a room renter
   * the BEST-fitting open room's own rent and date are scored (not the listing total / average). Empty or absent = old behaviour.
   */
  rooms?: ListingRoom[] | null;
}

/** The renter's own commute to this listing, computed by the caller from their private commute prefs (never stored). */
export interface FitCommute {
  minutes: number | null;
  maxMinutes: number | null;
  approx?: boolean;
  /** Group scoring: the listing is (true) / isn't (false) inside this member's commute area (station overlap, no minutes). */
  inArea?: boolean | null;
}

export type FitFactor = 'budget' | 'moveIn' | 'commute' | 'area' | 'size' | 'pets' | 'lease' | 'walkTransit' | 'ideal';

/** Points out of 100 when every factor is known; missing factors are skipped and the rest re-weighted. */
export const FIT_WEIGHTS: Record<FitFactor, number> = {
  budget: 30, moveIn: 15, commute: 20, area: 5, size: 10, pets: 5, lease: 5, walkTransit: 5, ideal: 5,
};

export interface FitPart { factor: FitFactor; score: number; text: string; bad: boolean }

export type FitResult =
  | { status: 'ok'; score: number; reason: string; parts: FitPart[]; listingKind: ListingKind; notes?: string[]; bestRoomId?: string }
  /** The listing's pet rules rule it out for this renter: shown as "Not a fit, no pets allowed" instead of a % (never a small deduction). */
  | { status: 'not_a_fit'; reason: string; code: 'pets_policy' | 'pets_allergy'; listingKind: ListingKind; notes?: string[] }
  | { status: 'need_data'; prompt: string; missing: Array<'budget' | 'moveIn'> }
  | { status: 'type_mismatch'; reason: string; listingKind: ListingKind };

const WHOLE_ROOM_TYPES = ['entire', 'entire_unit', 'entire_apartment', 'entire_place', 'entire place', 'apartment', 'whole', 'studio'];
const ROOM_ROOM_TYPES = ['private', 'private_room', 'room', 'shared', 'shared_room'];

/** Whole unit vs room. room_type wins (it is what the web and phone forms both write); listing_type is the fallback. */
export function listingKindOf(l: Pick<FitListing, 'roomType' | 'listingType'>): ListingKind {
  const rt = String(l.roomType ?? '').trim().toLowerCase();
  if (WHOLE_ROOM_TYPES.includes(rt)) return 'whole';
  if (ROOM_ROOM_TYPES.includes(rt)) return 'room';
  const lt = String(l.listingType ?? '').trim().toLowerCase();
  if (lt === 'entire_apartment' || lt === 'entire') return 'whole';
  if (lt) return 'room';
  return 'whole';
}

const toNum = (v: any): number | null => {
  const n = typeof v === 'string' ? Number(v.replace(/[^0-9.]/g, '')) : Number(v);
  return v != null && v !== '' && Number.isFinite(n) && n > 0 ? n : null;
};
const toDate = (v: any): string | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

const LEASE_MONTHS: Record<string, number> = {
  month_to_month: 1, '1_month': 1, '3_months': 3, '6_months': 6, '1_year': 12, '12_months': 12, '2_years': 24, '24_months': 24,
};

/**
 * The renter type from the intent fields (profiles/users.apartment_search_type + listing_type_preference):
 * entire_apartment -> whole; have_group -> group; a 'room' preference -> room; 'any' (or nothing) -> any.
 */
export function renterKindOf(searchType?: string | null, listingPref?: string | null): RenterKind {
  if (searchType === 'have_group') return 'group';
  if (searchType === 'entire_apartment' || listingPref === 'entire_apartment') return 'whole';
  if (listingPref === 'room') return 'room';
  return 'any';
}

/**
 * Allow-listed copy of the renter's stated needs. Takes the renter's OWN profile row (get_my_profile) and optionally their
 * own users row; reads only the keys named here.
 */
export function fitNeedsFromProfile(profile: any, userRow?: any, forceKind?: RenterKind): FitNeeds {
  const p = profile ?? {};
  const u = userRow ?? {};
  const kind = forceKind ?? renterKindOf(p.apartment_search_type ?? u.apartment_search_type ?? null, p.listing_type_preference ?? u.listing_type_preference ?? null);
  const perPerson = toNum(p.budget_per_person_max);
  const rawMax = kind === 'group' ? (perPerson ?? toNum(p.budget_max)) : (toNum(p.budget_max) ?? perPerson);
  // "No limit" (draft 193 budget_no_limit, or the slider's top value) is an answer, not a missing budget.
  const budgetNoLimit = budgetAnswerOf(p)?.kind === 'no_limit';
  const budgetMax = budgetNoLimit ? null : rawMax;
  const basics = moveBasicsFromRow(p);
  const areasRaw = Array.isArray(p.preferred_neighborhoods) && p.preferred_neighborhoods.length ? p.preferred_neighborhoods
    : Array.isArray(u.preferred_neighborhoods) ? u.preferred_neighborhoods : [];
  const rt = String(p.room_type ?? '').toLowerCase();
  const roomType = rt.includes('private') ? 'private' : rt.includes('shared') ? 'shared' : null;
  const bedroomsNeeded = toNum(p.desired_bedrooms) ?? toNum(p.desired_bedroom_count) ?? toNum(u.preferred_bedrooms);
  const roommates = Number(p.desired_roommate_count);
  const groupSize = kind === 'group' && Number.isFinite(roommates) && roommates > 0 ? roommates + 1 : null;
  const petFacts = petFactsFromRow(p);
  const dogs = hasPet(petFacts) && petFacts.kinds.includes('dog');
  const cats = hasPet(petFacts) && petFacts.kinds.includes('cat');
  return {
    kind,
    budgetMax,
    moveInDate: toDate(p.move_in_date),
    preferredAreas: areasRaw.filter((a: any) => typeof a === 'string' && a.trim()).map((a: string) => a.trim()),
    roomType,
    bedroomsNeeded,
    groupSize,
    hasDogs: dogs,
    hasCats: cats,
    pets: petFacts,
    leaseMonths: LEASE_MONTHS[String(p.lease_duration ?? '')] ?? null,
    budgetNoLimit,
    leaseFlexible: basics.leaseFlexible,
  };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/** Score one listing for one renter. `commute` is optional (only when the renter set a commute and we have a point). */
export function scoreApartmentFit(needs: FitNeeds, listing: FitListing, commute?: FitCommute | null): FitResult {
  const listingKind = listingKindOf(listing);
  // Type rules only apply when the listing says what it is (a row without room_type/listing_type is scored, not rejected).
  const typeKnown = !!String(listing.roomType ?? '').trim() || !!String(listing.listingType ?? '').trim();
  if (typeKnown && needs.kind === 'room' && listingKind === 'whole') return { status: 'type_mismatch', reason: 'Not a room listing', listingKind };
  if (typeKnown && (needs.kind === 'whole' || needs.kind === 'group') && listingKind === 'room') return { status: 'type_mismatch', reason: 'Not a whole-apartment listing', listingKind };

  // Pets (Dec 7 2026): the listing's pet rules (or pets living in the home vs the renter's allergy) can rule the place out.
  // Service and support animals are never counted (they only add the housing-law note).
  const petNeeds: PetFacts = needs.pets ?? {
    has: needs.hasDogs || needs.hasCats || needs.hasOther ? true : undefined,
    kinds: [...(needs.hasDogs ? ['dog' as PetKind] : []), ...(needs.hasCats ? ['cat' as PetKind] : []), ...(needs.hasOther ? ['other' as PetKind] : [])],
  };
  const pc = listingPetCheck(petNeeds, listing.petPolicy, { kinds: (listing.homePetKinds ?? null) as PetKind[] | null, anyKnown: listing.homePetsKnown === true }, listing.amenities);
  if (pc.status === 'blocked' || pc.status === 'allergy_conflict') {
    return { status: 'not_a_fit', reason: pc.text ?? 'Not a fit, pets', code: pc.status === 'blocked' ? 'pets_policy' : 'pets_allergy', listingKind, notes: pc.notes };
  }

  const missing: Array<'budget' | 'moveIn'> = [];
  if (!needs.budgetMax && !needs.budgetNoLimit) missing.push('budget');
  if (!needs.moveInDate) missing.push('moveIn');
  if (missing.length) {
    const what = missing.length === 2 ? 'your budget and move-in date' : missing[0] === 'budget' ? 'your budget' : 'your move-in date';
    return { status: 'need_data', prompt: `Add ${what} to see fit`, missing };
  }

  const parts: FitPart[] = [];
  const add = (factor: FitFactor, score: number, text: string) => parts.push({ factor, score: Math.max(0, Math.min(1, score)), text, bad: score < 0.6 });

  // Rooms for rent (draft 195): a room renter is scored on the best-fitting OPEN room's own rent and available date.
  // MERGE POINT (matching-gaps-1215 / livein-host-matching-1215): keep these 3 lines ahead of the budget block.
  const roomPick = listingKind === 'room' && needs.kind !== 'group' && listing.rooms?.length
    ? bestRoomFor(listing.rooms, { budgetMax: needs.budgetMax, moveInDate: needs.moveInDate }, toDate(listing.availableDate)) : null;
  // Budget: room -> the room's rent; whole -> total rent; group -> rent split by the group (one share each).
  const rent = roomPick ? roomPick.room.rent : toNum(listing.rent);
  let overBy = 0;
  if (rent && needs.budgetNoLimit) add('budget', 1, 'No budget limit');
  else if (rent && needs.budgetMax) {
    const people = needs.kind === 'group' ? (needs.groupSize ?? toNum(listing.bedrooms) ?? 1) : 1;
    const cost = rent / people;
    overBy = (cost - needs.budgetMax) / needs.budgetMax;
    const label = needs.kind === 'group' ? 'Your share' : '';
    if (overBy <= 0) add('budget', 1, label ? `${label} ${money(cost)}, in budget` : 'In budget');
    else {
      const s = overBy <= 0.05 ? 0.7 : overBy <= 0.1 ? 0.45 : overBy <= 0.2 ? 0.2 : 0;
      add('budget', s, `${money(cost - needs.budgetMax)} over budget`);
    }
  }

  // Move-in: available on or before the renter's date is a full match; late availability costs more the later it is.
  // Matching gaps (Dec 15 2026): a unit that frees up much EARLIER than the renter moves (it would sit empty, so it's likely gone)
  // is a soft penalty too (listingFit.moveInCloseness). Far mismatches lower the score but never hide a listing.
  // Rooms for rent: use the best-fitting open room's own date when one was picked.
  const avail = roomPick ? (roomPick.room.available_date ?? toDate(listing.availableDate)) : toDate(listing.availableDate);
  if (avail && needs.moveInDate) {
    const late = daysBetween(needs.moveInDate, avail);
    if (late <= 0) {
      const c = moveInCloseness(needs.moveInDate, avail, '0000-01-01'); // deterministic: the listing's own date, never "today"
      add('moveIn', c ? c.score : 1, c && c.score < 1 ? c.text.replace('before move-in', 'before your move-in') : 'Ready by your move-in');
    } else {
      const s = late <= 14 ? 0.7 : late <= 30 ? 0.4 : late <= 60 ? 0.15 : 0.05;
      const wk = Math.round(late / 7);
      add('moveIn', s, late < 7 ? `Available ${late} day${late === 1 ? '' : 's'} after your move-in` : `Available ${wk} week${wk === 1 ? '' : 's'} after your move-in`);
    }
  }

  // Commute (the renter's own, private).
  if (commute && typeof commute.inArea === 'boolean') {
    add('commute', commute.inArea ? 1 : 0, commute.inArea ? 'In commute area' : 'Outside commute area');
  } else if (commute && commute.minutes != null && commute.maxMinutes) {
    const m = Math.round(commute.minutes);
    const t = `${commute.approx ? '~' : ''}${m} min commute`;
    if (m <= commute.maxMinutes) add('commute', 1, t);
    else add('commute', m <= commute.maxMinutes * 1.25 ? 0.5 : 0, `${t}, over your ${commute.maxMinutes}`);
  }

  // Preferred areas the renter picked.
  if (needs.preferredAreas.length && listing.neighborhood) {
    const n = norm(listing.neighborhood);
    const hit = n && needs.preferredAreas.some((a) => { const x = norm(a); return !!x && (n.includes(x) || x.includes(n)); });
    add('area', hit ? 1 : 0, hit ? `In ${listing.neighborhood}` : 'Outside your areas');
  }

  // Size: room type for room renters, bedrooms for whole-apartment renters and groups.
  const beds = listing.bedrooms == null ? null : Number(listing.bedrooms);
  if (listingKind === 'room' && needs.roomType) {
    const rt = String(listing.roomType ?? '').toLowerCase();
    const lt = rt.includes('shared') ? 'shared' : rt.includes('private') || rt === 'room' ? 'private' : null;
    if (lt) {
      if (lt === needs.roomType) add('size', 1, lt === 'private' ? 'Private room' : 'Shared room');
      else if (needs.roomType === 'private') add('size', 0, 'Shared room');
      else add('size', 0.8, 'Private room');
    }
  } else if (listingKind === 'whole' && beds != null && Number.isFinite(beds)) {
    const need = needs.kind === 'group' ? needs.groupSize : needs.bedroomsNeeded;
    if (need) {
      const have = Math.max(beds, beds === 0 ? 0 : 1);
      if (have >= need) add('size', 1, needs.kind === 'group' ? `Fits ${need}` : `${beds === 0 ? 'Studio' : `${beds} BR`} as needed`);
      else if (needs.kind !== 'group' && have === need - 1) add('size', 0.4, `${beds === 0 ? 'Studio' : `${beds} BR`}, you need ${need}`);
      else add('size', 0, needs.kind === 'group' ? `Too small for ${need}` : `${beds === 0 ? 'Studio' : `${beds} BR`}, you need ${need}`);
    }
  }

  // Pets: only when the renter has a pet and the policy is known to allow it (a ruled-out place returned above).
  if (pc.status === 'ok') add('pets', 1, 'Pets OK');

  // Lease length: a lease no longer than the renter wants is a match. Matching gaps: when the listing offers several terms
  // (lease_terms_offered) or the renter is flexible, the shared leaseFit decides.
  const offered = listingLeaseTerms({ leaseTermsOffered: listing.leaseTermsOffered, leaseTerm: listing.leaseTerm });
  const leaseL = LEASE_MONTHS[String(listing.leaseTerm ?? '')];
  if (offered.length > 1 || needs.leaseFlexible) {
    const wantKey = needs.leaseMonths ? (needs.leaseMonths <= 1 ? 'month_to_month' : `${needs.leaseMonths}_months`) : null;
    const lf = leaseFit(wantKey, needs.leaseFlexible ?? null, offered);
    if (lf) add('lease', lf.score, lf.text);
  } else if (needs.leaseMonths && leaseL) {
    if (leaseL <= needs.leaseMonths || (needs.leaseMonths >= 12 && leaseL <= 24)) add('lease', 1, leaseL === 1 ? 'Month to month' : `${leaseL}-month lease`);
    else add('lease', 0.3, `${leaseL}-month lease`);
  }

  // Ideal-renter preferences (non-live-in listings, draft 193): the renter's own lifestyle against what the host prefers. On-device only.
  if (needs.lifestyle && !listing.hostLivesIn && listing.idealRenterPrefs) {
    const ideal = idealRenterFit(listing.idealRenterPrefs, needs.lifestyle);
    if (ideal) {
      const worst = [...ideal.parts].sort((x, y) => x.score - y.score)[0];
      add('ideal', ideal.score, ideal.score >= 0.8 ? 'Fits the host\'s preferences' : worst.text);
    }
  }

  // Walk Score / Transit Score (listing fact, cached by listing-walkscore).
  const ws = listing.walkScore == null ? NaN : Number(listing.walkScore), ts = listing.transitScore == null ? NaN : Number(listing.transitScore);
  const best = Math.max(Number.isFinite(ws) ? ws : -1, Number.isFinite(ts) ? ts : -1);
  if (best >= 0) add('walkTransit', best / 100, Number.isFinite(ts) && (!Number.isFinite(ws) || ts >= ws) ? `Transit ${ts}` : `Walk ${ws}`);

  let wSum = 0, earned = 0;
  for (const p of parts) { wSum += FIT_WEIGHTS[p.factor]; earned += FIT_WEIGHTS[p.factor] * p.score; }
  let score = wSum ? Math.round((earned / wSum) * 100) : 0;
  // A place that's clearly unaffordable, or misses on two or more needs, never shows as a strong fit.
  if (overBy > 0.1) score = Math.min(score, 59);
  const hardMisses = parts.filter((p) => p.score === 0 && p.factor !== 'walkTransit').length;
  if (hardMisses >= 2) score = Math.min(score, 49);
  return { status: 'ok', score, reason: fitReason(parts), parts, listingKind, notes: pc.notes.length ? pc.notes : undefined, ...(roomPick ? { bestRoomId: roomPick.room.id } : {}) };
}

const PRIORITY_BAD: FitFactor[] = ['budget', 'commute', 'moveIn', 'size', 'pets', 'area', 'lease', 'ideal', 'walkTransit'];
const PRIORITY_GOOD: FitFactor[] = ['budget', 'commute', 'pets', 'size', 'area', 'moveIn', 'lease', 'ideal', 'walkTransit'];

/** 1-3 short parts: misses first (most important first), then the strongest matches. */
export function fitReason(parts: FitPart[]): string {
  const by = (list: FitFactor[]) => (a: FitPart, b: FitPart) => list.indexOf(a.factor) - list.indexOf(b.factor);
  const bad = parts.filter((p) => p.bad && p.factor !== 'walkTransit').sort(by(PRIORITY_BAD));
  const good = parts.filter((p) => !p.bad && p.score >= 0.8).sort(by(PRIORITY_GOOD));
  return [...bad, ...good].slice(0, 3).map((p) => p.text).join(' · ');
}

/**
 * Group fit (every-member rule): each member's own fit on the same whole unit, using their share of the rent and their own
 * commute. The group's number is the LOWEST member's fit, so a place only shows high when it works for everyone. Members who
 * gave no budget/move-in are skipped; with fewer than 2 scored members there is no group fit.
 */
export interface GroupFitResult {
  score: number | null;
  worksForEveryone: boolean;
  membersScored: number;
  reason: string;
  /** A member's pet doesn't work with the listing, or a member's pet conflicts with another member (hard answers only). Names nobody. */
  petConflict?: boolean;
}

/** Group score ceiling on a pet conflict (below the 40 deck / 70 suggestion lines). */
export const GROUP_PET_CONFLICT_CAP = 35;

export function groupApartmentFit(
  members: Array<{ needs: FitNeeds; commute?: FitCommute | null }>,
  listing: FitListing,
  groupSize: number,
): GroupFitResult {
  if (listingKindOf(listing) !== 'whole') return { score: null, worksForEveryone: false, membersScored: 0, reason: 'Not a whole-apartment listing' };
  const results = members.map((m) => scoreApartmentFit({ ...m.needs, kind: 'group', groupSize }, listing, m.commute));
  // Pets: one member's pet must work with every member and with the listing. The reason never names anybody.
  const memberPets = members.map((m) => m.needs.pets).filter((x): x is PetFacts => !!x);
  const betweenMembers = groupPetCheck(memberPets);
  const petConflict = results.some((r) => r.status === 'not_a_fit') || (betweenMembers.conflict && betweenMembers.hard);
  if (petConflict) {
    const okScores = results.filter((r): r is Extract<FitResult, { status: 'ok' }> => r.status === 'ok').map((r) => r.score);
    return { score: Math.min(GROUP_PET_CONFLICT_CAP, ...okScores), worksForEveryone: false, membersScored: okScores.length, reason: PET_CONFLICT_GROUP_LABEL, petConflict: true };
  }
  const ok = results.filter((r): r is Extract<FitResult, { status: 'ok' }> => r.status === 'ok');
  if (ok.length < 2) return { score: null, worksForEveryone: false, membersScored: ok.length, reason: 'Not enough member details yet' };
  const min = Math.min(...ok.map((r) => r.score));
  const failing = ok.filter((r) => r.parts.some((p) => (p.factor === 'budget' || p.factor === 'commute' || p.factor === 'size') && p.bad));
  const worksForEveryone = failing.length === 0 && ok.length === members.length;
  const overBudget = ok.some((r) => r.parts.some((p) => p.factor === 'budget' && p.bad));
  const longCommute = ok.some((r) => r.parts.some((p) => p.factor === 'commute' && p.bad));
  const tooSmall = ok.some((r) => r.parts.some((p) => p.factor === 'size' && p.bad));
  const reason = worksForEveryone ? 'Works for everyone'
    : [overBudget ? 'Over budget for someone' : '', longCommute ? 'Long commute for someone' : '', tooSmall ? `Too small for ${groupSize}` : '']
      .filter(Boolean).join(' · ') || 'Some members not scored yet';
  return { score: min, worksForEveryone, membersScored: ok.length, reason };
}
