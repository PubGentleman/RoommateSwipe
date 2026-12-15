/**
 * Renter-side "verified" filter is an Elite advanced filter (Errol, Dec 14 2026 plan split).
 * HOOK for the paid renter plans (branch renter-plans-1215, RPC my_renter_access): this branch (ship-1214b) does not have
 * that gating, so the default allows the filter for everyone, which matches the paywall being OFF.
 * When renter plans merge, call setVerifiedFilterGate(() => !eliteLocked('advanced_filters')) once at startup.
 */
export type VerifiedFilterGate = () => boolean;
let gate: VerifiedFilterGate = () => true;
export function setVerifiedFilterGate(g: VerifiedFilterGate | null) { gate = g ?? (() => true); }
export function verifiedFilterAllowedForRenter(): boolean {
  try { return gate() !== false; } catch { return true; }
}
export const VERIFIED_FILTER_ELITE_HINT = 'Filtering by verified is part of Rhome Elite.';
