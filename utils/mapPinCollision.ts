/**
 * Raster-overlay collision, priority, zoom, and label placement engine
 * implementing Designer's 04-map-pins/MAP-PINS-SPEC.md §4–§6 verbatim.
 *
 * Used by:
 * - components/listingDetail/LocationMiniMap.tsx (all 4 surfaces)
 * - components/web/WebGoogleMap.tsx (Places map POI overlay at z15+ around selected listing)
 */
import { MAP_PIN_TIERS, getPinLabelColor, type MapPinGlyphKey } from '../constants/mapPinSpec';

export interface RectBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CollisionPinInput {
  id: string;
  glyph: MapPinGlyphKey;
  x: number;
  y: number;
  name: string;
  walkMin?: number | null;
  selected?: boolean;
}

export interface PlacedPinResult {
  id: string;
  glyph: MapPinGlyphKey;
  x: number;
  y: number;
  name: string;
  walkTail: string;
  labelColor: string;
  selected: boolean;
  priority: number;
  label: {
    side: 'right' | 'left';
    x: number;
    y: number;
    w: number;
    h: number;
  } | null;
}

export const MINI_PIN_SIZE = 28;
export const MINI_PIN_HALF = 14;
export const PIN_PADDING = 2;
export const LABEL_GAP = 2;
export const LABEL_HEIGHT = 20;

function boxesHit(a: RectBox, b: RectBox, pad = PIN_PADDING): boolean {
  return !(
    a.x + a.w + pad <= b.x ||
    b.x + b.w + pad <= a.x ||
    a.y + a.h + pad <= b.y ||
    b.y + b.h + pad <= a.y
  );
}

/** Conservative Inter 14px width estimate (+ 4px halo allowance). */
export function estimateLabelWidth(name: string, walkTail: string): number {
  const nameW = name.length * 7.8;
  const tailW = walkTail.length * 7.2;
  return Math.min(220, Math.ceil(nameW + tailW + 8));
}

export function formatWalkTail(walkMin?: number | null): string {
  if (walkMin == null || !Number.isFinite(walkMin)) return '';
  return ' · ' + Math.max(1, Math.round(walkMin)) + ' min walk';
}

export function runMapPinCollision(opts: {
  pins: CollisionPinInput[];
  zoom: number;
  width: number;
  height: number;
  reservedBoxes?: RectBox[];
}): PlacedPinResult[] {
  const { pins, zoom, width, height, reservedBoxes = [] } = opts;
  if (width <= 0 || height <= 0) return [];

  const placedBoxes: RectBox[] = reservedBoxes.map((b) => ({ ...b }));

  const candidates = pins
    .map((p) => {
      const rule = MAP_PIN_TIERS[p.glyph] || MAP_PIN_TIERS.fallback;
      const priority = p.selected ? 1 : rule.priority;
      return { p, rule, priority };
    })
    .filter(({ p, rule }) => {
      // Selected pins always show; others require zoom >= pinMinZoom
      if (!p.selected && zoom < rule.pinMinZoom) return false;
      // Never draw pins partly outside the map edge
      if (p.x < MINI_PIN_HALF || p.x > width - MINI_PIN_HALF || p.y < MINI_PIN_HALF || p.y > height - MINI_PIN_HALF) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      const wa = a.p.walkMin ?? 999;
      const wb = b.p.walkMin ?? 999;
      return wa - wb;
    });

  // Pass 1: place pins by priority (labels never push a pin away)
  const placedPins: { item: (typeof candidates)[number]; pinBox: RectBox }[] = [];
  for (const item of candidates) {
    const { p } = item;
    const pinBox: RectBox = {
      x: p.x - MINI_PIN_HALF,
      y: p.y - MINI_PIN_HALF,
      w: MINI_PIN_SIZE,
      h: MINI_PIN_SIZE,
    };
    if (!p.selected && placedBoxes.some((b) => boxesHit(pinBox, b, PIN_PADDING))) {
      continue;
    }
    placedBoxes.push(pinBox);
    placedPins.push({ item, pinBox });
  }

  // Pass 2: place labels (right first, then left, else hide label and keep pin)
  const results: PlacedPinResult[] = [];
  for (const { item } of placedPins) {
    const { p, rule, priority } = item;
    const walkTail = formatWalkTail(p.walkMin);
    const labelColor = getPinLabelColor(p.glyph);
    let label: PlacedPinResult['label'] = null;

    const showLabel = !!p.name && (!!p.selected || zoom >= rule.labelMinZoom);
    if (showLabel) {
      const lw = estimateLabelWidth(p.name, walkTail);
      const ly = Math.round(p.y - LABEL_HEIGHT / 2);
      const rightBox: RectBox = { x: Math.round(p.x + MINI_PIN_HALF + LABEL_GAP), y: ly, w: lw, h: LABEL_HEIGHT };
      const leftBox: RectBox = { x: Math.round(p.x - MINI_PIN_HALF - LABEL_GAP - lw), y: ly, w: lw, h: LABEL_HEIGHT };

      const fits = (box: RectBox) =>
        box.x >= 4 &&
        box.x + box.w <= width - 4 &&
        box.y >= 4 &&
        box.y + box.h <= height - 4 &&
        !placedBoxes.some((b) => boxesHit(box, b, PIN_PADDING));

      if (fits(rightBox)) {
        placedBoxes.push(rightBox);
        label = { side: 'right', ...rightBox };
      } else if (fits(leftBox)) {
        placedBoxes.push(leftBox);
        label = { side: 'left', ...leftBox };
      }
    }

    results.push({
      id: p.id,
      glyph: p.glyph,
      x: p.x,
      y: p.y,
      name: p.name,
      walkTail,
      labelColor,
      selected: !!p.selected,
      priority,
      label,
    });
  }

  return results;
}
