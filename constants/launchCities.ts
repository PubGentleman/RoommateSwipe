/**
 * Launch-city configuration for geolocation-based browsing (geo-city-browsing-1222).
 *
 * City-agnostic on purpose: browsing defaults to the renter's own city only when that city is in
 * ACTIVE_LAUNCH_CITIES. To open a new city later, add its name here (it must match a name in METRO_AREAS
 * or whatever reverse geocoding returns) and people located there land in their own city automatically.
 *
 * This only affects BROWSING. Where hosts may list stays NYC-only (utils/nycAddress.ts) and is not touched here.
 */

/** Cities where Rhome is live. Beta: NYC only. */
export const ACTIVE_LAUNCH_CITIES: readonly string[] = ['New York'];

/** Shown when the renter is outside every active launch city, or location is denied / unavailable / times out. */
export const DEFAULT_FALLBACK_CITY = 'New York';

/** Borough and nickname aliases that mean the same launch city. Keys are lower-case. */
export const CITY_ALIASES: Record<string, string> = {
  'new york': 'New York',
  'new york city': 'New York',
  nyc: 'New York',
  manhattan: 'New York',
  brooklyn: 'New York',
  queens: 'New York',
  bronx: 'New York',
  'the bronx': 'New York',
  'staten island': 'New York',
  'miami beach': 'Miami',
  'washington': 'Washington DC',
  'washington dc': 'Washington DC',
  'washington d.c.': 'Washington DC',
  'district of columbia': 'Washington DC',
  'san fran': 'San Francisco',
  sf: 'San Francisco',
  philly: 'Philadelphia',
  la: 'Los Angeles',
};

type Box = { minLat: number; maxLat: number; minLng: number; maxLng: number };

export interface MetroArea {
  city: string;
  boxes: Box[];
}

const box = (minLat: number, maxLat: number, minLng: number, maxLng: number): Box => ({ minLat, maxLat, minLng, maxLng });

/**
 * Coarse bounding boxes for major US metros, so a position resolves to a city instantly with no paid API call.
 * Boxes are checked in order; NYC is split by borough so no box spills far into New Jersey.
 */
export const METRO_AREAS: MetroArea[] = [
  {
    city: 'New York',
    boxes: [
      box(40.680, 40.882, -74.025, -73.905), // Manhattan (+ nearby Bronx edge is fine)
      box(40.785, 40.916, -73.935, -73.748), // Bronx
      box(40.570, 40.740, -74.045, -73.833), // Brooklyn
      box(40.540, 40.802, -73.963, -73.700), // Queens
      box(40.495, 40.652, -74.260, -74.050), // Staten Island
    ],
  },
  { city: 'Miami', boxes: [box(25.60, 25.98, -80.40, -80.10)] },
  { city: 'Los Angeles', boxes: [box(33.70, 34.34, -118.67, -118.15)] },
  { city: 'Chicago', boxes: [box(41.64, 42.03, -87.94, -87.52)] },
  { city: 'Austin', boxes: [box(30.10, 30.52, -97.95, -97.55)] },
  { city: 'Boston', boxes: [box(42.23, 42.45, -71.20, -70.98)] },
  { city: 'San Francisco', boxes: [box(37.70, 37.84, -122.53, -122.35)] },
  { city: 'Atlanta', boxes: [box(33.64, 33.89, -84.56, -84.28)] },
  { city: 'Philadelphia', boxes: [box(39.86, 40.14, -75.28, -74.95)] },
  { city: 'Washington DC', boxes: [box(38.79, 38.996, -77.12, -76.90)] },
  { city: 'Seattle', boxes: [box(47.49, 47.74, -122.44, -122.24)] },
  { city: 'Houston', boxes: [box(29.52, 30.11, -95.79, -95.01)] },
  { city: 'Denver', boxes: [box(39.61, 39.92, -105.11, -104.60)] },
  { city: 'Dallas', boxes: [box(32.61, 33.02, -96.99, -96.55)] },
  { city: 'San Diego', boxes: [box(32.53, 33.12, -117.28, -116.90)] },
  { city: 'Phoenix', boxes: [box(33.29, 33.75, -112.32, -111.93)] },
  { city: 'Nashville', boxes: [box(36.00, 36.41, -87.05, -86.51)] },
  { city: 'Portland', boxes: [box(45.43, 45.65, -122.84, -122.47)] },
];

/** Canonical launch-city name for a city string ("Brooklyn" -> "New York", "brooklyn, ny" -> "New York"). */
export function normalizeCityName(raw: string | null | undefined): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  const base = s.split(',')[0].trim().toLowerCase().replace(/\s+/g, ' ');
  if (CITY_ALIASES[base]) return CITY_ALIASES[base];
  const full = s.toLowerCase().replace(/\s+/g, ' ');
  if (CITY_ALIASES[full]) return CITY_ALIASES[full];
  // Title-case unknown names so "miami" and "Miami" compare equal.
  return base.replace(/\b\w/g, (c) => c.toUpperCase());
}

export function isActiveLaunchCity(city: string | null | undefined, active: readonly string[] = ACTIVE_LAUNCH_CITIES): boolean {
  const n = normalizeCityName(city);
  if (!n) return false;
  return active.some((a) => normalizeCityName(a) === n);
}

/**
 * Browsing rule: the detected city if it is an active launch city, otherwise the fallback (New York for beta).
 */
export function resolveBrowseCity(detectedCity: string | null | undefined, active: readonly string[] = ACTIVE_LAUNCH_CITIES): string {
  const n = normalizeCityName(detectedCity);
  if (n && isActiveLaunchCity(n, active)) return n;
  return DEFAULT_FALLBACK_CITY;
}

export function isValidCoordinate(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' && typeof lng === 'number' &&
    Number.isFinite(lat) && Number.isFinite(lng) &&
    lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

/** City whose metro box contains the point, or null when no known metro matches. */
export function cityFromCoordinates(lat: unknown, lng: unknown): string | null {
  if (!isValidCoordinate(lat, lng)) return null;
  const la = lat as number;
  const ln = lng as number;
  for (const m of METRO_AREAS) {
    for (const b of m.boxes) {
      if (la >= b.minLat && la <= b.maxLat && ln >= b.minLng && ln <= b.maxLng) return m.city;
    }
  }
  return null;
}

/** Known city names a manual search can name (metros + aliases), longest first so "New York City" wins over "New York". */
const KNOWN_CITY_NAMES: string[] = Array.from(new Set([
  ...METRO_AREAS.map((m) => m.city.toLowerCase()),
  ...Object.keys(CITY_ALIASES),
])).sort((a, b) => b.length - a.length);

/**
 * If a typed search names a city ("Miami", "miami fl", "in Chicago"), return its canonical name; otherwise null
 * (a neighborhood like "Williamsburg" is not a city search).
 */
export function cityNamedInSearch(text: string | null | undefined): string | null {
  let t = String(text ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!t) return null;
  t = t.replace(/^(in|near)\s+/, '');
  const base = t.split(',')[0].trim();
  for (const name of KNOWN_CITY_NAMES) {
    if (base === name || t === name) return normalizeCityName(name);
    // "miami fl" / "miami florida"
    if (base.startsWith(name + ' ') && /^(fl|florida|ca|california|il|illinois|tx|texas|ma|massachusetts|ga|georgia|pa|pennsylvania|dc|wa|washington|ny|new york)$/.test(base.slice(name.length + 1).trim())) {
      return normalizeCityName(name);
    }
  }
  return null;
}

/**
 * Does a record (listing / profile / group) belong to the browse city?
 * Records with no city are kept (we can't say they are elsewhere). NYC matches its borough spellings
 * ("Brooklyn", "Brooklyn, NY", "The Bronx").
 */
export function recordInBrowseCity(recordCity: string | null | undefined, browseCity: string | null | undefined): boolean {
  if (!browseCity) return true;
  const r = String(recordCity ?? '').trim();
  if (!r) return true;
  return normalizeCityName(r) === normalizeCityName(browseCity);
}

/** Values stored in listings.city / users.city that belong to a browse city (for server-side .in filters). */
export function storedCityValuesFor(browseCity: string): string[] {
  const n = normalizeCityName(browseCity);
  if (n === 'New York') {
    return ['New York', 'New York City', 'NYC', 'Manhattan', 'Brooklyn', 'Queens', 'Bronx', 'The Bronx', 'Staten Island'];
  }
  return [browseCity];
}
