/**
 * Server-trusted verification status for badges and the "Verified renters only" filters (Dec 15 2026).
 * Source: RPC public.get_verification_badges(uuid[]) (draft 196, NOT applied), which reads private.phone_verifications
 * (draft 50) and the locked columns users.identity_verified / users.selfie_verified. It never reads users.verification jsonb.
 * If the RPC is missing (draft not applied) or fails, every status is "not verified": no badge, and a verified-only
 * filter then shows nobody rather than trusting a client-side value.
 */
import { supabase } from '../lib/supabase';
import { NO_VERIFICATION, statusFromBadgeRow, type VerificationStatus } from '../utils/verificationBadges';

const cache = new Map<string, { at: number; status: VerificationStatus }>();
const TTL_MS = 60_000;
let rpcMissing = false;

/** LOCAL MOCK ONLY: set by utils/verificationBadgeMock.ts in a local web build with ?badgeMock=1. Never set in production. */
let mockProvider: ((ids: string[]) => Record<string, VerificationStatus>) | null = null;
export function __setVerificationBadgeMock(fn: ((ids: string[]) => Record<string, VerificationStatus>) | null) { mockProvider = fn; }

export async function fetchVerificationStatuses(ids: Array<string | null | undefined>): Promise<Record<string, VerificationStatus>> {
  const want = Array.from(new Set(ids.filter((x): x is string => typeof x === 'string' && x.length > 0)));
  const out: Record<string, VerificationStatus> = {};
  if (!want.length) return out;
  if (mockProvider) {
    const m = mockProvider(want);
    for (const id of want) out[id] = m[id] ?? NO_VERIFICATION;
    return out;
  }
  const now = Date.now();
  const missing: string[] = [];
  for (const id of want) {
    const c = cache.get(id);
    if (c && now - c.at < TTL_MS) out[id] = c.status; else missing.push(id);
  }
  for (let i = 0; i < missing.length && !rpcMissing; i += 200) {
    const chunk = missing.slice(i, i + 200);
    try {
      const { data, error } = await supabase.rpc('get_verification_badges', { p_ids: chunk });
      if (error) {
        if (/get_verification_badges|PGRST202|42883|could not find/i.test(`${error.code ?? ''} ${error.message ?? ''}`)) rpcMissing = true;
        break;
      }
      const rows: any[] = Array.isArray(data) ? data : [];
      const got = new Map(rows.map((r) => [String(r.user_id), statusFromBadgeRow(r)]));
      for (const id of chunk) {
        const st = got.get(id) ?? NO_VERIFICATION;
        cache.set(id, { at: now, status: st });
        out[id] = st;
      }
    } catch {
      break;
    }
  }
  for (const id of want) if (!out[id]) out[id] = NO_VERIFICATION;
  return out;
}

export function clearVerificationBadgeCache() { cache.clear(); rpcMissing = false; }
