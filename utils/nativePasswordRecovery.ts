export type NativeRecoveryLink =
  | { kind: 'session'; accessToken: string; refreshToken: string }
  | { kind: 'error' };

/** Parse only the native password-reset URL produced by Supabase's implicit flow. */
export function parseNativeRecoveryLink(raw: string | null | undefined): NativeRecoveryLink | null {
  if (!raw) return null;
  const match = /^rhome:\/\/auth\/reset-password\/?(?=[?#]|$)/i.exec(raw);
  if (!match) return null;
  const rest = raw.slice(match[0].length);
  const hashIndex = rest.indexOf('#');
  const query = hashIndex >= 0 ? rest.slice(0, hashIndex) : rest;
  const fragment = hashIndex >= 0 ? rest.slice(hashIndex + 1) : '';
  const q = new URLSearchParams(query.startsWith('?') ? query.slice(1) : query);
  const h = new URLSearchParams(fragment);
  if ([q, h].some((p) => p.has('error') || p.has('error_code') || p.has('error_description'))) {
    return { kind: 'error' };
  }
  const accessToken = h.get('access_token');
  const refreshToken = h.get('refresh_token');
  if (h.get('type') !== 'recovery' || !accessToken || !refreshToken) return { kind: 'error' };
  return { kind: 'session', accessToken, refreshToken };
}
