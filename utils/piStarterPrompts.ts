/**
 * Intelligent Pi starter prompt pill bar (Dec 27 2026, Errol).
 *
 * Shared by web (mobile + desktop) and native iOS/Android through components/pi/PiDailyFeedView.tsx.
 * - At most 4 pills (PI_STARTER_PILL_CAP).
 * - Ranked primarily by how often the user actually asked each canonical intent (starter pill taps and
 *   typed questions that match an intent), with a smaller boost for what the user has been browsing.
 * - The intent asked in the current turn is left out so the bar rotates.
 * - Role / solo whole-apartment gating: solo whole-apartment renters never see roommate or group prompts.
 *
 * Privacy: only canonical intent ids, counts and coarse browse topics / neighborhood names are stored,
 * locally (AsyncStorage on native, which is localStorage-backed on web). Raw chat text is never stored,
 * nothing is sent to shared/aggregate storage, and every catalog prompt is Fair Housing safe
 * (no protected-class wording).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isSoloWholeApartmentMode, isGroupSeekerProfile } from './wholeApartment';

export const PI_STARTER_PILL_CAP = 4;

export type PiStarterIntentId =
  | 'refine_filters'
  | 'compare_saved'
  | 'write_intro'
  | 'rooms_budget'
  | 'move_in_cost'
  | 'commute_subway'
  | 'lease_terms'
  | 'roommates_compatibility'
  | 'rent_split_groups'
  | 'solo_whole_apartments'
  | 'host_listing';

/** Existing live-AI chip ids (services/piLiveAiService PI_LIVE_CHIPS); kept so chip routing is unchanged. */
export type PiStarterChip = 'refine_filters' | 'compare_saved' | 'write_intro';

export type PiBrowseTopic = 'listing' | 'rooms' | 'whole_apartment' | 'roommate' | 'group' | 'neighborhood';

export type PiStarterAudience = 'room_renter' | 'group_seeker' | 'solo_whole' | 'host';

export interface PiStarterPrompt {
  id: PiStarterIntentId;
  label: string;
  /** Text sent to Pi (for chips, the chip label). */
  question: string;
  chip?: PiStarterChip;
  topics: PiBrowseTopic[];
  /** Roommate / group prompt: hidden for solo whole-apartment renters. */
  roommateOrGroup?: boolean;
  audiences: PiStarterAudience[];
  /** Lower = earlier in the default order when nothing has been asked yet. */
  order: number;
  match: RegExp;
}

const ALL: PiStarterAudience[] = ['room_renter', 'group_seeker', 'solo_whole', 'host'];

export const PI_STARTER_CATALOG: readonly PiStarterPrompt[] = [
  { id: 'refine_filters', label: 'Refine my filters', question: 'Refine my filters', chip: 'refine_filters', topics: ['listing', 'whole_apartment'], audiences: ALL, order: 0, match: /\b(refine|adjust|change|update)\b.*\bfilters?\b|\bfilters?\b.*\b(refine|adjust)\b/i },
  { id: 'compare_saved', label: 'Compare my saved rooms', question: 'Compare my saved rooms', chip: 'compare_saved', topics: ['listing', 'whole_apartment'], audiences: ALL, order: 1, match: /\bcompare\b.*\bsaved\b|\bsaved\b.*\bcompare\b/i },
  { id: 'write_intro', label: 'Help me write an intro', question: 'Help me write an intro', chip: 'write_intro', topics: ['listing'], audiences: ALL, order: 2, match: /\b(write|draft)\b.*\b(intro|introduction|opener|message)\b/i },
  { id: 'rooms_budget', label: 'Rooms in my budget', question: 'Show me rooms in my budget', topics: ['rooms'], audiences: ['room_renter', 'group_seeker'], order: 3, match: /\b(rooms?|budget|afford|price range|under \$?\d)/i },
  { id: 'move_in_cost', label: 'Break down move-in cost', question: 'Break down move-in cost', topics: ['listing', 'whole_apartment'], audiences: ALL, order: 4, match: /move[- ]?in (cost|costs|fees?)|upfront cost|security deposit|broker fee/i },
  { id: 'commute_subway', label: 'Commute to Midtown', question: 'Commute to Midtown', topics: ['neighborhood', 'listing', 'rooms', 'whole_apartment'], audiences: ALL, order: 5, match: /\bcommut|\bsubway|\btrains?\b|\btransit\b|how long .* (get|travel) to/i },
  { id: 'lease_terms', label: 'Compare lease terms', question: 'Compare lease terms', topics: ['listing', 'whole_apartment'], audiences: ALL, order: 6, match: /\blease\b|\bsublet\b|month[- ]to[- ]month/i },
  { id: 'roommates_compatibility', label: 'Why this roommate fits', question: 'Why this roommate fits', topics: ['roommate'], audiences: ['room_renter'], roommateOrGroup: true, order: 7, match: /\broommates?\b|\bcompatib|\bfits? (me|well)\b/i },
  { id: 'rent_split_groups', label: 'Rent split for 3 bedrooms', question: 'Rent split for 3 bedrooms', topics: ['group'], audiences: ['room_renter', 'group_seeker'], roommateOrGroup: true, order: 8, match: /rent split|split (the )?rent|\bgroups?\b|\bteam up\b/i },
  { id: 'solo_whole_apartments', label: 'Whole apartments in my budget', question: 'Show me whole apartments in my budget', topics: ['whole_apartment'], audiences: ['solo_whole', 'group_seeker'], order: 3, match: /whole (apartment|unit|place)|entire (apartment|unit|place)|\bstudio\b|\b\d ?br\b|bedroom apartment/i },
  { id: 'host_listing', label: 'Questions to ask the host', question: 'What questions should I ask the host about this listing?', topics: ['listing', 'whole_apartment'], audiences: ALL, order: 9, match: /\bhost\b|\blandlord\b|ask (the )?(host|about (this|the) (room|apartment|listing))/i },
];

const BY_ID = new Map<PiStarterIntentId, PiStarterPrompt>(PI_STARTER_CATALOG.map((p) => [p.id, p]));

export function piStarterAudience(user: any): PiStarterAudience {
  if (!user) return 'room_renter';
  const role = String(user.role ?? user.profileData?.role ?? '').toLowerCase();
  const mode = String(user.activeMode ?? user.active_mode ?? '').toLowerCase();
  if (role === 'host' || mode === 'host') return 'host';
  if (isSoloWholeApartmentMode(user)) return 'solo_whole';
  if (isGroupSeekerProfile(user)) return 'group_seeker';
  return 'room_renter';
}

/** Prompts this audience may see. Solo whole-apartment renters never get roommate/group prompts. */
export function eligiblePiStarterPrompts(audience: PiStarterAudience): PiStarterPrompt[] {
  return PI_STARTER_CATALOG.filter((p) => p.audiences.includes(audience) && !(audience === 'solo_whole' && p.roommateOrGroup));
}

/** Label shown on the pill (whole-apartment renters see "apartments" instead of "rooms" on Compare). */
export function piStarterLabel(p: PiStarterPrompt, audience: PiStarterAudience): string {
  if (p.id === 'compare_saved' && (audience === 'solo_whole' || audience === 'group_seeker')) return 'Compare my saved apartments';
  return p.label;
}

/** Maps a typed question (or pill label) to a canonical intent, or null. Never stores the text. */
export function matchPiStarterIntent(text: string | null | undefined): PiStarterIntentId | null {
  const t = String(text ?? '').trim();
  if (!t) return null;
  const lower = t.toLowerCase();
  const exact = PI_STARTER_CATALOG.find((p) => p.label.toLowerCase() === lower || p.question.toLowerCase() === lower || (p.id === 'compare_saved' && lower === 'compare my saved apartments'));
  if (exact) return exact.id;
  // Most specific intents first so e.g. "rent split" is not swallowed by the generic rooms/budget matcher.
  const priority: PiStarterIntentId[] = ['rent_split_groups', 'write_intro', 'compare_saved', 'refine_filters', 'move_in_cost', 'commute_subway', 'lease_terms', 'solo_whole_apartments', 'roommates_compatibility', 'host_listing', 'rooms_budget'];
  for (const id of priority) {
    const p = BY_ID.get(id);
    if (p && p.match.test(t)) return id;
  }
  return null;
}

export type PiIntentFrequency = Partial<Record<PiStarterIntentId, number>>;

export interface PiBrowseContext {
  /** Most recent first, de-duplicated. */
  topics: PiBrowseTopic[];
  neighborhoods: string[];
  updatedAt: number;
}

export interface RankPiStarterInput {
  audience: PiStarterAudience;
  frequency?: PiIntentFrequency | null;
  /** Optional lightweight aggregate intent counts (canonical ids only). Weighted below personal usage. */
  aggregate?: PiIntentFrequency | null;
  browse?: PiBrowseContext | null;
  /** Intent asked in the current turn; excluded so the bar rotates. */
  lastAskedIntent?: PiStarterIntentId | null;
  limit?: number;
}

const FREQ_WEIGHT = 10;
const AGGREGATE_WEIGHT = 1;
const CONTEXT_BOOST = 4; // < FREQ_WEIGHT: one extra personal ask always outranks a context boost.
const MAX_AGGREGATE = 5;

export function scorePiStarterPrompt(p: PiStarterPrompt, input: RankPiStarterInput): number {
  const freq = Math.max(0, Number(input.frequency?.[p.id] ?? 0) || 0);
  const agg = Math.min(MAX_AGGREGATE, Math.max(0, Number(input.aggregate?.[p.id] ?? 0) || 0));
  const topics = input.browse?.topics ?? [];
  let boost = 0;
  // Earlier (more recent) browse topics boost more.
  topics.slice(0, 4).forEach((t, i) => { if (p.topics.includes(t)) boost = Math.max(boost, CONTEXT_BOOST - i * 0.5); });
  if ((input.browse?.neighborhoods?.length ?? 0) > 0 && p.id === 'commute_subway') boost = Math.max(boost, CONTEXT_BOOST + 1); // still < FREQ_WEIGHT
  return freq * FREQ_WEIGHT + agg * AGGREGATE_WEIGHT + boost;
}

/** Ranked starter pills, at most PI_STARTER_PILL_CAP (or a smaller limit). */
export function rankPiStarterPrompts(input: RankPiStarterInput): PiStarterPrompt[] {
  const limit = Math.max(0, Math.min(PI_STARTER_PILL_CAP, input.limit ?? PI_STARTER_PILL_CAP));
  const eligible = eligiblePiStarterPrompts(input.audience);
  let pool = eligible.filter((p) => p.id !== input.lastAskedIntent);
  // Never leave the bar empty just because of rotation.
  if (pool.length === 0) pool = eligible;
  return pool
    .map((p) => ({ p, s: scorePiStarterPrompt(p, input) }))
    .sort((a, b) => (b.s - a.s) || (a.p.order - b.p.order) || a.p.id.localeCompare(b.p.id))
    .slice(0, limit)
    .map(({ p }) => ({ ...p, label: piStarterLabel(p, input.audience) }));
}

// ---------- Local persistence (no raw text, no PII, no server writes) ----------

const FREQ_KEY = (uid: string) => `pi_starter_intent_freq:v1:${uid || 'anon'}`;
/** Device-local (not per account) so detail screens without an auth hook can record coarse browse topics. */
const BROWSE_KEY = 'pi_browse_context:v1';
const MAX_TOPICS = 6;
const MAX_HOODS = 3;
const VALID_TOPICS = new Set<PiBrowseTopic>(['listing', 'rooms', 'whole_apartment', 'roommate', 'group', 'neighborhood']);

function sanitizeFrequency(raw: unknown): PiIntentFrequency {
  const out: PiIntentFrequency = {};
  if (!raw || typeof raw !== 'object') return out;
  const counts = (raw as any).counts && typeof (raw as any).counts === 'object' ? (raw as any).counts : raw;
  for (const p of PI_STARTER_CATALOG) {
    const n = Number((counts as any)[p.id]);
    if (Number.isFinite(n) && n > 0) out[p.id] = Math.min(Math.floor(n), 100000);
  }
  return out;
}

export async function loadPiIntentFrequency(uid: string | undefined | null): Promise<PiIntentFrequency> {
  try {
    const raw = await AsyncStorage.getItem(FREQ_KEY(uid ?? 'anon'));
    return raw ? sanitizeFrequency(JSON.parse(raw)) : {};
  } catch { return {}; }
}

/** Increments the canonical intent count. Stores only { intentId: count }. */
export async function recordPiIntentUsage(uid: string | undefined | null, intent: PiStarterIntentId | null): Promise<PiIntentFrequency> {
  const current = await loadPiIntentFrequency(uid);
  if (!intent || !BY_ID.has(intent)) return current;
  const next: PiIntentFrequency = { ...current, [intent]: (current[intent] ?? 0) + 1 };
  try { await AsyncStorage.setItem(FREQ_KEY(uid ?? 'anon'), JSON.stringify({ counts: next, updatedAt: Date.now() })); } catch { /* ignore */ }
  return next;
}

function sanitizeBrowse(raw: unknown): PiBrowseContext | null {
  if (!raw || typeof raw !== 'object') return null;
  const topics = Array.isArray((raw as any).topics) ? (raw as any).topics.filter((t: any) => VALID_TOPICS.has(t)).slice(0, MAX_TOPICS) : [];
  const neighborhoods = Array.isArray((raw as any).neighborhoods)
    ? (raw as any).neighborhoods.filter((n: any) => typeof n === 'string' && n.trim()).map((n: string) => n.trim().slice(0, 60)).slice(0, MAX_HOODS)
    : [];
  return { topics, neighborhoods, updatedAt: Number((raw as any).updatedAt) || 0 };
}

export async function loadPiBrowseContext(uid: string | undefined | null): Promise<PiBrowseContext | null> {
  try {
    const raw = await AsyncStorage.getItem(BROWSE_KEY);
    return raw ? sanitizeBrowse(JSON.parse(raw)) : null;
  } catch { return null; }
}

/** Records a coarse browse event (topic + optional neighborhood). Never stores ids, names, or text. */
export async function recordPiBrowseContext(
  uid: string | undefined | null,
  event: { topic: PiBrowseTopic; whole?: boolean; neighborhood?: string | null },
): Promise<void> {
  try {
    const prev = (await loadPiBrowseContext(uid)) ?? { topics: [], neighborhoods: [], updatedAt: 0 };
    const add: PiBrowseTopic[] = [];
    if (VALID_TOPICS.has(event.topic)) add.push(event.topic);
    if (event.topic === 'listing') add.push(event.whole ? 'whole_apartment' : 'rooms');
    const topics = [...add, ...prev.topics.filter((t) => !add.includes(t))].slice(0, MAX_TOPICS);
    const hood = typeof event.neighborhood === 'string' ? event.neighborhood.trim().slice(0, 60) : '';
    const neighborhoods = hood
      ? [hood, ...prev.neighborhoods.filter((n) => n.toLowerCase() !== hood.toLowerCase())].slice(0, MAX_HOODS)
      : prev.neighborhoods;
    if (hood && !topics.includes('neighborhood')) topics.push('neighborhood');
    await AsyncStorage.setItem(BROWSE_KEY, JSON.stringify({ topics: topics.slice(0, MAX_TOPICS), neighborhoods, updatedAt: Date.now() }));
  } catch { /* ignore */ }
}
