import { supabase } from './supabase';

/**
 * rough-edges-1222: supabase.auth.getUser() asks the auth server (GET /auth/v1/user). With a stored session whose
 * access token the server no longer accepts (bad_jwt, e.g. a token from before a signing-key change) every call
 * returned 403, several times per page load.
 *
 * getAuthUser() reads the user from the local session (supabase.auth.getSession()) instead. getSession() returns
 * the stored session and, when the access token is expired, refreshes it (a refused refresh token clears the
 * session). It does not call /auth/v1/user, so a stale stored token no longer produces 403s.
 * Nothing is weakened on the server: every database, storage and function request still sends the access token and
 * the server still validates it. Callers only use this for the user id, email and email_confirmed_at.
 */
export async function getAuthUser(): Promise<{ data: { user: any | null }; error: any }> {
  try {
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error) return { data: { user: null }, error };
    return { data: { user: session?.user ?? null }, error: null };
  } catch (error) {
    return { data: { user: null }, error };
  }
}
