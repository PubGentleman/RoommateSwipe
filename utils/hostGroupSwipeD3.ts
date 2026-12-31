/**
 * Pure room-fit, multi-listing, and mutual-like rules for the Host Groups Swipe Deck (D3 spec, Dec 29 2026).
 *
 * ROOM-FIT RULE (single source of truth):
 * Currently a group "fits" a listing when its current member count <= listing.openRooms.
 * Flip GROUP_ROOM_FIT_MODE to 'target_size' if Errol switches the rule to the group's target size.
 */

export const GROUP_ROOM_FIT_MODE: 'current_members' | 'target_size' = 'current_members';

export interface HostActiveListing {
  id: string;
  title: string;
  shortName: string;
  neighborhood: string;
  rent: number;
  openRooms: number;
  photo: string | null;
  isActive: boolean;
  genderListing?: Record<string, any>;
}

export interface HostGroupMemberSafe {
  id: string;
  firstName: string;
  initials: string;
  photo: string | null;
}

export interface HostSwipeGroup {
  id: string;
  name: string;
  groupType: string;
  members: HostGroupMemberSafe[];
  memberCount: number;
  targetSize: number;
  openSpots: number;
  combinedBudgetLabel: string;
  perPersonBudgetLabel: string;
  moveInLabel: string;
  searchedAreas: string;
  description: string;
  piMatchScore: number;
  lifestyleChips: string[];
}

export function pluralRooms(n: number): string {
  return n === 1 ? '1 room' : `${n} rooms`;
}

/** Single function controlling how many rooms a group needs. */
export function groupRoomsNeeded(group: Pick<HostSwipeGroup, 'memberCount' | 'targetSize'>): number {
  const current = Math.max(1, Number(group.memberCount) || 1);
  if (GROUP_ROOM_FIT_MODE === 'target_size') {
    return Math.max(current, Number(group.targetSize) || current);
  }
  return current;
}

/** True iff listing is active AND groupRoomsNeeded(group) <= listing.openRooms. */
export function groupFitsListing(
  group: Pick<HostSwipeGroup, 'memberCount' | 'targetSize'>,
  listing: Pick<HostActiveListing, 'isActive' | 'openRooms'>,
): boolean {
  if (!listing.isActive) return false;
  return groupRoomsNeeded(group) <= Math.max(0, Number(listing.openRooms) || 0);
}

/** Returns the active listings in the current scope that the group fits. */
export function fittingListingsForGroup(
  group: Pick<HostSwipeGroup, 'memberCount' | 'targetSize'>,
  activeListings: readonly HostActiveListing[],
  scopeListingId: string | 'all',
): HostActiveListing[] {
  const active = activeListings.filter((l) => l.isActive);
  if (scopeListingId !== 'all') {
    const picked = active.find((l) => l.id === scopeListingId);
    return picked && groupFitsListing(group, picked) ? [picked] : [];
  }
  return active.filter((l) => groupFitsListing(group, l));
}

export interface GroupFitDisplay {
  fits: boolean;
  fittingListings: HostActiveListing[];
  label: string;
  expandable: boolean;
}

/** Exact fit line text from HOST-GROUPS-SWIPE-SPEC.md. */
export function formatGroupFitLine(
  group: Pick<HostSwipeGroup, 'memberCount' | 'targetSize'>,
  activeListings: readonly HostActiveListing[],
  scopeListingId: string | 'all',
): GroupFitDisplay {
  const fitting = fittingListingsForGroup(group, activeListings, scopeListingId);
  const needed = groupRoomsNeeded(group);
  if (fitting.length === 1) {
    const l = fitting[0];
    return {
      fits: true,
      fittingListings: fitting,
      label: `Fits: ${l.shortName} · ${pluralRooms(l.openRooms)}`,
      expandable: false,
    };
  }
  if (fitting.length >= 2) {
    return {
      fits: true,
      fittingListings: fitting,
      label: `Fits ${fitting.length} listings`,
      expandable: true,
    };
  }
  if (scopeListingId === 'all') {
    return {
      fits: false,
      fittingListings: [],
      label: `Needs ${pluralRooms(needed)} · no listing fits`,
      expandable: false,
    };
  }
  return {
    fits: false,
    fittingListings: [],
    label: `Needs ${pluralRooms(needed)}`,
    expandable: false,
  };
}

export type GroupLikeResolution =
  | { kind: 'direct'; listing: HostActiveListing }
  | { kind: 'choose'; listings: HostActiveListing[]; mismatchNote: string | null }
  | { kind: 'none' };

/** Determines whether tapping Like applies directly to one listing or opens "Which listing is this like for?". */
export function resolveGroupLikeTarget(
  group: Pick<HostSwipeGroup, 'memberCount' | 'targetSize'>,
  activeListings: readonly HostActiveListing[],
  scopeListingId: string | 'all',
): GroupLikeResolution {
  const active = activeListings.filter((l) => l.isActive);
  if (active.length === 0) return { kind: 'none' };
  if (scopeListingId !== 'all') {
    const picked = active.find((l) => l.id === scopeListingId);
    if (picked) return { kind: 'direct', listing: picked };
  }
  if (active.length === 1) {
    return { kind: 'direct', listing: active[0] };
  }
  const fitting = fittingListingsForGroup(group, active, 'all');
  if (fitting.length === 1) {
    return { kind: 'direct', listing: fitting[0] };
  }
  if (fitting.length >= 2) {
    return { kind: 'choose', listings: fitting, mismatchNote: null };
  }
  const needed = groupRoomsNeeded(group);
  return {
    kind: 'choose',
    listings: active,
    mismatchNote: `This group needs ${pluralRooms(needed)}, which is more than your listings' open rooms. You can still choose a listing to like them for.`,
  };
}

export function hostGroupLikeKey(groupId: string, listingId: string): string {
  return `${groupId}::${listingId}`;
}

/**
 * Filters and orders groups for the deck:
 * - Default (showAllGroups=false): only groups with >=1 fitting listing in the current scope.
 * - showAllGroups=true: fitting groups first, then non-fitting groups, each ordered by piMatchScore desc.
 * - No duplicate cards.
 * - Liked groups leave the combined ('all') deck; in a specific listing view, a group only leaves if already liked for THAT listing.
 */
export function filterAndOrderGroupsForDeck(
  groups: readonly HostSwipeGroup[],
  activeListings: readonly HostActiveListing[],
  scopeListingId: string | 'all',
  showAllGroups: boolean,
  likedPairs: ReadonlySet<string>,
  passedGroupIds: ReadonlySet<string>,
): HostSwipeGroup[] {
  const seen = new Set<string>();
  const fittingList: HostSwipeGroup[] = [];
  const nonFittingList: HostSwipeGroup[] = [];

  for (const g of groups) {
    if (!g.id || seen.has(g.id)) continue;
    seen.add(g.id);
    if (passedGroupIds.has(g.id)) continue;

    if (scopeListingId === 'all') {
      const likedAny = Array.from(likedPairs).some((k) => k.startsWith(`${g.id}::`));
      if (likedAny) continue;
    } else {
      if (likedPairs.has(hostGroupLikeKey(g.id, scopeListingId))) continue;
    }

    const fit = fittingListingsForGroup(g, activeListings, scopeListingId);
    if (fit.length > 0) fittingList.push(g);
    else if (showAllGroups) nonFittingList.push(g);
  }

  const byScore = (a: HostSwipeGroup, b: HostSwipeGroup) => (b.piMatchScore || 0) - (a.piMatchScore || 0);
  fittingList.sort(byScore);
  nonFittingList.sort(byScore);
  return [...fittingList, ...nonFittingList];
}

/** Mutual like exists ONLY when the group has also liked the exact same listing chosen by the host. */
export function isHostGroupMutualLike(
  groupId: string,
  listingId: string,
  groupLikedListingPairs: ReadonlySet<string>,
): boolean {
  return groupLikedListingPairs.has(hostGroupLikeKey(groupId, listingId));
}
