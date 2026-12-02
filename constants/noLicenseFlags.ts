/**
 * Product limits for the "technology platform, no real estate license" position
 * (Errol, Dec 1 2026; Legal memo: legal-platform-limits-no-license.md). LOCAL BUILD ONLY until Errol approves a deploy.
 *
 * Each flag has ONE place to change. Env overrides use literal `process.env.EXPO_PUBLIC_*` reads so Expo can inline them;
 * only the exact strings 'true' / 'false' are honored, anything else falls back to the default.
 *
 *  HOST_RENTER_BROWSE_ENABLED   default TRUE (current behavior). Set EXPO_PUBLIC_HOST_RENTER_BROWSE_ENABLED=false (or flip the
 *                               default below) to turn off the landlord/agent/company renter-browse + swipe-style selection
 *                               experience everywhere in one change: tabs, native routes, web routes, sidebar links.
 *                               Errol said swiping stays; Elon's latest note says stop landlord-swipe. Pending Errol's call.
 *  HOST_PI_RANKING_ENABLED      default TRUE. Pi may only REORDER a host's renter list (never filter it), see utils/piReorder.ts.
 *                               Turn off to remove the Pi-rank buttons entirely (memo row 5 rates even reordering RED for apartments).
 *  AFFILIATE_PROGRAM_ENABLED    default FALSE. Held until counsel clears the 70% program (memo row 12). Gates client services,
 *                               signup referral box, admin links, and the affiliate Edge Functions (env AFFILIATE_PROGRAM_ENABLED=true).
 */
function flag(envValue: string | undefined, dflt: boolean): boolean {
  const v = typeof envValue === 'string' ? envValue.trim().toLowerCase() : '';
  if (v === 'true') return true;
  if (v === 'false') return false;
  return dflt;
}

export const HOST_RENTER_BROWSE_ENABLED: boolean = flag(process.env.EXPO_PUBLIC_HOST_RENTER_BROWSE_ENABLED, true);
export const HOST_PI_RANKING_ENABLED: boolean = flag(process.env.EXPO_PUBLIC_HOST_PI_RANKING_ENABLED, true);
export const AFFILIATE_PROGRAM_ENABLED: boolean = flag(process.env.EXPO_PUBLIC_AFFILIATE_PROGRAM_ENABLED, false);

export const noLicenseFlagValue = flag;

/** Web sidebar keys that belong to host-side renter browsing. Hidden when HOST_RENTER_BROWSE_ENABLED is off. */
export const HOST_RENTER_BROWSE_NAV_KEYS: readonly string[] = [
  'WebHostBrowseRenters', 'WebAgentBrowseRenters', 'WebCompanyBrowseRenters', 'WebBrowseRenterGroups',
];
export function navKeyEnabled(key: string): boolean {
  return HOST_RENTER_BROWSE_ENABLED || !HOST_RENTER_BROWSE_NAV_KEYS.includes(key);
}
