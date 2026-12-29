import { parseCitiBikeQuery } from './citiBikeSearch';
import { parseBusRouteQuery } from './busSearch';
import { isTransitLineQuery } from './transitSearch';
import { cityAreaForSearch, listingInCityArea, matchesNeighborhoodAlias } from './cityAreaSearch';
import { getRhomeColors, rhomeTokens } from '../theme/rhomeTokens';
import { groupShortlistCountLabel, type VoteTally } from '../services/groupFeaturesService';

const LIGHT = getRhomeColors('light');

/**
 * Direction 3 — Facebook ("Marketplace & Community Hub") native visual tokens.
 * Sourced directly from theme/rhomeTokens.ts so web and iOS/Android stay locked together.
 * Coral (#FF5A4A) always carries #111111 ink; Pi amber (#FFB000) is strictly for Pi cues.
 */
export const NATIVE_D3_TOKENS = {
  canvas: LIGHT.canvasMarketplace, // #F2F3F5
  surface: LIGHT.surface,          // #FFFFFF
  surfaceMuted: LIGHT.surface2,    // #E4E6EB
  hairline: LIGHT.rule,            // #E4E6EB
  divider: LIGHT.divider,          // rgba(17,17,17,0.08)
  ink: LIGHT.ink,                  // #111111
  inkSecondary: LIGHT.muted,       // #4A4F55
  coral: LIGHT.coral,              // #FF5A4A
  onCoral: LIGHT.onCoral,          // #111111 (never white on coral)
  coralText: LIGHT.coralText,      // #C62F28
  coralTint: LIGHT.coralTint,      // #FFE9E6
  piAmber: LIGHT.amber,            // #FFB000
  onPiAmber: LIGHT.onAmber,        // #111111
  piAmberText: LIGHT.amberText,    // #7A4B00
  piAmberTint: LIGHT.amberTint,    // #FFF1D6
  cardRadius: rhomeTokens.radius.card, // 16
  pillRadius: rhomeTokens.radius.pill, // 999
} as const;

export type MarketplaceModeKey = 'all' | 'rooms' | 'whole' | 'pi' | 'saved';

export interface MarketplaceModePill {
  key: MarketplaceModeKey;
  label: string;
  hideForWholeOnly?: boolean;
}

export const MARKETPLACE_MODE_PILLS: readonly MarketplaceModePill[] = [
  { key: 'all', label: 'All' },
  { key: 'rooms', label: 'Rooms', hideForWholeOnly: true },
  { key: 'whole', label: 'Whole Apts' },
  { key: 'pi', label: 'Pi Picks' },
  { key: 'saved', label: 'Saved' },
] as const;

export function getVisibleMarketplacePills(isEntireApartmentSeeker: boolean): MarketplaceModePill[] {
  return MARKETPLACE_MODE_PILLS.filter((p) => !(isEntireApartmentSeeker && p.hideForWholeOnly));
}

export interface MarketplaceGridLayout {
  numColumns: number;
  cardWidth: number;
  photoHeight: number;
  paddingHorizontal: number;
  columnGap: number;
  rowGap: number;
}

/**
 * Computes exact 2-column mobile grid card sizing so cards never clip or overflow
 * on 390px iPhones (or narrow 320px devices).
 */
export function computeMarketplaceGridLayout(
  windowWidth: number,
  options?: {
    paddingHorizontal?: number;
    columnGap?: number;
    rowGap?: number;
    aspectRatio?: number;
  },
): MarketplaceGridLayout {
  const safeWidth = Number.isFinite(windowWidth) && windowWidth > 0 ? windowWidth : 390;
  const paddingHorizontal = options?.paddingHorizontal ?? 12;
  const columnGap = options?.columnGap ?? 10;
  const rowGap = options?.rowGap ?? 12;
  const aspectRatio = options?.aspectRatio ?? 1;
  const numColumns = safeWidth >= 900 ? 3 : 2;
  const totalGaps = columnGap * (numColumns - 1);
  const available = Math.max(200, safeWidth - paddingHorizontal * 2 - totalGaps);
  const cardWidth = Math.floor(available / numColumns);
  const photoHeight = Math.max(120, Math.round(cardWidth / aspectRatio));

  return {
    numColumns,
    cardWidth,
    photoHeight,
    paddingHorizontal,
    columnGap,
    rowGap,
  };
}

export function formatMarketplacePrice(price?: number | null): string {
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) {
    return 'Price TBD';
  }
  return `$${Math.round(price).toLocaleString()}/mo`;
}

export function formatMarketplaceRoomKind(roomType?: string | null): string {
  const rt = (roomType || '').toLowerCase();
  if (rt === 'entire' || rt === 'entire_apartment' || rt === 'whole') return 'Whole Apt';
  if (rt === 'shared_room' || rt === 'shared') return 'Shared Room';
  return 'Room';
}

/**
 * Compact 1-line subtitle matching d3-facebook-mobile.png: "W'burg · Room", "Crown Hts · Whole Apt".
 * Strictly factual — never exposes occupation or non-exempt demographics.
 */
export function formatMarketplaceCardSubtitle(item: {
  neighborhood?: string | null;
  city?: string | null;
  roomType?: string | null;
  room_type?: string | null;
}): string {
  const place = (item.neighborhood || item.city || 'NYC').trim();
  const kind = formatMarketplaceRoomKind(item.roomType || item.room_type);
  return `${place} · ${kind}`;
}

export function matchesMarketplaceSearchQuery(
  item: {
    title?: string | null;
    neighborhood?: string | null;
    city?: string | null;
    address?: string | null;
    description?: string | null;
  },
  rawQuery: string,
): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  // "L" / "L train" is a subway line search, never a substring of "Williamsburg" etc.
  if (isTransitLineQuery(rawQuery)) return false;
  if (parseBusRouteQuery(rawQuery)) return false;
  if (parseCitiBikeQuery(rawQuery)) return false;
  const area = cityAreaForSearch(rawQuery);
  if (area) return listingInCityArea(area, item as any);
  const hay = [item.title, item.neighborhood, item.city, item.address, item.description]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return hay.includes(q) || matchesNeighborhoodAlias(q, item.neighborhood);
}

export interface GroupMemberInitial {
  id: string;
  initials: string;
}

export interface PlaceWithMyGroupSummary {
  title: string;
  subtitle: string;
  ctaLabel: string;
  hasGroup: boolean;
  memberInitials: GroupMemberInitial[];
  voteBadgeText: string | null;
}

function initialsFromName(name?: string | null): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Builds purely factual Place-With-My-Group card content from real group & vote state.
 * Never invents fake member initials or placeholder vote numbers.
 */
export function buildPlaceWithMyGroupSummary(params: {
  activeGroupId: string | null;
  shortlistedCount: number;
  tallies?: Record<string, VoteTally>;
  memberDetails?: Array<{ id?: string; user_id?: string; name?: string | null; display_name?: string | null }>;
  listingNeighborhoodById?: Record<string, string>;
}): PlaceWithMyGroupSummary {
  const hasGroup = Boolean(params.activeGroupId);
  const memberInitials: GroupMemberInitial[] = hasGroup
    ? (params.memberDetails || [])
        .slice(0, 4)
        .map((m, idx) => ({
          id: String(m.id || m.user_id || idx),
          initials: initialsFromName(m.display_name || m.name),
        }))
    : [];

  let voteBadgeText: string | null = null;
  if (hasGroup && params.tallies) {
    let topVotes = 0;
    let topListingId: string | null = null;
    for (const [lid, t] of Object.entries(params.tallies)) {
      const yes = t?.yes ?? 0;
      if (yes > topVotes) {
        topVotes = yes;
        topListingId = lid;
      }
    }
    if (topVotes > 0) {
      const hood = topListingId && params.listingNeighborhoodById?.[topListingId];
      voteBadgeText = hood
        ? `${topVotes} vote${topVotes === 1 ? '' : 's'} on ${hood}`
        : `${params.shortlistedCount} shortlisted`;
    }
  }

  return {
    title: 'Place-With-My-Group',
    subtitle: hasGroup
      ? params.shortlistedCount > 0
        ? groupShortlistCountLabel(params.shortlistedCount)
        : 'Vote on places together with your group'
      : 'Vote on places together',
    ctaLabel: hasGroup ? 'Open Group' : '+ Invite',
    hasGroup,
    memberInitials,
    voteBadgeText,
  };
}
