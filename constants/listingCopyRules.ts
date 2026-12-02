/**
 * Listing and ad copy rule (Legal: fair housing; this is an engineering control, not a legal conclusion).
 * The blocked phrases live in supabase/functions/_shared/matching/housingRules.ts (findDiscriminatoryListingPhrases): source of income, familial status,
 * religion, national origin, age, and gender / gender identity / sexual orientation ("females only", "men only", "no trans", "women preferred" ...).
 * The same check runs in both listing forms (native and web) and again in services/listingService.ts so no client path skips it.
 */
export const LISTING_COPY_BLOCKED_TITLE = 'Please edit your listing';

export function listingCopyBlockedMessage(phrases: string[]): string {
  return `Listings can't include phrases that limit who can apply based on a protected characteristic or source of income: ${phrases.map((p) => `"${p}"`).join(', ')}. Describe the space and the house rules instead.`;
}

export class ListingCopyBlockedError extends Error {
  phrases: string[];
  constructor(phrases: string[]) {
    super(listingCopyBlockedMessage(phrases));
    this.name = 'ListingCopyBlockedError';
    this.phrases = phrases;
  }
}
