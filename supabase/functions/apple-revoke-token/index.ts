// @ts-nocheck  Deno edge function (Deno globals and https imports); type-checked by the Supabase CLI on deploy, not the app tsc.
// apple-revoke-token (CTO-69, Dec 29 2026; NOT DEPLOYED, no keys set) — verify_jwt = true
//
// App Store rule 5.1.1(v): an app that offers Sign in with Apple and account deletion must revoke the user's Apple
// tokens when they delete their account. Flow (no Apple tokens are ever stored by Rhome):
//   1. On "Delete account", the phone re-runs Sign in with Apple (expo-apple-authentication) and gets a fresh
//      one-time authorizationCode.
//   2. It calls this function with { authorizationCode } BEFORE calling delete-account.
//   3. This function makes the Apple client secret (ES256 JWT signed with the Sign in with Apple .p8 key), exchanges
//      the code at https://appleid.apple.com/auth/token for a refresh token, then revokes it at /auth/revoke.
//   4. It records that the revoke happened (audit only, no token) and returns { revoked: true }.
// Only the caller's own Apple identity is handled: the Apple "sub" in the id_token Apple returns must match the
// Apple identity linked to the caller's Supabase user.
//
// Secrets to set ONLY when Errol approves (Errol enters them himself; none are set by this draft):
//   APPLE_TEAM_ID        Apple Developer team id
//   APPLE_SIWA_KEY_ID    key id of a "Sign in with Apple" key (Certificates, Identifiers & Profiles > Keys)
//   APPLE_SIWA_KEY_P8    the .p8 key contents (PEM, PKCS#8)
//   APPLE_CLIENT_ID      the app bundle id (phone) — web would use the Services ID instead
// Deploy (later, with approval): supabase functions deploy apple-revoke-token
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const b64url = (bytes: Uint8Array | string) => {
  const s = typeof bytes === 'string' ? btoa(bytes) : btoa(String.fromCharCode(...bytes));
  return s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

function pemToPkcs8(pem: string): ArrayBuffer {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s+/g, '');
  const raw = atob(body);
  const buf = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) buf[i] = raw.charCodeAt(i);
  return buf.buffer;
}

/** Apple client secret: ES256 JWT, valid 5 minutes. WebCrypto ECDSA already returns the raw r||s form JWS needs. */
export async function appleClientSecret(env: { teamId: string; keyId: string; keyP8: string; clientId: string }, nowSec = Math.floor(Date.now() / 1000)) {
  const header = { alg: 'ES256', kid: env.keyId, typ: 'JWT' };
  const claims = { iss: env.teamId, iat: nowSec, exp: nowSec + 300, aud: 'https://appleid.apple.com', sub: env.clientId };
  const input = b64url(JSON.stringify(header)) + '.' + b64url(JSON.stringify(claims));
  const key = await crypto.subtle.importKey('pkcs8', pemToPkcs8(env.keyP8), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(input)));
  return input + '.' + b64url(sig);
}

function jwtSub(idToken: string | undefined): string | null {
  try {
    const part = (idToken || '').split('.')[1];
    const pad = part.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((part.length + 3) % 4);
    return JSON.parse(atob(pad))?.sub ?? null;
  } catch { return null; }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const env = {
    teamId: Deno.env.get('APPLE_TEAM_ID') || '',
    keyId: Deno.env.get('APPLE_SIWA_KEY_ID') || '',
    keyP8: Deno.env.get('APPLE_SIWA_KEY_P8') || '',
    clientId: Deno.env.get('APPLE_CLIENT_ID') || '',
  };
  if (!env.teamId || !env.keyId || !env.keyP8 || !env.clientId) {
    return json({ error: 'Apple sign-in revocation is not set up yet.', code: 'not_configured' }, 503);
  }

  try {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!token) return json({ error: 'Missing authorization' }, 401);
    const { data: { user }, error: authErr } = await admin.auth.getUser(token);
    if (authErr || !user) return json({ error: 'Unauthorized' }, 401);

    let body: any = {};
    try { body = await req.json(); } catch { /* empty */ }
    const code = typeof body?.authorizationCode === 'string' ? body.authorizationCode.trim() : '';
    if (!code || code.length > 2000) return json({ error: 'authorizationCode is required' }, 400);

    const appleIdentity = (user.identities || []).find((i: any) => i.provider === 'apple');
    if (!appleIdentity) return json({ revoked: false, reason: 'no_apple_identity' });

    const secret = await appleClientSecret(env);
    const tokenRes = await fetch('https://appleid.apple.com/auth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: env.clientId, client_secret: secret, code, grant_type: 'authorization_code' }),
    });
    const tokenJson: any = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenJson?.refresh_token) {
      return json({ error: 'Apple did not accept the sign-in code. Please try again.', code: 'apple_token_failed', apple: tokenJson?.error ?? null }, 502);
    }
    const sub = jwtSub(tokenJson.id_token);
    const linkedSub = (appleIdentity as any).identity_data?.sub || (appleIdentity as any).id;
    if (!sub || sub !== linkedSub) return json({ error: 'That Apple ID is not the one linked to this account.', code: 'apple_mismatch' }, 403);

    const revokeRes = await fetch('https://appleid.apple.com/auth/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: env.clientId, client_secret: secret, token: tokenJson.refresh_token, token_type_hint: 'refresh_token' }),
    });
    if (!revokeRes.ok) return json({ error: 'Apple could not revoke the sign-in. Please try again.', code: 'apple_revoke_failed' }, 502);

    // Audit only (no token stored). Table name is a suggestion for when this ships; ignore if it doesn't exist.
    // Audit only (no token stored). Written by the deletion flow if needed; nothing identifying is logged here.
    console.log(JSON.stringify({ event: 'apple_token_revoked' }));
    return json({ revoked: true });
  } catch (e: any) {
    return json({ error: e?.message || 'Unexpected error' }, 500);
  }
});
