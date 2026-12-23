/**
 * Pure price-filter sync helpers for Web Explore ("Under $2k" quick pill vs Filters panel maxPrice).
 * - "Under $2k" strictly means < $2,000 (maxPrice cap of 1999).
 * - If the renter already has a lower maxPrice (e.g. $1,800), turning "Under $2k" ON never raises it.
 * - When toggling "Under $2k" OFF, only a cap that "Under $2k" itself manages (or null) is cleared.
 */
import { BUDGET_NO_LIMIT } from './money';

export const UNDER_2K_LABEL = 'Under $2k';
export const UNDER_2K_MAX = 1999;

export function effectiveExploreMaxPrice(maxPrice: number | null | undefined, activeQuick: readonly string[]): number | null {
  const hasMax = typeof maxPrice === 'number' && Number.isFinite(maxPrice) && maxPrice > 0 && maxPrice < BUDGET_NO_LIMIT;
  const under2k = activeQuick.includes(UNDER_2K_LABEL);
  if (under2k && hasMax) return Math.min(maxPrice as number, UNDER_2K_MAX);
  if (under2k) return UNDER_2K_MAX;
  return hasMax ? (maxPrice as number) : null;
}

export function toggleUnder2kState(params: {
  activeQuick: string[];
  maxPrice: number | null;
  priorMaxPrice: number | null;
}): { activeQuick: string[]; maxPrice: number | null; priorMaxPrice: number | null } {
  const isOn = params.activeQuick.includes(UNDER_2K_LABEL);
  if (isOn) {
    const nextQuick = params.activeQuick.filter((x) => x !== UNDER_2K_LABEL);
    // Restore the user's previous cap if turning Under $2k ON lowered it; otherwise leave their manual cap intact.
    const nextMax = params.priorMaxPrice != null
      ? params.priorMaxPrice
      : (params.maxPrice === UNDER_2K_MAX ? null : params.maxPrice);
    return { activeQuick: nextQuick, maxPrice: nextMax, priorMaxPrice: null };
  }
  const nextQuick = [...params.activeQuick, UNDER_2K_LABEL];
  if (params.maxPrice != null && params.maxPrice <= UNDER_2K_MAX) {
    // Already tighter than $2k: keep the lower cap untouched!
    return { activeQuick: nextQuick, maxPrice: params.maxPrice, priorMaxPrice: null };
  }
  // Cap at 1999 while remembering the prior cap (e.g. $2,200 or null) so toggling off restores it.
  return { activeQuick: nextQuick, maxPrice: UNDER_2K_MAX, priorMaxPrice: params.maxPrice };
}

/**
 * Non-destructive toggle for the "Under $2k" quick pill.
 * Never mutates the renter's saved maxPrice (e.g. $1,800 stays $1,800, $2,200 stays $2,200 across reloads).
 * Effective cap is computed via effectiveExploreMaxPrice(userMax, activeQuick).
 */
export function toggleUnder2kChip(activeQuick: readonly string[]): string[] {
  return activeQuick.includes(UNDER_2K_LABEL)
    ? activeQuick.filter((x) => x !== UNDER_2K_LABEL)
    : [...activeQuick, UNDER_2K_LABEL];
}

export function syncQuickAfterModalApply(activeQuick: string[], maxPrice: number | null): string[] {
  const hasUnder = activeQuick.includes(UNDER_2K_LABEL);
  if (maxPrice != null && maxPrice >= 2000 && hasUnder) {
    return activeQuick.filter((x) => x !== UNDER_2K_LABEL);
  }
  return activeQuick;
}

export function formatExplorePriceChip(minPrice: number | null, maxPrice: number | null, activeQuick: readonly string[]): string | null {
  const under2k = activeQuick.includes(UNDER_2K_LABEL);
  const realMax = typeof maxPrice === 'number' && Number.isFinite(maxPrice) && maxPrice > 0 && maxPrice < BUDGET_NO_LIMIT ? maxPrice : null;
  const effMax = effectiveExploreMaxPrice(realMax, activeQuick);
  if (minPrice == null && realMax == null) return null;
  const fmt = (n: number) => `$${n.toLocaleString()}`;
  if (under2k && minPrice == null && (realMax == null || realMax >= UNDER_2K_MAX)) {
    return null; // Already represented by the highlighted "Under $2k" pill.
  }
  const shownMax = under2k ? effMax : realMax;
  if (minPrice != null && shownMax != null) return `${fmt(minPrice)} - ${fmt(shownMax)}`;
  if (minPrice != null) return `${fmt(minPrice)}+`;
  return `Up to ${fmt(shownMax!)}`;
}
