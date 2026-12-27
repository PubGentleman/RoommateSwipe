/** Pure Discover hub tab resolution (kept free of React Native imports so tests can execute it). */
export type DiscoverTab = 'rooms' | 'roommates';

/** Whether the Roommates segment may appear inside Discover for the current user/mode. */
export function canShowRoommatesSegment(opts: {
  wholeOnly?: boolean;
  /** False for signed-in hosts/agents/companies, who cannot open Roommates (RENTER_ROUTES). */
  allowRoommates?: boolean;
}): boolean {
  return !opts.wholeOnly && opts.allowRoommates !== false;
}

export function resolveDiscoverTab(opts: {
  paramTab?: string | null;
  initialTab?: DiscoverTab;
  wholeOnly?: boolean;
  /** False for signed-in hosts/agents/companies, who cannot open WebRoommates (RENTER_ROUTES). */
  allowRoommates?: boolean;
}): DiscoverTab {
  if (opts.wholeOnly || opts.allowRoommates === false) return 'rooms';
  if (opts.paramTab === 'roommates') return 'roommates';
  if (opts.paramTab === 'rooms') return 'rooms';
  if (opts.paramTab === 'explore') return 'rooms';
  return opts.initialTab === 'roommates' ? 'roommates' : 'rooms';
}

export function discoverSegmentLabel(tab: DiscoverTab): 'Explore' | 'Roommates' {
  return tab === 'roommates' ? 'Roommates' : 'Explore';
}

/**
 * Per-segment privacy & Fair Housing boundaries enforced by Discover hubs (web + native).
 * Explore: listings only; eligible live-in host age/gender only; never non-exempt landlord/agent/whole-unit age/gender/occupation.
 * Roommates: peer roommate matching only; peer age/zodiac opt-in; occupation display-only (never scored).
 */
export const DISCOVER_SEGMENT_PRIVACY_RULES = {
  rooms: {
    segment: 'Explore',
    content: 'listings',
    allowLiveInHostAgeGender: true,
    allowNonExemptDemographics: false,
    allowOccupationScoring: false,
  },
  roommates: {
    segment: 'Roommates',
    content: 'peers',
    requirePeerAgeZodiacOptIn: true,
    occupationDisplayOnly: true,
    allowOccupationScoring: false,
  },
} as const;
