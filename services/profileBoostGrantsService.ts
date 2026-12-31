/**
 * CTO-66: free and earned renter profile boosts + referral boosts (client side).
 * All decisions are server-side (draft 203, NOT APPLIED yet). Until draft 203 is applied the RPCs are missing;
 * every call then returns a safe "unavailable" result instead of throwing, so older screens keep working.
 * Paid profile boosts stay off: nothing here opens a checkout or links to a purchase.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { PENDING_REFERRAL_KEY, normalizeReferralCode } from '../utils/referralLink';

export const PENDING_REFERRAL_SOURCE_KEY = 'pending_referral_source';
export const PENDING_REFERRAL_AT_KEY = 'pending_referral_at';
const PENDING_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export type BoostGrantSource = 'weekly_free' | 'profile_complete' | 'id_verification' | 'referral' | 'referral_welcome';

export type ProfileBoostStatus = {
  available: boolean;            // false when the server RPC is missing or failed
  eligible: boolean;
  ineligibleReason?: string | null;
  isBoosted: boolean;
  expiresAt: string | null;
  serverNow: string | null;
  secondsRemaining: number;
  weeklyAvailable: boolean;
  weeklyResetsAt: string | null; // next Monday 00:00 America/New_York
  bankedEarned: number;
  bankedBySource: Partial<Record<BoostGrantSource, number>>;
  referralBoostsEarned: number;
  availableTotal: number;
  paidBoosts: 'coming_soon';
  profileComplete: boolean;
  bankedList: { id: string; source: BoostGrantSource; grantedAt: string; friendFirstName: string | null }[];
  lastBoostStartedAt: string | null;
  lastBoostEndedAt: string | null;
  /** Local clock when the status arrived, to tick the countdown without trusting the device clock. */
  receivedAtMs: number;
};

const UNAVAILABLE: ProfileBoostStatus = {
  available: false, eligible: false, isBoosted: false, expiresAt: null, serverNow: null, secondsRemaining: 0,
  weeklyAvailable: false, weeklyResetsAt: null, bankedEarned: 0, bankedBySource: {}, referralBoostsEarned: 0,
  availableTotal: 0, paidBoosts: 'coming_soon', profileComplete: false, bankedList: [],
  lastBoostStartedAt: null, lastBoostEndedAt: null, receivedAtMs: 0,
};

const isMissingRpc = (error: any) => /could not find|does not exist|PGRST202/i.test(String(error?.message || '') + String(error?.code || ''));

export async function getMyProfileBoostStatus(): Promise<ProfileBoostStatus> {
  let result: any;
  try {
    result = await supabase.rpc('get_my_profile_boost_status');
  } catch {
    return { ...UNAVAILABLE, receivedAtMs: Date.now() };
  }
  const { data, error } = result || {};
  if (error || !data) return { ...UNAVAILABLE, receivedAtMs: Date.now() };
  const d: any = data;
  if (d.available === false || d.enabled === false || d.feature_enabled === false) {
    return { ...UNAVAILABLE, receivedAtMs: Date.now() };
  }
  const reason = d.ineligible_reason ?? d.ineligibility_reason ?? d.eligibility_reason ?? d.reason ?? null;
  return {
    available: true,
    eligible: !!d.eligible,
    ineligibleReason: typeof reason === 'string' ? reason : null,
    isBoosted: !!d.is_boosted,
    expiresAt: d.expires_at ?? null,
    serverNow: d.server_now ?? null,
    secondsRemaining: Number(d.seconds_remaining ?? 0),
    weeklyAvailable: !!d.weekly_available,
    weeklyResetsAt: d.weekly_resets_at ?? null,
    bankedEarned: Number(d.banked_earned ?? 0),
    bankedBySource: d.banked_by_source ?? {},
    referralBoostsEarned: Number(d.referral_boosts_earned ?? 0),
    availableTotal: Number(d.available_total ?? 0),
    paidBoosts: 'coming_soon',
    profileComplete: !!d.profile_complete,
    bankedList: (Array.isArray(d.banked_list) ? d.banked_list : []).map((g: any) => ({
      id: String(g.id), source: g.source, grantedAt: g.granted_at, friendFirstName: g.friend_first_name ?? null,
    })),
    lastBoostStartedAt: d.last_boost_started_at ?? null,
    lastBoostEndedAt: d.last_boost_ended_at ?? null,
    receivedAtMs: Date.now(),
  };
}

export type ActivateBoostResult = {
  ok: boolean;
  status: 'activated' | 'already_active' | 'none_available' | 'not_renter' | 'restricted' | 'unavailable' | 'error';
  source?: BoostGrantSource;
  expiresAt?: string | null;
  secondsRemaining?: number;
  extended?: boolean;
  weeklyResetsAt?: string | null;
};

/** Spend one free/earned 24h boost. source omitted = weekly first, then the oldest banked earned boost. */
export async function activateFreeProfileBoost(source?: BoostGrantSource | 'earned'): Promise<ActivateBoostResult> {
  const { data, error } = await supabase.rpc('activate_free_profile_boost', { p_source: source ?? null });
  if (error) return { ok: false, status: isMissingRpc(error) ? 'unavailable' : 'error' };
  const d: any = data || {};
  return {
    ok: !!d.ok, status: d.status ?? 'error', source: d.source, expiresAt: d.expires_at ?? null,
    secondsRemaining: d.seconds_remaining, extended: !!d.extended, weeklyResetsAt: d.weekly_resets_at ?? null,
  };
}

export type ProfileBoostStats = {
  available: boolean;
  hasBoostWindow: boolean;
  windowStart: string | null;
  windowEnd: string | null;
  viewsDuringBoost: number;
  likesDuringBoost: number;
  viewsLast7Days: number;
  finished: boolean;
  viewsBeforeBoost: number;
  likesBeforeBoost: number;
  viewsMultiplier: number | null;
  likesMultiplier: number | null;
};

/** Real counts only (distinct viewers, likes received). Zero means zero. */
export async function getMyProfileBoostStats(): Promise<ProfileBoostStats> {
  const { data, error } = await supabase.rpc('get_my_profile_boost_stats');
  const d: any = data || {};
  return {
    available: !error && !!data,
    hasBoostWindow: !!d.has_boost_window,
    windowStart: d.window_start ?? null,
    windowEnd: d.window_end ?? null,
    viewsDuringBoost: Number(d.views_during_boost ?? 0),
    likesDuringBoost: Number(d.likes_during_boost ?? 0),
    viewsLast7Days: Number(d.views_last_7_days ?? 0),
    finished: !!d.finished,
    viewsBeforeBoost: Number(d.views_before_boost ?? 0),
    likesBeforeBoost: Number(d.likes_before_boost ?? 0),
    viewsMultiplier: d.views_multiplier == null ? null : Number(d.views_multiplier),
    likesMultiplier: d.likes_multiplier == null ? null : Number(d.likes_multiplier),
  };
}

/**
 * Server-authoritative remaining seconds: starts from the server's seconds_remaining and subtracts only the
 * time elapsed on the device since the response arrived (device clock offset cancels out).
 */
export function serverSecondsRemaining(
  s: { secondsRemaining: number; receivedAtMs: number; isBoosted?: boolean },
  nowMs = Date.now(),
): number {
  if (s.isBoosted === false) return 0;
  const elapsed = Math.max(0, Math.floor((nowMs - s.receivedAtMs) / 1000));
  return Math.max(0, s.secondsRemaining - elapsed);
}

export function formatBoostCountdown(totalSeconds: number): string {
  const t = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${sec}s`;
  return `${sec}s`;
}

/** Spec countdown: HH:MM:SS at or above 1 hour, MM:SS under 1 hour (00:SS under 1 minute). */
export function formatBoostClock(totalSeconds: number): string {
  const t = Math.max(0, Math.floor(totalSeconds));
  const pad = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

const ET_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ET_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function etTime(at: Date): string {
  const p = etParts(at);
  const h12 = p.h % 12 === 0 ? 12 : p.h % 12;
  return `${h12}:${String(p.mi).padStart(2, '0')} ${p.h < 12 ? 'AM' : 'PM'} ET`;
}
/** "tomorrow, 9:42 AM ET" / "today, 3:11 PM ET" / "Thursday, 6:10 PM ET" (ET calendar days). */
export function formatEtDayTime(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return '';
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const a = etParts(at); const n = etParts(now);
  const dayDiff = Math.round((Date.UTC(a.y, a.mo - 1, a.d) - Date.UTC(n.y, n.mo - 1, n.d)) / 86400000);
  const day = dayDiff === 0 ? 'today' : dayDiff === 1 ? 'tomorrow' : ET_DAYS[a.dow];
  return `${day}, ${etTime(at)}`;
}
/** "Monday, Jan 4, at 12:00 AM ET" */
export function formatEtWeekdayDateTime(iso: string | Date | null | undefined): string {
  if (!iso) return '';
  const at = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(at.getTime())) return '';
  const p = etParts(at);
  return `${ET_DAYS[p.dow]}, ${ET_MON[p.mo - 1]} ${p.d}, at ${etTime(at)}`;
}
/** "Thursday, 6:10 PM ET" (always the weekday name) */
export function formatEtWeekdayTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  return `${ET_DAYS[etParts(at).dow]}, ${etTime(at)}`;
}

/** "Monday, Jan 4" */
export function formatEtWeekdayDate(iso: string | Date | null | undefined): string {
  if (!iso) return '';
  const at = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(at.getTime())) return '';
  const p = etParts(at);
  return `${ET_DAYS[p.dow]}, ${ET_MON[p.mo - 1]} ${p.d}`;
}
/** "Dec 20" */
export function formatEtMonthDay(iso: string | null | undefined): string {
  if (!iso) return '';
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const p = etParts(at);
  return `${ET_MON[p.mo - 1]} ${p.d}`;
}

type EtParts = { y: number; mo: number; d: number; h: number; mi: number; s: number; dow: number };
function etParts(at: Date): EtParts {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short',
  });
  const p: Record<string, string> = {};
  for (const x of fmt.formatToParts(at)) p[x.type] = x.value;
  return {
    y: +p.year, mo: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second,
    dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday),
  };
}
const wallMs = (p: EtParts) => Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);

/** Next weekly reset: Monday 00:00 America/New_York, as a Date. Mirrors public._pb_next_week_reset. */
export function nextWeeklyBoostReset(now = new Date()): Date {
  const p = etParts(now);
  const daysSinceMonday = (p.dow + 6) % 7;
  const offset = wallMs(p) - Math.floor(now.getTime() / 1000) * 1000;
  const targetWall = Date.UTC(p.y, p.mo - 1, p.d - daysSinceMonday + 7, 0, 0, 0);
  let instant = targetWall - offset;
  // Re-check the offset in case DST changes between now and the reset.
  instant += targetWall - wallMs(etParts(new Date(instant)));
  return new Date(instant);
}

// ── profile card views ──
const viewedToday = new Map<string, string>();
function etDay(d = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Record that the signed-in viewer saw this person's card. Client dedupes per ET day; the server dedupes too. */
export async function recordProfileCardView(viewedId: string): Promise<void> {
  if (!viewedId) return;
  const day = etDay();
  if (viewedToday.get(viewedId) === day) return;
  viewedToday.set(viewedId, day);
  const { error } = await supabase.rpc('record_profile_card_view', { p_viewed: viewedId });
  if (error && isMissingRpc(error)) {
    // Draft 203 not applied yet: fall back to the existing direct insert (same RLS: viewer_id = auth.uid()).
    const { data } = await supabase.auth.getUser();
    const uid = data?.user?.id;
    if (uid && uid !== viewedId) await supabase.from('profile_views').insert({ viewer_id: uid, viewed_id: viewedId });
  }
}

// ── referrals ──
export type ReferralClaimSource = 'link' | 'code_signup' | 'code_late' | 'web';
export type ReferralClaimStatus = 'linked' | 'already_linked' | 'invalid' | 'expired' | 'self' | 'no_session' | 'unavailable' | 'error';

export function normalizeInviteCodeInput(raw: string): string | null {
  const direct = normalizeReferralCode(raw);
  if (direct) return direct;
  const bare = String(raw || '').trim().toUpperCase();
  return /^[A-Z0-9]{6}$/.test(bare) ? 'RHOME-' + bare : null;
}

export async function claimReferralBoost(code: string, source: ReferralClaimSource = 'link'): Promise<ReferralClaimStatus> {
  const { data, error } = await supabase.rpc('claim_referral_boost', { p_code: code, p_source: source });
  if (error) {
    if (String(error.code || '') === '28000') return 'no_session';
    if (isMissingRpc(error)) return 'unavailable';
    return 'error';
  }
  return ((data as any)?.status ?? 'error') as ReferralClaimStatus;
}

/** Store a typed or linked code until the server gives a final answer. */
export async function savePendingReferralCode(raw: string, source: ReferralClaimSource): Promise<string | null> {
  const code = normalizeInviteCodeInput(raw);
  if (!code) return null;
  await AsyncStorage.setItem(PENDING_REFERRAL_KEY, code);
  await AsyncStorage.setItem(PENDING_REFERRAL_SOURCE_KEY, source);
  await AsyncStorage.setItem(PENDING_REFERRAL_AT_KEY, String(Date.now()));
  return code;
}

export async function getPendingReferralCode(): Promise<string | null> {
  return AsyncStorage.getItem(PENDING_REFERRAL_KEY);
}

async function clearPendingReferral() {
  await AsyncStorage.multiRemove([PENDING_REFERRAL_KEY, PENDING_REFERRAL_SOURCE_KEY, PENDING_REFERRAL_AT_KEY]);
}

const FINAL: ReferralClaimStatus[] = ['linked', 'already_linked', 'invalid', 'expired', 'self'];

/**
 * Claim the stored pending code for the signed-in user. Runs on the first signed-in session (email confirmation,
 * Google/Apple, or sign-in on another device). The code is removed only after a final server answer.
 */
export async function claimPendingReferralBoost(): Promise<ReferralClaimStatus | null> {
  const code = await AsyncStorage.getItem(PENDING_REFERRAL_KEY);
  if (!code) return null;
  const at = Number((await AsyncStorage.getItem(PENDING_REFERRAL_AT_KEY)) || 0);
  if (at && Date.now() - at > PENDING_MAX_AGE_MS) {
    await clearPendingReferral();
    return 'expired';
  }
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return 'no_session';
  const source = ((await AsyncStorage.getItem(PENDING_REFERRAL_SOURCE_KEY)) || 'link') as ReferralClaimSource;
  const status = await claimReferralBoost(code, source);
  if (status === 'unavailable') {
    // Draft 203 not applied: use the existing claim path (also runs on the first signed-in session).
    const { claimPendingReferral } = await import('./referralService');
    await claimPendingReferral();
    return 'unavailable';
  }
  if (FINAL.includes(status)) await clearPendingReferral();
  return status;
}

/** Manual entry ("Have an invite code?"). late = true uses the 48h window enforced by the server. */
export async function submitInviteCode(raw: string, late: boolean): Promise<ReferralClaimStatus> {
  const code = normalizeInviteCodeInput(raw);
  if (!code) return 'invalid';
  return claimReferralBoost(code, late ? 'code_late' : 'code_signup');
}

export type ReferralQualifyStatus = 'qualified' | 'already_qualified' | 'not_linked' | 'pending_onboarding' | 'pending_verification' | 'restricted' | 'blocked_duplicate' | 'unavailable';

/** Ask the server to re-check the caller's referral reward (after onboarding). The server decides. */
export async function qualifyMyReferral(): Promise<ReferralQualifyStatus> {
  const { data, error } = await supabase.rpc('qualify_my_referral');
  if (error || !data) return 'unavailable';
  return ((data as any).status ?? 'unavailable') as ReferralQualifyStatus;
}

export type ReferralsOverview = {
  available: boolean;
  /** True only when loading failed; a successful response can still be unavailable. */
  error?: boolean;
  monthlyCap?: number | null;
  code: string;
  link: string;
  friends: { referralId: string; firstName: string | null; avatarUrl: string | null; status: 'pending' | 'joined' | 'boost_earned' }[];
  boostsEarned: number;
  invitedByLinked: boolean;
  canEnterCodeLate: boolean;
  lateEntryUntil: string | null;
};

export async function getMyReferralsOverview(): Promise<ReferralsOverview> {
  try {
    const { data, error } = await supabase.rpc('get_my_referrals_overview');
    if (error) return referralFailure(true);
    if (!data) return referralFailure(false);
    const d: any = data;
    return {
      available: d.available !== false,
      error: false,
      code: typeof d.code === 'string' ? d.code : '',
      link: d.code ? 'https://rhomeapp.io/invite/' + encodeURIComponent(d.code) : '',
      friends: (d.friends ?? []).map((f: any) => ({ referralId: f.referral_id, firstName: f.first_name ?? null, avatarUrl: f.avatar_url ?? null, status: f.status })),
      boostsEarned: Number(d.boosts_earned ?? 0),
      invitedByLinked: !!d.invited_by_linked,
      canEnterCodeLate: !!d.can_enter_code_late,
      lateEntryUntil: d.late_entry_until ?? null,
      ...(typeof d.monthly_cap === 'number' ? { monthlyCap: d.monthly_cap } : {}),
    };
  } catch {
    return referralFailure(true);
  }
}

function referralFailure(error: boolean): ReferralsOverview {
  return {
    available: false, error, code: '', link: '', friends: [], boostsEarned: 0,
    invitedByLinked: false, canEnterCodeLate: false, lateEntryUntil: null,
  };
}

export type ReferrerLookup = { status: 'found'; firstName: string | null; avatarUrl: string | null } | { status: 'not_found' } | { status: 'unavailable' };

/** Like getReferrerPreview, but tells a missing/failed RPC apart from an unknown code. */
export async function lookupReferrer(code: string): Promise<ReferrerLookup> {
  const { data, error } = await supabase.rpc('get_referrer_preview', { p_code: code });
  if (error) return { status: 'unavailable' };
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return { status: 'not_found' };
  return { status: 'found', firstName: row.first_name ?? null, avatarUrl: row.avatar_url ?? null };
}

/** Public preview for /invite/:code: first name and avatar only. */
export async function getReferrerPreview(code: string): Promise<{ firstName: string | null; avatarUrl: string | null } | null> {
  const { data, error } = await supabase.rpc('get_referrer_preview', { p_code: code });
  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row) return null;
  return { firstName: row.first_name ?? null, avatarUrl: row.avatar_url ?? null };
}

/** Copy for the referral surfaces, from referral-boost-flow-1211.md. Designer may replace wording in the UI spec. */
export const REFERRAL_BOOST_COPY = {
  heroTitle: 'Invite friends, earn boosts',
  heroBody: 'Get a free 24-hour profile boost for every friend who joins and finishes their profile. Your friend gets one too.',
  shareMessage: (code: string, link: string) =>
    `Join me on Rhome to find roommates. Use my invite code ${code} and we both get a free 24-hour profile boost: ${link}`,
  paidBoosts: 'Coming soon',
} as const;
