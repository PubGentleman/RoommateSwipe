import { placesAutocomplete, placeDetails } from '../lib/placesProxy';
import { NYC_BOUNDS, isNycZip } from './nycAddress';

export interface TransitStop {
  name: string;
  type: 'subway' | 'bus' | 'train' | 'tram' | 'ferry' | 'other';
  distanceMiles: number;
}

const GOOGLE_API_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || '';

/**
 * Free geocoder first (OpenStreetMap Nominatim, no key). Before Dec 7 2026 this only called Google and returned null when the key was not in the
 * build, so listings saved without coordinates and the transit lookup never ran. Google stays as a last resort only when a key is configured.
 */
// Bounding check slightly padded around NYC_BOUNDS to reject bogus matches in eastern Long Island / upstate NY.
export function isWithinNycBounds(pt: { lat: number; lng: number }): boolean {
  const pad = 0.03;
  return (
    Number.isFinite(pt.lat) &&
    Number.isFinite(pt.lng) &&
    pt.lat >= NYC_BOUNDS.south - pad &&
    pt.lat <= NYC_BOUNDS.north + pad &&
    pt.lng >= NYC_BOUNDS.west - pad &&
    pt.lng <= NYC_BOUNDS.east + pad
  );
}

export function isNycGeocodeQuery(address: string, city: string, state: string): boolean {
  const joined = [address, city, state].join(' ');
  const zipMatch = joined.match(/\b(\d{5})\b/);
  if (zipMatch && isNycZip(zipMatch[1])) return true;
  return /\b(new york|nyc|manhattan|brooklyn|queens|bronx|staten island|astoria|long island city|flushing|harlem|williamsburg|bushwick|crown heights|park slope)\b/i.test(joined);
}

export async function geocodeAddress(
  address: string,
  city: string,
  state: string
): Promise<{ lat: number; lng: number } | null> {
  const full = [address, city, state].map((x) => (x || '').trim()).filter(Boolean).join(', ');
  if (!full) return null;
  const expectNyc = isNycGeocodeQuery(address, city, state);
  const accept = (pt: { lat: number; lng: number } | null): { lat: number; lng: number } | null => {
    if (!pt || !Number.isFinite(pt.lat) || !Number.isFinite(pt.lng)) return null;
    if (expectNyc && !isWithinNycBounds(pt)) return null;
    return pt;
  };
  // Try Nominatim first (free, no key). For NYC queries, bound the search to NYC_BOUNDS and reject out-of-bounds matches
  // so an ambiguous typed street (e.g. "123 Test Street, Astoria, Queens NY 11102") never silently lands in eastern Long Island.
  try {
    const viewbox = expectNyc
      ? `&viewbox=${NYC_BOUNDS.west},${NYC_BOUNDS.north},${NYC_BOUNDS.east},${NYC_BOUNDS.south}&bounded=1`
      : '';
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&addressdetails=1${viewbox}&q=${encodeURIComponent(full)}`, {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const rows = await res.json();
      const r = Array.isArray(rows) ? rows[0] : null;
      const lat = r ? parseFloat(r.lat) : NaN;
      const lng = r ? parseFloat(r.lon) : NaN;
      const pt = accept({ lat, lng });
      if (pt) return pt;
    }
  } catch { /* fall through */ }
  // Second try: Google through the server-side places-proxy (Google key stays in Supabase secrets). Signed-in users only; returns null otherwise.
  try {
    const hits = await placesAutocomplete(full);
    if (hits.length > 0) {
      const d = await placeDetails(hits[0].placeId);
      if (d && d.lat !== null && d.lng !== null) {
        const pt = accept({ lat: d.lat, lng: d.lng });
        if (pt) return pt;
      }
    }
  } catch { /* fall through */ }
  if (!GOOGLE_API_KEY) return null;
  try {
    const res = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(full)}&key=${GOOGLE_API_KEY}`);
    const data = await res.json();
    if (data.status === 'OK' && data.results.length > 0) {
      const loc = data.results[0].geometry.location;
      const pt = accept({ lat: loc.lat, lng: loc.lng });
      if (pt) return pt;
    }
  } catch { /* none */ }
  return null;
}

export async function fetchNearbyTransit(
  lat: number,
  lng: number
): Promise<TransitStop[]> {
  const radius = 1000;
  const stops: TransitStop[] = [];
  const seen = new Set<string>();

  try {
    const query = `
      [out:json][timeout:10];
      (
        node["railway"="station"](around:${radius},${lat},${lng});
        node["railway"="subway_entrance"](around:${radius},${lat},${lng});
        node["railway"="halt"](around:${radius},${lat},${lng});
        node["public_transport"="station"](around:${radius},${lat},${lng});
        node["public_transport"="stop_position"]["subway"="yes"](around:${radius},${lat},${lng});
        node["highway"="bus_stop"](around:${radius},${lat},${lng});
        node["amenity"="bus_station"](around:${radius},${lat},${lng});
        node["railway"="tram_stop"](around:${radius},${lat},${lng});
        node["amenity"="ferry_terminal"](around:${radius},${lat},${lng});
      );
      out body;
    `;

    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(query)}`,
    });

    if (!res.ok) {
      console.warn('Overpass API error:', res.status);
      return [];
    }

    const data = await res.json();

    for (const element of data.elements || []) {
      const name = element.tags?.name;
      if (!name || seen.has(name)) continue;
      seen.add(name);

      const type = mapOsmTagsToTransitType(element.tags);
      const distanceMiles = haversineDistance(lat, lng, element.lat, element.lon);

      stops.push({
        name,
        type,
        distanceMiles: Math.round(distanceMiles * 10) / 10,
      });
    }
  } catch (err) {
    console.warn('Transit fetch failed:', err);
  }

  return stops.sort((a, b) => a.distanceMiles - b.distanceMiles).slice(0, 5);
}

function mapOsmTagsToTransitType(tags: Record<string, string>): TransitStop['type'] {
  if (tags.railway === 'station' || tags.railway === 'subway_entrance' || tags.station === 'subway') return 'subway';
  if (tags.railway === 'tram_stop') return 'tram';
  if (tags.railway === 'halt' || tags.station === 'light_rail') return 'train';
  if (tags.amenity === 'ferry_terminal') return 'ferry';
  if (tags.highway === 'bus_stop' || tags.amenity === 'bus_station') return 'bus';
  if (tags.public_transport === 'station') {
    if (tags.subway === 'yes' || tags.station === 'subway') return 'subway';
    if (tags.train === 'yes') return 'train';
    return 'other';
  }
  return 'other';
}

function haversineDistance(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 3958.8;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
