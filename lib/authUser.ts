import { supabase } from './supabase';

/**
 * rough-edges-1222: supabase.auth.getUser() asks the auth server (GET /auth/v1/user). With a stored session whose
 * access token the server no longer accepts (bad_jwt, e.g. a token from before a signing-key change) every call
 * returned 403, several times per page load. This wrapper:
 *  - never calls /auth/v1/user when nobody is signed in (returns user null locally);
 *  - once per app load, if a session is stored, refreshes it first: a refresh token that still works gives a new,
 *    valid access token; a refresh token that is refused clears the local session (supabase-js does this itself);
 *  - if /auth/v1/user still answers 401/403, tries one refresh and signs out locally if that fails.
 * Server-side checks are unchanged: the auth server still validates every token.
 */

let prepared: Promise<void> | null = null;

async function prepareSession(): Promise<void> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    await supabase.auth.refreshSession();
  } catch {
    // Offline or storage error: fall through and let getUser decide.
  }
}

function isAuthRejection(error: any): boolean {
  const status = Number(error?.status);
  return status === 401 || status === 403 || /bad_jwt|invalid JWT|jwt/i.test(String(error?.message || error?.code || ''));
}

export async function getAuthUser(): Promise<{ data: { user: any | null }; error: any }> {
  if (!prepared) prepared = prepareSession();
  await prepared;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return { data: { user: null }, error: null };
  const res = await supabase.auth.getUser();
  if (!res.error || !isAuthRejection(res.error)) return res as any;
  try {
    const refreshed = await supabase.auth.refreshSession();
    if (!refreshed.error && refreshed.data?.session) {
      return (await supabase.auth.getUser()) as any;
    }
  } catch { /* fall through */ }
  try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* ignore */ }
  return { data: { user: null }, error: res.error };
}

/** Test helper: forget the once-per-load refresh. */
export function __resetAuthUserPrepForTests() { prepared = null; }
