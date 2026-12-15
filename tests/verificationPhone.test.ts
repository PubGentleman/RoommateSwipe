import { describe, it, expect } from 'vitest';
import { normalizeUsPhone, phoneHash, last4, startPhoneVerification, checkPhoneVerification, type PhoneDeps } from '../supabase/functions/_shared/phoneVerify';
import { createTwilioVerify } from '../supabase/functions/_shared/twilioVerify';
import { handlePhoneRequest } from '../supabase/functions/_shared/phoneVerifyHttp';
import { PHONE_CONSENT_VERSION } from '../supabase/functions/_shared/verificationConsentVersions';

const UID = '4062bad3-1a72-4688-bb1e-2328e61ab661';
const ENV_ON: Record<string, string> = {
  PHONE_VERIFICATION_ENABLED: 'true', PHONE_HASH_PEPPER: 'x'.repeat(40), TWILIO_ACCOUNT_SID: 'ACtest', TWILIO_AUTH_TOKEN: 'tok', TWILIO_VERIFY_SERVICE_SID: 'VAtest',
};
const NUMBER = '(718) 233-4567';
const E164 = '+17182334567';

function fakeDeps(over: { env?: Record<string, string>; rpc?: Record<string, any>; start?: any; check?: any } = {}) {
  const calls: { rpc: any[]; start: string[]; check: [string, string][] } = { rpc: [], start: [], check: [] };
  const env = over.env ?? ENV_ON;
  const rpcMap = { svc_phone_start: { ok: true }, svc_phone_check_allowed: { ok: true }, svc_phone_record_check: { ok: true }, ...(over.rpc ?? {}) };
  const deps: PhoneDeps = {
    env: (n) => env[n],
    rpc: async (fn, args) => { calls.rpc.push({ fn, args }); return { data: (rpcMap as any)[fn], error: null }; },
    twilio: {
      start: async (e) => { calls.start.push(e); return over.start ?? { ok: true }; },
      check: async (e, c) => { calls.check.push([e, c]); return over.check ?? { ok: true, approved: true }; },
    },
  };
  return { deps, calls };
}

describe('US phone normalization', () => {
  it('accepts common US formats and returns E.164', () => {
    for (const raw of ['(718) 233-4567', '718-233-4567', '718.233.4567', '+1 718 233 4567', '1 (718) 233 4567', '7182334567']) expect(normalizeUsPhone(raw)).toBe(E164);
  });
  it('rejects non-US, short, long, letters, N11, 0/1 leading, fictional 555-01xx, non-strings', () => {
    for (const raw of ['+44 20 7946 0958', '212555012', '21255501234', 'call me', '(011) 555-0123', '(212) 155-0123', '(911) 555-0123', '(212) 411-0123', '(212) 555-0100', '+1 (718) 233-4567 ext 5']) expect(normalizeUsPhone(raw), raw).toBeNull();
    expect(normalizeUsPhone(undefined)).toBeNull();
    expect(normalizeUsPhone(7182334567 as any)).toBeNull();
    expect(normalizeUsPhone('2'.repeat(60))).toBeNull();
  });
  it('last4', () => expect(last4(E164)).toBe('4567'));
});

describe('keyed hash', () => {
  it('is deterministic, 64 hex, differs by number and by secret, and does not contain the number', async () => {
    const a = await phoneHash(E164, 'p'.repeat(40));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await phoneHash(E164, 'p'.repeat(40))).toBe(a);
    expect(await phoneHash('+17182334568', 'p'.repeat(40))).not.toBe(a);
    expect(await phoneHash(E164, 'q'.repeat(40))).not.toBe(a);
    expect(a.includes('7182334567')).toBe(false);
  });
});

describe('start: fail closed and privacy', () => {
  it('is unavailable (503) unless the switch AND all secrets are present', async () => {
    for (const env of [{}, { ...ENV_ON, PHONE_VERIFICATION_ENABLED: 'false' }, { ...ENV_ON, PHONE_VERIFICATION_ENABLED: 'yes' }, { ...ENV_ON, PHONE_HASH_PEPPER: 'short' }, { ...ENV_ON, TWILIO_AUTH_TOKEN: '' }, { ...ENV_ON, TWILIO_VERIFY_SERVICE_SID: '' }]) {
      const { deps, calls } = fakeDeps({ env: env as any });
      const r = await startPhoneVerification(deps, { userId: UID, phone: NUMBER });
      expect(r.status).toBe(503); expect(r.body.reason).toBe('not_available');
      expect(calls.rpc.length + calls.start.length).toBe(0);
    }
  });
  it('a bad number never reaches the database or the SMS provider', async () => {
    const { deps, calls } = fakeDeps();
    const r = await startPhoneVerification(deps, { userId: UID, phone: '+44 20 7946 0958' });
    expect(r.status).toBe(400); expect(r.body.reason).toBe('cannot_use_number');
    expect(calls.rpc.length + calls.start.length).toBe(0);
  });
  it('success: database gets only the hash + consent version; provider gets the number; raw digits never reach the database', async () => {
    const { deps, calls } = fakeDeps();
    const r = await startPhoneVerification(deps, { userId: UID, phone: NUMBER });
    expect(r).toEqual({ status: 200, body: { ok: true } });
    expect(calls.start).toEqual([E164]);
    expect(calls.rpc[0].fn).toBe('svc_phone_start');
    expect(calls.rpc[0].args.p_phone_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(calls.rpc[0].args.p_copy_version).toBe(PHONE_CONSENT_VERSION);
    expect(JSON.stringify(calls.rpc)).not.toMatch(/7182334567|\+1718/);
  });
  it('the SMS is sent only after the database gate says yes', async () => {
    for (const reason of ['consent_required', 'rate_limited', 'capacity', 'unavailable', 'not_allowed', 'already_verified', 'invalid']) {
      const { deps, calls } = fakeDeps({ rpc: { svc_phone_start: { ok: false, reason } } });
      const r = await startPhoneVerification(deps, { userId: UID, phone: NUMBER });
      expect(calls.start.length).toBe(0);
      expect(r.body.ok).toBe(false);
    }
  });
  it('client reasons are coarse: a number held by another account looks the same as an invalid one', async () => {
    const a = await startPhoneVerification(fakeDeps({ rpc: { svc_phone_start: { ok: false, reason: 'unavailable' } } }).deps, { userId: UID, phone: NUMBER });
    const b = await startPhoneVerification(fakeDeps({ rpc: { svc_phone_start: { ok: false, reason: 'invalid' } } }).deps, { userId: UID, phone: NUMBER });
    expect(a).toEqual(b);
    expect(a.body.reason).toBe('cannot_use_number');
  });
  it('rate limit / capacity -> 429 try_later; missing consent -> 403', async () => {
    expect((await startPhoneVerification(fakeDeps({ rpc: { svc_phone_start: { ok: false, reason: 'rate_limited' } } }).deps, { userId: UID, phone: NUMBER })).status).toBe(429);
    expect((await startPhoneVerification(fakeDeps({ rpc: { svc_phone_start: { ok: false, reason: 'capacity' } } }).deps, { userId: UID, phone: NUMBER })).body.reason).toBe('try_later');
    expect((await startPhoneVerification(fakeDeps({ rpc: { svc_phone_start: { ok: false, reason: 'consent_required' } } }).deps, { userId: UID, phone: NUMBER })).status).toBe(403);
  });
  it('provider failures map to try_later / server_error and do not leak details', async () => {
    expect((await startPhoneVerification(fakeDeps({ start: { ok: false, reason: 'rate_limited' } }).deps, { userId: UID, phone: NUMBER })).body.reason).toBe('try_later');
    const r = await startPhoneVerification(fakeDeps({ start: { ok: false, reason: 'provider_error' } }).deps, { userId: UID, phone: NUMBER });
    expect(r.status).toBe(502); expect(r.body.reason).toBe('server_error');
  });
  it('the daily cap is passed through, clamped, and defaults to 300', async () => {
    const { deps, calls } = fakeDeps({ env: { ...ENV_ON, PHONE_VERIFICATION_DAILY_CAP: '50' } });
    await startPhoneVerification(deps, { userId: UID, phone: NUMBER });
    expect(calls.rpc[0].args.p_global_daily_cap).toBe(50);
    const d2 = fakeDeps({ env: { ...ENV_ON, PHONE_VERIFICATION_DAILY_CAP: '9999999' } });
    await startPhoneVerification(d2.deps, { userId: UID, phone: NUMBER });
    expect(d2.calls.rpc[0].args.p_global_daily_cap).toBe(300);
  });
});

describe('check', () => {
  it('rejects malformed codes without calling anything', async () => {
    for (const code of ['', '12', '123456789', 'abcdef', 123456 as any]) {
      const { deps, calls } = fakeDeps();
      const r = await checkPhoneVerification(deps, { userId: UID, phone: NUMBER, code });
      expect(r.status).toBe(400); expect(calls.rpc.length + calls.check.length).toBe(0);
    }
  });
  it('locked-out users never reach the provider', async () => {
    const { deps, calls } = fakeDeps({ rpc: { svc_phone_check_allowed: { ok: false, reason: 'locked' } } });
    const r = await checkPhoneVerification(deps, { userId: UID, phone: NUMBER, code: '123456' });
    expect(r.status).toBe(429); expect(calls.check.length).toBe(0);
  });
  it('approved: records hash + last 4 (never the number) and succeeds', async () => {
    const { deps, calls } = fakeDeps();
    const r = await checkPhoneVerification(deps, { userId: UID, phone: NUMBER, code: '123456' });
    expect(r).toEqual({ status: 200, body: { ok: true } });
    const rec = calls.rpc.find((c) => c.fn === 'svc_phone_record_check');
    expect(rec.args).toMatchObject({ p_user: UID, p_last4: '4567', p_ok: true });
    expect(rec.args.p_phone_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(calls.rpc)).not.toMatch(/7182334567|123456/);
  });
  it('wrong code: recorded as a failure and reported as incorrect', async () => {
    const { deps, calls } = fakeDeps({ check: { ok: true, approved: false }, rpc: { svc_phone_record_check: { ok: false, reason: 'incorrect' } } });
    const r = await checkPhoneVerification(deps, { userId: UID, phone: NUMBER, code: '000000' });
    expect(r.body).toEqual({ ok: false, reason: 'incorrect' });
    expect(calls.rpc.find((c) => c.fn === 'svc_phone_record_check').args.p_ok).toBe(false);
  });
  it('number taken meanwhile: generic reason', async () => {
    const r = await checkPhoneVerification(fakeDeps({ rpc: { svc_phone_record_check: { ok: false, reason: 'unavailable' } } }).deps, { userId: UID, phone: NUMBER, code: '123456' });
    expect(r.body.reason).toBe('cannot_use_number');
  });
});

describe('Twilio Verify client (fake fetch, no network)', () => {
  const mk = (res: { ok: boolean; status: number; body?: any }) => {
    const seen: any[] = [];
    const t = createTwilioVerify({ accountSid: 'ACtest', authToken: 'secret-token', serviceSid: 'VAtest' }, async (url, init) => { seen.push({ url, init }); return { ok: res.ok, status: res.status, json: async () => res.body ?? {} }; });
    return { t, seen };
  };
  it('start posts To + Channel=sms to the Verify service with basic auth', async () => {
    const { t, seen } = mk({ ok: true, status: 201 });
    expect(await t.start(E164)).toEqual({ ok: true });
    expect(seen[0].url).toBe('https://verify.twilio.com/v2/Services/VAtest/Verifications');
    expect(seen[0].init.body).toBe('To=%2B17182334567&Channel=sms');
    expect(seen[0].init.headers.Authorization).toMatch(/^Basic /);
  });
  it('maps 429 and max-attempt codes to rate_limited, invalid number codes to invalid_number, others to provider_error', async () => {
    expect(await mk({ ok: false, status: 429 }).t.start(E164)).toEqual({ ok: false, reason: 'rate_limited' });
    expect(await mk({ ok: false, status: 429, body: { code: 60203 } }).t.start(E164)).toEqual({ ok: false, reason: 'rate_limited' });
    expect(await mk({ ok: false, status: 400, body: { code: 60200 } }).t.start(E164)).toEqual({ ok: false, reason: 'invalid_number' });
    expect(await mk({ ok: false, status: 500 }).t.start(E164)).toEqual({ ok: false, reason: 'provider_error' });
  });
  it('check: approved only when status is approved; 404 (nothing pending) is simply not approved', async () => {
    expect(await mk({ ok: true, status: 200, body: { status: 'approved', valid: true } }).t.check(E164, '123456')).toEqual({ ok: true, approved: true });
    expect(await mk({ ok: true, status: 200, body: { status: 'pending', valid: false } }).t.check(E164, '123456')).toEqual({ ok: true, approved: false });
    expect(await mk({ ok: false, status: 404 }).t.check(E164, '123456')).toEqual({ ok: true, approved: false });
  });
  it('a thrown network error never leaks the number or code', async () => {
    const t = createTwilioVerify({ accountSid: 'a', authToken: 'b', serviceSid: 'c' }, async () => { throw new Error('boom +17182334567'); });
    const r = await t.start(E164);
    expect(JSON.stringify(r)).not.toMatch(/7182334567/);
  });
});

describe('HTTP wrapper: user comes only from the JWT', () => {
  const mkReq = (body: any, token = 'jwt') => new Request('https://x/f', { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body) });
  it('no token -> 401 and nothing runs', async () => {
    const { deps, calls } = fakeDeps();
    const res = await handlePhoneRequest(mkReq({ phone: NUMBER }, ''), 'start', { ...deps, getUserId: async () => UID });
    expect(res.status).toBe(401); expect(calls.rpc.length).toBe(0);
  });
  it('bad token -> 401', async () => {
    const { deps } = fakeDeps();
    expect((await handlePhoneRequest(mkReq({ phone: NUMBER }), 'start', { ...deps, getUserId: async () => null })).status).toBe(401);
  });
  it('a userId in the body is ignored', async () => {
    const { deps, calls } = fakeDeps();
    const res = await handlePhoneRequest(mkReq({ phone: NUMBER, userId: 'attacker', p_user: 'attacker' }), 'start', { ...deps, getUserId: async () => UID });
    expect(res.status).toBe(200);
    expect(calls.rpc[0].args.p_user).toBe(UID);
  });
  it('OPTIONS and non-POST are handled', async () => {
    const { deps } = fakeDeps();
    const d = { ...deps, getUserId: async () => UID };
    expect((await handlePhoneRequest(new Request('https://x/f', { method: 'OPTIONS' }), 'start', d)).status).toBe(200);
    expect((await handlePhoneRequest(new Request('https://x/f', { method: 'GET' }), 'start', d)).status).toBe(405);
  });
  it('check mode wires the code through', async () => {
    const { deps, calls } = fakeDeps();
    const res = await handlePhoneRequest(mkReq({ phone: NUMBER, code: '123456' }), 'check', { ...deps, getUserId: async () => UID });
    expect(res.status).toBe(200); expect(calls.check).toEqual([[E164, '123456']]);
  });
});
