/**
 * Edge Function side of the paid renter plans (rules: ./renterPaywall.ts). NOT DEPLOYED.
 *
 * Server switch: public.app_config (key 'renter_paywall_enabled', value boolean). Missing row = OFF, and any lookup
 * failure of the SWITCH = OFF (so a config hiccup never locks people out while the feature is meant to be off).
 * Once the switch reads ON, an entitlement lookup failure fails CLOSED with the upgrade response (never a silent,
 * degraded result).
 */
import {
  renterTierFromSubscription,
  RENTER_PAYWALL_CONFIG_KEY, RENTER_PLAN_REQUIRED_CODE, RENTER_FEATURE_MIN_TIER,
  resolveRenterAccess, canUseRenterFeature, renterPlanRequiredMessage, paywalledPiDailyLimit, countsAsRenterForRoommateGates,
  type RenterAccess, type RenterFeature,
} from './renterPaywall.ts';

const CACHE_MS = 30_000;
let flagCache: { at: number; on: boolean } | null = null;
export function _resetRenterPaywallCache() { flagCache = null; }

export async function renterPaywallEnabled(admin: any): Promise<boolean> {
  if (flagCache && Date.now() - flagCache.at < CACHE_MS) return flagCache.on;
  let on = false;
  try {
    const { data, error } = await admin.from('app_config').select('value').eq('key', RENTER_PAYWALL_CONFIG_KEY).maybeSingle();
    on = !error && data?.value === true;
  } catch { on = false; }
  flagCache = { at: Date.now(), on };
  return on;
}

/** True when a PostgREST / Postgres error means a column does not exist yet (draft 191 not applied). */
export function isMissingColumnError(err: any): boolean {
  return !!err && (err.code === '42703' || err.code === 'PGRST204' || /roommate_profile_visible/.test(String(err.message ?? '')));
}

/**
 * users.role plus users.roommate_profile_visible (draft 191, branch host-roommate-profile-1214). Works before that column
 * exists: on "column does not exist" it re-reads role only (= nobody has opted in).
 */
export async function readRoleRow(admin: any, userId: string): Promise<{ data: { role?: string | null; roommate_profile_visible?: boolean | null } | null; error: any }> {
  const first = await admin.from('users').select('role, roommate_profile_visible').eq('id', userId).maybeSingle();
  if (!first.error || !isMissingColumnError(first.error)) return first;
  return admin.from('users').select('role').eq('id', userId).maybeSingle();
}

/** Access for one user, read with a service-role client. */
export async function getRenterAccess(admin: any, userId: string): Promise<RenterAccess> {
  const enabled = await renterPaywallEnabled(admin);
  if (!enabled) return resolveRenterAccess({ paywallEnabled: false, role: null });
  const [u, staff, sub] = await Promise.all([
    readRoleRow(admin, userId),
    admin.from('admin_users').select('user_id').eq('user_id', userId).maybeSingle(),
    admin.from('subscriptions').select('plan, status, current_period_end').eq('user_id', userId).maybeSingle(),
  ]);
  if (u.error || sub.error) {
    // fail closed while ON: treat as free renter (the caller returns the upgrade response, not a degraded result)
    return resolveRenterAccess({ paywallEnabled: true, role: 'renter', isStaff: !!staff.data });
  }
  return resolveRenterAccess({
    paywallEnabled: true,
    role: u.data?.role ?? 'renter',
    roommateProfileVisible: u.data?.roommate_profile_visible ?? null,
    isStaff: !!staff.data,
    plan: sub.data?.plan, status: sub.data?.status, currentPeriodEnd: sub.data?.current_period_end,
  });
}

export function renterPlanRequiredBody(feature: RenterFeature) {
  return { error: renterPlanRequiredMessage(feature), code: RENTER_PLAN_REQUIRED_CODE, feature, requiredPlan: RENTER_FEATURE_MIN_TIER[feature] };
}

/** 402 Payment Required with the upgrade body the app turns into the paywall sheet. */
export function renterPlanRequiredResponse(feature: RenterFeature, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(renterPlanRequiredBody(feature)), {
    status: 402,
    headers: { ...headers, 'Content-Type': 'application/json' },
  });
}

/**
 * One call per gated endpoint: returns null when allowed (keep going), or the 402 Response to return.
 * Also returns the Pi cap to use while ON (null = keep the endpoint's existing cap).
 */
export async function gateRenterFeature(admin: any, userId: string, feature: RenterFeature, headers: Record<string, string> = {}):
  Promise<{ blocked: Response | null; access: RenterAccess; piDailyLimit: number | null }> {
  const access = await getRenterAccess(admin, userId);
  const { allowed } = canUseRenterFeature(access, feature);
  return { blocked: allowed ? null : renterPlanRequiredResponse(feature, headers), access, piDailyLimit: paywalledPiDailyLimit(access) };
}

/**
 * Renter ids (from `userIds`, all assumed role = renter by the caller) that are NOT entitled to the roommate tools while the
 * switch is ON. Empty set when OFF. Used by batch jobs (pi-auto-assemble) so free renters are never pooled into groups.
 */
export async function unpaidRenterIdSet(admin: any, userIds: string[]): Promise<Set<string>> {
  if (!userIds.length || !(await renterPaywallEnabled(admin))) return new Set();
  const [subs, staff] = await Promise.all([
    admin.from('subscriptions').select('user_id, plan, status, current_period_end').in('user_id', userIds),
    admin.from('admin_users').select('user_id').in('user_id', userIds),
  ]);
  if (subs.error) return new Set(userIds);   // fail closed while ON
  const paid = new Set<string>((staff.data || []).map((r: any) => r.user_id));
  for (const r of subs.data || []) if (renterTierFromSubscription(r.plan, r.status, r.current_period_end) !== 'free') paid.add(r.user_id);
  return new Set(userIds.filter((id) => !paid.has(id)));
}

/**
 * Elite priority placement: which of these candidate ids are on Elite (active / trialing / cancelling in period) while the
 * switch is ON. Empty set when OFF or on any read error (priority is a ranking nudge, never a gate). Max 300 ids.
 */
export async function eliteIdsAmong(admin: any, userIds: string[]): Promise<Set<string>> {
  const ids = (userIds || []).slice(0, 300);
  if (!ids.length || !(await renterPaywallEnabled(admin))) return new Set();
  const { data, error } = await admin.from('subscriptions').select('user_id, plan, status, current_period_end').in('user_id', ids);
  if (error) return new Set();
  const out = new Set<string>();
  for (const r of data || []) if (renterTierFromSubscription(r.plan, r.status, r.current_period_end) === 'elite') out.add(String(r.user_id));
  return out;
}

export { countsAsRenterForRoommateGates };
