/**
 * ID + selfie-match check through Stripe Identity (runtime-agnostic, unit-tested with fakes; no network).
 *
 * What we keep: a session id (private.identity_checks), a status, and the two flags users.identity_verified / users.selfie_verified.
 * What we never keep: ID images, selfie images, face data, ID number, name or date of birth from the ID. Stripe holds the images;
 * right after a verified result we ask Stripe to REDACT the session (IDENTITY_REDACT_AFTER_RESULT, default on), which deletes them there.
 * The user is found from OUR ledger by session id, not from webhook metadata. Flags are set only when the VerificationReport confirms every check we required.
 * Two tiers: ID only (no biometrics, no consent screen) and ID + selfie match (needs the biometric consent for the current wording version).
 */
import { SELFIE_CONSENT_VERSION } from './verificationConsentVersions.ts';

export type EventResult = { status: number; body: Record<string, unknown> };
export type IdentityStripeApi = {
  createSession: (p: { userId: string; withSelfie: boolean }) => Promise<{ id: string; url: string | null; client_secret: string | null }>;
  retrieveWithReport: (sessionId: string) => Promise<any>;
  redact: (sessionId: string) => Promise<void>;
};
export type RpcClient = { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: any; error: any }> };

const ok = (extra: Record<string, unknown> = {}): EventResult => ({ status: 200, body: { received: true, ...extra } });
const fail = (error: string): EventResult => ({ status: 500, body: { error } });
const SESSION_ID = /^vs_[A-Za-z0-9_]{6,100}$/;

export const selfieCheckEnabled = (env: (n: string) => string | undefined) => (env('SELFIE_CHECK_ENABLED') ?? '').trim().toLowerCase() === 'true';
export const redactAfterResult = (env: (n: string) => string | undefined) => (env('IDENTITY_REDACT_AFTER_RESULT') ?? 'true').trim().toLowerCase() !== 'false';

/** Report checks: document verified, and (if required) selfie verified. Anything else is "not verified". */
export function reportOutcome(session: any): { documentOk: boolean; selfieOk: boolean } {
  const rep = session?.last_verification_report;
  const r = rep && typeof rep === 'object' ? rep : null;
  return { documentOk: r?.document?.status === 'verified', selfieOk: r?.selfie?.status === 'verified' };
}

/** Called by create-verification-session after the JWT gave us the user id. */
export async function createIdentitySession(
  d: { env: (n: string) => string | undefined; db: RpcClient; stripe: IdentityStripeApi },
  input: { userId: string; withSelfie: boolean },
): Promise<{ status: number; body: Record<string, unknown> }> {
  // Selfie tier only when the flag is on; otherwise the user gets the ID-only tier (no biometrics collected at all).
  const withSelfie = input.withSelfie === true && selfieCheckEnabled(d.env);
  if (input.withSelfie === true && !withSelfie) return { status: 503, body: { ok: false, reason: 'selfie_not_available' } };
  const session = await d.stripe.createSession({ userId: input.userId, withSelfie });
  if (!session?.id || !SESSION_ID.test(session.id)) return { status: 502, body: { ok: false, reason: 'server_error' } };
  const cap = Number(d.env('IDENTITY_DAILY_CAP'));
  const gate = await d.db.rpc('svc_identity_session_created', {
    p_user: input.userId, p_session_id: session.id, p_selfie_required: withSelfie, p_copy_version: SELFIE_CONSENT_VERSION,
    p_global_daily_cap: Number.isFinite(cap) && cap >= 1 && cap <= 5000 ? Math.floor(cap) : 200,
  });
  if (gate.error || !gate.data) return { status: 500, body: { ok: false, reason: 'server_error' } };
  if (!gate.data.ok) {
    const reason = String(gate.data.reason);
    const status = reason === 'consent_required' ? 403 : reason === 'rate_limited' || reason === 'capacity' ? 429 : 200;
    // the Stripe session was already created; cancel is best-effort via Stripe expiry (unused sessions are never billed)
    return { status, body: { ok: false, reason: reason === 'capacity' ? 'rate_limited' : reason } };
  }
  return { status: 200, body: { ok: true, sessionId: session.id, url: session.url, clientSecret: session.client_secret, withSelfie } };
}

export async function handleIdentityEvent(
  event: any,
  d: { env: (n: string) => string | undefined; db: RpcClient; stripe?: IdentityStripeApi },
): Promise<EventResult> {
  const session = event?.data?.object;
  const id: string | undefined = session?.id;
  if (!id || !SESSION_ID.test(id)) return ok({ skipped: 'no_session' });
  switch (event.type) {
    case 'identity.verification_session.processing': {
      const r = await d.db.rpc('svc_identity_result', { p_session_id: id, p_status: 'processing', p_document_ok: null, p_selfie_ok: null, p_error_code: null });
      return r.error ? fail('identity ledger failed') : ok();
    }
    case 'identity.verification_session.requires_input': {
      const code = typeof session?.last_error?.code === 'string' ? session.last_error.code : null;
      const r = await d.db.rpc('svc_identity_result', { p_session_id: id, p_status: 'requires_input', p_document_ok: null, p_selfie_ok: null, p_error_code: code });
      return r.error ? fail('identity ledger failed') : ok();
    }
    case 'identity.verification_session.canceled': {
      const r = await d.db.rpc('svc_identity_result', { p_session_id: id, p_status: 'canceled', p_document_ok: null, p_selfie_ok: null, p_error_code: null });
      return r.error ? fail('identity ledger failed') : ok();
    }
    case 'identity.verification_session.redacted': {
      const r = await d.db.rpc('svc_identity_mark_redaction', { p_session_id: id, p_state: 'redacted' });
      return r.error ? fail('identity ledger failed') : ok();
    }
    case 'identity.verification_session.verified': {
      // Never trust the event alone: read the report. Without a Stripe client we ask Stripe to retry rather than award a badge.
      if (!d.stripe) return fail('identity report unavailable');
      let full: any;
      try { full = await d.stripe.retrieveWithReport(id); } catch { return fail('identity report unavailable'); }
      if (full?.status !== 'verified') return ok({ skipped: 'not_verified' });
      const { documentOk, selfieOk } = reportOutcome(full);
      const r = await d.db.rpc('svc_identity_result', { p_session_id: id, p_status: 'verified', p_document_ok: documentOk, p_selfie_ok: selfieOk, p_error_code: null });
      if (r.error || !r.data) return fail('identity ledger failed');
      if (r.data.ok && redactAfterResult(d.env)) {
        try {
          await d.stripe.redact(id);
          await d.db.rpc('svc_identity_mark_redaction', { p_session_id: id, p_state: 'requested' });
        } catch (e) {
          // The badge is already recorded; redaction is retried by the cleanup job (plan, phase 3). Log the code only, never the payload.
          console.error('identity redact request failed', (e as any)?.code ?? 'error');
        }
      }
      return ok({ identity: r.data.ok ? 'recorded' : r.data.reason });
    }
    default:
      return ok();
  }
}
