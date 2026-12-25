/**
 * Pi copy helpers (Dec 25 2026 Pi trust fixes).
 *
 * - Budget: the slider's top value (BUDGET_NO_LIMIT = 10001) and anything >= 10000 means "No limit".
 *   Pi never prints "$10,001".
 * - Low / beta inventory: with only a handful of listings, percentages and "only 0 of 1 listings"
 *   read as nonsense, so Pi uses plain counts and natural sentences instead.
 */
import { BUDGET_NO_LIMIT } from './money';

/** Values at or above this are the "No limit" sentinel (slider max is $10,000; 10001 = "No limit"). */
export const PI_NO_LIMIT_THRESHOLD = 10000;

/** Below this many listings, Pi talks in counts instead of percentages. */
export const PI_LOW_INVENTORY_MAX = 5;

export function isNoLimitBudget(budget: number | null | undefined, noLimitFlag?: boolean | null): boolean {
  if (noLimitFlag === true) return true;
  if (budget == null) return false;
  const n = Number(budget);
  return Number.isFinite(n) && n >= PI_NO_LIMIT_THRESHOLD;
}

/** "$2,000" for a real budget, "No limit" for the sentinel, null when there is no budget. */
export function formatPiBudget(budget: number | null | undefined, noLimitFlag?: boolean | null): string | null {
  if (isNoLimitBudget(budget, noLimitFlag)) return 'No limit';
  if (budget == null) return null;
  const n = Number(budget);
  if (!Number.isFinite(n) || n <= 0) return null;
  return '$' + Math.round(n).toLocaleString('en-US');
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export interface ExploreGreetingInput {
  city?: string | null;
  budget?: number | null;
  budgetNoLimit?: boolean | null;
  totalListings?: number | null;
  filteredCount?: number | null;
}

/** Pi's greeting on Explore. Never prints $10,001 and never says "100% of listings are out of range" for tiny inventory. */
export function buildExploreGreeting(input: ExploreGreetingInput): string {
  const city = input.city || '';
  const budgetLabel = formatPiBudget(input.budget, input.budgetNoLimit);
  if (!city) return 'I can help you find the perfect place. Set your city and budget for personalized suggestions.';
  if (!budgetLabel) return `You're exploring ${city}. Let me help you find the best listings for your needs.`;

  const total = Math.max(0, Number(input.totalListings) || 0);
  const filtered = Math.min(total, Math.max(0, Number(input.filteredCount) || 0));
  const noLimit = budgetLabel === 'No limit';
  const budgetPhrase = noLimit ? 'with no budget limit' : `with a ${budgetLabel} budget`;

  if (total === 0) {
    return `You're browsing in ${city} ${budgetPhrase}. There are no listings here yet — want me to suggest nearby neighborhoods?`;
  }

  if (total <= PI_LOW_INVENTORY_MAX) {
    const here = `${total} ${plural(total, 'listing', 'listings')}`;
    if (filtered === total) {
      return `You're browsing in ${city} ${budgetPhrase}. ${here.charAt(0).toUpperCase() + here.slice(1)} ${plural(total, 'is', 'are')} available right now, and ${plural(total, 'it matches', 'all of them match')} your filters.`;
    }
    if (filtered === 0) {
      return `You're browsing in ${city} ${budgetPhrase}. None of the ${here} here ${plural(total, 'matches', 'match')} your current filters — want me to help loosen them?`;
    }
    return `You're browsing in ${city} ${budgetPhrase}. ${filtered} of the ${here} here ${plural(filtered, 'matches', 'match')} your filters.`;
  }

  const outOfRange = Math.round(((total - filtered) / total) * 100);
  if (outOfRange > 30) {
    if (noLimit) {
      return `You're browsing in ${city} with no budget limit. ${filtered} of ${total} listings match your other filters — want me to help adjust them?`;
    }
    return `You're browsing in ${city}. Based on your ${budgetLabel} budget, ${outOfRange}% of listings are out of range — want me to suggest better-value neighborhoods?`;
  }
  if (noLimit) {
    return `You're browsing in ${city} with no budget limit. ${filtered} ${plural(filtered, 'listing matches', 'listings match')} your filters. Your filters look well-tuned.`;
  }
  return `You're browsing in ${city} with ${filtered} ${plural(filtered, 'listing', 'listings')} matching your ${budgetLabel} budget. Your filters look well-tuned.`;
}

export interface ExploreFilterLineInput {
  budget?: number | null;
  budgetNoLimit?: boolean | null;
  city?: string | null;
  totalListings?: number | null;
  filteredCount?: number | null;
}

/** Pi's "Smart Filter Guide" line on Explore. Handles "No limit" and tiny inventory without "only 0 of 1 listings". */
export function buildExploreFilterLine(input: ExploreFilterLineInput): string {
  const fallback = 'Use the filters to narrow down listings that match your lifestyle and budget.';
  const hasBudget = formatPiBudget(input.budget, input.budgetNoLimit) !== null;
  const total = Math.max(0, Number(input.totalListings) || 0);
  if (!hasBudget || total === 0 || input.filteredCount === undefined || input.filteredCount === null) return fallback;
  const filtered = Math.min(total, Math.max(0, Number(input.filteredCount) || 0));
  const inCity = input.city ? ` in ${input.city}` : '';

  if (total <= PI_LOW_INVENTORY_MAX) {
    const here = `${total} ${plural(total, 'listing', 'listings')}`;
    if (filtered === total) return `${here.charAt(0).toUpperCase() + here.slice(1)}${inCity} available right now, and ${plural(total, 'it matches', 'all of them match')} your filters.`;
    if (filtered === 0) return `None of the ${here}${inCity} ${plural(total, 'matches', 'match')} your current filters. Try relaxing some filters.`;
    return `${filtered} of the ${here}${inCity} ${plural(filtered, 'matches', 'match')} your filters.`;
  }

  if (filtered < total * 0.3) {
    return `Your filters are very strict — only ${filtered} of ${total} listings${inCity} match. Try relaxing some filters.`;
  }
  return `You're seeing ${filtered} of ${total} listings${inCity}. Your preferences are well-balanced.`;
}

/** Suggested "expand budget" chip label, or null when the budget is missing, small-step irrelevant, or "No limit". */
export function expandBudgetSuggestion(budget: number | null | undefined, budgetNoLimit?: boolean | null): string | null {
  if (isNoLimitBudget(budget, budgetNoLimit)) return null;
  const n = Number(budget);
  if (!budget || !Number.isFinite(n) || n <= 0 || n >= 2000) return null;
  return `Expand budget to $${(n + 500).toLocaleString('en-US')}/mo`;
}

// Keep the sentinel constant referenced so a change to money.ts is caught by typecheck.
export const PI_BUDGET_SENTINEL = BUDGET_NO_LIMIT;
