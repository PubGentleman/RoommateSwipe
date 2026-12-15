import { describe, it, expect } from 'vitest';
import { createIdentitySession, handleIdentityEvent, reportOutcome, type IdentityStripeApi } from '../supabase/functions/_shared/identityChecks';
import { handleStripeEvent } from '../supabase/functions/_shared/stripeEvents';
import { SELFIE_CONSENT_VERSION } from '../supabase/functions/_shared/verificationConsentVersions';

const UID = '4062bad3-1a72-4688-bb1e-2328e61ab661';
const SID = 'vs_test_123456';
const fullOk = { id: SID, status: 'verified', last_verification_report: { document: { status: 'verified' }, selfie: { status: 'verified' } } };

function fakeDb(rpcMap: Record<string, any> = {}) {
  const rpc: { fn: string; args: any }[] = [];
  return { rpc, db: { rpc: async (fn: string, args: any) => { rpc.push({ fn, args }); return { data: rpcMap[fn] ?? { ok: true, user_id: UID }, error: null }; } } };
}
function fakeStripe(over: Partial<IdentityStripeApi> & { session?: any } = {}) {
  const log: string[] = [];
  const api: IdentityStripeApi = {
    createSession: over.createSession ?? (async (p) => { log.push(`create:${p.withSelfie}`); return { id: SID, url: 'https://verify.stripe.com/x', client_secret: 'cs' }; }),
    retrieveWithReport: over.retrieveWithReport ?? (async () => over.session ?? fullOk),
    redact: over.redact ?? (async (id) => { log.push(`redact:${id}`); }),
  };
  return { api, log };
}
const evt = (type: string, obj: any = { id: SID }) => ({ id: 'evt_1', type, data: { object: obj } });
const ENV: Record<string, string> = { SELFIE_CHECK_ENABLED: 'true' };
const env = (n: string) => ENV[n];

describe('report outcome', () => {
  it('needs the report objects; anything else is not verified', () => {
    expect(reportOutcome(fullOk)).toEqual({ documentOk: true, selfieOk: true });
    expect(reportOutcome({ last_verification_report: { document: { status: 'verified' } } })).toEqual({ documentOk: true, selfieOk: false });
    expect(reportOutcome({ last_verification_report: 'vr_123' })).toEqual({ documentOk: false, selfieOk: false });
    expect(reportOutcome(null)).toEqual({ documentOk: false, selfieOk: false });
  });
});

describe('creating a session', () => {
  it('ID-only tier works with the selfie switch OFF and asks for no biometrics', async () => {
    const s = fakeStripe(); const d = fakeDb();
    const r = await createIdentitySession({ env: () => undefined, db: d.db, stripe: s.api }, { userId: UID, withSelfie: false });
    expect(r.status).toBe(200); expect(s.log).toEqual(['create:false']);
    expect(d.rpc[0].args).toMatchObject({ p_user: UID, p_session_id: SID, p_selfie_required: false });
  });
  it('selfie tier is refused (503) while SELFIE_CHECK_ENABLED is not true, before anything is created', async () => {
    const s = fakeStripe(); const d = fakeDb();
    const r = await createIdentitySession({ env: () => undefined, db: d.db, stripe: s.api }, { userId: UID, withSelfie: true });
    expect(r.status).toBe(503); expect(s.log).toEqual([]); expect(d.rpc).toEqual([]);
  });
  it('selfie tier with the switch on passes the biometric consent version to the database gate', async () => {
    const s = fakeStripe(); const d = fakeDb();
    const r = await createIdentitySession({ env, db: d.db, stripe: s.api }, { userId: UID, withSelfie: true });
    expect(r.status).toBe(200); expect(r.body).toMatchObject({ ok: true, withSelfie: true, sessionId: SID });
    expect(d.rpc[0].args).toMatchObject({ p_selfie_required: true, p_copy_version: SELFIE_CONSENT_VERSION });
  });
  it('missing consent -> 403 and no URL is returned', async () => {
    const d = fakeDb({ svc_identity_session_created: { ok: false, reason: 'consent_required' } });
    const r = await createIdentitySession({ env, db: d.db, stripe: fakeStripe().api }, { userId: UID, withSelfie: true });
    expect(r.status).toBe(403); expect(JSON.stringify(r.body)).not.toMatch(/verify\.stripe|clientSecret/);
  });
  it('rate limit / capacity -> 429 without the URL', async () => {
    for (const reason of ['rate_limited', 'capacity']) {
      const r = await createIdentitySession({ env, db: fakeDb({ svc_identity_session_created: { ok: false, reason } }).db, stripe: fakeStripe().api }, { userId: UID, withSelfie: false });
      expect(r.status).toBe(429); expect(r.body.url).toBeUndefined();
    }
  });
  it('a malformed Stripe session id is not trusted', async () => {
    const s = fakeStripe({ createSession: async () => ({ id: "x'; drop", url: null, client_secret: null }) });
    expect((await createIdentitySession({ env, db: fakeDb().db, stripe: s.api }, { userId: UID, withSelfie: false })).status).toBe(502);
  });
});

describe('webhook events', () => {
  it('verified + report ok: result recorded, then Stripe is told to redact, then the redaction is logged', async () => {
    const s = fakeStripe(); const d = fakeDb();
    const r = await handleIdentityEvent(evt('identity.verification_session.verified'), { env, db: d.db, stripe: s.api });
    expect(r.status).toBe(200);
    expect(d.rpc[0]).toEqual({ fn: 'svc_identity_result', args: { p_session_id: SID, p_status: 'verified', p_document_ok: true, p_selfie_ok: true, p_error_code: null } });
    expect(s.log).toEqual([`redact:${SID}`]);
    expect(d.rpc[1]).toEqual({ fn: 'svc_identity_mark_redaction', args: { p_session_id: SID, p_state: 'requested' } });
  });
  it('the user id in event metadata is never used: only the session id goes to the ledger', async () => {
    const d = fakeDb();
    await handleIdentityEvent(evt('identity.verification_session.verified', { id: SID, metadata: { user_id: 'attacker' } }), { env, db: d.db, stripe: fakeStripe().api });
    expect(JSON.stringify(d.rpc)).not.toMatch(/attacker/);
  });
  it('document ok but selfie not: the selfie flag is passed as false (database refuses to award when selfie was required)', async () => {
    const d = fakeDb();
    await handleIdentityEvent(evt('identity.verification_session.verified'), { env, db: d.db, stripe: fakeStripe({ session: { id: SID, status: 'verified', last_verification_report: { document: { status: 'verified' }, selfie: { status: 'unverified' } } } }).api });
    expect(d.rpc[0].args).toMatchObject({ p_document_ok: true, p_selfie_ok: false });
  });
  it('no redaction when the database rejected the result, and none when IDENTITY_REDACT_AFTER_RESULT=false', async () => {
    const s1 = fakeStripe();
    await handleIdentityEvent(evt('identity.verification_session.verified'), { env, db: fakeDb({ svc_identity_result: { ok: false, reason: 'report_mismatch' } }).db, stripe: s1.api });
    expect(s1.log).toEqual([]);
    const s2 = fakeStripe();
    await handleIdentityEvent(evt('identity.verification_session.verified'), { env: (n) => (n === 'IDENTITY_REDACT_AFTER_RESULT' ? 'false' : ENV[n]), db: fakeDb().db, stripe: s2.api });
    expect(s2.log).toEqual([]);
  });
  it('a failed redaction request does not undo the badge or fail the webhook', async () => {
    const s = fakeStripe({ redact: async () => { throw Object.assign(new Error('x'), { code: 'rate_limit' }); } });
    const r = await handleIdentityEvent(evt('identity.verification_session.verified'), { env, db: fakeDb().db, stripe: s.api });
    expect(r.status).toBe(200);
  });
  it('without a Stripe client, or if the report cannot be read, nothing is awarded and Stripe is asked to retry (500)', async () => {
    const d = fakeDb();
    expect((await handleIdentityEvent(evt('identity.verification_session.verified'), { env, db: d.db })).status).toBe(500);
    const s = fakeStripe({ retrieveWithReport: async () => { throw new Error('down'); } });
    expect((await handleIdentityEvent(evt('identity.verification_session.verified'), { env, db: d.db, stripe: s.api })).status).toBe(500);
    expect(d.rpc.length).toBe(0);
  });
  it('a session that Stripe no longer reports as verified is skipped', async () => {
    const d = fakeDb();
    const r = await handleIdentityEvent(evt('identity.verification_session.verified'), { env, db: d.db, stripe: fakeStripe({ session: { id: SID, status: 'requires_input' } }).api });
    expect(r.body.skipped).toBe('not_verified'); expect(d.rpc.length).toBe(0);
  });
  it('requires_input records the error CODE only; processing, canceled, redacted are recorded', async () => {
    const d = fakeDb();
    await handleIdentityEvent(evt('identity.verification_session.requires_input', { id: SID, last_error: { code: 'selfie_face_mismatch', reason: 'long human text with details' } }), { env, db: d.db });
    expect(d.rpc[0].args).toEqual({ p_session_id: SID, p_status: 'requires_input', p_document_ok: null, p_selfie_ok: null, p_error_code: 'selfie_face_mismatch' });
    await handleIdentityEvent(evt('identity.verification_session.processing'), { env, db: d.db });
    await handleIdentityEvent(evt('identity.verification_session.canceled'), { env, db: d.db });
    await handleIdentityEvent(evt('identity.verification_session.redacted'), { env, db: d.db });
    expect(d.rpc.map((c) => c.args.p_status ?? c.args.p_state)).toEqual(['requires_input', 'processing', 'canceled', 'redacted']);
  });
  it('events without a valid session id are ignored', async () => {
    const d = fakeDb();
    expect((await handleIdentityEvent(evt('identity.verification_session.verified', { id: 'nope' }), { env, db: d.db, stripe: fakeStripe().api })).body.skipped).toBe('no_session');
    expect(d.rpc.length).toBe(0);
  });
});

describe('through the Stripe webhook dispatcher', () => {
  it('identity events go to the ledger path and the old direct users update is gone', async () => {
    const events = new Set<string>(); const tables: string[] = []; const rpcs: string[] = [];
    const admin: any = {
      from(name: string) {
        tables.push(name);
        if (name === 'stripe_processed_events') return { insert: (v: any) => { events.add(v.event_id); return Promise.resolve({ error: null }); }, delete: () => ({ eq: () => Promise.resolve({}) }) };
        throw new Error('unexpected table ' + name);
      },
      rpc: async (fn: string) => { rpcs.push(fn); return { data: { ok: true, user_id: UID }, error: null }; },
    };
    const s = fakeStripe();
    const r = await handleStripeEvent({ id: 'evt_9', type: 'identity.verification_session.verified', data: { object: { id: SID, metadata: { user_id: UID } } } }, admin, { env, identity: s.api });
    expect(r.status).toBe(200);
    expect(tables).toEqual(['stripe_processed_events']);
    expect(rpcs).toEqual(['svc_identity_result', 'svc_identity_mark_redaction']);
  });
  it('without identity deps a verified event is retried, not awarded', async () => {
    const admin: any = { from: () => ({ insert: () => Promise.resolve({ error: null }), delete: () => ({ eq: () => Promise.resolve({}) }) }), rpc: async () => ({ data: null, error: null }) };
    const r = await handleStripeEvent({ id: 'evt_10', type: 'identity.verification_session.verified', data: { object: { id: SID } } }, admin);
    expect(r.status).toBe(500);
  });
});
