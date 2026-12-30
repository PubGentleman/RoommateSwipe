import { rowPassesBasics } from '../utils/deckBasics';
import { supabase } from '../lib/supabase';
import { RECEIVED_INTEREST_ACTIONS } from '../utils/sidebarStats';
import { storedCityValuesFor } from '../constants/launchCities';
import { fetchLiveProfileBoostUserIds } from './profileBoostService';
import { placeBoostedFairly } from '../utils/boostRotation';
import { getRecencyMultiplier, isWithinActivityCutoff } from '../utils/activityDecay';
import { getClosestNeighborhoodDistance } from '../utils/locationData';
import {
  buildExclusionSet,
  rankDeck,
  fromDbRow,
  scoreMatch,
  featureVector,
  whyYouMatch,
  applyOptInGenderPreference,
  keepServerAllowedCandidates,
  normalizeGenderPreference,
  normalizeSelfGender,
  combineMultipliers,
  sliderMultipliers,
  type MatchProfile,
  type WeightMultipliers,
  type WhyYouMatch,
  type Category,
  type DeckStage,
  type SwipeRecord,
  type GenderPreferenceOption,
  type SelfGender,
  type DeckFilters,
  type RankerModel,
  type OptInExtras,
  widenFilters,
  recyclablePasses,
  optInExtrasFromRows,
} from '../utils/matchingCore';
import { neighborhoodsForStations } from '../utils/stationNeighborhoods';
import { fetchCommuteOverlap, type CommutePair } from './commuteOverlapService';
import { fetchPetFlags, type PetFlags } from './petFlagsService';
import { petFactsOfProfile } from '../supabase/functions/_shared/matching/pets';
import { logMatchSignal, getPreferenceModel, refreshPreferenceModel } from './matchLearningService';
import { recordLiveInSignal } from './liveInScoreService';
import { getCachedDeckRanking, generateDeckReranking } from './piMatchingService';
import { RENTER_PLAN_LIMITS, normalizeRenterPlan } from '../constants/renterPlanLimits';
import { getWeightProfile, recordSwipeWithScores, recalculateLearnedWeights } from './matchWeightService';
import { createErrorHandler } from '../utils/errorLogger';
import { withTimeout } from '../utils/asyncHelpers';
import { PREFERENCE_MODEL_ENABLED } from '../constants/preferenceModelFlag';

import { fetchMyUserRow, fetchMyProfileRow, attachVisibleUserGenders, USER_WITH_PROFILE_PUBLIC_SELECT } from '../lib/publicColumns';
import { GENDER_PREFERENCES_ENABLED } from '../supabase/functions/_shared/featureFlags.ts';
import { filterRoommateCandidateIds } from './roommateGenderFilter';
import { assertRenterFeature, handleRenterPaywallError, RenterPlanRequiredError, noteRenterSwipe } from './renterPaywallService';
import { fetchPriorityIds, handleUndoRefusal } from './renterEliteService';
import { RENTER_PAYWALL_ENABLED } from '../constants/renterPaywall';
import { isRenterSwipeLimitError, promotePriority } from '../supabase/functions/_shared/renterPaywall.ts';
import { requestRenterPaywall } from '../utils/renterPaywallEvents';
import { HOST_ROOMMATE_PROFILE_ENABLED } from '../constants/hostRoommateFlag';
import { applyRoommateCandidateRoles, isAlsoHosting } from '../supabase/functions/_shared/hostRoommate';
export interface SwipeDeckFilters {
  budgetMin?: number;
  budgetMax?: number;
  roomType?: string;
  minCompatibility?: number;
  neighborhoods?: string[];
  zipCode?: string;
  searchType?: string;
  /** Move-in target + window (days either side) — hard filter when set. */
  moveInDate?: string;
  moveInWindowDays?: number;
  /** Explicit, user-chosen roommate gender filter from the filter sheet (opt-in). */
  genderPref?: string;
  gender?: string;
}

/**
 * How the deck was requested:
 *  - 'normal': unseen people only (default).
 *  - 'widened': the user tapped "Widen filters" (budget ±15%, whole city/any area, +30 days).
 *  - 'look_again': the user tapped "Look again at people you passed on" — passes at least
 *    14 days old, fewest prior passes first, never blocked/reported, never liked/matched.
 * Nothing switches modes automatically, and nothing below the score threshold is added.
 */
export type DeckMode = 'normal' | 'widened' | 'look_again' | 'loop';

export interface DeckMatchInfo {
  score: number;
  confidence: number;
  rankScore: number;
  explore: boolean;
  source: 'model' | 'cosine' | 'rules';
  why: WhyYouMatch;
  features: Partial<Record<Category, number>>;
  optInReasons: string[];
  /** Hard pet conflict (new-field answers), capped at 35. Never names anyone. */
  petConflict?: { label: string; detail?: string } | null;
  /** Information only: pet allergy listed / service or support animal. */
  petNotes?: string[];
}

/** Disclosure + empty-state info for the UI. */
export interface DeckMeta {
  mode: DeckMode;
  hiddenUnknownGender: number;
  /** True when the deck came back empty: show <EmptyDeckState/>. */
  exhausted: boolean;
  /** How many passes are old enough for "look again" (0 ⇒ disable that action). */
  recyclableCount: number;
  /** Which filters "Widen filters" would relax (empty ⇒ nothing to widen). */
  widenable: string[];
  /** CTO-230: true when the deck looped back to people the user passed on (automatically, or mode 'loop'). */
  looped?: boolean;
}

let lastDeckMeta: DeckMeta = { mode: 'normal', hiddenUnknownGender: 0, exhausted: false, recyclableCount: 0, widenable: [] };
export function getLastDeckMeta(): DeckMeta {
  return lastDeckMeta;
}

// Never show the same person twice in one app session (any mode).
const sessionSeen = new Set<string>();
export function markSeenThisSession(id: string) { sessionSeen.add(id); }
export function resetDeckSession() { sessionSeen.clear(); }
export function getSessionSeen(): ReadonlySet<string> { return sessionSeen; }


function rowOptedIntoGenderFilter(profile: any): boolean {
  if (!GENDER_PREFERENCES_ENABLED) return false; // switched off: no one is filtered; stored values stay as they are
  if (typeof profile?.gender_filter_opt_in === 'boolean') return profile.gender_filter_opt_in;
  return normalizeGenderPreference(profile?.household_gender_preference) !== 'any';
}

export function toDeckFilters(filters?: SwipeDeckFilters): DeckFilters {
  return {
    budgetMin: filters?.budgetMin,
    budgetMax: filters?.budgetMax,
    neighborhoods: filters?.neighborhoods,
    moveInDate: filters?.moveInDate,
    moveInWindowDays: filters?.moveInWindowDays,
  };
}

/**
 * Pure deck assembly (unit-tested): opt-in gender preference, room type,
 * activity cutoff, then rankDeck (hard filters → learned/cosine ranker with
 * exploration → threshold → session no-repeat).
 */
export function buildDeckFromRows(params: {
  viewerId: string;
  viewer: MatchProfile;
  viewerGender: { pref: GenderPreferenceOption; optedIn: boolean; gender?: SelfGender };
  rows: any[];
  filters?: SwipeDeckFilters;
  deckFilters?: DeckFilters;
  signalCount: number;
  multipliers?: WeightMultipliers;
  model?: RankerModel | null;
  viewerExtras?: OptInExtras;
  sessionSeen?: ReadonlySet<string>;
  now?: Date;
  /**
   * Server-side roommate gender filter result (draft 52). When given, it replaces the local gender logic: only these ids stay.
   * 'unavailable' (RPC failed) fails closed: nobody who opted in, and nobody if the viewer opted in, can be shown.
   */
  genderAllowedIds?: ReadonlySet<string> | 'unavailable';
  /** Overlap with the viewer's private commute area, from the roommate_commute_overlap RPC (never a work location). */
  commuteOverlap?: ReadonlyMap<string, CommutePair>;
  /** Other renters' pet allergy / service-animal flags (roommate_pet_flags, draft 172). Private columns, so they come from the RPC. */
  petFlags?: ReadonlyMap<string, PetFlags>;
}): { deck: any[]; hiddenUnknownGender: number } {
  const { viewer, filters } = params;
  const now = params.now ?? new Date();
  let rows = params.rows.filter(rowPassesBasics);

  // Roommate gender preference: opt-in only, never a default (R6). Blank or title-case values are normalized; blank never bypasses an opted-in filter.
  // In the app the filter runs on the server (draft 52) because other users' gender is not readable; the local branch is the pure, tested fallback.
  let hiddenUnknownGender = 0;
  if (params.genderAllowedIds) {
    rows = keepServerAllowedCandidates(rows, params.genderAllowedIds, {
      viewerOptedIn: GENDER_PREFERENCES_ENABLED && params.viewerGender.optedIn && params.viewerGender.pref !== 'any',
      candidateOptedIn: (r) => rowOptedIntoGenderFilter(r.profile),
    });
  } else {
    const g = applyOptInGenderPreference(
      { viewerPref: params.viewerGender.pref, viewerOptedIn: GENDER_PREFERENCES_ENABLED && params.viewerGender.optedIn, viewerGender: params.viewerGender.gender },
      rows.map((r) => ({
        item: r,
        gender: normalizeSelfGender(r.gender ?? r.profile?.gender),
        pref: normalizeGenderPreference(r.profile?.household_gender_preference),
        optedIn: rowOptedIntoGenderFilter(r.profile),
      })),
    );
    rows = g.kept;
    hiddenUnknownGender = g.hiddenUnknownGender;
  }

  if (filters?.roomType) {
    rows = rows.filter((p) => !p.profile?.room_type || p.profile.room_type === filters.roomType);
  }
  rows = rows.filter((p) => isWithinActivityCutoff(p.last_active_at));

  const ranked = rankDeck({
    viewer,
    candidates: rows.map((r) => ({
      item: r,
      profile: withPetFlags(withCommutePair(fromDbRow(r), params.commuteOverlap?.get(String(r.id))), params.petFlags?.get(String(r.id))),
      recency: getRecencyMultiplier(r.last_active_at),
      extras: optInExtrasFromRows(r, null, now),
    })),
    signalCount: params.signalCount,
    scoreOptions: { multipliers: params.multipliers, geo: deckGeo },
    seed: `${params.viewerId}:${now.toISOString().slice(0, 10)}`,
    filters: params.deckFilters ?? toDeckFilters(filters),
    model: params.model,
    viewerExtras: params.viewerExtras,
    minScore: filters?.minCompatibility,
    sessionSeen: params.sessionSeen as Set<string> | undefined,
  });

  const deck = ranked.map((r) => ({
    ...r.item,
    // Small "Also hosting" tag on the card for a host who opted into roommate matching.
    also_hosting: isAlsoHosting(r.item),
    compatibility: Math.round(r.match.score),
    _match: {
      score: r.match.score,
      confidence: r.match.confidence,
      rankScore: r.rank,
      explore: r.explore,
      source: r.source,
      why: whyYouMatch(r.match),
      features: featureVector(r.match),
      petConflict: r.match.petConflict ?? null,
      petNotes: r.match.petNotes,
      optInReasons: r.optInBoost.reasons,
    } as DeckMatchInfo,
  }));
  return { deck, hiddenUnknownGender };
}

/** Add the other renter's allergy / service-animal flags to their pet facts (information for the pet check; never sent to AI). */
function withPetFlags<T extends { pets?: any; petsOwn?: boolean; petsAccept?: boolean; petType?: string }>(p: T, flags?: PetFlags): T {
  if (!flags) return p;
  const f = petFactsOfProfile(p as any);
  return { ...p, pets: { ...f, allergy: flags.pet_allergy ?? f.allergy, service: flags.service_animal ?? f.service } };
}

function withCommutePair<T extends { commutePair?: CommutePair }>(p: T, pair?: CommutePair): T {
  return pair ? { ...p, commutePair: pair } : p;
}

const deckGeo = {
  neighborhoodDistanceMiles: (a: string[], b: string[]) => getClosestNeighborhoodDistance(a, b)?.distance ?? null,
  stationNeighborhoods: neighborhoodsForStations,
};

/** The learned preference model only when its flag is on (default OFF: null, so the deck order is unchanged). */
export async function loadPreferenceModelIfEnabled(userId: string, enabled: boolean = PREFERENCE_MODEL_ENABLED) {
  if (!enabled) return null;
  return getPreferenceModel(userId).catch(() => null);
}

/**
 * The deck's own score for one pair, for screens that show a single person (profile page, breakdown sheet).
 * Same inputs and options as getSwipeDeck: public rows through fromDbRow, the viewer's slider + learned weights, the neighborhood distance helper.
 * Before this, those screens ran a second scorer on different inputs, so a card at 98% could open to 88%, and a blank profile to 82%.
 */
export async function scoreRoommatePair(viewerId: string, otherUserRow: any, otherProfileRow?: any) {
  const [{ data: vu }, { data: vp }] = await Promise.all([fetchMyUserRow(), fetchMyProfileRow()]);
  const [model, weightProfile] = await Promise.all([
    loadPreferenceModelIfEnabled(viewerId),
    getWeightProfile(viewerId).catch(() => null),
  ]);
  const multipliers = combineMultipliers(sliderMultipliers(weightProfile as any), model);
  const otherId = String(otherUserRow?.id ?? '');
  const [overlap, flags] = await Promise.all([fetchCommuteOverlap([otherId]), fetchPetFlags([otherId])]);
  return scoreMatch(fromDbRow(vu || { id: viewerId }, vp), withPetFlags(withCommutePair(fromDbRow(otherUserRow, otherProfileRow), overlap.get(otherId)), flags.get(otherId)), { multipliers, geo: deckGeo });
}

/** Offline-trained ranker JSON, if one has been approved for production. None ships by default. */
let rankerModel: RankerModel | null = null;
export function setRankerModel(m: RankerModel | null) {
  rankerModel = m && m.trainedOn === 'export' ? m : null; // synthetic models are never used live
}

async function loadExclusions(userId: string) {
  const [blockedResult, blockedByResult, reportsResult, swipedResult, matchesResult] = await Promise.all([
    supabase.from('blocked_users').select('blocked_id').eq('blocker_id', userId),
    supabase.from('blocked_users').select('blocker_id').eq('blocked_id', userId),
    supabase.from('reports').select('reported_id').eq('reporter_id', userId).eq('reported_type', 'user'),
    supabase.from('interest_cards').select('recipient_id, action, created_at').eq('sender_id', userId),
    supabase.from('matches').select('user_id_1, user_id_2').or(`user_id_1.eq.${userId},user_id_2.eq.${userId}`),
  ]);
  const blocked: string[] = [
    ...(blockedResult.data || []).map((b: any) => b.blocked_id),
    ...(blockedByResult.data || []).map((b: any) => b.blocker_id),
    ...(reportsResult.data || []).map((r: any) => r.reported_id),
  ];
  const swipes: SwipeRecord[] = (swipedResult.data || []) as SwipeRecord[];
  const matchedIds: string[] = (matchesResult.data || []).map((m: any) => (m.user_id_1 === userId ? m.user_id_2 : m.user_id_1));
  return { blocked, swipes, matchedIds };
}

export async function getSwipeDeck(userId: string, city?: string, filters?: SwipeDeckFilters, mode: DeckMode = 'normal', options?: { ignoreSessionSeen?: boolean; autoLoop?: boolean }): Promise<any[]> {
  if (!userId) return [];

  const { blocked, swipes, matchedIds } = await loadExclusions(userId);

  const [{ data: viewerUser }, { data: viewerProfile }] = await Promise.all([
    fetchMyUserRow(),
    fetchMyProfileRow(),
  ]);

  const searchType = filters?.searchType ?? viewerProfile?.apartment_search_type;
  if (searchType === 'solo' || searchType === 'with_partner') {
    return [];
  }

  const explicitPref = filters?.genderPref ? normalizeGenderPreference(filters.genderPref) : undefined;
  const storedPref = normalizeGenderPreference(viewerProfile?.household_gender_preference);
  const viewerGender = {
    pref: explicitPref ?? storedPref,
    optedIn: GENDER_PREFERENCES_ENABLED && (explicitPref ? explicitPref !== 'any' : rowOptedIntoGenderFilter(viewerProfile)),
    gender: normalizeSelfGender(filters?.gender ?? viewerUser?.gender),
  };

  const viewer = fromDbRow(viewerUser || { id: userId }, viewerProfile);
  const viewerExtras = optInExtrasFromRows(viewerUser, viewerProfile);

  const [model, weightProfile] = await Promise.all([
    loadPreferenceModelIfEnabled(userId),
    getWeightProfile(userId).catch(() => null),
  ]);
  const multipliers = combineMultipliers(sliderMultipliers(weightProfile as any), model);
  const signalCount = model?.signalCount ?? 0;

  const baseFilters = toDeckFilters(filters);
  const deckFilters = mode === 'widened' ? widenFilters(baseFilters).filters : baseFilters;
  const normalExclude = buildExclusionSet({ userId, blockedIds: blocked, swipes, matchedIds, stage: 'normal' });
  const recyclable = recyclablePasses({ swipes, excludedIds: [userId, ...blocked, ...matchedIds] });

  // Renters, plus hosts who turned on "Show my roommate profile" (users.roommate_profile_visible, draft 191). Server-side filter,
  // so turning it off removes a host from every deck on the next load. Old role = 'renter' query while the switch is off.
  let query = applyRoommateCandidateRoles(supabase
    .from('users')
    .select(`
      ${USER_WITH_PROFILE_PUBLIC_SELECT},
      boost:boosts(is_active, expires_at)
    `), HOST_ROOMMATE_PROFILE_ENABLED)
    .eq('onboarding_step', 'complete');

  // CTO-230: 'loop' = everyone still eligible, including people the user passed on (no 14-day wait).
  // Liked / super-liked / matched / blocked / reported people and the user themself stay excluded.
  const loopExclude = new Set<string>([userId, ...blocked, ...matchedIds]);
  for (const sw of swipes) if (sw.action !== 'pass') loopExclude.add(sw.recipient_id);

  if (mode === 'look_again') {
    const ids = recyclable.filter((id) => UUID_REGEX.test(id)).slice(0, 100);
    if (ids.length === 0) {
      lastDeckMeta = { mode, hiddenUnknownGender: 0, exhausted: true, recyclableCount: 0, widenable: widenFilters(baseFilters).changes };
      if (options?.autoLoop) {
        const loopDeck: any[] = await getSwipeDeck(userId, city, filters, 'loop', { ignoreSessionSeen: true });
        if (loopDeck.length > 0) {
          lastDeckMeta = { ...lastDeckMeta, mode: 'loop', looped: true, exhausted: false };
          return loopDeck;
        }
      }
      return [];
    }
    query = query.in('id', ids);
  } else {
    const excludeIds = [...(mode === 'loop' ? loopExclude : normalExclude)].filter((id) => UUID_REGEX.test(id));
    if (excludeIds.length) query = query.not('id', 'in', `(${excludeIds.join(',')})`);
    if (city && (mode === 'normal' || mode === 'loop')) query = query.in('city', storedCityValuesFor(city)); // geo-city-browsing-1222: NYC includes borough spellings
  }

  // Live profile boosts in their own query, with the expiry in the query (is_active AND expires_at > now()).
  // Phone check Dec 7 2026: without an order the 100 rows were arbitrary; most are inactive (>30 days, dropped below by
  // isWithinActivityCutoff), so the deck came back empty even with active renters in the city. Newest activity first.
  const [result, liveBoostIds] = await Promise.all([
    query.order('last_active_at', { ascending: false, nullsFirst: false }).limit(100),
    fetchLiveProfileBoostUserIds(),
  ]);
  if (result.error) throw result.error;

  const deckRows: any[] = result.data || [];
  // Draft 52: the gender preference is applied on the server, both sides, without exposing anyone's gender. The deck's own chip choice is passed for this request only.
  const genderFilter = GENDER_PREFERENCES_ENABLED && deckRows.length > 0
    ? await filterRoommateCandidateIds(deckRows.map((r) => r.id), { viewerPref: explicitPref ?? null })
    : null;
  const deckIds = deckRows.map((r) => String(r.id));
  // Elite priority placement (paid renter plans, draft 02): the server says which candidates are on Elite. Empty while OFF.
  const [commuteOverlap, petFlags, priorityIds] = deckRows.length > 0
    ? await Promise.all([fetchCommuteOverlap(deckIds), fetchPetFlags(deckIds), fetchPriorityIds(deckIds)])
    : [undefined, undefined, new Set<string>()];
  const built = buildDeckFromRows({
    viewerId: userId, commuteOverlap, petFlags, viewer, viewerGender, rows: deckRows, filters, deckFilters,
    signalCount, multipliers, model: rankerModel, viewerExtras, sessionSeen: options?.ignoreSessionSeen || mode === 'loop' ? undefined : sessionSeen,
    genderAllowedIds: genderFilter ? (genderFilter.ok ? genderFilter.allowed : 'unavailable') : undefined,
  });
  let deck = built.deck;
  if (mode === 'look_again') {
    // Keep the "fewest prior passes first, oldest first" order from recyclablePasses.
    const order = new Map(recyclable.map((id, i) => [id, i]));
    deck = [...deck].sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  }

  lastDeckMeta = {
    mode,
    hiddenUnknownGender: built.hiddenUnknownGender,
    exhausted: deck.length === 0,
    recyclableCount: recyclable.length,
    widenable: mode === 'widened' ? [] : widenFilters(baseFilters).changes.concat(city ? ['city'] : []),
  };

  // Boosted profiles rotate to the front, keeping smart order inside each group.
  // The embedded boost rows are a second check; a row only counts while it is active and unexpired.
  const isBoosted = (p: any) => liveBoostIds.has(String(p.id))
    || !!p.boost?.some((b: any) => b.is_active && new Date(b.expires_at) > new Date());
  // Elite profiles move up a few places inside the non-boosted part (only people who already passed the filters and ranker).
  const isPriority = (p: any) => priorityIds.has(String(p.id));
  for (const p of deck) if (isPriority(p)) (p as any)._priority = true;
  // CTO-66: boosted profiles are placed AFTER the Pi rerank (below), capped at ~1 in 3 slots.
  let finalDeck = mode === 'look_again'
    ? deck
    : promotePriority(deck, (p) => isPriority(p) && !isBoosted(p));

  const hasPiReranking = mode === 'normal' && await checkPiDeckReranking(userId);
  if (hasPiReranking && finalDeck.length >= 5) {
    try {
      const cached = await getCachedDeckRanking(userId);
      if (cached) {
        finalDeck = applyAIRanking(finalDeck, cached.ranked_user_ids);
      } else {
        const top30Ids = finalDeck.slice(0, 30).map((p: any) => p.id);
        generateDeckReranking(userId, top30Ids).catch(createErrorHandler('discoverService', 'generateDeckReranking'));
      }
    } catch {}
  }

  if (mode !== 'look_again') {
    finalDeck = placeBoostedFairly(finalDeck, isBoosted, userId);
  }
  // Badge data for every surface: live boost from the server query (expiry checked there) or the embedded row.
  for (const p of finalDeck) (p as any).profileBoostLive = isBoosted(p);


  await attachVisibleUserGenders(finalDeck as any[]);
  for (const p of finalDeck) sessionSeen.add(p.id);

  // CTO-230: the roommate deck starts over instead of stopping. When the unseen deck is empty and the
  // caller asked for autoLoop, load everyone still eligible, including people passed on earlier.
  if (options?.autoLoop && mode !== 'loop' && finalDeck.length === 0) {
    const unseenMeta = lastDeckMeta;
    const loopDeck: any[] = await getSwipeDeck(userId, city, filters, 'loop', { ignoreSessionSeen: true });
    if (loopDeck.length > 0) {
      lastDeckMeta = { ...lastDeckMeta, mode: 'loop', looped: true, exhausted: false };
      return loopDeck;
    }
    lastDeckMeta = { ...unseenMeta, looped: false };
  } else if (mode === 'loop') {
    lastDeckMeta = { ...lastDeckMeta, looped: finalDeck.length > 0 };
  }
  return finalDeck;
}

/**
 * "Tell me when new people who fit join." Stores the user's opt-in and a snapshot of
 * their filters; the notify-new-matches Edge Function (file only, not deployed) does the rest.
 */
export async function setNewMatchAlert(userId: string, enabled: boolean, filters?: SwipeDeckFilters, city?: string) {
  if (!userId) throw new Error('Not authenticated');
  const { error } = await supabase.from('deck_new_match_alerts').upsert(
    {
      user_id: userId,
      enabled,
      city: city ?? null,
      filters: filters ? toDeckFilters(filters) : {},
      min_score: filters?.minCompatibility ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error) throw error;
  return { enabled };
}

export async function getNewMatchAlert(userId: string): Promise<boolean> {
  const { data } = await supabase.from('deck_new_match_alerts').select('enabled').eq('user_id', userId).maybeSingle();
  return !!data?.enabled;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** PostgREST / Postgres "function does not exist": the server draft (80) is not applied yet, so use the old direct insert. */
function isMissingRpc(error: any): boolean {
  const code = String(error?.code ?? '');
  return code === 'PGRST202' || code === '42883';
}

/**
 * Record a like or pass through record_swipe (draft 80). The table is unique per (sender, recipient) and senders have no
 * UPDATE/DELETE rights, so a plain INSERT failed with 23505 for every profile that came back after 14 days (D1.9-D1.11).
 * record_swipe replaces an earlier PASS (the AFTER INSERT match trigger still runs) and refuses Super messages (paid, own RPC).
 */
/** The score the card showed, as the integer 0-100 that record_swipe (draft 131) stores; anything else is sent as unknown. */
export function storableDeckScore(score: unknown): number | undefined {
  const n = typeof score === 'number' ? score : typeof score === 'string' && score.trim() !== '' ? Number(score) : NaN;
  if (!Number.isFinite(n)) return undefined;
  const r = Math.round(n);
  return r >= 0 && r <= 100 ? r : undefined;
}

export async function recordSwipeAction(
  userId: string,
  recipientId: string,
  action: 'like' | 'pass',
  score?: number,
  listingId?: string | null,
): Promise<any> {
  // Paid renter plans (RENTER_PAYWALL_ENABLED, default OFF): roommate swiping needs Plus/Elite. No-op while OFF.
  await assertRenterFeature(userId, 'roommate_swipe');
  try {
    const card = await recordSwipeActionInner(userId, recipientId, action, score, listingId);
    noteRenterSwipe(1);   // Plus swipe counter (no-op while OFF)
    return card;
  } catch (e: any) {
    if (handleRenterPaywallError(e, 'roommate_swipe')) throw new RenterPlanRequiredError('roommate_swipe');
    if (RENTER_PAYWALL_ENABLED && isRenterSwipeLimitError(e)) { requestRenterPaywall('swipe_limit'); }
    throw e;
  }
}

async function recordSwipeActionInner(
  userId: string,
  recipientId: string,
  action: 'like' | 'pass',
  score?: number,
  listingId?: string | null,
): Promise<any> {
  const p_score = storableDeckScore(score);
  const cleanListingId = typeof listingId === 'string' && listingId.trim() ? listingId.trim() : null;
  const args: Record<string, unknown> = { p_recipient_id: recipientId, p_action: action };
  if (p_score !== undefined) args.p_score = p_score; // draft 131: stored on the card, and the match keeps the mean of both cards
  if (cleanListingId) args.p_listing_id = cleanListingId; // Pass 9 fix: preserve listing_id on reverse inquiry accept
  const { data, error } = await supabase.rpc('record_swipe', args);
  if (!error) return Array.isArray(data) ? data[0] ?? null : data;
  if (!isMissingRpc(error)) throw error;
  if (cleanListingId) {
    // Server without p_listing_id: retry without it so the swipe itself never fails.
    const retryArgs: Record<string, unknown> = { p_recipient_id: recipientId, p_action: action };
    if (p_score !== undefined) retryArgs.p_score = p_score;
    const retryListing = await supabase.rpc('record_swipe', retryArgs);
    if (!retryListing.error) return Array.isArray(retryListing.data) ? retryListing.data[0] ?? null : retryListing.data;
    if (!isMissingRpc(retryListing.error)) throw retryListing.error;
  }
  if (p_score !== undefined) {
    // Server without draft 131 (no p_score): retry the 2-argument call so the swipe itself never fails.
    const retry = await supabase.rpc('record_swipe', { p_recipient_id: recipientId, p_action: action });
    if (!retry.error) return Array.isArray(retry.data) ? retry.data[0] ?? null : retry.data;
    if (!isMissingRpc(retry.error)) throw retry.error;
  }
  const fallback = await supabase
    .from('interest_cards')
    .insert({
      sender_id: userId,
      recipient_id: recipientId,
      action,
      ...(p_score !== undefined ? { compatibility_score: p_score } : {}),
      ...(cleanListingId ? { listing_id: cleanListingId } : {}),
    })
    .select()
    .single();
  if (fallback.error) throw fallback.error;
  return fallback.data;
}

export async function sendLike(
  userId: string,
  recipientId: string,
  matchScore?: number,
  matchBreakdown?: Record<string, number>,
  matchInfo?: DeckMatchInfo,
  /** The number the card showed, to store on the card (draft 131). null = the card showed no % ("New"). Defaults to the score. */
  storeScore?: number | null,
) {
  if (!userId) throw new Error('Not authenticated');

  const data = await recordSwipeAction(userId, recipientId, 'like', storeScore === null ? undefined : storeScore ?? matchInfo?.score ?? matchScore);

  incrementUsage(userId, 'interest_cards_today').catch(createErrorHandler('discoverService', 'incrementUsage'));

  // Dec 7 2026: no calculate-match-scores call per like any more. It selected dropped columns (always "No profile found"),
  // and a fixed version would fan out to pi-match-insight (paid AI) and generate-group-suggestions on every like.
  // The card's own score is stored by record_swipe instead (draft 131).

  withTimeout(
    supabase.functions.invoke('send-push-notification', {
    body: {
      userId: recipientId,
      type: 'interest_received',
      title: 'Someone likes you!',
      body: 'Open Rhome to see who sent you interest',
      data: {},
    },
  }),
    30000,
    'send-push-notification'
  ).catch(createErrorHandler('discoverService', 'sendInterestNotification'));

  if (matchBreakdown && matchScore !== undefined) {
    recordSwipeWithScores(userId, recipientId, 'like', matchScore, matchBreakdown).catch(createErrorHandler('discoverService', 'recordSwipeWithScores'));
  }
  logMatchSignal(userId, recipientId, 'like', matchInfo?.features, {
    score: matchInfo?.score ?? matchScore, confidence: matchInfo?.confidence, explore: matchInfo?.explore,
  }).catch(createErrorHandler('discoverService', 'logMatchSignal'));
  triggerWeightRecalculation(userId);

  const matchPromise = Promise.resolve(supabase
    .from('matches')
    .select('*')
    .or(`and(user_id_1.eq.${userId},user_id_2.eq.${recipientId}),and(user_id_1.eq.${recipientId},user_id_2.eq.${userId})`)
    .eq('status', 'matched')
    .maybeSingle()
    .then(({ data: match }) => match))
    .catch(createErrorHandler('discoverService', 'checkMatchStatus'));

  return { interestCard: data, matchPromise };
}

export async function sendPass(
  userId: string,
  recipientId: string,
  matchScore?: number,
  matchBreakdown?: Record<string, number>,
  matchInfo?: DeckMatchInfo,
  /** The number the card showed, to store on the card (draft 131). null = the card showed no % ("New"). Defaults to the score. */
  storeScore?: number | null,
) {
  if (!userId) throw new Error('Not authenticated');

  await recordSwipeAction(userId, recipientId, 'pass', storeScore === null ? undefined : storeScore ?? matchInfo?.score ?? matchScore);

  if (matchBreakdown && matchScore !== undefined) {
    recordSwipeWithScores(userId, recipientId, 'pass', matchScore, matchBreakdown).catch(createErrorHandler('discoverService', 'recordSwipeWithScores'));
  }
  logMatchSignal(userId, recipientId, 'pass', matchInfo?.features, {
    score: matchInfo?.score ?? matchScore, confidence: matchInfo?.confidence, explore: matchInfo?.explore,
  }).catch(createErrorHandler('discoverService', 'logMatchSignal'));
  triggerWeightRecalculation(userId);
}

const swipeCounters: Record<string, number> = {};

function triggerWeightRecalculation(userId: string) {
  swipeCounters[userId] = (swipeCounters[userId] || 0) + 1;
  if (swipeCounters[userId] % 10 === 0) {
    recalculateLearnedWeights(userId).catch(createErrorHandler('discoverService', 'recalculateLearnedWeights'));
    refreshPreferenceModel(userId).catch(createErrorHandler('discoverService', 'refreshPreferenceModel'));
  }
}

/**
 * Undo the last like/pass through undo_last_swipe (draft 80). interest_cards has no DELETE policy, so the old client delete
 * removed 0 rows while the app said "undone" (D4.1). The RPC deletes the caller's newest like/pass (not a Super message,
 * not one that already made a match, at most UNDO_WINDOW_MINUTES old) and returns it; anything else is an error the app shows.
 */
export const UNDO_WINDOW_MINUTES = 30;
export async function undoLastAction(userId: string) {
  if (!userId) throw new Error('Not authenticated');

  const { data, error } = await supabase.rpc('undo_last_swipe');
  if (error) {
    if (isMissingRpc(error)) throw new Error('Undo is not available yet.');
    // Paid renter plans (draft 02): undo is Elite-only on the server while the switch is ON.
    if (handleUndoRefusal(error)) throw new Error('Undo is part of Rhome Elite.');
    throw new Error(error.message || 'Could not undo');
  }
  const undone = Array.isArray(data) ? data[0] ?? null : data;
  if (!undone?.recipient_id) throw new Error('Nothing to undo');

  incrementUsage(userId, 'rewinds_today').catch(createErrorHandler('discoverService', 'incrementRewinds'));
  noteRenterSwipe(-1);   // the undone swipe no longer counts toward the Plus daily 50 (no-op while OFF)

  return undone;
}

export async function getReceivedInterestCards(userId: string) {
  if (!userId) return [];

  const { data, error } = await supabase
    .from('interest_cards')
    .select('*, sender:users!sender_id(id, display_name, avatar_url, city)')
    .eq('recipient_id', userId)
    .in('action', [...RECEIVED_INTEREST_ACTIONS])
    .order('created_at', { ascending: false });

  if (!error) return data || [];

  // Fallback without embedded join so a PostgREST join/relationship issue never silently displays 0 likes.
  const fallback = await supabase
    .from('interest_cards')
    .select('*')
    .eq('recipient_id', userId)
    .in('action', [...RECEIVED_INTEREST_ACTIONS])
    .order('created_at', { ascending: false });

  if (fallback.error) {
    throw fallback.error;
  }
  return fallback.data || [];
}

export async function acceptInterestCard(
  userId: string,
  cardId: string,
  senderId: string,
  opts?: { listingId?: string | null },
) {
  if (!userId) throw new Error('Not authenticated');

  const now = new Date().toISOString();

  const { data: updatedCard, error: updateError } = await supabase
    .from('interest_cards')
    .update({ status: 'accepted', responded_at: now })
    .eq('id', cardId)
    .select('listing_id')
    .maybeSingle();

  if (updateError) throw updateError;

  const listingId = opts?.listingId ?? (updatedCard as any)?.listing_id ?? null;

  // The match is created by the database, not by the browser. Recording the reverse "like" fires check_mutual_match (SECURITY
  // DEFINER), which creates the match + notifications. The old client-side upsert of `matches` needed auth.uid() = user_id_1 and
  // failed whenever the other person had the lower UUID (about half the time).
  // record_swipe (draft 80) also replaces an earlier pass of mine on this person; the old upsert hit RLS in that case (D1.11).
  // Pass 9 fix: forward the accepted card's listing_id so reverse swipe and match keep full listing context.
  await recordSwipeAction(userId, senderId, 'like', undefined, listingId);

  const { data: match, error: matchError } = await supabase
    .from('matches')
    .select('*')
    .or(`and(user_id_1.eq.${userId},user_id_2.eq.${senderId}),and(user_id_1.eq.${senderId},user_id_2.eq.${userId})`)
    .maybeSingle();

  if (matchError) throw matchError;
  if (!match) {
    // Not an error in the data: the trigger could be missing the 'pass -> like' update case (draft 06 adds it). Say so clearly.
    throw new Error('We could not create the match yet. Please try again in a moment.');
  }

  withTimeout(
    supabase.functions.invoke('send-push-notification', {
    body: {
      userId: senderId,
      type: 'interest_accepted',
      title: "It's a match!",
      body: 'Someone accepted your interest. Start chatting!',
      data: { matchId: match?.id },
    },
  }),
    30000,
    'send-push-notification'
  ).catch(createErrorHandler('discoverService', 'sendMatchNotification'));

  // Live-in host learning (no-op while LIVE_IN_HOST_MATCHING_ENABLED is off; the server ignores cards that are not about a live-in listing).
  recordLiveInSignal({ event: 'host_accept', cardId }).catch(() => undefined);

  return { match };
}

export async function rejectInterestCard(userId: string, cardId: string) {
  if (!userId) throw new Error('Not authenticated');

  const now = new Date().toISOString();

  const { error } = await supabase
    .from('interest_cards')
    .update({ status: 'passed', responded_at: now })
    .eq('id', cardId);

  if (error) throw error;
  recordLiveInSignal({ event: 'host_decline', cardId }).catch(() => undefined);
}

async function incrementUsage(userId: string, field: string) {
  if (!userId) return;

  const { data: usage } = await supabase
    .from('usage_tracking')
    .select('*')
    .eq('user_id', userId)
    .single();

  if (!usage) return;

  const today = new Date().toISOString().split('T')[0];
  const updates: any = {};

  if (field.includes('today') && usage[`${field.replace('_today', '_reset_date')}`] !== today) {
    updates[field] = 1;
    updates[`${field.replace('_today', '_reset_date')}`] = today;
  } else {
    updates[field] = (usage[field] || 0) + 1;
  }

  await supabase
    .from('usage_tracking')
    .update(updates)
    .eq('user_id', userId);
}

export async function getUsage(userId: string) {
  if (!userId) return null;

  const { data } = await supabase
    .from('usage_tracking')
    .select('*')
    .eq('user_id', userId)
    .single();

  return data;
}

export async function getSentInterestCards(userId: string) {
  if (!userId) return [];

  const { data } = await supabase
    .from('interest_cards')
    .select('*, recipient:users!recipient_id(id, display_name, avatar_url, city)')
    .eq('sender_id', userId)
    .in('action', ['like', 'super_interest'])
    .order('created_at', { ascending: false });

  const cards = data || [];
  const recipientIds = Array.from(new Set(cards.map((c: any) => c.recipient?.id).filter(Boolean)));
  if (recipientIds.length) {
    try {
      const { data: profiles } = await supabase
        .from('profiles')
        .select('user_id, budget_min, budget_max, preferred_neighborhoods, move_in_date, apartment_search_type')
        .in('user_id', recipientIds);
      const byId = new Map<string, any>((profiles || []).map((p: any) => [p.user_id, p]));
      for (const c of cards) {
        const rid = c.recipient?.id;
        if (rid && byId.has(rid)) c.recipient_profile = byId.get(rid);
      }
    } catch { /* graceful: profile data optional */ }
  }
  return cards;
}

export async function updateInterestCardStatus(cardId: string, status: 'accepted' | 'passed') {
  const { data, error } = await supabase
    .from('interest_cards')
    .update({ status, responded_at: new Date().toISOString() })
    .eq('id', cardId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function getInterestCardsForHost(userId: string) {
  if (!userId) return [];

  const { data } = await supabase
    .from('interest_cards')
    .select('*, sender:users!sender_id(id, display_name, avatar_url, city)')
    .eq('recipient_id', userId)
    .in('action', ['like', 'super_interest'])
    .order('created_at', { ascending: false });

  return data || [];
}

/** Refinement questions that may no longer be stored (Legal memo §4 item 3). */
const RETIRED_REFINEMENT_QUESTIONS = new Set(['culturalOpenness']);

export async function saveRefinementAnswer(userId: string, questionId: string, value: string): Promise<{ success: boolean }> {
  if (!userId) return { success: false };
  if (RETIRED_REFINEMENT_QUESTIONS.has(questionId)) return { success: false };

  const { data: profile, error: fetchError } = await supabase
    .from('profiles')
    .select('personality_answers')
    .eq('user_id', userId)
    .single();

  const columnMissing = (err: { message?: string; code?: string } | null | undefined) =>
    !!err && (err.code === '42703' || /personality_answers.*does not exist/i.test(err.message || ''));

  if (fetchError && !columnMissing(fetchError)) {
    console.error('[saveRefinementAnswer] Failed to fetch profile:', fetchError.message);
    return { success: false };
  }

  if (!columnMissing(fetchError)) {
    const updated = {
      ...(profile?.personality_answers || {}),
      [questionId]: value,
      [`${questionId}_source`]: 'ai_refinement',
      [`${questionId}_collectedAt`]: new Date().toISOString(),
    };

    const { error: updateError } = await supabase
      .from('profiles')
      .update({ personality_answers: updated })
      .eq('user_id', userId);

    if (updateError && !columnMissing(updateError)) {
      console.error('[saveRefinementAnswer] Failed to update profile:', updateError.message);
      return { success: false };
    }
  }

  // user_ai_memory has one row per user (UNIQUE user_id) and stores notes in memory_notes text[];
  // prod has no memory_text / memory_type columns. Append like ai-assistant / ai-match-assistant (keep last 10).
  const note = `Refinement answer: ${questionId} = ${value}`;
  const { data: existingMemory } = await supabase
    .from('user_ai_memory')
    .select('memory_notes')
    .eq('user_id', userId)
    .maybeSingle();
  const { error: memoryError } = await supabase
    .from('user_ai_memory')
    .upsert({
      user_id: userId,
      memory_notes: [...(existingMemory?.memory_notes || []).slice(-10), note],
      last_updated: new Date().toISOString(),
    }, { onConflict: 'user_id' });

  if (memoryError) {
    console.warn('[saveRefinementAnswer] AI memory insert failed:', memoryError.message);
  }

  return { success: true };
}

function applyAIRanking(deck: any[], rankedIds: string[]): any[] {
  const top30 = deck.slice(0, 30);
  const remainder = deck.slice(30);

  const top30Ids = new Set(top30.map((p: any) => p.id));
  const overlap = rankedIds.filter(id => top30Ids.has(id));
  if (overlap.length < top30.length * 0.5) {
    return deck;
  }

  const top30Map = new Map<string, any>();
  for (const p of top30) {
    top30Map.set(p.id, p);
  }

  const reorderedTop: any[] = [];
  const usedIds = new Set<string>();

  for (const id of rankedIds) {
    if (usedIds.has(id)) continue;
    const profile = top30Map.get(id);
    if (profile) {
      reorderedTop.push(profile);
      usedIds.add(id);
    }
  }

  for (const p of top30) {
    if (!usedIds.has(p.id)) {
      reorderedTop.push(p);
    }
  }

  return [...reorderedTop, ...remainder];
}

async function checkPiDeckReranking(userId: string): Promise<boolean> {
  try {
    const { data: sub } = await supabase
      .from('subscriptions')
      .select('plan')
      .eq('user_id', userId)
      .maybeSingle();

    const plan = normalizeRenterPlan(sub?.plan);
    return RENTER_PLAN_LIMITS[plan]?.hasPiDeckReranking === true;
  } catch {
    return false;
  }
}


