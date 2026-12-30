/**
 * bugfix-batch-1222: referral links (https://rhomeapp.io/invite/RHOME-XXXXXX) had no web route, so they opened the
 * "Page not found" screen. Pure helpers for the /invite/:code route.
 */
export const PENDING_REFERRAL_KEY = 'pending_referral_code';

/** "rhome-abc123" -> "RHOME-ABC123"; null when it is not a Rhome referral code. */
export function normalizeReferralCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let s = raw.trim();
  try { s = decodeURIComponent(s); } catch { /* keep raw */ }
  s = s.trim().toUpperCase();
  return /^RHOME-[A-Z0-9]{6}$/.test(s) ? s : null; // exactly RHOME- + 6
}

/** Code from a URL path or query: /invite/RHOME-..., ?ref=RHOME-..., ?referral=... */
export function referralCodeFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = /(?:^|[/?#])invite\/([^/?#]+)/i.exec(url);
  if (m) return normalizeReferralCode(m[1]);
  const q = /[?&](?:ref|referral|referral_code)=([^&#]+)/i.exec(url);
  return q ? normalizeReferralCode(q[1]) : null;
}
