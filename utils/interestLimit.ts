/**
 * CTO-55 (Errol, Dec 14 2026): renters have no visible "I'm Interested" cap and no paid way around one. The server keeps
 * a hidden anti-spam limit (draft 182: 50 per renter per rolling 24 hours, counting listing interests and whole-apartment
 * inquiries together). When it is hit the app shows only this generic line. Nothing else in the UI mentions the limit.
 */
export const INTEREST_LIMIT_TEXT = "You've reached today's limit, try again tomorrow";
/** Marker the server puts in the error (message and hint) so the app can recognize it without parsing wording. */
export const INTEREST_LIMIT_MARKER = 'rhome_interest_limit';

export function isInterestLimitError(e: any): boolean {
  const parts = [e?.message, e?.hint, e?.details].map((x) => String(x ?? '')).join(' ');
  if (parts.includes(INTEREST_LIMIT_MARKER)) return true;
  return /reached today.s limit/i.test(parts);
}

/** Message to show for a failed send: the generic limit line, or the error's own message. */
export function interestErrorText(e: any, fallback: string): string {
  if (isInterestLimitError(e)) return INTEREST_LIMIT_TEXT;
  const m = String(e?.message ?? '').trim();
  return m || fallback;
}
