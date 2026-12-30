// Checks on a Google ID token before it is sent to Supabase (native Google sign-in trial).
// These checks are a client-side guard only. Supabase verifies the signature, audience, expiry and
// nonce again on the server; nothing here replaces that, and Supabase's "Skip nonce checks" is never used.

export interface GoogleIdTokenClaims {
  iss?: unknown;
  aud?: unknown;
  azp?: unknown;
  exp?: unknown;
  nonce?: unknown;
  sub?: unknown;
}

function base64UrlDecode(segment: string): string | null {
  try {
    const b64 = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const bin = typeof atob === 'function' ? atob(padded) : null;
    if (bin === null) return null;
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** Decode (not verify) the payload of a JWT. Returns null for anything that is not a JWT. */
export function decodeJwtPayload(token: string | null | undefined): GoogleIdTokenClaims | null {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
  const json = base64UrlDecode(parts[1]);
  if (json === null) return null;
  try {
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export type GoogleIdTokenCheck =
  | { ok: true; claims: GoogleIdTokenClaims }
  | { ok: false; reason: 'malformed' | 'issuer' | 'audience' | 'expired' | 'nonce_missing' | 'nonce_mismatch' };

const GOOGLE_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);
/** Small allowance for clock differences between the phone and Google. */
export const GOOGLE_ID_TOKEN_CLOCK_SKEW_S = 60;

/**
 * Accept the token only when it is a Google token issued for our Web client, not expired, and carries
 * exactly this attempt's hashed nonce.
 * @param expectedHashedNonce the SHA-256 hex nonce given to Google for THIS attempt
 */
export function checkGoogleIdToken(
  token: string | null | undefined,
  expect: { webClientId: string; expectedHashedNonce: string; nowMs?: number },
): GoogleIdTokenCheck {
  const claims = decodeJwtPayload(token);
  if (!claims) return { ok: false, reason: 'malformed' };
  if (typeof claims.iss !== 'string' || !GOOGLE_ISSUERS.has(claims.iss)) return { ok: false, reason: 'issuer' };

  const audOk = Array.isArray(claims.aud)
    ? claims.aud.length === 1 && claims.aud[0] === expect.webClientId
    : claims.aud === expect.webClientId;
  if (!audOk) return { ok: false, reason: 'audience' };

  const exp = typeof claims.exp === 'number' ? claims.exp : Number(claims.exp);
  const nowS = (expect.nowMs ?? Date.now()) / 1000;
  if (!Number.isFinite(exp) || exp + GOOGLE_ID_TOKEN_CLOCK_SKEW_S <= nowS) return { ok: false, reason: 'expired' };

  if (typeof claims.nonce !== 'string' || claims.nonce.length === 0) return { ok: false, reason: 'nonce_missing' };
  if (!expect.expectedHashedNonce || !timingSafeEqual(claims.nonce, expect.expectedHashedNonce)) {
    return { ok: false, reason: 'nonce_mismatch' };
  }
  return { ok: true, claims };
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
