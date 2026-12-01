/**
 * Plaid helpers (runtime-agnostic, unit-tested from vitest).
 *
 * QA High / Legal A3:
 *  - PLAID_ENV must be set explicitly; a missing or unknown value fails closed
 *    (previously defaulted to sandbox, so a prod deploy without the var trusted
 *    sandbox results — and sandbox auto-passes).
 *  - Webhooks must carry a valid Plaid-Verification JWT whenever we are not in
 *    sandbox, or whenever PLAID_WEBHOOK_SECRET / PLAID_REQUIRE_WEBHOOK_VERIFICATION
 *    is set (previously: missing header just logged a warning and continued).
 *  - An identity verification result NEVER implies anything about criminal
 *    history or credit: we only write identity fields.
 */
export type PlaidEnv = 'sandbox' | 'development' | 'production';

export function resolvePlaidEnv(raw: string | undefined | null): PlaidEnv | null {
  const v = (raw ?? '').trim().toLowerCase();
  return v === 'sandbox' || v === 'development' || v === 'production' ? v : null;
}

export function plaidBaseUrl(env: PlaidEnv): string {
  return `https://${env}.plaid.com`;
}

export function webhookVerificationRequired(env: PlaidEnv | null, opts: { secretSet?: boolean; forceFlag?: string | null } = {}): boolean {
  if (env !== 'sandbox') return true; // production, development, or unknown → required
  if (opts.secretSet) return true;
  return (opts.forceFlag ?? '').toLowerCase() === 'true';
}

/** Fields the IDV webhook may write. Identity only — no criminal_clear, no credit, no "clear" status. */
export function identityOnlyCheckUpdate(status: string, nowIso: string): Record<string, unknown> {
  let dbStatus: string;
  if (status === 'success') dbStatus = 'approved';
  else if (status === 'failed') dbStatus = 'declined';
  else if (status === 'active' || status === 'pending_review') dbStatus = 'processing';
  else dbStatus = 'pending';
  return {
    status: dbStatus,
    identity_verified: status === 'success',
    completed_at: status === 'success' || status === 'failed' ? nowIso : null,
  };
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time-ish string compare. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/**
 * Check the claims of an already signature-verified Plaid-Verification JWT:
 * iat no older than 5 minutes and request_body_sha256 equal to the body hash.
 */
export async function plaidClaimsValid(claims: { iat?: number; request_body_sha256?: string }, body: string, nowSec: number): Promise<boolean> {
  if (typeof claims.iat !== 'number' || nowSec - claims.iat > 300 || claims.iat - nowSec > 60) return false;
  if (typeof claims.request_body_sha256 !== 'string') return false;
  return safeEqual(claims.request_body_sha256, await sha256Hex(body));
}
