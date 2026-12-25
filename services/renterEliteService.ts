/**
 * Elite features, client side (Errol, Dec 15 2026 12:10 AM ET: build them before launch). The server is the enforcement
 * (supabase/drafts/renter-plans-1214/02_elite_features_DRAFT.sql); everything here is display and calls to those RPCs.
 * While the client switch EXPO_PUBLIC_RENTER_PAYWALL_ENABLED is OFF nothing here calls the network except the unread
 * counter, which returns exactly the old "read = false" count (see fetchDirectUnreadCounts).
 */
import { supabase } from '../lib/supabase';
import { RENTER_PAYWALL_ENABLED } from '../constants/renterPaywall';
import { isRenterEliteRequiredError, isEliteBoostUsedError } from '../supabase/functions/_shared/renterPaywall.ts';
import { requestRenterPaywall, notifyRenterAccessChanged } from '../utils/renterPaywallEvents';

type Rpc = (fn: string, args?: Record<string, unknown>) => Promise<{ data: any; error: any }>;
const defaultRpc: Rpc = async (fn, args) => { const r = await supabase.rpc(fn, args as any); return { data: r.data, error: r.error }; };

const isMissingRpc = (e: any) => !!e && (e.code === 'PGRST202' || e.code === '42883' || /could not find the function|does not exist/i.test(String(e.message ?? '')));

// ---- a) Priority placement ----------------------------------------------------------------------------------------------

/** Elite candidates among these ids (server decides; empty while OFF, on error, or before draft 02 is applied). */
export async function fetchPriorityIds(ids: string[], opts: { enabled?: boolean; rpc?: Rpc } = {}): Promise<Set<string>> {
  const enabled = opts.enabled ?? RENTER_PAYWALL_ENABLED;
  const list = ids.filter(Boolean).slice(0, 300);
  if (!enabled || list.length === 0) return new Set();
  try {
    const { data, error } = await (opts.rpc ?? defaultRpc)('roommate_priority_ids', { p_candidate_ids: list });
    if (error || !Array.isArray(data)) return new Set();
    return new Set(data.map((r: any) => String(typeof r === 'string' ? r : r?.roommate_priority_ids ?? r?.id ?? '')).filter(Boolean));
  } catch { return new Set(); }
}

// ---- b) Monthly free profile boost --------------------------------------------------------------------------------------

export interface EliteBoostState { eligible: boolean; period: string | null; claimedAt: string | null; boostExpiresAt: string | null; nextPeriod: string | null }
export const NO_ELITE_BOOST: EliteBoostState = { eligible: false, period: null, claimedAt: null, boostExpiresAt: null, nextPeriod: null };

export function eliteBoostFromRpc(data: any): EliteBoostState {
  const r = Array.isArray(data) ? data[0] : data;
  if (!r) return NO_ELITE_BOOST;
  return { eligible: r.eligible === true, period: r.period ?? null, claimedAt: r.claimed_at ?? null, boostExpiresAt: r.boost_expires_at ?? null, nextPeriod: r.next_period ?? null };
}

export async function getEliteBoost(opts: { enabled?: boolean; rpc?: Rpc } = {}): Promise<EliteBoostState> {
  if (!(opts.enabled ?? RENTER_PAYWALL_ENABLED)) return NO_ELITE_BOOST;
  const { data, error } = await (opts.rpc ?? defaultRpc)('get_my_elite_boost');
  return error ? NO_ELITE_BOOST : eliteBoostFromRpc(data);
}

export class EliteBoostError extends Error {
  kind: 'elite_required' | 'already_used' | 'failed';
  constructor(kind: EliteBoostError['kind'], message: string) { super(message); this.name = 'EliteBoostError'; this.kind = kind; }
}

/** Uses this month's free boost (24h, same boost as the paid one). Throws EliteBoostError with a readable message. */
export async function claimEliteBoost(opts: { enabled?: boolean; rpc?: Rpc } = {}): Promise<{ expiresAt: string | null }> {
  if (!(opts.enabled ?? RENTER_PAYWALL_ENABLED)) throw new EliteBoostError('elite_required', 'The free monthly boost is part of Rhome Elite.');
  const { data, error } = await (opts.rpc ?? defaultRpc)('claim_my_elite_boost');
  if (error) {
    if (isEliteBoostUsedError(error)) throw new EliteBoostError('already_used', String(error.message).replace(/^rhome_elite_boost_used:\s*/, ''));
    if (isRenterEliteRequiredError(error)) { requestRenterPaywall('monthly_boost'); throw new EliteBoostError('elite_required', 'The free monthly boost is part of Rhome Elite.'); }
    throw new EliteBoostError('failed', 'Could not start your boost. Please try again.');
  }
  notifyRenterAccessChanged('usage');
  const r = Array.isArray(data) ? data[0] : data;
  return { expiresAt: r?.expires_at ?? null };
}

/** "Next free boost on January 1" for a claimed month. */
export function nextBoostLabel(state: EliteBoostState): string | null {
  if (!state.nextPeriod) return null;
  const d = new Date(state.nextPeriod + 'T12:00:00');
  if (isNaN(d.getTime())) return null;
  return 'Your next free boost is ready on ' + d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' }) + '.';
}

// ---- c) See who liked you -----------------------------------------------------------------------------------------------

/** How many roommate likes are waiting (count only; names stay hidden by the server until Elite). Null when unknown. */
export async function fetchHiddenLikeCount(opts: { enabled?: boolean; rpc?: Rpc } = {}): Promise<number | null> {
  if (!(opts.enabled ?? RENTER_PAYWALL_ENABLED)) return null;
  const { data, error } = await (opts.rpc ?? defaultRpc)('my_hidden_like_count');
  if (error) return null;
  const n = Number(Array.isArray(data) ? data[0] : data);
  return Number.isFinite(n) ? n : null;
}

export function hiddenLikesLine(n: number | null): string | null {
  if (n == null || n <= 0) return null;
  return n === 1 ? '1 person liked you.' : n + ' people liked you.';
}

// ---- d) Undo ------------------------------------------------------------------------------------------------------------

/** Undo refused by the server because it is Elite-only: opens the paywall. Returns true when handled. */
export function handleUndoRefusal(e: any, enabled: boolean = RENTER_PAYWALL_ENABLED): boolean {
  if (!enabled || !isRenterEliteRequiredError(e)) return false;
  requestRenterPaywall('undo_last_swipe');
  return true;
}

// ---- e) Read receipts: unread counts --------------------------------------------------------------------------------------

export interface UnreadDeps {
  /** Client switch; while OFF the old query is used directly (exactly today's behavior, no extra request). */
  enabled?: boolean;
  rpc?: Rpc;
  /** The old count: messages from the other side with read = false. */
  legacy?: (userId: string, matchIds: string[]) => Promise<Map<string, number>>;
}

async function legacyUnread(userId: string, matchIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  // Pass13 Bug #3: match markMessagesAsRead (.or('read.eq.false,read.is.null')) and throw on query error so a failed
  // read never silently displays 0 unread messages in the sidebar.
  const { data, error } = await supabase
    .from('messages')
    .select('match_id')
    .in('match_id', matchIds)
    .neq('sender_id', userId)
    .or('read.eq.false,read.is.null');
  if (error) throw error;
  for (const row of (data as any[]) || []) out.set(row.match_id, (out.get(row.match_id) || 0) + 1);
  return out;
}

/**
 * Unread 1:1 messages per match. Uses my_direct_unread_counts (draft 02), which also counts the reader's own read position
 * for messages whose receipt is held back from a non-Elite sender; before draft 02 is applied (RPC missing) it falls back to
 * the old query. While the client switch is OFF the old query is used directly.
 */
export async function fetchDirectUnreadCounts(userId: string, matchIds: string[], deps: UnreadDeps = {}): Promise<Map<string, number>> {
  const ids = matchIds.filter(Boolean);
  if (!userId || ids.length === 0) return new Map();
  const legacy = deps.legacy ?? legacyUnread;
  if (!(deps.enabled ?? RENTER_PAYWALL_ENABLED)) return legacy(userId, ids);
  try {
    const out = new Map<string, number>();
    for (let i = 0; i < ids.length; i += 500) {
      const { data, error } = await (deps.rpc ?? defaultRpc)('my_direct_unread_counts', { p_match_ids: ids.slice(i, i + 500) });
      if (error) {
        if (isMissingRpc(error)) return legacy(userId, ids);
        throw error;
      }
      for (const r of (data as any[]) || []) out.set(String(r.match_id), Number(r.unread) || 0);
    }
    return out;
  } catch {
    return legacy(userId, ids);
  }
}

export function sumCounts(m: Map<string, number>): number {
  let n = 0; for (const v of m.values()) n += v; return n;
}
