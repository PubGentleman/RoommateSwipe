/**
 * Account email area (Dec 14 2026): one "Email" entry on phone Profile and web Settings opens EmailSettingsSheet.
 * Pure helpers only; the sheet does the Supabase calls.
 */
export const RESEND_COOLDOWN_SECONDS = 60;

export function normalizeEmail(s: string): string { return (s || '').trim().toLowerCase(); }
export function isValidEmail(s: string): boolean { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(s)); }

/** Apple sign-in accounts: the address is Apple's (often a private relay), so we do not offer to change it. */
export function isAppleManaged(authUser: { app_metadata?: { provider?: string; providers?: string[] } | null } | null | undefined): boolean {
  const m = authUser?.app_metadata || {};
  return m.provider === 'apple' || (Array.isArray(m.providers) && m.providers.includes('apple'));
}

export function emailRowSubtitle(email: string | null | undefined, verified: boolean): string {
  if (!email) return 'No email on this account';
  return email + (verified ? ' · Confirmed' : ' · Not confirmed');
}

export const EMAIL_COPY = {
  verified: (email: string) => 'Verified: ' + email,
  notVerified: 'Not verified. Some features stay locked until you confirm your email.',
  resent: (email: string) => 'Verification email sent to ' + email,
  cooldown: (s: number) => 'You can resend in ' + s + 's',
  changeSent: 'Check your inbox to confirm the new address. Your email changes after you confirm.',
  pending: (email: string) => 'Waiting for you to confirm ' + email + '.',
  apple: 'This email is managed by Apple because you signed in with Apple. Change it in your Apple ID settings.',
  invalid: 'Please enter a valid email address',
  same: 'That is already your email.',
} as const;

/** Validation for the change field; returns an error message or null. */
export function changeEmailError(next: string, current: string | null | undefined): string | null {
  if (!isValidEmail(next)) return EMAIL_COPY.invalid;
  if (normalizeEmail(next) === normalizeEmail(current || '')) return EMAIL_COPY.same;
  return null;
}

export function cooldownLeft(lastSentAt: number | null, now: number): number {
  if (!lastSentAt) return 0;
  return Math.max(0, RESEND_COOLDOWN_SECONDS - Math.floor((now - lastSentAt) / 1000));
}
