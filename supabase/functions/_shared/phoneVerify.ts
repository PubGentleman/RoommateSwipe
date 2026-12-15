/**
 * Phone number check (runtime-agnostic; unit-tested from vitest with fakes, no network, no real SMS).
 *
 * Privacy: the raw number lives only in memory for the length of one request. What is stored (via the service-role RPCs of draft 50)
 * is HMAC-SHA256(server secret, E.164) and the last 4 digits. Nothing here logs a number or a code.
 * Safety: fails closed unless PHONE_VERIFICATION_ENABLED=true AND the secrets are present; US numbers only for the NYC beta.
 * Client-facing reasons are deliberately coarse so the API does not reveal whether a number is already registered.
 */
import { PHONE_CONSENT_VERSION } from './verificationConsentVersions.ts';

export type PhoneDeps = {
  env: (name: string) => string | undefined;
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: any; error: any }>;
  twilio: {
    start: (e164: string) => Promise<{ ok: true } | { ok: false; reason: string }>;
    check: (e164: string, code: string) => Promise<{ ok: true; approved: boolean } | { ok: false; reason: string }>;
  };
};
export type PhoneResult = { status: number; body: { ok: boolean; reason?: string } };

/** US/Canada (+1) numbers in NANP form only. Returns +1XXXXXXXXXX or null. Rejects N11 area codes, 0/1 leading digits and 555-01XX style test numbers. */
export function normalizeUsPhone(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 40) return null;
  if (/[^0-9+\-().\s]/.test(raw)) return null;
  let d = raw.replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
  if (d.length !== 10) return null;
  const area = d.slice(0, 3); const exch = d.slice(3, 6); const line = d.slice(6);
  if (!/^[2-9]/.test(area) || !/^[2-9]/.test(exch)) return null;
  if (area.slice(1) === '11' || exch.slice(1) === '11') return null;
  if (exch === '555' && /^01\d\d$/.test(line)) return null;
  return `+1${d}`;
}

export async function phoneHash(e164: string, pepper: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(e164));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
export const last4 = (e164: string): string => e164.slice(-4);

const unavailable = (): PhoneResult => ({ status: 503, body: { ok: false, reason: 'not_available' } });

function config(env: PhoneDeps['env']): { pepper: string } | null {
  if ((env('PHONE_VERIFICATION_ENABLED') ?? '').trim().toLowerCase() !== 'true') return null;
  const pepper = env('PHONE_HASH_PEPPER') ?? '';
  if (pepper.length < 32) return null;
  if (!env('TWILIO_ACCOUNT_SID') || !env('TWILIO_AUTH_TOKEN') || !env('TWILIO_VERIFY_SERVICE_SID')) return null;
  return { pepper };
}

function dailyCap(env: PhoneDeps['env']): number {
  const n = Number(env('PHONE_VERIFICATION_DAILY_CAP'));
  return Number.isFinite(n) && n >= 1 && n <= 5000 ? Math.floor(n) : 300;
}

/** reasons a client may see */
const CLIENT_REASON: Record<string, string> = {
  invalid: 'cannot_use_number', unavailable: 'cannot_use_number', not_allowed: 'cannot_use_number',
  rate_limited: 'try_later', capacity: 'try_later', locked: 'try_later',
  consent_required: 'consent_required', already_verified: 'already_verified',
};

export async function startPhoneVerification(deps: PhoneDeps, input: { userId: string; phone: unknown }): Promise<PhoneResult> {
  const cfg = config(deps.env);
  if (!cfg) return unavailable();
  const e164 = normalizeUsPhone(input.phone);
  if (!e164) return { status: 400, body: { ok: false, reason: 'cannot_use_number' } };
  const hash = await phoneHash(e164, cfg.pepper);
  const gate = await deps.rpc('svc_phone_start', { p_user: input.userId, p_phone_hash: hash, p_copy_version: PHONE_CONSENT_VERSION, p_global_daily_cap: dailyCap(deps.env) });
  if (gate.error || !gate.data) return { status: 500, body: { ok: false, reason: 'server_error' } };
  if (!gate.data.ok) {
    const reason = CLIENT_REASON[gate.data.reason] ?? 'cannot_use_number';
    return { status: reason === 'try_later' ? 429 : reason === 'consent_required' ? 403 : 200, body: { ok: false, reason } };
  }
  const sent = await deps.twilio.start(e164);
  if (!sent.ok) {
    const reason = sent.reason === 'rate_limited' ? 'try_later' : sent.reason === 'invalid_number' ? 'cannot_use_number' : 'server_error';
    return { status: reason === 'server_error' ? 502 : reason === 'try_later' ? 429 : 200, body: { ok: false, reason } };
  }
  return { status: 200, body: { ok: true } };
}

export async function checkPhoneVerification(deps: PhoneDeps, input: { userId: string; phone: unknown; code: unknown }): Promise<PhoneResult> {
  const cfg = config(deps.env);
  if (!cfg) return unavailable();
  const e164 = normalizeUsPhone(input.phone);
  const code = typeof input.code === 'string' ? input.code.trim() : '';
  if (!e164 || !/^\d{4,8}$/.test(code)) return { status: 400, body: { ok: false, reason: 'incorrect' } };
  const hash = await phoneHash(e164, cfg.pepper);
  const allowed = await deps.rpc('svc_phone_check_allowed', { p_user: input.userId });
  if (allowed.error || !allowed.data) return { status: 500, body: { ok: false, reason: 'server_error' } };
  if (!allowed.data.ok) return { status: 429, body: { ok: false, reason: 'try_later' } };
  const res = await deps.twilio.check(e164, code);
  if (!res.ok) return { status: res.reason === 'rate_limited' ? 429 : 502, body: { ok: false, reason: res.reason === 'rate_limited' ? 'try_later' : 'server_error' } };
  const rec = await deps.rpc('svc_phone_record_check', { p_user: input.userId, p_phone_hash: hash, p_last4: last4(e164), p_ok: res.approved });
  if (rec.error || !rec.data) return { status: 500, body: { ok: false, reason: 'server_error' } };
  if (rec.data.ok) return { status: 200, body: { ok: true } };
  return { status: 200, body: { ok: false, reason: rec.data.reason === 'incorrect' ? 'incorrect' : 'cannot_use_number' } };
}
