/** Pure Discover hub tab resolution (kept free of React Native imports so tests can execute it). */
export type DiscoverTab = 'rooms' | 'roommates';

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
  return opts.initialTab === 'roommates' ? 'roommates' : 'rooms';
}
