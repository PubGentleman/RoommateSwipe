/**
 * Legal Addendum A3 (adopted by Errol, Nov 30 2026 5:39 PM ET: "keep the A3 badge fix exactly as instructed").
 * The Plaid flow is an IDENTITY check only. It is not a background, criminal or credit check,
 * so the app must never show or store "criminal clear" / credit range from it, and no
 * "background check" product is offered until an FCRA-compliant CRA flow and the NYC Fair
 * Chance process exist.
 */
export const ID_VERIFIED_BADGE_LABEL = 'ID verified (identity only, not a background check)';
export const ID_VERIFIED_BADGE_SHORT = 'ID verified (identity only)';

/** "Require background check" listing toggle — disabled everywhere (A3). Single source in housingRules. */
export { BACKGROUND_CHECK_REQUIREMENT_ENABLED } from '../utils/matchingCore';
/** "Enhanced" ($) check tier — hidden/disabled (A3). */
export const ENHANCED_CHECK_ENABLED = false;
/** Show criminal-history / credit badges to anyone — off (A3). */
export const SHOW_CRIMINAL_OR_CREDIT_BADGES = false;

/** Whether a sandbox verification may award a badge: never in production builds. */
export function sandboxMayAwardBadge(isProductionBuild: boolean): boolean {
  return !isProductionBuild;
}

/** Legal (Nov 30 2026): shown wherever badges or checks are explained. */
export const BADGE_DISCLAIMER = 'Badges show what was checked, not that a person is safe.';

/** True only when an identity check actually passed (Plaid/Stripe Identity → users.identity_verified). */
export function hasPassedIdCheck(user: any): boolean {
  return !!(user?.verification?.government_id?.verified || user?.identity_verified);
}
