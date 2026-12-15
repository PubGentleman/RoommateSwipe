/**
 * Paid renter plans: client access lookups + guards used by services and screens.
 * Every entry point is a no-op (no network) while the client switch EXPO_PUBLIC_RENTER_PAYWALL_ENABLED is OFF.
 *
 * Source of truth is the server (public.my_renter_access RPC from draft supabase/drafts/renter-plans-1214/01): it applies the
 * server switch, staff exemption and the REAL stored plan in one round trip, never BETA_MODE. If the RPC is missing (draft not
 * applied) the server cannot be ON, so the app does not gate. These client checks are UX only; the DB triggers and the Edge
 * Functions are the enforcement.
 */
import { supabase } from '../lib/supabase';
import { RENTER_PAYWALL_ENABLED } from '../constants/renterPaywall';
import {
  canUseRenterFeature, canUseEliteExtra, renterPlanRequiredMessage, isRenterPlanRequiredError,
  RENTER_PLAN_REQUIRED_CODE, isRoommateChat, countsAsRenterForRoommateGates,
  type RenterAccess, type RenterFeature, type RenterTier, type EliteExtra, type RenterSwipeUsage,
} from '../supabase/functions/_shared/renterPaywall.ts';
import { requestRenterPaywall, notifyRenterAccessChanged } from '../utils/renterPaywallEvents';

export const NOT_GATED: RenterAccess = { gated: false, tier: 'free', exempt: 'paywall_off' };

export interface RenterAccessDeps {
  rpc: () => Promise<{ data: any; error: any }>;
}
const defaultDeps: RenterAccessDeps = {
  rpc: async () => { const r = await supabase.rpc('my_renter_access'); return { data: r.data, error: r.error }; },
};

const TTL_MS = 60_000;
let cache: { at: number; userId: string; access: RenterAccess } | null = null;
export function clearRenterAccessCache() { cache = null; }

/** Today's roommate swipes (from my_renter_access) for the Plus counter; kept current locally between server reads. */
let swipeUsage: RenterSwipeUsage | null = null;
export function getRenterSwipeUsage(): RenterSwipeUsage | null { return swipeUsage; }
export function usageFromRpc(data: any): RenterSwipeUsage | null {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || row.enabled !== true) return null;
  const n = Number(row.swipes_today);
  const lim = row.swipe_limit == null ? null : Number(row.swipe_limit);
  return { swipesToday: Number.isFinite(n) && n > 0 ? Math.floor(n) : 0, swipeLimit: lim != null && Number.isFinite(lim) ? lim : null };
}
/** After a swipe (+1) or an undo (-1) succeeds. No-op while OFF or before the first server read. */
export function noteRenterSwipe(delta: 1 | -1, enabled: boolean = RENTER_PAYWALL_ENABLED): void {
  if (!enabled || !swipeUsage) return;
  swipeUsage = { ...swipeUsage, swipesToday: Math.max(0, swipeUsage.swipesToday + delta) };
  notifyRenterAccessChanged('usage');
}

export function accessFromRpc(data: any): RenterAccess {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || row.enabled !== true) return NOT_GATED;
  const tier = String(row.tier ?? 'free');
  if (tier === 'exempt') return { gated: false, tier: 'free', exempt: 'staff' };
  const t: RenterTier = tier === 'elite' ? 'elite' : tier === 'plus' ? 'plus' : 'free';
  return { gated: true, tier: t, exempt: null };
}

export async function getRenterAccess(userId: string | null | undefined, opts: { force?: boolean; enabled?: boolean; deps?: RenterAccessDeps } = {}): Promise<RenterAccess> {
  const enabled = opts.enabled ?? RENTER_PAYWALL_ENABLED;
  if (!enabled || !userId) return NOT_GATED;
  if (!opts.force && cache && cache.userId === userId && Date.now() - cache.at < TTL_MS) return cache.access;
  const { data, error } = await (opts.deps ?? defaultDeps).rpc();
  // Missing RPC (draft not applied) or any read error: the server is not enforcing, so do not gate (no silent degradation either way).
  const access = error ? NOT_GATED : accessFromRpc(data);
  swipeUsage = error ? null : usageFromRpc(data);
  cache = { at: Date.now(), userId, access };
  return access;
}

export class RenterPlanRequiredError extends Error {
  code = RENTER_PLAN_REQUIRED_CODE;
  feature: RenterFeature;
  constructor(feature: RenterFeature) {
    super(renterPlanRequiredMessage(feature));
    this.name = 'RenterPlanRequiredError';
    this.feature = feature;
  }
}

/** Throws RenterPlanRequiredError (and opens the paywall sheet) when the feature is locked. No-op while OFF. */
export async function assertRenterFeature(userId: string | null | undefined, feature: RenterFeature, opts: { enabled?: boolean; deps?: RenterAccessDeps; openSheet?: boolean } = {}): Promise<void> {
  const enabled = opts.enabled ?? RENTER_PAYWALL_ENABLED;
  if (!enabled) return;
  const access = await getRenterAccess(userId, { enabled, deps: opts.deps });
  if (canUseRenterFeature(access, feature).allowed) return;
  if (opts.openSheet !== false) requestRenterPaywall(feature);
  throw new RenterPlanRequiredError(feature);
}

/** True when the paywall applies and the plan lacks the feature. No network while OFF. */
export async function isRenterFeatureLocked(userId: string | null | undefined, feature: RenterFeature, opts: { enabled?: boolean; deps?: RenterAccessDeps } = {}): Promise<boolean> {
  const enabled = opts.enabled ?? RENTER_PAYWALL_ENABLED;
  if (!enabled || !userId) return false;
  return !canUseRenterFeature(await getRenterAccess(userId, { enabled, deps: opts.deps }), feature).allowed;
}

/** Turns a server refusal (DB trigger marker / Edge Function 402) into the paywall. Returns true when it handled the error. */
export function handleRenterPaywallError(e: any, feature: RenterFeature): boolean {
  if (!RENTER_PAYWALL_ENABLED) return false;
  if (!isRenterPlanRequiredError(e)) return false;
  requestRenterPaywall(feature);
  return true;
}

/** Edge Function 402 -> RenterPlanRequiredError (functions.invoke wraps non-2xx in FunctionsHttpError with .context Response). */
export async function rethrowIfRenterPlanRequired(error: any, feature: RenterFeature): Promise<void> {
  if (!error) return;
  let body: any = null;
  try { body = await error?.context?.clone?.().json?.(); } catch { body = null; }
  if (error?.context?.status === 402 || body?.code === RENTER_PLAN_REQUIRED_CODE || isRenterPlanRequiredError(error)) {
    if (RENTER_PAYWALL_ENABLED) requestRenterPaywall(feature);
    throw new RenterPlanRequiredError(feature);
  }
}

export type ChatScope = { matchId: string } | { groupId: string } | { recipientId: string };

export interface ChatFactsDeps {
  isRoommateScope: (userId: string, scope: ChatScope) => Promise<boolean>;
}

/** id, role, host_type and roommate_profile_visible (draft 191). Before that column exists, re-reads without it. */
export async function fetchRoleRows(ids: string[]): Promise<any[]> {
  const first = await supabase.from('users').select('id,role,host_type,roommate_profile_visible').in('id', ids);
  if (!first.error) return (first.data as any[]) || [];
  const err: any = first.error;
  if (err?.code === '42703' || /roommate_profile_visible/.test(String(err?.message ?? ''))) {
    const again = await supabase.from('users').select('id,role,host_type').in('id', ids);
    return (again.data as any[]) || [];
  }
  return [];
}

async function defaultIsRoommateScope(userId: string, scope: ChatScope): Promise<boolean> {
  if ('groupId' in scope) {
    const { data: g } = await supabase.from('groups').select('host_id, created_by_agent, agent_assembled, type').eq('id', scope.groupId).maybeSingle();
    if (!g) return false;
    const r = g as any;
    return isRoommateChat({ isGroup: true, groupHasHost: !!r.host_id || !!r.created_by_agent || !!r.agent_assembled || r.type === 'listing_inquiry' });
  }
  let otherId: string | null = null;
  let hasListing = false;
  let isSupport = false;
  let matchType: string | null = 'cold';
  if ('matchId' in scope) {
    const { data: m } = await supabase.from('matches').select('user_id_1,user_id_2,listing_id,is_support_thread,match_type').eq('id', scope.matchId).maybeSingle();
    if (!m) return false;
    const row = m as any;
    otherId = row.user_id_1 === userId ? row.user_id_2 : row.user_id_1;
    hasListing = !!row.listing_id;
    isSupport = !!row.is_support_thread;
    matchType = row.match_type ?? 'cold';
  } else {
    otherId = scope.recipientId;
  }
  if (hasListing || isSupport || !otherId) return false;
  const list = await fetchRoleRows([userId, otherId]);
  const me = list.find((u) => u.id === userId);
  const other = list.find((u) => u.id === otherId);
  // A host with a roommate profile (draft 191) counts as a renter here, as in the SQL trigger, except in a cold thread (host contact).
  const asRenter = (u: any) => (countsAsRenterForRoommateGates(u) && !(String(u?.role) === 'host' && matchType === 'cold') ? 'renter' : u?.role ?? null);
  return isRoommateChat({ selfRole: asRenter(me), otherRole: asRenter(other), selfHostType: me?.host_type ?? null, otherHostType: other?.host_type ?? null });
}

/**
 * Roommate chats (1:1 renter-to-renter, roommate group chat) need Plus/Elite while the paywall is ON. Renter-to-host,
 * listing, inquiry-group and support chats are never gated. No network at all while the switch is OFF.
 */
export async function assertRoommateChatAllowed(userId: string, scope: ChatScope, opts: { enabled?: boolean; deps?: RenterAccessDeps; chatDeps?: ChatFactsDeps; openSheet?: boolean } = {}): Promise<void> {
  const enabled = opts.enabled ?? RENTER_PAYWALL_ENABLED;
  if (!enabled || !userId) return;
  const access = await getRenterAccess(userId, { enabled, deps: opts.deps });
  const feature: RenterFeature = 'groupId' in scope ? 'groups' : 'roommate_chat';
  if (canUseRenterFeature(access, feature).allowed) return;
  let roommate = false;
  try { roommate = await (opts.chatDeps?.isRoommateScope ?? defaultIsRoommateScope)(userId, scope); } catch { roommate = false; } // server trigger still enforces
  if (!roommate) return;
  if (opts.openSheet !== false) requestRenterPaywall(feature);
  throw new RenterPlanRequiredError(feature);
}

export { canUseRenterFeature, canUseEliteExtra, isRenterPlanRequiredError };
export type { RenterAccess, RenterFeature, EliteExtra };
