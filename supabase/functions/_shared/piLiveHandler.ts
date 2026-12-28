/**
 * Pi Phase 2 request handlers (pure orchestration; the Edge Functions inject Supabase + the shared AI client).
 * Order for every request: auth -> input -> load logistics -> guardrails -> feature switch -> per-user beta limit ->
 * AI call (which itself reserves the $3/day cap and checks ai_set_enabled, fail closed) -> output scrub -> response.
 * Every stop returns HTTP 200 with a structured fallback.
 */
import { enforcePiProximity } from './piProximity.ts';
import {
  PI_LIVE_QA_FEATURE, PI_LISTING_BREAKDOWN_FEATURE, PI_LIVE_BETA_DAILY_LIMIT, PAUSED_MESSAGE, PI_LIVE_CHIPS,
  scrubForPi, sanitizeStructured, listingLogistics, listingIsVisible, asksForMoneyOrNegotiation, MONEY_SAFE_REPLY,
  listingLogisticsTable, logisticsFitBullets, deterministicBreakdown, breakdownCacheKey, buildBreakdownPrompt, normalizeBreakdown,
  buildQaPrompt, outboundIsClean, cleanAnswer, normalizeFilterDiff, fallbackReasonFor,
  isIntroRequest, introSafeProfile, stripUnstatedSmokingClaim,
  type PiLiveChip, type PiLiveResult, type PiLiveFallbackReason, type ListingBreakdown,
} from './piLiveCore.ts';
import {
  detectNearbyIntent, resolveListingOrigin, lookupNearbyPlaces, buildNearbyAnswer, nearbyAnswerIsSafe,
  NEARBY_NO_LOCATION_MESSAGE, NEARBY_NEEDS_LISTING_MESSAGE, NEARBY_FAIR_HOUSING_MESSAGE, NEARBY_UNAVAILABLE_MESSAGE,
  type FetchLike,
} from './piNearbyPlaces.ts';

export type AiCallResult = { ok: boolean; text: string; failure?: string; model?: string; usage?: { totalTokens?: number } };
export type AiCall = (req: { tier: 'smart' | 'fast'; feature: string; system: string; messages: Array<{ role: 'user' | 'assistant'; content: string }>; maxTokens: number; json?: boolean; payload?: unknown }) => Promise<AiCallResult>;
export type JsonParse = (r: { ok: boolean; text: string }) => any | null;

export interface PiLiveStore {
  /** Allowlisted renter profile columns (PI_LIVE_PROFILE_COLUMNS) or null. */
  getProfile(userId: string): Promise<Record<string, unknown> | null>;
  /** Listing row with PI_LIVE_LISTING_COLUMNS or null. */
  getListing(listingId: string): Promise<Record<string, unknown> | null>;
  /** The user's saved listing rows (logistics columns), newest first. */
  getSavedListings(userId: string, limit: number): Promise<Record<string, unknown>[]>;
  /** Live AI calls this user made since the NY day start. Throw if unavailable (handler fails closed). */
  countUserCallsToday(userId: string, sinceIso: string): Promise<number>;
  recordUserCall(userId: string, tokens: number, model: string | null): Promise<void>;
  getCachedBreakdown(listingId: string, updatedAt: string | null): Promise<ListingBreakdown | null>;
  putCachedBreakdown(listingId: string, updatedAt: string | null, breakdown: ListingBreakdown): Promise<void>;
  learningOptIn(userId: string): Promise<boolean>;
  /** Store a scrubbed Q&A note for learning. Only called when learningOptIn() is true. */
  storeLearningNote?(userId: string, note: string): Promise<void>;
  /** CTO-187: listing location for nearby-place lookups (coordinates, neighborhood; address only for the leak check). */
  getListingLocation?(listingId: string): Promise<Record<string, unknown> | null>;
}

export type PiLiveDeps = {
  store: PiLiveStore;
  ai: AiCall;
  parseJson: JsonParse;
  featureEnabled: (feature: string) => boolean;
  now?: () => Date;
  nyDayStartIso: (now: Date) => string;
  /** CTO-187: server-side Google Places key (never sent to clients). Empty/undefined = Overpass only. */
  googlePlacesKey?: string | null;
  nearbyFetch?: FetchLike;
};

export type HttpResult = { status: number; body: Record<string, unknown> };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHIPS = new Set<string>(PI_LIVE_CHIPS.map((c) => c.id));

function parseHistory(raw: unknown): Array<{ role: 'user' | 'assistant'; content: string }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((h) => h && typeof h === 'object' && typeof (h as any).content === 'string')
    .map((h) => ({ role: (h as any).role === 'assistant' ? 'assistant' as const : 'user' as const, content: String((h as any).content) }));
}

async function safeProfile(deps: PiLiveDeps, userId: string): Promise<Record<string, unknown>> {
  try { return sanitizeStructured((await deps.store.getProfile(userId)) ?? {}); } catch { return {}; }
}

function fallback(base: Partial<PiLiveResult> & Pick<PiLiveResult, 'mode'>, reason: PiLiveFallbackReason, message = PAUSED_MESSAGE): PiLiveResult {
  return {
    ok: true, chip: null, answer: null, breakdown: null, logisticsTable: [], whyYouMatch: [],
    ...base, source: 'fallback', live: false, message, fallbackReason: reason,
  } as PiLiveResult;
}

async function userLimitReached(deps: PiLiveDeps, userId: string): Promise<'ok' | 'limited' | 'unavailable'> {
  try {
    const since = deps.nyDayStartIso((deps.now ?? (() => new Date()))());
    const n = await deps.store.countUserCallsToday(userId, since);
    return n >= PI_LIVE_BETA_DAILY_LIMIT ? 'limited' : 'ok';
  } catch {
    return 'unavailable';
  }
}

async function maybeLearn(deps: PiLiveDeps, userId: string, question: string): Promise<boolean> {
  try {
    if (!(await deps.store.learningOptIn(userId))) return false;
    if (!deps.store.storeLearningNote || !question) return false;
    await deps.store.storeLearningNote(userId, question.slice(0, 300));
    return true;
  } catch { return false; }
}

// ---------------------------------------------------------------------------
// Live Q&A (+ chips)
// ---------------------------------------------------------------------------
export async function handlePiLiveQa(userId: string | null, body: any, deps: PiLiveDeps): Promise<HttpResult> {
  if (!userId) return { status: 401, body: { error: 'Unauthorized' } };
  const chip: PiLiveChip | null = typeof body?.chip === 'string' && CHIPS.has(body.chip) ? body.chip : null;
  const rawQuestion = typeof body?.question === 'string' ? body.question : typeof body?.message === 'string' ? body.message : '';
  if (!chip && !rawQuestion.trim()) return { status: 400, body: { error: 'Question is required' } };
  if (rawQuestion.length > 4000) return { status: 400, body: { error: 'Question is too long' } };
  const listingId = typeof body?.listingId === 'string' && UUID_RE.test(body.listingId) ? body.listingId : null;

  const profile = await safeProfile(deps, userId);
  let listingRow: Record<string, unknown> | null = null;
  if (listingId) { try { listingRow = await deps.store.getListing(listingId); } catch { listingRow = null; } }
  const listing = listingRow && listingIsVisible(listingRow) ? listingLogistics(listingRow) : null;
  let saved: Record<string, unknown>[] = [];
  if (chip === 'compare_saved') { try { saved = await deps.store.getSavedListings(userId, 5); } catch { saved = []; } }

  // CTO-187: nearby places for a listing. Answered deterministically from verified map data (never model-generated).
  const nearby = await maybeNearbyAnswer(listingId, rawQuestion, body, deps, listingRow);
  if (nearby) {
    const logisticsTable0 = listing ? listingLogisticsTable(listing) : [];
    return {
      status: 200,
      body: {
        mode: 'qa', chip: null, logisticsTable: logisticsTable0, whyYouMatch: [], listingId,
        // live:true so clients render this deterministic answer as-is (live:false prepends the paused note).
        ok: true, source: 'fallback', live: true,
        message: null, answer: nearby.text,
        nearby: { status: nearby.status, provider: nearby.provider ?? null },
      },
    };
  }

  const logisticsTable = listing ? listingLogisticsTable(listing) : saved.length ? listingLogisticsTable(listingLogistics(saved[0])) : [];
  const why = listing ? logisticsFitBullets(listing, profile) : [];
  const base = { mode: 'qa' as const, chip, logisticsTable, whyYouMatch: why, listingId };

  if (asksForMoneyOrNegotiation(rawQuestion)) {
    return { status: 200, body: { ...fallback(base, 'guardrail', MONEY_SAFE_REPLY), source: 'guardrail', answer: MONEY_SAFE_REPLY } };
  }

  const prompt = buildQaPrompt({ question: rawQuestion, history: parseHistory(body?.history), profile, listing: listingRow && listing ? listingRow : null, chip, savedListings: saved });
  if (!chip && !prompt.question) {
    return { status: 200, body: { ...fallback(base, 'nothing_to_answer', 'Pi can help with rooms, rent, neighborhoods, move-in timing and lifestyle fit. Try asking about those.'), source: 'guardrail' } };
  }
  if (chip === 'compare_saved' && saved.length < 2) {
    return { status: 200, body: { ...fallback(base, 'nothing_to_answer', 'Save at least two rooms and Pi will compare them side by side.'), source: 'fallback' } };
  }

  if (!deps.featureEnabled(PI_LIVE_QA_FEATURE)) return { status: 200, body: fallback(base, 'disabled') };
  const limit = await userLimitReached(deps, userId);
  if (limit !== 'ok') return { status: 200, body: { ...fallback(base, limit === 'limited' ? 'rate_limited' : 'usage_unavailable'), remainingToday: limit === 'limited' ? 0 : undefined } };
  if (!outboundIsClean(prompt.system, prompt.messages)) return { status: 200, body: fallback(base, 'guardrail') };

  let ai: AiCallResult;
  try {
    ai = await deps.ai({ tier: 'fast', feature: PI_LIVE_QA_FEATURE, system: prompt.system, messages: prompt.messages, maxTokens: chip === 'refine_filters' ? 500 : 400, json: chip === 'refine_filters', });
  } catch {
    ai = { ok: false, text: '', failure: 'network' };
  }
  if (!ai.ok) return { status: 200, body: fallback(base, fallbackReasonFor(ai.failure)) };

  try { await deps.store.recordUserCall(userId, ai.usage?.totalTokens ?? 0, ai.model ?? null); } catch { /* counting is best effort; the $ cap still applies */ }

  if (chip === 'refine_filters') {
    const parsed = normalizeFilterDiff(deps.parseJson({ ok: ai.ok, text: ai.text }));
    const learningStored = await maybeLearn(deps, userId, prompt.question);
    return { status: 200, body: { ...base, ok: true, source: 'ai', live: true, message: parsed.summary, answer: parsed.summary, filterDiff: parsed.filterDiff, learningStored } };
  }
  let answer = cleanAnswer(ai.text);
  if (!answer) return { status: 200, body: fallback(base, 'guardrail') };
  // Pass 21/23: never call the renter a non-smoker in intro drafts OR freeform Q&A unless smoking was explicitly set.
  answer = stripUnstatedSmokingClaim(answer, introSafeProfile({ ...sanitizeStructured(profile ?? {}), dealbreakers: (profile as any)?.dealbreakers })) ?? answer;
  answer = enforcePiProximity(answer);
  const learningStored = await maybeLearn(deps, userId, prompt.question);
  return { status: 200, body: { ...base, ok: true, source: 'ai', live: true, message: null, answer, learningStored } };
}

// ---------------------------------------------------------------------------
// Listing breakdown
// ---------------------------------------------------------------------------
export async function handlePiListingBreakdown(userId: string | null, body: any, deps: PiLiveDeps): Promise<HttpResult> {
  if (!userId) return { status: 401, body: { error: 'Unauthorized' } };
  const listingId = typeof body?.listingId === 'string' && UUID_RE.test(body.listingId) ? body.listingId : null;
  if (!listingId) return { status: 400, body: { error: 'listingId is required' } };

  let row: Record<string, unknown> | null = null;
  try { row = await deps.store.getListing(listingId); } catch { row = null; }
  if (!row || !listingIsVisible(row)) return { status: 404, body: { error: 'Listing not found' } };

  const logistics = listingLogistics(row);
  const profile = await safeProfile(deps, userId);
  const deterministic = deterministicBreakdown(logistics);
  const updatedAt = typeof row.updated_at === 'string' ? row.updated_at : null;
  const base = {
    mode: 'listing_breakdown' as const, listingId, listingUpdatedAt: updatedAt, cacheKey: breakdownCacheKey(listingId, updatedAt),
    logisticsTable: deterministic.logisticsTable, whyYouMatch: logisticsFitBullets(logistics, profile),
  };

  let cached: ListingBreakdown | null = null;
  try { cached = await deps.store.getCachedBreakdown(listingId, updatedAt); } catch { cached = null; }
  if (cached) {
    return { status: 200, body: { ...base, ok: true, chip: null, source: 'cache', live: true, message: null, answer: null, breakdown: { ...cached, logisticsTable: deterministic.logisticsTable } } };
  }

  const fb = (reason: PiLiveFallbackReason) => ({ status: 200, body: { ...fallback({ ...base, breakdown: deterministic }, reason), breakdown: deterministic } });
  if (!deps.featureEnabled(PI_LISTING_BREAKDOWN_FEATURE)) return fb('disabled');
  const limit = await userLimitReached(deps, userId);
  if (limit !== 'ok') return fb(limit === 'limited' ? 'rate_limited' : 'usage_unavailable');

  const prompt = buildBreakdownPrompt(row);
  if (!outboundIsClean(prompt.system, [{ content: prompt.user }])) return fb('guardrail');

  let ai: AiCallResult;
  try {
    ai = await deps.ai({ tier: 'fast', feature: PI_LISTING_BREAKDOWN_FEATURE, system: prompt.system, messages: [{ role: 'user', content: prompt.user }], maxTokens: 600, json: true, });
  } catch {
    ai = { ok: false, text: '', failure: 'network' };
  }
  if (!ai.ok) return fb(fallbackReasonFor(ai.failure));
  try { await deps.store.recordUserCall(userId, ai.usage?.totalTokens ?? 0, ai.model ?? null); } catch { /* best effort */ }

  const model = deps.parseJson({ ok: ai.ok, text: ai.text });
  if (!model) return fb('provider_error');
  const breakdown = normalizeBreakdown(model, deterministic);
  try { await deps.store.putCachedBreakdown(listingId, updatedAt, breakdown); } catch { /* cache is optional until its table exists */ }
  return { status: 200, body: { ...base, ok: true, chip: null, source: 'ai', live: true, message: null, answer: null, breakdown } };
}

// ---------------------------------------------------------------------------
// CTO-187: nearby places (listing context)
// ---------------------------------------------------------------------------
async function maybeNearbyAnswer(
  listingId: string | null,
  rawQuestion: string,
  body: any,
  deps: PiLiveDeps,
  listingRow: Record<string, unknown> | null,
): Promise<{ text: string; status: string; provider?: string | null; unavailable?: boolean } | null> {
  const intent = detectNearbyIntent(rawQuestion, !!listingId);
  if (intent.kind === 'none') return null;
  if (intent.kind === 'blocked') return { text: NEARBY_FAIR_HOUSING_MESSAGE, status: 'blocked' };
  if (!listingId) return { text: NEARBY_NEEDS_LISTING_MESSAGE, status: 'needs_listing' };
  if (!listingRow || !listingIsVisible(listingRow)) return { text: NEARBY_NO_LOCATION_MESSAGE, status: 'no_listing' };

  let loc: Record<string, unknown> | null = null;
  try { loc = deps.store.getListingLocation ? await deps.store.getListingLocation(listingId) : null; } catch { loc = null; }
  const row = { ...(listingRow ?? {}), ...(loc ?? {}) };
  const ctx = body?.listingContext && typeof body.listingContext === 'object' ? body.listingContext as Record<string, unknown> : null;
  const origin = resolveListingOrigin(row, ctx);
  if (!origin) return { text: NEARBY_NO_LOCATION_MESSAGE, status: 'no_location' };

  let lookup;
  try {
    lookup = await lookupNearbyPlaces(origin.point, intent.categories, { googleKey: deps.googlePlacesKey ?? null, fetchFn: deps.nearbyFetch });
  } catch {
    lookup = { ok: false as const, provider: null, places: [] as [] };
  }
  const transitPrefer = /\bsubway|train/i.test(rawQuestion) ? 'subway' as const : /\bbus/i.test(rawQuestion) ? 'bus' as const : null;
  const text = buildNearbyAnswer({ origin, categories: intent.categories, general: intent.general, lookup, transitPrefer });
  const address = typeof (loc as any)?.address === 'string' ? (loc as any).address : null;
  if (!nearbyAnswerIsSafe(text, address)) return { text: NEARBY_UNAVAILABLE_MESSAGE, status: 'unavailable', unavailable: true };
  if (!lookup.ok) return { text, status: 'unavailable', unavailable: true };
  return { text, status: 'ok', provider: lookup.provider };
}
