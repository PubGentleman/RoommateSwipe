import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { mapboxStyle, miniMapWebTileFilter, mapboxTileSuffix } from '../constants/mapTileStyle';
import { MAPBOX_STYLE, mapboxTileTemplate, mapboxTileUrl } from '../utils/mapTiles';
import { MAP_PIN_PALETTE, MAP_PIN_SVGS, MAP_PIN_TIERS, PLACES_SEARCH_PLACEHOLDER, placeCategoryToGlyph } from '../constants/mapPinSpec';
import { runMapPinCollision } from '../utils/mapPinCollision';
import { osmPinHtml, clusterBubbleHtml, MAP_FIT_MAX_ZOOM, MAP_FIT_SINGLE_MAX_ZOOM } from '../components/web/WebGoogleMap';

const read = (p: string) => readFileSync(p, 'utf8');

describe('Designer UI review (Dec 29 2026)', () => {
  it('sets custom Rhome Streets style, @2x tiles, and null tile filter', () => {
    expect(mapboxStyle).toBe('rhomeapp/cax3sn6l7kjrmndag4od21acm');
    expect(MAPBOX_STYLE).toBe('rhomeapp/cax3sn6l7kjrmndag4od21acm');
    expect(miniMapWebTileFilter).toBeNull();
    expect(mapboxTileSuffix).toBe('@2x');
    expect(mapboxTileTemplate('pk.test')).toContain('/styles/v1/rhomeapp/cax3sn6l7kjrmndag4od21acm/tiles/256/{z}/{x}/{y}@2x');
    expect(mapboxTileUrl(15, 9651, 12321, 'pk.test')).toContain('/tiles/256/15/9651/12321@2x');
  });

  it('bundles all 16 pixel-snapped Designer SVGs with zero banned colors', () => {
    const keys = Object.keys(MAP_PIN_SVGS);
    expect(keys.length).toBe(16);
    expect(MAP_PIN_SVGS['hero-pi'].width).toBe(40);
    expect(MAP_PIN_SVGS['hero-pi'].height).toBe(50);
    expect(MAP_PIN_SVGS.subway.width).toBe(28);
    expect(MAP_PIN_SVGS.subway.height).toBe(28);
    for (const [k, v] of Object.entries(MAP_PIN_SVGS)) {
      expect(v.svg, k).not.toMatch(/#F08080|#FF6B6B|#1A1A2E|#FFB000|#6C5CE7/i);
    }
    expect(MAP_PIN_PALETTE.food.fill).toBe('#F6C445');
    expect(MAP_PIN_PALETTE.parks.fill).toBe('#2F7D3A');
    expect(placeCategoryToGlyph('restaurants')).toBe('food');
    expect(placeCategoryToGlyph('groceries')).toBe('grocery');
  });

  it('enforces priority tiers, zoom minimums, reserved boxes, and right->left->hide label flip', () => {
    // At z14, subway (z12) and bus (z14) show; grocery (z15) and food (z16) hide
    const z14 = runMapPinCollision({
      zoom: 14,
      width: 400,
      height: 300,
      pins: [
        { id: 'sub', glyph: 'subway', x: 100, y: 150, name: 'Bedford Av', walkMin: 5 },
        { id: 'gro', glyph: 'grocery', x: 200, y: 150, name: 'Whole Foods', walkMin: 4 },
        { id: 'food', glyph: 'food', x: 260, y: 150, name: 'Lilia', walkMin: 6 },
      ],
    });
    expect(z14.map((p) => p.id)).toEqual(['sub']);
    expect(z14[0].label).toBeNull(); // subway labels start at z15

    // At z15, subway label shows right; a pin near the right edge flips its label left
    const z15 = runMapPinCollision({
      zoom: 15,
      width: 400,
      height: 300,
      pins: [
        { id: 'sub-left', glyph: 'subway', x: 80, y: 80, name: 'Bedford Av', walkMin: 5 },
        { id: 'sub-right', glyph: 'subway', x: 375, y: 200, name: 'Lorimer St', walkMin: 6 },
      ],
    });
    const l = z15.find((p) => p.id === 'sub-left')!;
    const r = z15.find((p) => p.id === 'sub-right')!;
    expect(l.label?.side).toBe('right');
    expect(r.label?.side).toBe('left');
    expect(l.walkTail).toBe(' · 5 min walk');

    // Reserved box (hero or price pin) always wins over POI pin
    const blocked = runMapPinCollision({
      zoom: 16,
      width: 400,
      height: 300,
      reservedBoxes: [{ x: 180, y: 130, w: 60, h: 32 }],
      pins: [{ id: 'sub-hit', glyph: 'subway', x: 200, y: 145, name: 'Bedford Av', walkMin: 2 }],
    });
    expect(blocked).toHaveLength(0);
    expect(MAP_PIN_TIERS.subway.priority).toBeLessThan(MAP_PIN_TIERS.bus.priority);
    expect(MAP_PIN_TIERS.bus.priority).toBeLessThan(MAP_PIN_TIERS.citibike.priority);
  });

  it('renders D3 Places price pins (default white, selected coral #111, visited grey) and #111 clusters', () => {
    const def = osmPinHtml({ label: '$1,850' });
    expect(def).toContain('background:#FFFFFF');
    expect(def).toContain('color:#111111');
    expect(def).toContain('14px');
    expect(def).toContain('height:32px');

    const sel = osmPinHtml({ label: '$1,850', selected: true });
    expect(sel).toContain('background:#FF5A4A');
    expect(sel).toContain('color:#111111');
    expect(sel).toContain('border:2px solid #111111');
    expect(sel).toContain('scale(1.08)');

    const vis = osmPinHtml({ label: '$1,850', visited: true });
    expect(vis).toContain('background:#F2F3F5');
    expect(vis).toContain('color:#5F6368');
    expect(vis).toContain('&#10003;');

    const cl5 = clusterBubbleHtml(5);
    expect(cl5).toContain('background:#111111');
    expect(cl5).toContain('color:#FFFFFF');
    expect(cl5).toContain('width:40px');

    const cl12 = clusterBubbleHtml(12);
    expect(cl12).toContain('width:46px');
    expect(MAP_FIT_MAX_ZOOM).toBe(15);
    expect(MAP_FIT_SINGLE_MAX_ZOOM).toBe(14);
  });

  it('applies Drift and Native fixes across all 4 surfaces', () => {
    const ab = read('components/ApartmentCardActionBar.tsx');
    expect(ab).not.toContain('#FFF7E6');
    expect(ab).not.toContain('#FFB000');
    expect(ab).toContain("const superStarColor = '#FF5A4A'");

    const imv = read('components/InteractiveMapView.tsx');
    expect(imv).not.toContain('#1a1a2e');
    expect(imv).not.toContain('108,92,231');
    expect(imv).not.toContain("chip.style.color='#fff'");

    const exp = read('screens/web/WebExploreScreen.tsx');
    expect(exp).toContain('signed-out-mobile-search');
    // DES-66: the signed-out desktop Sign in moved into the shared Places header row.
    expect(exp).toContain('<DiscoverHeaderRow');
    expect(read('components/web/DiscoverPlacesLayout.tsx')).toContain('desktop-header-signin');
    expect(exp).toContain('No places match');
    expect(exp).not.toContain("whole ? 'Request a tour'");
    expect(PLACES_SEARCH_PLACEHOLDER).toBe('Neighborhood, address, or filters like “under 2k”');
  });
});

import {
  buildDirectionsUrls,
  computeDesktopPopoverPosition,
  directionsHelperCaption,
  formatPinAccessibleLabel,
  normalizeTransitLines,
  validWalkMinutes,
} from '../utils/pinInfoCard';

describe('Designer 06 Pin info card (Dec 29 2026)', () => {
  it('builds exact walking-mode deep links with 6 decimal places and rejects invalid coords', () => {
    const urls = buildDirectionsUrls(40.7173, -73.95687);
    expect(urls).toEqual({
      apple: 'maps://?daddr=40.717300,-73.956870&dirflg=w',
      google: 'https://www.google.com/maps/dir/?api=1&destination=40.717300,-73.956870&travelmode=walking',
    });
    expect(buildDirectionsUrls(NaN, -73.9)).toBeNull();
    expect(buildDirectionsUrls(95, -73.9)).toBeNull();
    expect(buildDirectionsUrls(0, 0)).toBeNull();
    expect(directionsHelperCaption(true, 'ios')).toBe('Opens in Apple Maps');
    expect(directionsHelperCaption(true, 'android')).toBe('Opens in Google Maps');
    expect(directionsHelperCaption(true, 'web')).toBe('Opens in Google Maps');
    expect(directionsHelperCaption(false, 'ios')).toBe('Directions unavailable');
  });

  it('hides unknown or 0-minute walk times and normalizes transit line badges', () => {
    expect(validWalkMinutes(null)).toBeNull();
    expect(validWalkMinutes(undefined)).toBeNull();
    expect(validWalkMinutes(0)).toBeNull();
    expect(validWalkMinutes(-3)).toBeNull();
    expect(validWalkMinutes(0.3)).toBeNull();
    expect(validWalkMinutes(5.2)).toBe(5);
    expect(normalizeTransitLines([' J ', '', 'M', 'J', 'Z'])).toEqual(['J', 'M', 'Z']);
    expect(formatPinAccessibleLabel({
      id: 's1', name: 'Marcy Av', glyph: 'subway', lat: 40.708, lng: -73.957, walkMin: 8, lines: ['J', 'M'],
    })).toBe('Marcy Av, Subway, 8 minute walk from this listing, lines J, M');
  });

  it('positions desktop 320px popover above/below/right/left with hero avoidance and edge clamping', () => {
    const above = computeDesktopPopoverPosition({
      anchorX: 600, anchorY: 500, popoverHeight: 180, viewportWidth: 1280, viewportHeight: 800,
    });
    expect(above.side).toBe('above');
    expect(above.top).toBe(500 - 30 - 180);

    // Near top header -> flips below
    const below = computeDesktopPopoverPosition({
      anchorX: 600, anchorY: 120, popoverHeight: 180, viewportWidth: 1280, viewportHeight: 800,
    });
    expect(below.side).toBe('below');
    expect(below.top).toBe(120 + 30);

    // Above would cover hero pin -> flips below to clear hero
    const avoidsHero = computeDesktopPopoverPosition({
      anchorX: 600, anchorY: 420, popoverHeight: 180, viewportWidth: 1280, viewportHeight: 800,
      heroRect: { x: 580, y: 260, w: 40, h: 50 },
    });
    expect(avoidsHero.side).toBe('below');
  });

  it('loads Plus Jakarta Sans & Inter fonts on native and wires analytics events', () => {
    const app = read('App.tsx');
    expect(app).toContain('PlusJakartaSans-Bold');
    expect(app).toContain('Inter-Regular');
    expect(app).toContain('Inter-SemiBold');
    expect(app).toContain('Inter-Bold');
    const util = read('utils/pinInfoCard.ts');
    expect(util).toContain("'pin_card_open'");
    expect(util).toContain("'pin_card_directions_tap'");
  });
});
