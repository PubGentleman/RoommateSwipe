/**
 * Geolocation-based default browsing city (geo-city-browsing-1222).
 *
 * Once per app session we read the device position (only when permission is already granted, or was never asked;
 * never blocks rendering) and turn it into a city with the offline metro boxes in constants/launchCities.ts.
 * The browsing city is that city when it is an active launch city, otherwise DEFAULT_FALLBACK_CITY (New York).
 * A manual city choice (city picker, location sheet, typing a city in search) always wins for the session and a
 * late position callback never overwrites it.
 *
 * Uses the already-installed expo-location on native and navigator.geolocation on web: no new native module,
 * so it ships over the existing runtime 1.0.0 Preview OTA.
 */
import { Platform } from 'react-native';
import {
  ACTIVE_LAUNCH_CITIES,
  DEFAULT_FALLBACK_CITY,
  cityFromCoordinates,
  isValidCoordinate,
  normalizeCityName,
  resolveBrowseCity,
} from '../constants/launchCities';

export type GeoOutcome = 'idle' | 'pending' | 'located' | 'denied' | 'unavailable' | 'timeout' | 'error';

export interface GeoCityState {
  /** Browsing city after the launch-city rule (never empty). */
  browseCity: string;
  /** City the device is in, if we could tell. */
  detectedCity: string | null;
  outcome: GeoOutcome;
}

export interface PositionResult {
  status: 'ok' | 'denied' | 'unavailable' | 'timeout' | 'error';
  latitude?: number;
  longitude?: number;
}

export interface GeoDeps {
  getPosition: () => Promise<PositionResult>;
  /** Optional reverse geocode used only when the offline boxes don't know the spot. */
  reverseGeocode?: (latitude: number, longitude: number) => Promise<string | null>;
  timeoutMs?: number;
  activeCities?: readonly string[];
}

export const GEO_TIMEOUT_MS = 8000;

let state: GeoCityState = { browseCity: DEFAULT_FALLBACK_CITY, detectedCity: null, outcome: 'idle' };
let started: Promise<GeoCityState> | null = null;
const listeners = new Set<(s: GeoCityState) => void>();

function emit() {
  for (const l of Array.from(listeners)) {
    try { l(state); } catch {}
  }
}

export function getGeoCityState(): GeoCityState {
  return state;
}

export function subscribeGeoCity(listener: (s: GeoCityState) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function withTimeout<T>(p: Promise<T>, ms: number, onTimeout: T): Promise<T> {
  return new Promise<T>((resolve) => {
    let done = false;
    const t = setTimeout(() => { if (!done) { done = true; resolve(onTimeout); } }, ms);
    p.then((v) => { if (!done) { done = true; clearTimeout(t); resolve(v); } },
      () => { if (!done) { done = true; clearTimeout(t); resolve(onTimeout); } });
  });
}

/** Turn a position outcome into the browsing city. Exported for tests. */
export async function browseCityForPosition(pos: PositionResult, deps: Pick<GeoDeps, 'reverseGeocode' | 'activeCities'> = {}): Promise<{ browseCity: string; detectedCity: string | null; outcome: GeoOutcome }> {
  const active = deps.activeCities ?? ACTIVE_LAUNCH_CITIES;
  if (pos.status !== 'ok') {
    const outcome: GeoOutcome = pos.status === 'denied' ? 'denied' : pos.status === 'timeout' ? 'timeout' : pos.status === 'unavailable' ? 'unavailable' : 'error';
    return { browseCity: DEFAULT_FALLBACK_CITY, detectedCity: null, outcome };
  }
  if (!isValidCoordinate(pos.latitude, pos.longitude)) {
    return { browseCity: DEFAULT_FALLBACK_CITY, detectedCity: null, outcome: 'unavailable' };
  }
  let detected = cityFromCoordinates(pos.latitude, pos.longitude);
  if (!detected && deps.reverseGeocode) {
    try {
      const name = await withTimeout(deps.reverseGeocode(pos.latitude as number, pos.longitude as number), 4000, null);
      detected = name ? normalizeCityName(name) : null;
    } catch {
      detected = null;
    }
  }
  return { browseCity: resolveBrowseCity(detected, active), detectedCity: detected, outcome: 'located' };
}

/** Detect once per session. Later calls return the same promise. Never throws. */
export function detectBrowsingCityOnce(deps: GeoDeps = defaultGeoDeps()): Promise<GeoCityState> {
  if (started) return started;
  state = { ...state, outcome: 'pending' };
  const timeoutMs = deps.timeoutMs ?? GEO_TIMEOUT_MS;
  started = (async () => {
    let pos: PositionResult;
    try {
      pos = await withTimeout(Promise.resolve().then(() => deps.getPosition()), timeoutMs + 2000, { status: 'timeout' } as PositionResult);
    } catch {
      pos = { status: 'error' };
    }
    const r = await browseCityForPosition(pos, deps);
    state = r;
    emit();
    return state;
  })();
  return started;
}

/** Test helper: forget the session result. */
export function resetGeoCityForTests() {
  state = { browseCity: DEFAULT_FALLBACK_CITY, detectedCity: null, outcome: 'idle' };
  started = null;
  listeners.clear();
}

// ---------------------------------------------------------------------------------------------
// Platform position readers
// ---------------------------------------------------------------------------------------------

function webGetPosition(): Promise<PositionResult> {
  return new Promise((resolve) => {
    const nav: any = typeof navigator !== 'undefined' ? navigator : null;
    if (!nav?.geolocation?.getCurrentPosition) { resolve({ status: 'unavailable' }); return; }
    const run = () => {
      try {
        nav.geolocation.getCurrentPosition(
          (p: any) => resolve({ status: 'ok', latitude: p?.coords?.latitude, longitude: p?.coords?.longitude }),
          (err: any) => resolve({ status: err?.code === 1 ? 'denied' : err?.code === 3 ? 'timeout' : 'unavailable' }),
          { enableHighAccuracy: false, timeout: GEO_TIMEOUT_MS, maximumAge: 10 * 60 * 1000 },
        );
      } catch {
        resolve({ status: 'error' });
      }
    };
    // If the renter blocked location earlier, don't ask again; if the browser would have to prompt, still ask once
    // per session (the browser itself remembers the answer).
    if (nav.permissions?.query) {
      nav.permissions.query({ name: 'geolocation' }).then((st: any) => {
        if (st?.state === 'denied') resolve({ status: 'denied' });
        else run();
      }, run);
    } else {
      run();
    }
  });
}

async function nativeGetPosition(): Promise<PositionResult> {
  try {
    const Location: any = await import('expo-location');
    const current = await Location.getForegroundPermissionsAsync();
    let status = current?.status;
    if (status !== 'granted') {
      // Ask only if the OS still allows asking. A missing Info.plist usage string rejects here; we fall back.
      if (current?.canAskAgain === false || status === 'denied') return { status: 'denied' };
      const req = await Location.requestForegroundPermissionsAsync();
      status = req?.status;
    }
    if (status !== 'granted') return { status: 'denied' };
    try {
      const last = await Location.getLastKnownPositionAsync?.({ maxAge: 15 * 60 * 1000 });
      if (last?.coords && isValidCoordinate(last.coords.latitude, last.coords.longitude)) {
        return { status: 'ok', latitude: last.coords.latitude, longitude: last.coords.longitude };
      }
    } catch {}
    const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy?.Balanced ?? 3 });
    return { status: 'ok', latitude: loc?.coords?.latitude, longitude: loc?.coords?.longitude };
  } catch (e: any) {
    const msg = String(e?.code || e?.message || '');
    if (/denied/i.test(msg)) return { status: 'denied' };
    return { status: 'unavailable' };
  }
}

async function reverseGeocode(latitude: number, longitude: number): Promise<string | null> {
  if (Platform.OS === 'web') return null; // expo-location reverse geocoding is native-only
  try {
    const Location: any = await import('expo-location');
    const res = await Location.reverseGeocodeAsync({ latitude, longitude });
    const p = Array.isArray(res) ? res[0] : null;
    return p?.city || p?.subregion || null;
  } catch {
    return null;
  }
}

export function defaultGeoDeps(): GeoDeps {
  return {
    getPosition: Platform.OS === 'web' ? webGetPosition : nativeGetPosition,
    reverseGeocode,
  };
}

// ---------------------------------------------------------------------------------------------
// Manual choice (session only)
// ---------------------------------------------------------------------------------------------

/** undefined = no manual choice this session; null = the renter cleared the city (show all); string = chosen city. */
let manualCity: string | null | undefined = undefined;
const manualListeners = new Set<() => void>();

export function getManualBrowseCity(): string | null | undefined {
  return manualCity;
}

export function setManualBrowseCity(city: string | null | undefined) {
  manualCity = city === undefined ? undefined : city === null ? null : (normalizeCityName(city) || city);
  for (const l of Array.from(manualListeners)) { try { l(); } catch {} }
}

export function subscribeManualBrowseCity(listener: () => void): () => void {
  manualListeners.add(listener);
  return () => { manualListeners.delete(listener); };
}

/** The city browsing should use right now: manual choice if any, else the geolocation default. */
export function effectiveBrowseCity(geo: GeoCityState = state): string | null {
  if (manualCity !== undefined) return manualCity;
  return geo.browseCity || DEFAULT_FALLBACK_CITY;
}
