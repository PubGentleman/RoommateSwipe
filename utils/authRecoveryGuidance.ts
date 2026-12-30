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
let prefillEmail = '';
export function setAuthEmailPrefill(email: string): void { prefillEmail = email.trim(); }
export function takeAuthEmailPrefill(): string {
  const email = prefillEmail;
  prefillEmail = '';
  return email;
}

// Email shown on the "check your email" reset screen, kept in memory so it never goes in the URL.
let resetSentEmail = '';
export function setResetSentEmail(email: string): void { resetSentEmail = email.trim(); }
export function getResetSentEmail(): string { return resetSentEmail; }

// Email shown on the sign-up "check your email" screen, kept in memory so it never goes in the URL.
let verificationPendingEmail = '';
export function setVerificationPendingEmail(email: string): void { verificationPendingEmail = (email || '').trim(); }
export function getVerificationPendingEmail(): string { return verificationPendingEmail; }
