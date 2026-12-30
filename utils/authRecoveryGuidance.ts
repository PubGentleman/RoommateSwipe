export const EXISTING_SIGNUP_MESSAGE = 'If you already have an account, log in or reset your password.';
export const INVALID_LOGIN_MESSAGE = 'Invalid email or password. Try again or reset your password.';

export function createExistingSignupError(): Error {
  return Object.assign(new Error(EXISTING_SIGNUP_MESSAGE), { code: 'signup_existing_account' });
}

export function isExistingSignupError(err: unknown): boolean {
  const e = err as { code?: unknown; message?: unknown } | null;
  if (!e || typeof e !== 'object') return false;
  const msg = typeof e.message === 'string' ? e.message.toLowerCase() : '';
  return e.code === 'signup_existing_account' || msg.includes('already registered') || msg.includes('already exists');
}

export function isInvalidLoginError(err: unknown): boolean {
  const e = err as { code?: unknown; message?: unknown } | null;
  const msg = (typeof err === 'string' ? err : typeof e?.message === 'string' ? e.message : '').toLowerCase();
  return e?.code === 'invalid_credentials' || msg.includes('invalid login credentials') || msg.includes('invalid email or password');
}

// Carry the entered email between auth screens without putting it in the browser URL.
// Also kept in this tab's sessionStorage so it survives the full-page move to /login after a password reset.
export const AUTH_EMAIL_PREFILL_KEY = 'rhome.auth_email_prefill';
let prefillEmail = '';
export function setAuthEmailPrefill(email: string): void {
  prefillEmail = email.trim();
  writeEmail(AUTH_EMAIL_PREFILL_KEY, prefillEmail);
}
export function takeAuthEmailPrefill(): string {
  const email = readEmail(AUTH_EMAIL_PREFILL_KEY, prefillEmail);
  prefillEmail = '';
  writeEmail(AUTH_EMAIL_PREFILL_KEY, '');
  return email;
}

// Emails for the two "check your email" screens survive a reload in this browser tab only.
// They are never put in the URL or in persistent localStorage.
export const RESET_SENT_EMAIL_KEY = 'rhome.web_reset_sent_email';
export const VERIFICATION_PENDING_EMAIL_KEY = 'rhome.web_verification_pending_email';
let resetSentEmail = '';
let verificationPendingEmail = '';

function emailSessionStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) return window.sessionStorage;
  } catch { /* storage blocked */ }
  return null;
}

function writeEmail(key: string, value: string): void {
  try {
    const store = emailSessionStorage();
    if (!store) return;
    if (value) store.setItem(key, value);
    else store.removeItem(key);
  } catch {
    try { emailSessionStorage()?.removeItem(key); } catch { /* storage blocked */ }
  }
}

function readEmail(key: string, fallback: string): string {
  try {
    const value = emailSessionStorage()?.getItem(key);
    if (value) return value;
  } catch { /* storage blocked */ }
  return fallback;
}

export function setResetSentEmail(email: string): void {
  resetSentEmail = (email || '').trim();
  writeEmail(RESET_SENT_EMAIL_KEY, resetSentEmail);
}
export function getResetSentEmail(): string { return readEmail(RESET_SENT_EMAIL_KEY, resetSentEmail); }

export function setVerificationPendingEmail(email: string): void {
  verificationPendingEmail = (email || '').trim();
  writeEmail(VERIFICATION_PENDING_EMAIL_KEY, verificationPendingEmail);
}
export function getVerificationPendingEmail(): string {
  return readEmail(VERIFICATION_PENDING_EMAIL_KEY, verificationPendingEmail);
}

/** Clear both addresses after the link is used or the user signs in. */
export function clearPendingAuthEmails(): void {
  setResetSentEmail('');
  setVerificationPendingEmail('');
}
