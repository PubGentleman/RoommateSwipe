/**
 * CTO-60 (Wave 1): Terms of Service / Privacy Policy consent, recorded on the server with a timestamp and the terms version
 * (draft 181, record_terms_acceptance). Pure helpers, unit tested in tests/onboardingGates1214.test.ts.
 */

/** Bump when the Terms or Privacy Policy change in a way people must accept again. */
export const TERMS_VERSION = '2026-12-24';

export interface ConsentUser {
  role?: string | null;
  /** undefined = the column is not in the row (draft 181 not applied yet) -> no gate; null = never accepted. */
  termsAcceptedAt?: string | null;
  termsVersion?: string | null;
}

/** True when this signed-in account must accept the current Terms/Privacy before using the app. Staff are exempt. */
export function needsTermsConsent(user: ConsentUser | null | undefined, version: string = TERMS_VERSION): boolean {
  if (!user || user.role === 'admin' || user.role === 'support') return false;
  if (user.termsAcceptedAt === undefined) return false; // fail open until draft 181 is applied (the row has no such column)
  return !user.termsAcceptedAt || user.termsVersion !== version;
}

/** Map the own users row (get_my_user) consent columns; keeps undefined when the column is absent. */
export function consentFieldsFromRow(row: any): { termsAcceptedAt?: string | null; termsVersion?: string | null; piChatLearningOptIn?: boolean } {
  if (!row || typeof row !== 'object' || !('terms_accepted_at' in row)) return {};
  return {
    termsAcceptedAt: row.terms_accepted_at ?? null,
    termsVersion: row.terms_version ?? null,
    piChatLearningOptIn: row.pi_chat_learning_opt_in === true,
  };
}

export const CONSENT_COPY = {
  title: 'Before you start',
  body: 'Rhome is a free NYC beta for adults 18+. Please read and accept our Terms and Privacy Policy.',
  termsLabel: 'I agree to the Terms of Service and Privacy Policy.',
  piLabel: 'Optional, and separate from agreeing to the Terms: let Pi learn from my chats to give better suggestions when that feature launches. Pi does not read chats today. Leaving this unchecked keeps it off. You can change this any time in Settings.',
  // Verbatim Legal copy (Dec 29 2026), same strings as the native branch constants/piProfileStrings.ts.
  piPromptBody1: "Pi learns your housing preferences from your activity in Rhome. If you allow it, we'll send that activity and your chats with Pi to our AI provider, xAI (Grok), to write a short summary that helps improve your matches and lets our team support you.",
  piPromptBody2: "We leave out gender, age and other protected characteristics. xAI doesn't train on this information or keep it after responding. You can change this anytime in Settings › Privacy.",
  continue: 'Continue',
  mustAgree: 'Please check the box to agree to the Terms and Privacy Policy.',
  failed: 'Could not save. Check your connection and try again.',
} as const;
