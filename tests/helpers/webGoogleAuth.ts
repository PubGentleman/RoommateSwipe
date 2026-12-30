import { AuthClient } from '@supabase/supabase-js';

// Real auth-js clients with in-memory storage and a fake network. Made-up tokens only.
export const AUTH_KEY = 'sb-example-auth-token';

export function authMemory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
    removeItem: (k: string) => { m.delete(k); },
    m,
  };
}

export function fakeSession(id = 'google-user', suffix = '1') {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const b = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const access_token = b({ alg: 'HS256', typ: 'JWT' }) + '.' + b({ sub: id, exp, jti: suffix }) + '.sig';
  return {
    access_token,
    refresh_token: 'refresh-' + id + '-' + suffix,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: exp,
    user: { id, aud: 'authenticated', email: id + '@example.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
  };
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

export function realAuth(fetchFn: (input: any, init?: any) => Promise<Response>, storage = authMemory()) {
  return new AuthClient({
    url: 'https://example.supabase.co/auth/v1',
    headers: { apikey: 'test-anon' },
    storageKey: AUTH_KEY,
    storage,
    persistSession: true,
    autoRefreshToken: false,
    detectSessionInUrl: false,
    fetch: fetchFn as typeof fetch,
  });
}
