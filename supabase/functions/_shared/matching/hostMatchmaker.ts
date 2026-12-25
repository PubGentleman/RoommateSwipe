/**
 * Bidirectional Host Matchmaker (CTO-33, Dec 25 2026). Pure, deterministic, $0 AI cost.
 *
 * Uses Rhome's EXISTING shared matching engine; there is no parallel scorer here:
 *  - scoreMatch()            the shared 15-category roommate scorer (supabase/functions/_shared/matching/scoring.ts)
 *  - scoreRenterForListing() the shared host-side listing fit (listingFit.ts)
 *  - isLiveInHostListing()   the shared live-in listing test (../liveInHost.ts)
 *  - housingRules helpers    discriminatory-phrase + protected-characteristic scrubbing (housingRules.ts, fairHousing.ts)
 *
 * STRICT TWO-TIER FAIR HOUSING SPLIT
 *  Tier "live_in"  : eligible live-in host = listing.host_lives_in === true + a private/shared room + individual host
 *                    (never agent / broker / company) + the not-publicly-assisted attestation. Runs the full shared
 *                    15-category scorer in BOTH directions (host -> renter with the host's weighting, renter -> host with the
 *                    renter's weighting) and combines that mutual fit with the listing fit. A mutual-friends signal is
 *                    supported ONLY in this tier, and only from a real count supplied by the caller.
 *  Tier "objective": everyone else (non-resident / absentee hosts, brokers, agents, companies, whole-unit "Entire Place"
 *                    listings, live-in listings without the attestation). Objective logistics from listingFit (budget,
 *                    move-in, lease, pets policy, area, room/whole type) + the listing's sanitized neutral house rules.
 *                    Lifestyle / ideal-renter preferences, the host<->renter people score, mutual friends, gender, age,
 *                    birthday, zodiac, occupation and income / credit / voucher proxies are never read, scored or shown.
 *
 * Every displayed line passes hostMatchmakerSafeText() (the Pi piSafeText guard plus income / credit / voucher proxies).
 * Nothing is padded or invented: picks come only from the real renters passed in.
 */
import {
  scoreMatch, fromDbRow, whyYouMatch, mentionsProtectedCharacteristic,
  findDiscriminatoryListingPhrases, scrubForDisplay,
  type MatchProfile,
} from './index.ts';
import { isLiveInHostListing } from '../liveInHost.ts';
import { scoreRenterForListing, renterFactsFromRow, hostListingFactsFromRow, type HostFitPart, type HostFitFactor } from './listingFit.ts';
import type { WeightMultipliers } from './scoring.ts';
import { splitListingDescription } from '../../../../utils/money.ts';

export type HostMatchmakerTier = 'live_in' | 'objective';

// ---------------------------------------------------------------------------------------------------------------
// Fair Housing text guard
// ---------------------------------------------------------------------------------------------------------------

/** Same extra block list as services/piDailyFeedModel.piSafeText (kept local so this module stays runtime-agnostic). */
const PI_EXTRA_BLOCK = /\b(pronouns?|she\/her|he\/him|they\/them|what i do|works? as|job|career|student|income|salary|birth ?day|born in|nurse|doctor|lawyer|teacher|engineer|accountant|banker|bartender|realtor)\b/i;
/** Income-source, credit and voucher proxies that host-side surfaces must never show. */
const HOST_PROXY_BLOCK = /\b(credit(\s*score|\s*history|\s*check)?|fico|guarantors?|co-?signers?|pay\s*stubs?|proof\s+of\s+(income|employment)|income|earn(s|ings)?|salary|w-?2|employ(ed|ment|er)|vouchers?|section\s*8|subsid(y|ies|ized)|assistance program|benefits)\b/i;

/** piSafeText for host matchmaker surfaces: returns the text when safe to show, otherwise null. */
export function hostMatchmakerSafeText(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  const s = text.replace(/\s+/g, ' ').trim();
  if (!s) return null;
  if (mentionsProtectedCharacteristic(s) || PI_EXTRA_BLOCK.test(s) || HOST_PROXY_BLOCK.test(s)) return null;
  if (findDiscriminatoryListingPhrases(s).length) return null;
  return s;
}

const safeLines = (lines: ReadonlyArray<unknown>, max: number): string[] => {
  const out: string[] = [];
  for (const l of lines) {
    const s = hostMatchmakerSafeText(l);
    if (s && !out.includes(s)) out.push(s);
    if (out.length >= max) break;
  }
  return out;
};

// ---------------------------------------------------------------------------------------------------------------
// Tier
// ---------------------------------------------------------------------------------------------------------------

export interface HostMatchmakerListing extends Record<string, any> {}

/**
 * "live_in" only for an eligible live-in host listing: host lives in + private/shared room + individual host
 * (isLiveInHostListing) AND the not-publicly-assisted attestation. Everything else is "objective".
 */
export function hostMatchmakerTier(listing: HostMatchmakerListing | null | undefined, hostType?: string | null): HostMatchmakerTier {
  if (!listing) return 'objective';
  const l = listing as Record<string, any>;
  const roomType = l.room_type ?? l.roomTypeRaw ?? l.roomType ?? null;
  const ht = String(hostType ?? l.host_type ?? l.hostType ?? 'individual').toLowerCase();
  if (ht !== 'individual' && ht !== 'host') return 'objective';
  const liveIn = isLiveInHostListing({
    host_lives_in: l.host_lives_in ?? l.hostLivesIn ?? null,
    room_type: roomType,
    host_type: ht,
  });
  if (!liveIn) return 'objective';
  const lt = String(l.listing_type ?? l.listingType ?? '').toLowerCase();
  if (lt === 'entire_apartment') return 'objective';
  const attested = l.not_publicly_assisted_attested_at ?? l.notPubliclyAssistedAttestedAt ?? l.notPubliclyAssistedAttested ?? null;
  return attested ? 'live_in' : 'objective';
}

// ---------------------------------------------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------------------------------------------

export interface HostMatchmakerRenter {
  id: string;
  name?: string | null;
  /** Raw users row (host-safe columns) when available. */
  userRow?: Record<string, any> | null;
  /** Raw profiles row (host-safe columns) when available. */
  profileRow?: Record<string, any> | null;
  /** Real mutual-friend count, only used in the live-in tier. Absent = no signal (never invented). */
  mutualFriendsCount?: number | null;
}

export interface HostMatchmakerHost {
  userRow?: Record<string, any> | null;
  profileRow?: Record<string, any> | null;
  /** Host's own slider x learned multipliers (optional). */
  multipliers?: WeightMultipliers;
}

export interface HostMatchmakerOptions {
  hostType?: string | null;
  today?: string;
  /** Max picks returned (default 3). */
  limit?: number;
}

export interface HostMatchmakerPick {
  renterId: string;
  name: string;
  tier: HostMatchmakerTier;
  /** 0-100 combined score used for ordering. */
  score: number;
  badge: string;
  /** live_in only: mutual people fit (both directions of the shared 15-category scorer). */
  mutualFit?: number | null;
  hostToRenter?: number | null;
  renterToHost?: number | null;
  listingFit: number | null;
  mutualFriends?: number;
  reasons: string[];
  houseRules: string[];
  notAFit: boolean;
}

// ---------------------------------------------------------------------------------------------------------------
// Objective tier helpers
// ---------------------------------------------------------------------------------------------------------------

/** Logistics factors allowed on the objective tier. "ideal" (lifestyle preferences) is deliberately excluded. */
const OBJECTIVE_FACTORS: readonly HostFitFactor[] = ['budget', 'moveIn', 'lease', 'pets', 'area', 'type'];
const OBJECTIVE_WEIGHTS: Record<string, number> = { budget: 30, moveIn: 20, lease: 10, pets: 5, area: 10, type: 10 };

function objectiveListingFit(renter: HostMatchmakerRenter, listing: HostMatchmakerListing, today?: string) {
  const p = { ...(renter.profileRow ?? {}), ...(renter.profileRow ? {} : camelToFacts(renter)) };
  const facts = renterFactsFromRow(p, renter.userRow ?? null);
  // Allergy is private and never used host-side (renterFactsFromRow already drops it).
  const lf = hostListingFactsFromRow(listing);
  // Ideal-renter (lifestyle) preferences are never used on the objective tier.
  const res = scoreRenterForListing(facts, { ...lf, idealRenterPrefs: null, hostLivesIn: true }, today ? { today } : {});
  if (res.status === 'not_a_fit') return { notAFit: true as const, score: res.score, parts: [] as HostFitPart[], reasons: [res.reason] };
  const parts = res.parts.filter((x) => OBJECTIVE_FACTORS.includes(x.factor));
  let w = 0, e = 0;
  for (const x of parts) { w += OBJECTIVE_WEIGHTS[x.factor] ?? 0; e += (OBJECTIVE_WEIGHTS[x.factor] ?? 0) * x.score; }
  let score = w ? Math.round((e / w) * 100) : 50;
  const budget = parts.find((x) => x.factor === 'budget');
  if (budget && budget.score <= 0.45) score = Math.min(score, 59);
  const type = parts.find((x) => x.factor === 'type');
  if (type && type.score === 0) score = Math.min(score, 40);
  if (parts.filter((x) => x.score <= 0.1).length >= 2) score = Math.min(score, 49);
  const bad = parts.filter((x) => x.score < 0.6).sort((a, b) => a.score - b.score);
  const good = parts.filter((x) => x.score >= 0.8);
  return { notAFit: false as const, score, parts, reasons: [...bad, ...good].map((x) => x.text) };
}

/** Fallback when only the mapped AgentRenter (camelCase) is available. */
function camelToFacts(r: HostMatchmakerRenter & Record<string, any>): Record<string, any> {
  const a = r as Record<string, any>;
  return {
    move_in_date: a.moveInDate ?? null,
    budget_max: a.budgetMax ?? null,
    budget_no_limit: a.budgetNoLimit === true,
    lease_duration: a.leaseDuration ?? null,
    lease_flexible: typeof a.leaseFlexible === 'boolean' ? a.leaseFlexible : null,
    has_pets: a.petFacts?.has ?? (typeof a.hasPets === 'boolean' ? a.hasPets : null),
    pet_kinds: a.petFacts?.kinds ?? null,
    pets_okay: a.petFacts?.okay ?? a.petsOkay ?? null,
    preferred_neighborhoods: a.preferred_neighborhoods ?? [],
    apartment_search_type: a.apartmentSearchType ?? null,
    listing_type_preference: a.listingTypePreference ?? null,
  };
}

/** The listing's house rules, split into sentences, with discriminatory or protected-characteristic sentences removed. */
export function sanitizedNeutralHouseRules(listing: HostMatchmakerListing | null | undefined, max = 3): string[] {
  const l = (listing ?? {}) as Record<string, any>;
  const raw = typeof l.house_rules === 'string' && l.house_rules.trim() ? l.house_rules : splitListingDescription(l.description).houseRules;
  if (!raw || !raw.trim()) return [];
  const cleaned = scrubForDisplay(raw);
  const sentences = cleaned.split(/(?<=[.!?;\n])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  return safeLines(sentences, max);
}

// ---------------------------------------------------------------------------------------------------------------
// Live-in tier helpers
// ---------------------------------------------------------------------------------------------------------------

const clamp100 = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

/** Harmonic mean: a one-sided fit cannot carry a mutual score. */
export function mutualOf(a: number, b: number): number {
  if (a <= 0 || b <= 0) return 0;
  return (2 * a * b) / (a + b);
}

export const LIVE_IN_MUTUAL_WEIGHT = 0.6;
export const LIVE_IN_LISTING_WEIGHT = 0.4;
/** Mutual friends (live-in only): +1 point per mutual friend, at most +3. */
export const MUTUAL_FRIENDS_MAX_BONUS = 3;
const MIN_DIRECTION_CONFIDENCE = 0.3;

function profileOf(userRow: Record<string, any> | null | undefined, profileRow: Record<string, any> | null | undefined): MatchProfile {
  return fromDbRow(userRow ?? {}, profileRow ?? {});
}

// ---------------------------------------------------------------------------------------------------------------
// Scoring one renter
// ---------------------------------------------------------------------------------------------------------------

export function scoreHostMatchmakerCandidate(
  host: HostMatchmakerHost | null | undefined,
  renter: HostMatchmakerRenter,
  listing: HostMatchmakerListing,
  opts: HostMatchmakerOptions = {},
): HostMatchmakerPick {
  const tier = hostMatchmakerTier(listing, opts.hostType);
  const name = hostMatchmakerSafeText(renter.name) ?? 'Renter';
  const houseRules = sanitizedNeutralHouseRules(listing);

  if (tier === 'objective') {
    const fit = objectiveListingFit(renter, listing, opts.today);
    const reasons = safeLines(fit.reasons, 3);
    return {
      renterId: renter.id, name, tier, score: clamp100(fit.score),
      badge: fit.notAFit ? 'Not a fit' : `Listing fit ${clamp100(fit.score)}%`,
      listingFit: fit.notAFit ? null : clamp100(fit.score),
      reasons: reasons.length ? reasons : (fit.notAFit ? [] : ['Not enough listing details yet to explain this fit']),
      houseRules, notAFit: fit.notAFit,
    };
  }

  // Live-in tier: listing fit (shared host-side fit) + bidirectional mutual people fit (shared 15-category scorer).
  const lf = scoreRenterForListing(
    renterFactsFromRow(renter.profileRow ?? camelToFacts(renter), renter.userRow ?? null),
    hostListingFactsFromRow(listing),
    opts.today ? { today: opts.today } : {},
  );
  const listingFit = lf.status === 'ok' ? lf.score : lf.score;
  const listingReasons = lf.status === 'ok' ? lf.parts.filter((x) => x.score >= 0.8 || x.score < 0.6).map((x) => x.text) : [lf.reason];

  let mutualFit: number | null = null, h2r: number | null = null, r2h: number | null = null;
  const peopleReasons: string[] = [];
  if (host?.profileRow || host?.userRow) {
    const hp = profileOf(host.userRow, host.profileRow);
    const rp = profileOf({ ...(renter.userRow ?? {}), id: renter.id }, renter.profileRow);
    const fwd = scoreMatch(hp, rp, { multipliers: host.multipliers });
    const rev = scoreMatch(rp, hp);
    if (fwd.confidence >= MIN_DIRECTION_CONFIDENCE && rev.confidence >= MIN_DIRECTION_CONFIDENCE) {
      h2r = fwd.rankScore; r2h = rev.rankScore;
      mutualFit = mutualOf(fwd.dealbreaker ? 0 : fwd.score, rev.dealbreaker ? 0 : rev.score);
      const why = whyYouMatch(fwd, 3);
      peopleReasons.push(...why.reasons);
    }
  }

  const friends = typeof renter.mutualFriendsCount === 'number' && Number.isFinite(renter.mutualFriendsCount) && renter.mutualFriendsCount > 0
    ? Math.floor(renter.mutualFriendsCount) : 0;
  const bonus = Math.min(MUTUAL_FRIENDS_MAX_BONUS, friends);
  if (friends) peopleReasons.push(`${friends} mutual friend${friends === 1 ? '' : 's'} on Rhome`);

  const base = mutualFit == null ? listingFit : LIVE_IN_MUTUAL_WEIGHT * mutualFit + LIVE_IN_LISTING_WEIGHT * listingFit;
  const notAFit = lf.status === 'not_a_fit';
  const score = notAFit ? clamp100(lf.score) : clamp100(base + bonus);
  // A real mutual-friends line (live-in only) is always kept; the rest fill up to 3 lines.
  const friendLine = friends ? safeLines([`${friends} mutual friend${friends === 1 ? '' : 's'} on Rhome`], 1) : [];
  const reasons = [...safeLines([...peopleReasons.filter((x) => !/mutual friend/.test(x)), ...listingReasons], 3 - friendLine.length), ...friendLine];
  return {
    renterId: renter.id, name, tier, score,
    badge: notAFit ? 'Not a fit' : mutualFit == null ? `Listing fit ${clamp100(listingFit)}%` : `Mutual fit ${clamp100(mutualFit)}%`,
    mutualFit: mutualFit == null ? null : clamp100(mutualFit),
    hostToRenter: h2r == null ? null : clamp100(h2r),
    renterToHost: r2h == null ? null : clamp100(r2h),
    listingFit: clamp100(listingFit),
    ...(friends ? { mutualFriends: friends } : {}),
    reasons: reasons.length ? reasons : ['Not enough shared details yet to explain this match'],
    houseRules, notAFit,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Picks
// ---------------------------------------------------------------------------------------------------------------

export interface HostMatchmakerResult {
  tier: HostMatchmakerTier;
  picks: HostMatchmakerPick[];
  /** Honest status line (never a fabricated count). */
  status: string;
  houseRules: string[];
}

export function buildHostMatchmakerPicks(
  host: HostMatchmakerHost | null | undefined,
  renters: readonly HostMatchmakerRenter[],
  listing: HostMatchmakerListing | null | undefined,
  opts: HostMatchmakerOptions = {},
): HostMatchmakerResult {
  const tier = hostMatchmakerTier(listing, opts.hostType);
  const houseRules = sanitizedNeutralHouseRules(listing);
  if (!listing) return { tier, picks: [], status: 'Pick a listing to see Pi matchmaker picks.', houseRules };
  const seen = new Set<string>();
  const scored = (renters ?? [])
    .filter((r) => r && r.id && !seen.has(r.id) && (seen.add(r.id), true))
    .map((r) => scoreHostMatchmakerCandidate(host, r, listing, opts))
    .filter((p) => !p.notAFit)
    .sort((a, b) => b.score - a.score || a.renterId.localeCompare(b.renterId));
  const picks = scored.slice(0, Math.max(0, opts.limit ?? 3));
  const status = picks.length
    ? `${picks.length} pick${picks.length === 1 ? '' : 's'} from ${scored.length} renter${scored.length === 1 ? '' : 's'} you can browse right now`
    : 'No renter picks for this listing yet. New renters will show up here as they join.';
  return { tier, picks, status, houseRules };
}

export const HOST_MATCHMAKER_TIER_NOTE: Record<HostMatchmakerTier, string> = {
  live_in: 'Mutual fit compares how you and each renter fit as housemates, both ways, plus how the room fits their search.',
  objective: 'Ranked on listing logistics only: budget, move-in timing, lease, pets policy, area and room type.',
};
