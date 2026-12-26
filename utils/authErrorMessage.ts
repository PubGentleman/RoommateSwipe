/**
 * Normalize Supabase Auth / GoTrue / gateway errors into clear user-facing copy.
 * Non-JSON 504/502/503 responses often surface from @supabase/auth-js as error.message === "{}".
 */
export const SIGNUP_BUSY_MESSAGE = 'Our signup service is temporarily busy. Please try again in a moment.';
export const SIGNIN_BUSY_MESSAGE = 'Our sign-in service is temporarily busy. Please try again in a moment.';

const TRANSIENT_RE = /(context deadline exceeded|request_timeout|pgrst003|timed?\s*out|gateway\s*time-?out|bad\s*gateway|service\s*unavailable|connection\s*pool|failed to fetch|network\s*error|load failed|\b50[234]\b)/i;
const GARBAGE_MSG_RE = /^(\{\s*\}|\[\s*\]|\[object\s+object\]|null|undefined)$/i;
const HTML_RE = /<!doctype|<html|<head|<body|<title/i;

export function formatAuthErrorMessage(err: unknown, busyMessage: string = SIGNUP_BUSY_MESSAGE): string {
  const obj = err && typeof err === 'object' ? (err as Record<string, any>) : null;
  const status = Number(obj?.status ?? obj?.statusCode ?? 0);
  const code = String(obj?.code ?? '');
  const raw =
    typeof err === 'string'
      ? err
      : typeof obj?.message === 'string'
        ? obj.message
        : typeof obj?.error_description === 'string'
          ? obj.error_description
          : '';
  const trimmed = raw.trim();

  if (status >= 500 && status <= 599) return busyMessage;
  if (/^(request_timeout|unexpected_failure|pgrst003)$/i.test(code)) return busyMessage;
  if (!trimmed || GARBAGE_MSG_RE.test(trimmed) || HTML_RE.test(trimmed)) return busyMessage;
  if (TRANSIENT_RE.test(trimmed)) return busyMessage;
  return trimmed;
}
