/**
 * Citi Bike search (Dec 29 2026, Errol). Shared by mobile web, desktop web, native iOS and native Android.
 * "citi bike", "citibike", "bike share" (and "citi bikes", "bike sharing", "bikeshare") show listings within a
 * 5-minute walk of a Citi Bike dock, closest first. Docks come from the same public GBFS station_information feed
 * the "CitiBike · X min walk" row and Area Spotlight use (services/citiBikeService.ts), loaded only for these queries.
 * Walk minutes use Area Spotlight's formula (80 m/min straight-line). No database changes.
 */
import { loadCitiBikeStations, type CitiBikeStation } from '../services/citiBikeService';
import { transitSearchWalkMinutes, type TransitSearchListing } from './transitSearch';

export const CITI_BIKE_SEARCH_MAX_WALK_MIN = 5;

export interface CitiBikeQuery { kind: 'citibike'; label: string }
export interface CitiBikeSearchHit { walkMin: number; meters: number; dock: string }

export function parseCitiBikeQuery(raw: string | null | undefined): CitiBikeQuery | null {
  const q = String(raw ?? '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  if (!q) return null;
  if (/^(citi ?bikes?|bike ?shar(e|es|ing)|bike share stations?|citi ?bike stations?|citi ?bike docks?)$/.test(q)) {
    return { kind: 'citibike', label: 'Citi Bike' };
  }
  return null;
}

let stations: CitiBikeStation[] | null = null;
export function loadedCitiBikeStations(): CitiBikeStation[] | null { return stations; }
export function setCitiBikeStationsForTest(s: CitiBikeStation[] | null) { stations = s; }

export async function loadCitiBikeStationsForSearch(): Promise<CitiBikeStation[] | null> {
  if (stations) return stations;
  const s = await loadCitiBikeStations();
  if (s && s.length) stations = s;
  return stations;
}

function coords(l: TransitSearchListing): { lat: number; lng: number } | null {
  const c: any = l.coordinates;
  const lat = Number(l.lat ?? l.latitude ?? c?.lat ?? c?.latitude);
  const lng = Number(l.lng ?? l.longitude ?? c?.lng ?? c?.longitude);
  if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) return { lat, lng };
  return null;
}

function metersBetween(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLng = (bLng - aLng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function citiBikeSearchMatch(listing: TransitSearchListing, docks: CitiBikeStation[] | null = stations, maxWalk = CITI_BIKE_SEARCH_MAX_WALK_MIN): CitiBikeSearchHit | null {
  const p = coords(listing);
  if (!p || !docks || !docks.length) return null;
  let best: CitiBikeStation | null = null;
  let bestM = Infinity;
  for (const d of docks) {
    if (Math.abs(d.lat - p.lat) > 0.01 || Math.abs(d.lng - p.lng) > 0.013) continue;
    const m = metersBetween(p.lat, p.lng, d.lat, d.lng);
    if (m < bestM) { bestM = m; best = d; }
  }
  if (!best) return null;
  const walk = transitSearchWalkMinutes(bestM);
  return walk <= maxWalk ? { walkMin: walk, meters: bestM, dock: best.name } : null;
}

export function applyCitiBikeSearch<T extends TransitSearchListing>(list: T[], docks: CitiBikeStation[] | null = stations): T[] {
  const hits: Array<{ item: T; m: number; idx: number }> = [];
  list.forEach((item, idx) => {
    const h = citiBikeSearchMatch(item, docks);
    if (h) hits.push({ item, m: h.meters, idx });
  });
  hits.sort((a, b) => a.m - b.m || a.idx - b.idx);
  return hits.map((h) => h.item);
}
