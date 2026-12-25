/**
 * Pi Phase 2 client service (shared by the iOS app and the website).
 * Calls the pi-live-qa and pi-listing-breakdown Edge Functions and NEVER throws for an AI stop: when live Pi is paused
 * (daily $3 cap, kill switch, AI_PI_CHAT_ENABLED off, beta limit) or the network fails, callers get the same structured
 * fallback shape with "Pi live Q&A is paused for today — here's your instant breakdown".
 * The renter's budget delta is computed HERE, on the device, so cached breakdowns never carry any user profile.
 */
import { supabase } from '../lib/supabase';

export const PI_PAUSED_MESSAGE = "Pi live Q&A is paused for today — here's your instant breakdown";

export type PiLiveChip = 'refine_filters' | 'compare_saved' | 'write_intro';
export const PI_LIVE_CHIPS: ReadonlyArray<{ id: PiLiveChip; label: string }> = [
  { id: 'refine_filters', label: 'Refine my filters' },
  { id: 'compare_saved', label: 'Compare my saved rooms' },
  { id: 'write_intro', label: 'Help me write an intro' },
];

export type PiLogisticsRow = { label: string; value: string };
export type PiListingBreakdown = {
  summary: string;
  rent: string;
  roomType: string;
  neighborhoodLogistics: string;
  moveInAndLease: string;
  houseRules: string;
  hostQuestions: string[];
  logisticsTable: PiLogisticsRow[];
};
export type PiFilterDiffRow = { filter: string; from: string | null; to: string; reason: string };

export type PiLiveResponse = {
  ok: true;
  mode: 'qa' | 'listing_breakdown';
  chip: PiLiveChip | null;
  source: 'ai' | 'cache' | 'fallback' | 'guardrail';
  live: boolean;
  message: string | null;
  answer: string | null;
  breakdown: PiListingBreakdown | null;
  logisticsTable: PiLogisticsRow[];
  whyYouMatch: string[];
  filterDiff?: PiFilterDiffRow[];
  listingId?: string | null;
  listingUpdatedAt?: string | null;
  fallbackReason?: string;
  learningStored?: boolean;
  /** Added client-side for listing breakdowns. */
  budgetDelta?: PiBudgetDelta | null;
};

export type PiBudgetDelta = {
  status: 'within' | 'over' | 'under_min' | 'no_limit' | 'unknown';
  deltaUsd: number | null;
  label: string;
};

export type PiChatTurn = { role: 'user' | 'assistant'; content: string };

type Invoke = (fn: string, opts: { body: Record<string, unknown> }) => Promise<{ data: any; error: any }>;
const defaultInvoke: Invoke = (fn, opts) => supabase.functions.invoke(fn, opts);

function clientFallback(mode: 'qa' | 'listing_breakdown', chip: PiLiveChip | null, local?: Partial<PiLiveResponse>): PiLiveResponse {
  return {
    ok: true, mode, chip, source: 'fallback', live: false, message: PI_PAUSED_MESSAGE, answer: null, breakdown: null,
    logisticsTable: [], whyYouMatch: [], fallbackReason: 'unavailable', ...local,
  };
}

async function call(fn: string, body: Record<string, unknown>, invoke: Invoke): Promise<any | null> {
  try {
    const { data, error } = await invoke(fn, { body });
    if (error || !data || data.ok !== true) return null;
    return data;
  } catch {
    return null;
  }
}

export async function askPiLive(
  input: { question?: string; chip?: PiLiveChip; listingId?: string; history?: PiChatTurn[] },
  invoke: Invoke = defaultInvoke,
): Promise<PiLiveResponse> {
  const data = await call('pi-live-qa', {
    question: input.question ?? '',
    chip: input.chip ?? null,
    listingId: input.listingId ?? null,
    history: (input.history ?? []).slice(-6),
  }, invoke);
  return data ? (data as PiLiveResponse) : clientFallback('qa', input.chip ?? null);
}

export async function getPiListingBreakdown(
  listingId: string,
  budget?: { budgetMin?: number | null; budgetMax?: number | null; budgetNoLimit?: boolean | null } | null,
  invoke: Invoke = defaultInvoke,
): Promise<PiLiveResponse> {
  const data = await call('pi-listing-breakdown', { listingId }, invoke);
  const res: PiLiveResponse = data ? (data as PiLiveResponse) : clientFallback('listing_breakdown', null, { listingId });
  const rentRow = (res.breakdown?.logisticsTable ?? res.logisticsTable ?? []).find((r) => r.label === 'Rent');
  const rent = rentRow ? Number(String(rentRow.value).replace(/[^0-9.]/g, '')) : NaN;
  return { ...res, budgetDelta: budget ? computeBudgetDelta(Number.isFinite(rent) && rent > 0 ? rent : null, budget) : null };
}

const usd = (n: number) => '$' + Math.round(Math.abs(n)).toLocaleString('en-US');

/** Personal budget delta, computed on the client only. */
export function computeBudgetDelta(
  rent: number | null,
  budget: { budgetMin?: number | null; budgetMax?: number | null; budgetNoLimit?: boolean | null },
): PiBudgetDelta {
  if (budget.budgetNoLimit === true) return { status: 'no_limit', deltaUsd: null, label: 'Your budget is set to no limit' };
  if (rent == null || !Number.isFinite(rent)) return { status: 'unknown', deltaUsd: null, label: 'Rent not listed' };
  const max = typeof budget.budgetMax === 'number' && budget.budgetMax > 0 ? budget.budgetMax : null;
  const min = typeof budget.budgetMin === 'number' && budget.budgetMin > 0 ? budget.budgetMin : null;
  if (max == null && min == null) return { status: 'unknown', deltaUsd: null, label: 'Add your budget to compare' };
  if (max != null && rent > max) return { status: 'over', deltaUsd: rent - max, label: `${usd(rent - max)} over your ${usd(max)} max` };
  if (min != null && rent < min) return { status: 'under_min', deltaUsd: min - rent, label: `${usd(min - rent)} under your ${usd(min)} min` };
  if (max != null) return { status: 'within', deltaUsd: max - rent, label: `${usd(max - rent)} under your ${usd(max)} max` };
  return { status: 'within', deltaUsd: null, label: 'Within your budget' };
}
