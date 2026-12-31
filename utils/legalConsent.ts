/**
 * CTO-60 (Wave 1) + CTO-226 (Pi Profiles): Terms of Service / Privacy Policy consent and Pi AI summary choice,
 * recorded on the server with a timestamp and version (record_terms_acceptance).
 */
import { PI_PROFILE_LEGAL_STRINGS } from '../constants/piProfileStrings';

/** Bump when the Terms or Privacy Policy change in a way people must accept again. */
export const TERMS_VERSION = '2026-12-24';

export interface ConsentUser {
  role?: string | null;
  /** undefined = the column is not in the row -> no gate; null = never accepted. */
  termsAcceptedAt?: string | null;
  termsVersion?: string | null;
}

/** True when this signed-in account must accept the current Terms/Privacy before using the app. Staff are exempt. */
export function needsTermsConsent(user: ConsentUser | null | undefined, version: string = TERMS_VERSION): boolean {
  if (!user || user.role === 'admin' || user.role === 'support') return false;
  if (user.termsAcceptedAt === undefined) return false;
  return !user.termsAcceptedAt || user.termsVersion !== version;
}

/** Map the own users row (get_my_user) consent columns; keeps undefined when the column is absent. */
export function consentFieldsFromRow(row: any): {
  termsAcceptedAt?: string | null;
  termsVersion?: string | null;
  piChatLearningOptIn?: boolean;
  piLearningEnabled?: boolean;
  piAiSummaryAllowed?: boolean | null;
} {
  if (!row || typeof row !== 'object' || !('terms_accepted_at' in row)) return {};
  return {
    termsAcceptedAt: row.terms_accepted_at ?? null,
    termsVersion: row.terms_version ?? null,
    piChatLearningOptIn: row.pi_chat_learning_opt_in === true,
    piLearningEnabled: 'pi_learning_enabled' in row ? row.pi_learning_enabled !== false : true,
    // Old pi_chat_learning_opt_in = true does NOT count as Allow; leave null until explicitly answered.
    piAiSummaryAllowed: 'pi_ai_summary_allowed' in row && typeof row.pi_ai_summary_allowed === 'boolean' ? row.pi_ai_summary_allowed : null,
  };
}

export const CONSENT_COPY = {
  title: 'Before you start',
  body: 'Rhome is a free NYC beta for adults 18+. Please read and accept our Terms and Privacy Policy.',
  termsLabel: 'I agree to the Terms of Service and Privacy Policy.',
  piPromptTitle: PI_PROFILE_LEGAL_STRINGS.prompt_title,
  piPromptBody1: PI_PROFILE_LEGAL_STRINGS.prompt_body_1,
  piPromptBody2: PI_PROFILE_LEGAL_STRINGS.prompt_body_2,
  piAllow: PI_PROFILE_LEGAL_STRINGS.allow,
  piDontAllow: PI_PROFILE_LEGAL_STRINGS.dont,
  piChoiceRequired: PI_PROFILE_LEGAL_STRINGS.no_choice_error,
  continue: 'Continue',
  mustAgree: 'Please check the box to agree to the Terms and Privacy Policy.',
  failed: 'Could not save. Check your connection and try again.',
} as const;

/** Released optional checkbox copy, shown while the new Pi profiles consent is inactive. */
export const LEGACY_CONSENT_PI_LABEL = 'Optional, and separate from agreeing to the Terms: let Pi learn from my chats to give better suggestions when that feature launches. Pi does not read chats today. Leaving this unchecked keeps it off. You can change this any time in Settings.';
