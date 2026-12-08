/**
 * Transit on apartments: what a listing card shows, and the transit part of apartment fit.
 * Pure functions (no network). Commute times are estimates from the free MTA GTFS data (utils/subwayCommute.ts).
 *
 * APARTMENT FIT WEIGHTS (Errol-approved Dec 7 2026, 9:53 PM ET). Transit is worth up to 25 of 100 points:
 *   commute to work   15  full when commute <= 0.6 x max, linear down to 7 at max, linear down to 0 at max + 15 min
 *   preferred lines    7  full if a station on a preferred line is within the max walk; 3.5 if only other lines are within the max walk
 *   walk to a station  3  full within the max walk, losing 0.3 per extra minute
 * A question the renter has not answered is neutral: its points are removed from the 25 and the old fit factors
 * (budget, location, amenities, quality, freshness) are rescaled to fill the rest, so the total always stays 0-100.
 */
import { SUBWAY_NODES } from '../constants/subwayGraph';
import { estimateCommute, inSubwayArea, nearestStations, stationLines, walkMinutes, type LatLng, type CommuteEstimate } from './subwayCommute';
import { getCoordinatesFromNeighborhood } from './locationData';
import { getTransitLinesForListing, parseTransitLines, type ParsedTransitLine } from './transitLineParser';

export const DEFAULT_MAX_WALK_MIN = 15;
export const TRANSIT_POINTS = { commute: 15, lines: 7, walk: 3 } as const;

export interface ListingPoint { lat: number; lng: number; approx: boolean }

/** Listing coordinates, else the neighborhood's centre (flagged approximate). */
export function listingPoint(l: { lat?: number | null; lng?: number | null; coordinates?: any; neighborhood?: string | null }): ListingPoint | null {
  const lat = Number(l.lat ?? l.coordinates?.lat ?? l.coordinates?.latitude);
  const lng = Number(l.lng ?? l.coordinates?.lng ?? l.coordinates?.longitude);
  if (Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0) return { lat, lng, approx: false };
  const c = l.neighborhood ? getCoordinatesFromNeighborhood(l.neighborhood) : null;
  return c ? { lat: c.lat, lng: c.lng, approx: true } : null;
}

export interface TransitPrefsLite {
  preferredLines?: string[];
  maxWalkMin?: number | null;
  maxCommuteMin?: number | null;
  dest?: LatLng | null;
}

export interface ListingTransitFit {
  commute: CommuteEstimate | null;
  /** Station within the max walk on a preferred line, if any. */
  preferredStation?: { name: string; line: string; walkMin: number };
  nearestStation?: { name: string; lines: string[]; walkMin: number };
  points: { commute?: number; lines?: number; walk?: number };
  /** Out of 25: the points available given what the renter answered. */
  maxPoints: number;
  earned: number;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function commutePoints(minutes: number, maxMin: number): number {
  if (minutes <= 0.6 * maxMin) return TRANSIT_POINTS.commute;
  if (minutes <= maxMin) return 7 + (8 * (maxMin - minutes)) / (0.4 * maxMin);
  return 7 * clamp(1 - (minutes - maxMin) / 15, 0, 1);
}

export function transitFitForListing(point: ListingPoint | null, prefs: TransitPrefsLite): ListingTransitFit {
  const out: ListingTransitFit = { commute: null, points: {}, maxPoints: 0, earned: 0 };
  if (!point) return out;
  const lines = (prefs.preferredLines || []).map((l) => l.toUpperCase());
  const maxWalk = prefs.maxWalkMin && prefs.maxWalkMin > 0 ? prefs.maxWalkMin : null;
  const near = nearestStations(point, 6, 2);
  if (near[0]) out.nearestStation = { name: near[0].name, lines: near[0].lines, walkMin: near[0].walkMin };

  if (prefs.dest && prefs.maxCommuteMin) {
    out.commute = estimateCommute(point, prefs.dest);
    out.maxPoints += TRANSIT_POINTS.commute;
    // No reasonable route (outside the subway area, or too far) scores 0 for this part.
    out.points.commute = out.commute ? commutePoints(out.commute.minutes, prefs.maxCommuteMin) : 0;
  } else if (prefs.dest) {
    out.commute = estimateCommute(point, prefs.dest);
  }
  const walkLimit = maxWalk ?? DEFAULT_MAX_WALK_MIN;
  if (lines.length) {
    out.maxPoints += TRANSIT_POINTS.lines;
    const within = near.filter((s) => s.walkMin <= walkLimit);
    let pts = 0;
    for (const s of within) {
      const hit = s.lines.find((l) => lines.includes(l));
      if (hit) { pts = TRANSIT_POINTS.lines; out.preferredStation = { name: s.name, line: hit, walkMin: s.walkMin }; break; }
    }
    if (!pts && within.length) pts = TRANSIT_POINTS.lines / 2;
    out.points.lines = pts;
  }
  if (maxWalk) {
    out.maxPoints += TRANSIT_POINTS.walk;
    const w = near[0]?.walkMin;
    out.points.walk = w === undefined ? 0 : w <= maxWalk ? TRANSIT_POINTS.walk : Math.max(0, TRANSIT_POINTS.walk - 0.3 * (w - maxWalk));
  }
  out.earned = (out.points.commute ?? 0) + (out.points.lines ?? 0) + (out.points.walk ?? 0);
  return out;
}

/** Blend the old 0-100 fit with the transit points. Unanswered transit leaves the old score untouched. */
export function blendTransit(baseTotal: number, fit: ListingTransitFit): number {
  if (fit.maxPoints <= 0) return baseTotal;
  const scaled = baseTotal * ((100 - fit.maxPoints) / 100);
  return Math.round(clamp(scaled + fit.earned, 0, 100));
}

// ---------- what a listing card shows ----------
export interface ListingTransitView {
  lines: ParsedTransitLine[];
  stop?: { name: string; walkMin: number };
  source: 'saved' | 'neighborhood';
}

/** Saved transit_info first (lines + closest stop + walk time); otherwise the neighborhood's usual lines. */
export function listingTransitView(transitInfo: any, neighborhood?: string | null): ListingTransitView | null {
  const lines = getTransitLinesForListing(transitInfo, neighborhood || undefined);
  if (!lines.length) return null;
  const stops = Array.isArray(transitInfo?.stops) ? transitInfo.stops : [];
  const withLines = stops.filter((s: any) => (s?.type || 'subway') !== 'bus');
  const first = (withLines.length ? withLines : stops)
    .slice().sort((a: any, b: any) => (a.distanceMiles ?? a.distanceMi ?? 9) - (b.distanceMiles ?? b.distanceMi ?? 9))[0];
  if (first && first.name) {
    const miles = Number(first.distanceMiles ?? first.distanceMi);
    const walk = Number.isFinite(Number(first.walkMinutes)) && Number(first.walkMinutes) > 0 ? Number(first.walkMinutes) : Number.isFinite(miles) ? Math.max(1, Math.round(miles * 20)) : undefined;
    const name = String(first.name).replace(/\s*\([^)]*\)\s*$/, '').trim();
    return { lines, stop: walk !== undefined ? { name, walkMin: walk } : undefined, source: 'saved' };
  }
  return { lines, source: stops.length ? 'saved' : 'neighborhood' };
}

/** From coordinates only (no saved stops): lines from the GTFS stations within `maxWalkMin`. */
export function listingTransitFromPoint(point: ListingPoint | null, maxWalkMin = 12): ListingTransitView | null {
  if (!point || point.approx) return null;
  const near = nearestStations(point, 4, maxWalkMin / 25 + 0.01).filter((s) => s.walkMin <= maxWalkMin);
  if (!near.length) return null;
  const uniq = [...new Set(near.flatMap((x) => x.lines))];
  const lines = parseTransitLines('', uniq);
  return { lines, stop: { name: near[0].name, walkMin: near[0].walkMin }, source: 'saved' };
}

export const stationLinesOf = (i: number) => stationLines(i);
export const stationNameOf = (i: number) => SUBWAY_NODES[i][0];
export { walkMinutes };

export interface CardTransit {
  view: ListingTransitView | null;
  commuteMin: number | null;
  commuteApprox: boolean;
  fit: ListingTransitFit;
}

/** Everything a listing card needs: lines + closest stop (saved, else from coordinates, else the neighborhood's lines), and the viewer's own commute. */
export function transitForCard(
  l: { lat?: number | null; lng?: number | null; coordinates?: any; neighborhood?: string | null; transitInfo?: any },
  my: TransitPrefsLite,
): CardTransit {
  const point = listingPoint({ ...l, neighborhood: l.neighborhood ?? null });
  const saved = listingTransitView(l.transitInfo, l.neighborhood);
  const view = saved && saved.source === 'saved' ? saved : listingTransitFromPoint(point) || saved;
  const fit = transitFitForListing(point, my);
  return { view, commuteMin: fit.commute ? fit.commute.minutes : null, commuteApprox: !!point?.approx, fit };
}

/**
 * transit_info for a listing from its coordinates, using the MTA GTFS subway stations (free, offline): the nearest stations within a 20 minute walk
 * with their lines. Same shape the phone's listing form saves, so every card and detail page reads it the same way.
 */
export function transitInfoFromPoint(point: { lat: number; lng: number } | null): any | null {
  if (!point || !inSubwayArea(point)) return null;
  const near = nearestStations(point, 6, 0.8);
  return {
    stops: near.map((st) => ({ name: st.name, type: 'subway', walkMinutes: st.walkMin, distanceMi: Math.round(st.miles * 10) / 10, lines: st.lines })),
    noTransitNearby: near.length === 0,
    source: 'mta-gtfs',
    fetchedAt: new Date().toISOString(),
  };
}
