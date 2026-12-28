/**
 * Scopes the listing feed to one city area (e.g. a NYC borough) when the search text is exactly that area's name.
 * Driven by constants/cityAreas.ts, so new cities work without changes here.
 */
import { CITY_MARKETS, type CityAreaConfig, type CityMarketConfig } from '../constants/cityAreas';
import { NEIGHBORHOODS } from './locationData';

const norm = (v: unknown) => String(v ?? '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

function areaNames(a: CityAreaConfig): string[] {
  return [a.name, a.slug, ...(a.aliases || [])].map(norm);
}

export type CityAreaMatch = { market: CityMarketConfig; area: CityAreaConfig };

export function cityAreaForSearch(query: string | null | undefined): CityAreaMatch | null {
  const q = norm(String(query ?? '').split(',')[0]);
  if (!q) return null;
  for (const market of Object.values(CITY_MARKETS)) {
    if (!market.active) continue;
    const area = market.areas.find((a) => areaNames(a).includes(q));
    if (area) return { market, area };
  }
  return null;
}

type Index = { names: Array<{ name: string; slug: string }>; points: Array<{ lat: number; lng: number; slug: string }> };
const cache = new Map<string, Index>();

function indexFor(market: CityMarketConfig): Index {
  const hit = cache.get(market.citySlug);
  if (hit) return hit;
  const names: Index['names'] = [];
  const points: Index['points'] = [];
  for (const a of market.areas) {
    for (const n of [...areaNames(a), ...a.neighborhoods, ...(a.matchNeighborhoods || [])]) names.push({ name: norm(n), slug: a.slug });
    for (const s of a.nearbySpots) points.push({ lat: s.lat, lng: s.lng, slug: a.slug });
    points.push({ lat: a.center.lat, lng: a.center.lng, slug: a.slug });
  }
  for (const n of Object.values(NEIGHBORHOODS)) {
    if (n.city !== market.listingCity || !n.borough) continue;
    const a = market.areas.find((x) => areaNames(x).includes(norm(n.borough)));
    if (!a) continue;
    names.push({ name: norm(n.name), slug: a.slug });
    points.push({ lat: n.coordinates.lat, lng: n.coordinates.lng, slug: a.slug });
  }
  // Longest names first so "East Williamsburg" wins over "Williamsburg".
  names.sort((x, y) => y.name.length - x.name.length);
  const idx = { names, points };
  cache.set(market.citySlug, idx);
  return idx;
}

function slugInText(idx: Index, text: unknown): string | null {
  const t = norm(text);
  if (!t) return null;
  const padded = ` ${t} `;
  for (const n of idx.names) if (n.name && padded.includes(` ${n.name} `)) return n.slug;
  return null;
}

export type CityAreaListing = {
  neighborhood?: string | null;
  city?: string | null;
  address?: string | null;
  title?: string | null;
  lat?: number | null;
  lng?: number | null;
  coordinates?: { lat?: number; lng?: number } | null;
};

/** Which area a listing belongs to, or null when it can't be told. */
export function listingCityAreaSlug(market: CityMarketConfig, l: CityAreaListing): string | null {
  const idx = indexFor(market);
  const byHood = slugInText(idx, l.neighborhood);
  if (byHood) return byHood;
  const city = norm(String(l.city ?? '').split(',')[0]);
  const byCity = market.areas.find((a) => areaNames(a).includes(city));
  if (byCity) return byCity.slug;
  const zip = String(l.address ?? '').match(/\b(\d{5})\b/);
  if (zip) {
    const z = Number(zip[1]);
    const byZip = market.areas.find((a) => (a.zipRanges || []).some(([lo, hi]) => z >= lo && z <= hi));
    if (byZip) return byZip.slug;
  }
  const byAddress = slugInText(idx, l.address);
  if (byAddress) return byAddress;
  const lat = Number(l.lat ?? l.coordinates?.lat);
  const lng = Number(l.lng ?? l.coordinates?.lng);
  if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
    let best: { d: number; slug: string } | null = null;
    for (const p of idx.points) {
      const d = (p.lat - lat) ** 2 + ((p.lng - lng) * 0.76) ** 2;
      if (!best || d < best.d) best = { d, slug: p.slug };
    }
    // About 6 km: farther than that is outside the mapped areas.
    if (best && best.d < 0.055 ** 2) return best.slug;
  }
  return slugInText(idx, l.title);
}

export function listingInCityArea(match: CityAreaMatch, l: CityAreaListing): boolean {
  return listingCityAreaSlug(match.market, l) === match.area.slug;
}

/** True when the listing text contains one of the known alternate spellings of the searched neighborhood. */
export function matchesNeighborhoodAlias(query: string, text: unknown): boolean {
  const q = norm(query);
  if (!q) return false;
  const t = ` ${norm(text)} `;
  for (const market of Object.values(CITY_MARKETS)) {
    for (const a of market.areas) {
      for (const [hood, alts] of Object.entries(a.neighborhoodAliases || {})) {
        if (norm(hood) !== q) continue;
        return [hood, ...alts].some((x) => t.includes(` ${norm(x)} `));
      }
    }
  }
  return false;
}
