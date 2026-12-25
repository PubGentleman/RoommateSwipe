/**
 * One renter against one listing, shared by both sides (matching gaps, Dec 15 2026):
 *  - the renter's "Apartment fit" (utils/apartmentFit.ts) uses the factor helpers below;
 *  - the host-side ranking (Browse renters web + phone, calculateRenterRelevance), the Pi host matchmaker and the host
 *    high-match alerts use scoreRenterForListing().
 * Pure and deterministic, no network, no AI. Runs in Deno (imports carry .ts).
 *
 * Inputs are allow-listed: the renter's stated needs (move-in, budget / No limit, lease + flexibility, pets, preferred areas, lifestyle)
 * and the listing's facts (rent, available date, lease terms offered, pet policy, pets in the home, ideal-renter preferences).
 * No protected trait is read (gender only ever applies to roommate-to-roommate matching, which is not this file).
 */
import { petFactsFromRow, listingPetCheck, type PetFacts, type PetKind } from './pets.ts';
import { budgetAnswerOf, leaseMonthsOf, normalizeLeaseWant, type BudgetAnswer } from './moveBasics.ts';
import { idealRenterFit, lifestyleFromRow, sanitizeIdealRenterPrefs, type IdealRenterPrefs, type RenterLifestyle } from './idealRenter.ts';

const isoDate = (v: unknown): string | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

// ---------------------------------------------------------------------------------------------------------------------
// Factor helpers (0..1 + short text)
// ---------------------------------------------------------------------------------------------------------------------

export interface FactorScore { score: number; text: string }

/**
 * Move-in closeness: the listing's available date against the renter's move-in date. Close (within 2 weeks either way) is a full
 * match. Far mismatches are a SOFT penalty only (never 0, never a filter):
 *  - available AFTER the renter wants to move: 15-30 days 0.6, 31-60 days 0.3, more 0.1;
 *  - available long BEFORE the renter moves (the unit would sit empty): up to 30 days full, 31-60 days 0.75, 61-90 days 0.5, more 0.3.
 */
export function moveInCloseness(moveIn: string | null | undefined, available: string | null | undefined, today?: string): FactorScore | null {
  const m = isoDate(moveIn);
  let a = isoDate(available);
  if (!m) return null;
  // A listing with no date, or a date already passed, is available now.
  const now = today ?? new Date().toISOString().slice(0, 10);
  if (!a || a < now) a = now;
  const late = daysBetween(m, a); // > 0: available after the move-in date
  const wk = (d: number) => { const w = Math.round(Math.abs(d) / 7); return Math.abs(d) < 7 ? `${Math.abs(d)} day${Math.abs(d) === 1 ? '' : 's'}` : `${w} week${w === 1 ? '' : 's'}`; };
  if (Math.abs(late) <= 14) return { score: 1, text: late <= 0 ? 'Ready by move-in' : 'Move-in dates line up' };
  if (late > 0) return { score: late <= 30 ? 0.6 : late <= 60 ? 0.3 : 0.1, text: `Available ${wk(late)} after move-in` };
  const early = -late;
  if (early <= 30) return { score: 1, text: 'Ready by move-in' };
  return { score: early <= 60 ? 0.75 : early <= 90 ? 0.5 : 0.3, text: `Available ${wk(early)} before move-in` };
}

/** Lease terms a listing offers: listings.lease_terms_offered (draft 193) or the single lease_term. */
export function listingLeaseTerms(l: { leaseTermsOffered?: string[] | null; leaseTerm?: string | null }): string[] {
  const arr = Array.isArray(l.leaseTermsOffered) ? l.leaseTermsOffered.filter((x) => leaseMonthsOf(x) != null) : [];
  if (arr.length) return [...new Set(arr)];
  return leaseMonthsOf(l.leaseTerm) != null ? [String(l.leaseTerm)] : [];
}

/**
 * Lease filter (Explore, web + phone): true when the listing offers at least one wanted length, or says nothing about its lease
 * (unknown is never hidden). Empty filter = everything passes.
 */
export function listingPassesLeaseFilter(l: { leaseTermsOffered?: string[] | null; leaseTerm?: string | null }, wanted: readonly string[] | null | undefined): boolean {
  const want = (wanted ?? []).map((w) => normalizeLeaseWant(w)).filter(Boolean);
  if (!want.length) return true;
  const offered = listingLeaseTerms(l).map((t) => normalizeLeaseWant(t)).filter(Boolean);
  if (!offered.length) return true;
  return offered.some((t) => want.includes(t));
}

/** Renter's wanted lease (+ flexible) against the terms offered. */
export function leaseFit(wantRaw: string | null | undefined, flexible: boolean | null | undefined, offered: string[]): FactorScore | null {
  const offMonths = offered.map(leaseMonthsOf).filter((m): m is number => m != null);
  const want = leaseMonthsOf(wantRaw);
  if (!offMonths.length) return null;
  const label = (m: number) => (m <= 1 ? 'Month-to-month' : `${m}-month lease`);
  if (want == null) return flexible ? { score: 1, text: 'Flexible on lease' } : null;
  if (offMonths.includes(want)) return { score: 1, text: `${label(want)} offered` };
  if (flexible) return { score: 0.85, text: `Flexible (offers ${offMonths.map(label).join(', ')})` };
  // A shorter lease than wanted is easier to live with than a longer one.
  const shorter = offMonths.filter((m) => m < want);
  if (shorter.length) return { score: 0.6, text: `Offers ${label(Math.max(...shorter))}` };
  return { score: 0.3, text: `Only ${offMonths.map(label).join(', ')}` };
}

/** Budget against the renter's share of the rent. "No limit" is a full match; no answer is skipped. */
export function budgetFit(b: BudgetAnswer, cost: number | null): (FactorScore & { overBy: number }) | null {
  if (!b || !cost || cost <= 0) return null;
  if (b.kind === 'no_limit') return { score: 1, text: 'No budget limit', overBy: 0 };
  const overBy = (cost - b.max) / b.max;
  if (overBy <= 0) return { score: 1, text: 'In budget', overBy };
  const s = overBy <= 0.05 ? 0.7 : overBy <= 0.1 ? 0.45 : overBy <= 0.2 ? 0.2 : 0;
  return { score: s, text: `${money(cost - b.max)} over budget`, overBy };
}

// ---------------------------------------------------------------------------------------------------------------------
// Host side: rank a renter for one listing
// ---------------------------------------------------------------------------------------------------------------------

export interface RenterFacts {
  moveInDate: string | null;
  budget: BudgetAnswer;
  lease: string | null;
  leaseFlexible: boolean | null;
  pets: PetFacts;
  preferredAreas: string[];
  lifestyle: RenterLifestyle;
  /** 'room' | 'whole' | 'any' */
  wants?: 'room' | 'whole' | 'any';
}

export interface HostListingFacts {
  rent: number | null;
  /** People the rent is split between for one renter's share (rooms available / bedrooms for rooms; 1 for a whole unit). */
  shareDivisor?: number | null;
  isWhole?: boolean;
  availableDate: string | null;
  leaseTerm?: string | null;
  leaseTermsOffered?: string[] | null;
  petPolicy?: string | null;
  homePetKinds?: string[] | null;
  amenities?: string[] | null;
  neighborhood?: string | null;
  hostLivesIn?: boolean | null;
  idealRenterPrefs?: IdealRenterPrefs | null;
}

export type HostFitFactor = 'budget' | 'moveIn' | 'lease' | 'pets' | 'ideal' | 'area' | 'type';
export const HOST_FIT_WEIGHTS: Record<HostFitFactor, number> = { budget: 30, moveIn: 20, lease: 10, pets: 5, ideal: 15, area: 10, type: 10 };

export interface HostFitPart { factor: HostFitFactor; score: number; text: string }
export type HostFitResult =
  | { status: 'ok'; score: number; parts: HostFitPart[]; reason: string }
  /** The renter's pet isn't allowed (or their allergy meets pets in the home): never a good match, shown as "Not a fit". */
  | { status: 'not_a_fit'; code: 'pets_policy' | 'pets_allergy'; score: number; reason: string };

/** Score ceiling for a pet conflict on the host side (same line as roommate pet conflicts: below every "good match" bar). */
export const HOST_PET_CONFLICT_SCORE = 10;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export function renterFactsFromRow(profile: Record<string, any> | null | undefined, user?: Record<string, any> | null): RenterFacts {
  const p = profile ?? {};
  const u = user ?? {};
  const areas = Array.isArray(p.preferred_neighborhoods) && p.preferred_neighborhoods.length ? p.preferred_neighborhoods
    : Array.isArray(u.preferred_neighborhoods) ? u.preferred_neighborhoods : [];
  const st = p.apartment_search_type ?? u.apartment_search_type;
  const lp = p.listing_type_preference ?? u.listing_type_preference;
  const wants: RenterFacts['wants'] = st === 'entire_apartment' || lp === 'entire_apartment' || st === 'have_group' ? 'whole' : lp === 'room' || st === 'with_roommates' ? 'room' : 'any';
  return {
    moveInDate: isoDate(p.move_in_date),
    budget: budgetAnswerOf(p),
    lease: typeof p.lease_duration === 'string' ? p.lease_duration : null,
    leaseFlexible: typeof p.lease_flexible === 'boolean' ? p.lease_flexible : null,
    // Host side never uses the renter's pet ALLERGY (private: hosts can't read it and must not infer it). Their own pet and their
    // public "okay living with pets" answer are used.
    pets: { ...petFactsFromRow(p), allergy: undefined },
    preferredAreas: areas.filter((a: any) => typeof a === 'string' && a.trim()),
    lifestyle: lifestyleFromRow(p),
    wants,
  };
}

const WHOLE = ['entire', 'entire_unit', 'entire_apartment', 'entire_place', 'apartment', 'whole', 'studio'];
export function hostListingFactsFromRow(l: Record<string, any> | null | undefined): HostListingFacts {
  const r = l ?? {};
  const rt = String(r.room_type ?? '').toLowerCase();
  const isWhole = WHOLE.includes(rt) || (!rt && String(r.listing_type ?? '') === 'entire_apartment') || String(r.listing_type ?? '') === 'entire_apartment';
  const rent = Number(r.rent ?? r.price);
  return {
    rent: Number.isFinite(rent) && rent > 0 ? rent : null,
    isWhole,
    // listings.rent is the price one renter pays for this listing (a room's rent for a room, the unit's rent for a whole unit).
    shareDivisor: 1,
    availableDate: isoDate(r.available_date ?? r.availableDate),
    leaseTerm: r.lease_term ?? r.leaseTerm ?? null,
    leaseTermsOffered: Array.isArray(r.lease_terms_offered) ? r.lease_terms_offered : Array.isArray(r.leaseTermsOffered) ? r.leaseTermsOffered : null,
    petPolicy: r.pet_policy ?? r.petPolicy ?? null,
    homePetKinds: Array.isArray(r.home_pet_kinds) ? r.home_pet_kinds : Array.isArray(r.homePetKinds) ? r.homePetKinds : null,
    amenities: Array.isArray(r.amenities) ? r.amenities : null,
    neighborhood: r.neighborhood ?? null,
    hostLivesIn: r.host_lives_in ?? r.hostLivesIn ?? null,
    idealRenterPrefs: sanitizeIdealRenterPrefs(r.ideal_renter_prefs ?? r.idealRenterPrefs),
  };
}

/**
 * Host-side fit (0-100) of one renter for one listing. Missing data is skipped and the rest re-weighted (never a penalty).
 * Pets are dealbreaker-level: a renter whose pet the listing doesn't allow (or whose allergy meets pets living there) is
 * 'not_a_fit' with score HOST_PET_CONFLICT_SCORE. Ideal-renter preferences apply to non-live-in listings only (live-in hosts get
 * their own "You & the host" score on the live-in branch).
 */
export function scoreRenterForListing(renter: RenterFacts, listing: HostListingFacts, opts: { today?: string } = {}): HostFitResult {
  const pc = listingPetCheck(renter.pets, listing.petPolicy, { kinds: (listing.homePetKinds ?? null) as PetKind[] | null }, listing.amenities);
  if (pc.status === 'blocked' || pc.status === 'allergy_conflict') {
    return { status: 'not_a_fit', code: pc.status === 'blocked' ? 'pets_policy' : 'pets_allergy', score: HOST_PET_CONFLICT_SCORE, reason: pc.status === 'blocked' ? (pc.text ?? 'Pet not allowed').replace(/^Not a fit, /, 'Not a fit: ') : 'Not a fit: pets live here and they prefer a home without pets' };
  }
  const parts: HostFitPart[] = [];
  const add = (factor: HostFitFactor, f: FactorScore | null) => { if (f) parts.push({ factor, score: Math.max(0, Math.min(1, f.score)), text: f.text }); };

  const cost = listing.rent ? listing.rent / Math.max(1, listing.shareDivisor ?? 1) : null;
  const bf = budgetFit(renter.budget, cost);
  add('budget', bf);
  add('moveIn', moveInCloseness(renter.moveInDate, listing.availableDate, opts.today));
  add('lease', leaseFit(renter.lease, renter.leaseFlexible, listingLeaseTerms(listing)));
  if (pc.status === 'ok') add('pets', { score: 1, text: 'Pet allowed' });
  if (!listing.hostLivesIn) {
    const ideal = idealRenterFit(listing.idealRenterPrefs, renter.lifestyle);
    if (ideal) add('ideal', { score: ideal.score, text: ideal.parts.filter((p) => p.score < 0.6)[0]?.text ?? ideal.parts[0].text });
  }
  if (renter.preferredAreas.length && listing.neighborhood) {
    const n = norm(listing.neighborhood);
    const hit = !!n && renter.preferredAreas.some((a) => { const x = norm(a); return !!x && (n.includes(x) || x.includes(n)); });
    add('area', { score: hit ? 1 : 0.2, text: hit ? `Wants ${listing.neighborhood}` : 'Looking in other areas' });
  }
  if (renter.wants && renter.wants !== 'any' && typeof listing.isWhole === 'boolean') {
    const ok = (renter.wants === 'whole') === listing.isWhole;
    add('type', { score: ok ? 1 : 0, text: ok ? (listing.isWhole ? 'Wants a whole place' : 'Wants a room') : (listing.isWhole ? 'Wants a room' : 'Wants a whole place') });
  }

  let w = 0, e = 0;
  for (const p of parts) { w += HOST_FIT_WEIGHTS[p.factor]; e += HOST_FIT_WEIGHTS[p.factor] * p.score; }
  let score = w ? Math.round((e / w) * 100) : 50;
  if (bf && bf.overBy > 0.1) score = Math.min(score, 59);
  const typePart = parts.find((p) => p.factor === 'type');
  const hard = parts.filter((p) => p.score <= 0.1).length;
  if (typePart && typePart.score === 0) score = Math.min(score, hard >= 2 ? 20 : 40);
  else if (hard >= 2) score = Math.min(score, 49);
  return { status: 'ok', score, parts, reason: hostFitReason(parts) };
}

const BAD_ORDER: HostFitFactor[] = ['type', 'budget', 'moveIn', 'lease', 'ideal', 'area', 'pets'];
const GOOD_ORDER: HostFitFactor[] = ['budget', 'moveIn', 'pets', 'lease', 'ideal', 'area', 'type'];
export function hostFitReason(parts: HostFitPart[]): string {
  const by = (o: HostFitFactor[]) => (a: HostFitPart, b: HostFitPart) => o.indexOf(a.factor) - o.indexOf(b.factor);
  const bad = parts.filter((p) => p.score < 0.6).sort(by(BAD_ORDER));
  const good = parts.filter((p) => p.score >= 0.8).sort(by(GOOD_ORDER));
  return [...bad, ...good].slice(0, 3).map((p) => p.text).join(' · ');
}

/** One-line summary of the renter for the Pi host matchmaker prompt (no names, no protected traits). */
export function renterFactsLine(r: RenterFacts): string {
  const b = r.budget ? (r.budget.kind === 'no_limit' ? 'no limit' : `$${Math.round(r.budget.max)}`) : '?';
  const lm = leaseMonthsOf(r.lease);
  const lease = lm ? `${lm <= 1 ? 'month-to-month' : lm + ' months'}${r.leaseFlexible ? ' (flexible)' : ''}` : r.leaseFlexible ? 'flexible' : '?';
  const pets = r.pets.has === true ? `has ${r.pets.kinds.length ? r.pets.kinds.join('+') : 'a pet'}` : r.pets.has === false ? 'no pets' : '?';
  return `Move-in: ${r.moveInDate ?? '?'} | Budget: ${b} | Lease: ${lease} | Pets: ${pets}`;
}
