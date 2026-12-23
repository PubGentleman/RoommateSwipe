/**
 * Helpers to detect expired, revoked, or deleted Supabase sessions so the app clears stale local auth
 * and redirects to Login instead of firing 401 storms or showing raw Postgres "permission denied" errors.
 */
export function isInvalidAuthError(err: unknown): boolean {
  if (!err) return false;
  const e = err as { status?: number; code?: string; message?: string; error?: string; error_description?: string };
  if (e.status === 401) return true;
  const code = String(e.code || '').toLowerCase();
  if (code === '42501' || code === 'pgrst301' || code === 'refresh_token_not_found' || code === 'invalid_refresh_token' || code === 'session_not_found') {
    return true;
  }
  const msg = String(e.message || e.error_description || e.error || err).toLowerCase();
  return (
    msg.includes('refresh_token_not_found') ||
    msg.includes('invalid refresh token') ||
    msg.includes('refresh token not found') ||
    msg.includes('jwt expired') ||
    msg.includes('invalid jwt') ||
    msg.includes('session not found') ||
    msg.includes('permission denied for table users')
  );
}
