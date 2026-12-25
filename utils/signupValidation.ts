/** Pure sign-up helpers (web sign-up form). Kept free of React/Supabase so they are unit-testable. */

export const MIN_SIGNUP_AGE = 18;

export function splitFullName(full: string): { first: string; last: string; full: string } {
  const clean = (full || '').replace(/\s+/g, ' ').trim();
  if (!clean) return { first: '', last: '', full: '' };
  const i = clean.indexOf(' ');
  return i === -1 ? { first: clean, last: '', full: clean } : { first: clean.slice(0, i), last: clean.slice(i + 1), full: clean };
}

/** Parses an ISO date (YYYY-MM-DD) strictly. Returns null for anything else, including impossible dates like 2001-02-31. */
export function parseIsoDate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || '').trim());
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}

/** Whole years between birthday and `today` (UTC calendar days). */
export function ageOn(birthdayIso: string, today: Date = new Date()): number | null {
  const b = parseIsoDate(birthdayIso);
  if (!b) return null;
  let age = today.getUTCFullYear() - b.getUTCFullYear();
  const beforeBirthday =
    today.getUTCMonth() < b.getUTCMonth() ||
    (today.getUTCMonth() === b.getUTCMonth() && today.getUTCDate() < b.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

export const isAdult = (birthdayIso: string, today: Date = new Date()): boolean => {
  const a = ageOn(birthdayIso, today);
  return a !== null && a >= MIN_SIGNUP_AGE && a < 120;
};

/** Latest allowed birthday for an 18+ account, as YYYY-MM-DD (for the date input's max attribute). */
export function latestAdultBirthday(today: Date = new Date()): string {
  const d = new Date(Date.UTC(today.getUTCFullYear() - MIN_SIGNUP_AGE, today.getUTCMonth(), today.getUTCDate()));
  return d.toISOString().slice(0, 10);
}

/** Birthday check shared by the web sign-up form and the social sign-in birthday step. Returns a user-facing message or null. */
export function birthdayProblem(birthdayIso: string, today: Date = new Date()): string | null {
  if (!(birthdayIso || '').trim()) return 'Enter your date of birth';
  if (!parseIsoDate(birthdayIso)) return 'Enter your date of birth as a real date';
  if (!isAdult(birthdayIso, today)) return `You must be at least ${MIN_SIGNUP_AGE} years old to use Rhome`;
  return null;
}

export const DISPOSABLE_EMAIL_DOMAINS: ReadonlySet<string> = new Set([
  'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'guerrillamail.org',
  'guerrillamailblock.com', 'sharklasers.com', 'grr.la', 'pokemail.net', 'spam4.me',
  'tempmail.com', 'temp-mail.org', 'temp-mail.io', 'tempail.com', 'tmpmail.org',
  'tmpmail.net', '10minutemail.com', '10minutemail.net', 'throwawaymail.com',
  'throwaway.email', 'yopmail.com', 'yopmail.fr', 'yopmail.net', 'trashmail.com',
  'trashmail.net', 'maildrop.cc', 'fakeinbox.com', 'getnada.com', 'nada.email',
  'dispostable.com', 'getairmail.com', 'mohmal.com', 'mailnesia.com', 'mintemail.com',
  'mytemp.email', 'emailondeck.com', 'harakirimail.com', 'burner.kiwi', 'inboxkitten.com',
]);

export function isDisposableEmail(email: string): boolean {
  const clean = (email || '').trim().toLowerCase();
  const at = clean.lastIndexOf('@');
  if (at === -1) return false;
  const domain = clean.slice(at + 1);
  if (!domain) return false;
  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) return true;
  for (const d of DISPOSABLE_EMAIL_DOMAINS) {
    if (domain.endsWith('.' + d)) return true;
  }
  return false;
}

/**
 * RFC 2606 / RFC 6761 reserved names that can never receive mail (example.com, *.example, .invalid, .test,
 * localhost). Supabase's mail provider rejects them, which surfaced as a 500 on sign-up.
 */
export const RESERVED_TEST_EMAIL_DOMAINS: readonly string[] = ['example.com', 'example.org', 'example.net', 'localhost'];
export const RESERVED_TEST_EMAIL_TLDS: readonly string[] = ['example', 'invalid', 'test', 'localhost'];

export function isReservedTestEmail(email: string): boolean {
  const clean = (email || '').trim().toLowerCase().replace(/\.$/, '');
  const at = clean.lastIndexOf('@');
  if (at === -1) return false;
  const domain = clean.slice(at + 1);
  if (!domain) return false;
  if (RESERVED_TEST_EMAIL_DOMAINS.some((d) => domain === d || domain.endsWith('.' + d))) return true;
  const tld = domain.slice(domain.lastIndexOf('.') + 1);
  return RESERVED_TEST_EMAIL_TLDS.includes(tld);
}

export function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((email || '').trim());
}

export interface SignupInput { firstName: string; lastName: string; email: string; password: string; birthday: string }

/** Returns the first problem as a short user-facing message, or null when the form is valid. */
export function validateSignup(i: SignupInput, today: Date = new Date()): string | null {
  const names = nameFieldErrors(i.firstName, i.lastName);
  if (names.firstName) return names.firstName;
  if (names.lastName) return names.lastName;
  if (!isValidEmailFormat(i.email)) return 'Enter a valid email address';
  if (isDisposableEmail(i.email)) return 'Please use a permanent email address — disposable email domains are not allowed';
  if (isReservedTestEmail(i.email)) return 'Please use a real email address you can receive mail at';
  if (i.password.length < 8) return 'Password must be at least 8 characters';
  return birthdayProblem(i.birthday, today);
}

/* ---------------- separate first / last name (Errol, Dec 7 2026: "we need first and last name bar") ---------------- */

/** Sensible per-part cap. The database trigger (draft 07) also cuts each part at 80, so this stays safely below it. */
export const NAME_PART_MAX_CHARS = 50;

export const cleanNamePart = (v: string | null | undefined): string => (v || '').replace(/\s+/g, ' ').trim();

/** The stored full-name column stays filled as "First Last" so everything downstream (display name, slug, older builds) keeps working. */
export function joinNameParts(first: string, last: string): string {
  return [cleanNamePart(first), cleanNamePart(last)].filter(Boolean).join(' ');
}

export interface NameParts { firstName: string; lastName: string }

/**
 * Prefill for the two name boxes from what is stored: use the stored first/last when either exists, otherwise split the stored full name
 * (first word = first name, the rest = last name). Google's given_name / family_name are already copied into first/last by AuthContext.
 */
export function namePartsFromStored(stored: { first?: string | null; last?: string | null; full?: string | null } | null | undefined): NameParts {
  const first = cleanNamePart(stored?.first);
  const last = cleanNamePart(stored?.last);
  if (first || last) return { firstName: first, lastName: last };
  const split = splitFullName(stored?.full || '');
  return { firstName: split.first, lastName: split.last };
}

export type NameFieldErrors = { firstName?: string; lastName?: string };

/** Both parts are required, trimmed and capped. Returns one message per invalid field (empty object = valid). */
export function nameFieldErrors(first: string, last: string): NameFieldErrors {
  const errors: NameFieldErrors = {};
  const f = cleanNamePart(first);
  const l = cleanNamePart(last);
  if (!f) errors.firstName = 'Enter your first name';
  else if (f.length > NAME_PART_MAX_CHARS) errors.firstName = `First name must be ${NAME_PART_MAX_CHARS} characters or fewer`;
  if (!l) errors.lastName = 'Enter your last name';
  else if (l.length > NAME_PART_MAX_CHARS) errors.lastName = `Last name must be ${NAME_PART_MAX_CHARS} characters or fewer`;
  return errors;
}
