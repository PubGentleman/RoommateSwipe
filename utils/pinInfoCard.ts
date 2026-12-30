/**
 * Pure helpers, deep links, desktop popover placement, and analytics for Designer's
 * 06-pin-card/PIN-CARD-SPEC.md (Dec 29 2026).
 */
import { trackDemandEvent } from './demandTracking';

function runtimeOS(): string {
  try {
    const rn = require('react-native');
    if (rn?.Platform?.OS) return rn.Platform.OS;
  } catch { /* node/vitest */ }
  return 'web';
}
import type { MapPinGlyphKey } from '../constants/mapPinSpec';

export interface PinCardPoi {
  id: string;
  name?: string | null;
  glyph: MapPinGlyphKey;
  lat: number;
  lng: number;
  walkMin?: number | null;
  lines?: string[];
  listingId?: string | null;
}

export type PinCardMapKind = 'mini' | 'places';
export type PinCardSurface = 'mobile_web' | 'desktop_web' | 'ios' | 'android';
export type DirectionsProvider = 'apple_maps' | 'google_maps';

export const PIN_CARD_CATEGORY_META: Record<string, { name: string; fill: string; label: string; glyph: MapPinGlyphKey }> = {
  subway:             { name: 'Subway',       fill: '#4FB3F0', label: '#0D5F91', glyph: 'subway' },
  bus:                { name: 'Bus',          fill: '#4FB3F0', label: '#0D5F91', glyph: 'bus' },
  citibike:           { name: 'Citi Bike',    fill: '#4FB3F0', label: '#0D5F91', glyph: 'citibike' },
  'transit-fallback': { name: 'Transit',      fill: '#4FB3F0', label: '#0D5F91', glyph: 'transit-fallback' },
  grocery:            { name: 'Grocery',      fill: '#5B8DEF', label: '#1452CC', glyph: 'grocery' },
  pharmacy:           { name: 'Pharmacy',     fill: '#F28FB0', label: '#B21549', glyph: 'pharmacy' },
  laundry:            { name: 'Laundry',      fill: '#C8A27E', label: '#765332', glyph: 'laundry' },
  gym:                { name: 'Gym',          fill: '#A9A3EA', label: '#3B4A9E', glyph: 'gym' },
  cafe:               { name: 'Cafe',         fill: '#F6C445', label: '#76570A', glyph: 'cafe' },
  food:               { name: 'Restaurant',   fill: '#F6C445', label: '#76570A', glyph: 'food' },
  park:               { name: 'Park',         fill: '#2F7D3A', label: '#2D672D', glyph: 'park' },
  vet:                { name: 'Veterinarian', fill: '#5F7A22', label: '#456321', glyph: 'vet' },
  dogpark:            { name: 'Dog park',     fill: '#5F7A22', label: '#456321', glyph: 'dogpark' },
  fallback:           { name: 'Place',        fill: '#C9CDD3', label: '#555C68', glyph: 'fallback' },
  home:               { name: 'Place',        fill: '#C9CDD3', label: '#555C68', glyph: 'fallback' },
};

export function getPinCardCategoryMeta(glyph: MapPinGlyphKey) {
  return PIN_CARD_CATEGORY_META[glyph] ?? PIN_CARD_CATEGORY_META.fallback;
}

export function isValidPoiCoords(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (lat === 0 && lng === 0) return false;
  return true;
}

export function formatCoord6(n: number): string {
  return Number(n).toFixed(6);
}

/** Exact walking-mode deep links from PIN-CARD-SPEC.md §7. */
export function buildDirectionsUrls(lat: number, lng: number): { apple: string; google: string } | null {
  if (!isValidPoiCoords(lat, lng)) return null;
  const la = formatCoord6(lat);
  const lo = formatCoord6(lng);
  return {
    apple: `maps://?daddr=${la},${lo}&dirflg=w`,
    google: `https://www.google.com/maps/dir/?api=1&destination=${la},${lo}&travelmode=walking`,
  };
}

/** Unknown, negative, non-finite, or rounds-to-0 walk times return null (never "0 min"). */
export function validWalkMinutes(walkMin?: number | null): number | null {
  if (walkMin == null || typeof walkMin !== 'number' || !Number.isFinite(walkMin) || walkMin <= 0) return null;
  const rounded = Math.round(walkMin);
  return rounded >= 1 ? rounded : null;
}

/** Trim empty values, deduplicate, and preserve existing order. */
export function normalizeTransitLines(lines?: string[] | null): string[] {
  if (!Array.isArray(lines)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of lines) {
    const v = String(raw ?? '').trim();
    if (!v || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

export function directionsProviderForOS(os: string = runtimeOS()): DirectionsProvider {
  return os === 'ios' ? 'apple_maps' : 'google_maps';
}

export function directionsProviderLabel(os: string = runtimeOS()): string {
  return os === 'ios' ? 'Apple Maps' : 'Google Maps';
}

export function directionsHelperCaption(validCoords: boolean, os: string = runtimeOS()): string {
  if (!validCoords) return 'Directions unavailable';
  return `Opens in ${directionsProviderLabel(os)}`;
}

export function pinCardSurface(desktop: boolean, os: string = runtimeOS()): PinCardSurface {
  if (os === 'ios') return 'ios';
  if (os === 'android') return 'android';
  return desktop ? 'desktop_web' : 'mobile_web';
}

export function formatPinAccessibleLabel(poi: PinCardPoi): string {
  const meta = getPinCardCategoryMeta(poi.glyph);
  const title = (poi.name || '').trim() || meta.name;
  const mins = validWalkMinutes(poi.walkMin);
  const lines = normalizeTransitLines(poi.lines);
  let label = `${title}, ${meta.name}`;
  if (mins != null) label += `, ${mins} minute walk from this listing`;
  if (lines.length === 1) label += `, line ${lines[0]}`;
  else if (lines.length > 1) label += `, lines ${lines.join(', ')}`;
  return label;
}

export function formatLinesGroupA11y(glyph: MapPinGlyphKey, lines: string[]): string {
  if (!lines.length) return '';
  if (glyph === 'bus') return `Bus route ${lines.join(', ')}`;
  return lines.length === 1 ? `Line ${lines[0]}` : `Lines ${lines.join(', ')}`;
}

export interface DesktopPopoverPlacement {
  side: 'above' | 'below' | 'right' | 'left';
  left: number;
  top: number;
  arrowOffset: number;
}

/**
 * Exact desktop 320px popover placement algorithm from PIN-CARD-SPEC.md §5:
 * 30px from pin center (18px selected-ring radius + 4px gap + 10px arrow).
 * Prefers above, then below, then right, then left. Clamps 12px from edges and
 * keeps arrow center >= 24px from corners. Avoids hero/listing pin when alternate fits.
 */
export function computeDesktopPopoverPosition(opts: {
  anchorX: number;
  anchorY: number;
  popoverWidth?: number;
  popoverHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  headerHeight?: number;
  heroRect?: { x: number; y: number; w: number; h: number } | null;
}): DesktopPopoverPlacement {
  const {
    anchorX,
    anchorY,
    popoverWidth = 320,
    popoverHeight,
    viewportWidth,
    viewportHeight,
    headerHeight = 64,
    heroRect = null,
  } = opts;
  const DIST = 30; // 18px ring radius + 4px gap + 10px arrow
  const MARGIN = 12;
  const ARROW_MIN = 24;

  const clampedLeft = Math.max(MARGIN, Math.min(viewportWidth - popoverWidth - MARGIN, Math.round(anchorX - popoverWidth / 2)));
  const horizArrow = Math.max(ARROW_MIN, Math.min(popoverWidth - ARROW_MIN, Math.round(anchorX - clampedLeft)));

  const aboveTop = Math.round(anchorY - DIST - popoverHeight);
  const belowTop = Math.round(anchorY + DIST);
  const fitsAbove = aboveTop >= headerHeight + MARGIN;
  const fitsBelow = belowTop + popoverHeight <= viewportHeight - MARGIN;

  const hitsHero = (left: number, top: number) => {
    if (!heroRect) return false;
    return !(
      left + popoverWidth <= heroRect.x ||
      heroRect.x + heroRect.w <= left ||
      top + popoverHeight <= heroRect.y ||
      heroRect.y + heroRect.h <= top
    );
  };

  if (fitsAbove && (!hitsHero(clampedLeft, aboveTop) || !fitsBelow || hitsHero(clampedLeft, belowTop))) {
    return { side: 'above', left: clampedLeft, top: aboveTop, arrowOffset: horizArrow };
  }
  if (fitsBelow) {
    return { side: 'below', left: clampedLeft, top: belowTop, arrowOffset: horizArrow };
  }

  const clampedTop = Math.max(headerHeight + MARGIN, Math.min(viewportHeight - popoverHeight - MARGIN, Math.round(anchorY - popoverHeight / 2)));
  const vertArrow = Math.max(ARROW_MIN, Math.min(popoverHeight - ARROW_MIN, Math.round(anchorY - clampedTop)));
  const rightLeft = Math.round(anchorX + DIST);
  const leftLeft = Math.round(anchorX - DIST - popoverWidth);

  if (rightLeft + popoverWidth <= viewportWidth - MARGIN) {
    return { side: 'right', left: rightLeft, top: clampedTop, arrowOffset: vertArrow };
  }
  if (leftLeft >= MARGIN) {
    return { side: 'left', left: leftLeft, top: clampedTop, arrowOffset: vertArrow };
  }

  // Fallback: clamp above or below inside viewport
  return {
    side: anchorY > viewportHeight / 2 ? 'above' : 'below',
    left: clampedLeft,
    top: Math.max(headerHeight + MARGIN, Math.min(viewportHeight - popoverHeight - MARGIN, anchorY > viewportHeight / 2 ? aboveTop : belowTop)),
    arrowOffset: horizArrow,
  };
}

/** Analytics events from PIN-CARD-SPEC.md §10 (never blocks UX, never includes user location). */
export function trackPinCardOpen(opts: {
  poi: PinCardPoi;
  map: PinCardMapKind;
  desktop: boolean;
}) {
  try {
    trackDemandEvent({
      event_type: 'pin_card_open',
      listing_id: opts.poi.listingId || undefined,
      filter_data: {
        category: opts.poi.glyph,
        map: opts.map,
        surface: pinCardSurface(opts.desktop),
        poi_id: opts.poi.id,
        has_walk_time: validWalkMinutes(opts.poi.walkMin) != null,
      },
    });
  } catch { /* analytics never blocks */ }
}

export function trackPinCardDirectionsTap(opts: {
  poi: PinCardPoi;
  map: PinCardMapKind;
  desktop: boolean;
}) {
  try {
    trackDemandEvent({
      event_type: 'pin_card_directions_tap',
      listing_id: opts.poi.listingId || undefined,
      filter_data: {
        category: opts.poi.glyph,
        map: opts.map,
        surface: pinCardSurface(opts.desktop),
        poi_id: opts.poi.id,
        has_walk_time: validWalkMinutes(opts.poi.walkMin) != null,
        provider: directionsProviderForOS(),
      },
    });
  } catch { /* analytics never blocks */ }
}

/** Native deep-link launch with exact §7 fallback chain. */
export async function openDirectionsNative(lat: number, lng: number): Promise<{ ok: boolean; error?: string }> {
  const urls = buildDirectionsUrls(lat, lng);
  if (!urls) return { ok: false, error: 'Directions unavailable' };
  const { Linking, Platform } = require('react-native');
  if (Platform.OS === 'ios') {
    try {
      await Linking.openURL(urls.apple);
      return { ok: true };
    } catch { /* fall through to Google Maps HTTPS */ }
  }
  try {
    await Linking.openURL(urls.google);
    return { ok: true };
  } catch { /* fall through to in-app WebBrowser */ }
  try {
    const WebBrowser = require('expo-web-browser');
    await WebBrowser.openBrowserAsync(urls.google);
    return { ok: true };
  } catch {
    return { ok: false, error: "Couldn't open Maps. Try again." };
  }
}
