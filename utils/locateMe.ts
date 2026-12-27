/**
 * "Locate me" position reader for the map recenter button (android-gps-permissions-1227).
 *
 * Web (mobile and desktop browsers): uses navigator.geolocation directly. expo-location's web build
 * asks for permission through navigator.permissions.query first, which throws on browsers that don't
 * expose it, and its getCurrentPosition call has no timeout and accepts a cached position of any age.
 * Native iOS/Android: keeps using expo-location (foreground permission only).
 *
 * Never throws; every failure resolves to a status so the caller can leave the map where it is.
 */
import { Platform } from 'react-native';

export type LocateStatus = 'ok' | 'denied' | 'unavailable' | 'timeout' | 'error';

export interface LocateResult {
  status: LocateStatus;
  latitude?: number;
  longitude?: number;
}

export const LOCATE_TIMEOUT_MS = 10000;
/** A cached browser fix up to this old is fine for recentering the map. */
export const LOCATE_MAX_AGE_MS = 60 * 1000;

function validCoords(lat: unknown, lng: unknown): boolean {
  return typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng)
    && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

export function webLocatePosition(timeoutMs: number = LOCATE_TIMEOUT_MS): Promise<LocateResult> {
  return new Promise((resolve) => {
    const nav: any = typeof navigator !== 'undefined' ? navigator : null;
    if (!nav?.geolocation?.getCurrentPosition) { resolve({ status: 'unavailable' }); return; }
    let done = false;
    const finish = (r: LocateResult) => { if (!done) { done = true; clearTimeout(guard); resolve(r); } };
    // Belt and braces: some browsers ignore the timeout option while the permission prompt is open.
    const guard = setTimeout(() => finish({ status: 'timeout' }), timeoutMs + 2000);
    try {
      nav.geolocation.getCurrentPosition(
        (p: any) => {
          const lat = p?.coords?.latitude;
          const lng = p?.coords?.longitude;
          finish(validCoords(lat, lng) ? { status: 'ok', latitude: lat, longitude: lng } : { status: 'unavailable' });
        },
        (err: any) => finish({ status: err?.code === 1 ? 'denied' : err?.code === 3 ? 'timeout' : 'unavailable' }),
        { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: LOCATE_MAX_AGE_MS },
      );
    } catch {
      finish({ status: 'error' });
    }
  });
}

export async function nativeLocatePosition(): Promise<LocateResult> {
  try {
    const Location: any = await import('expo-location');
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return { status: 'denied' };
    const loc = await Location.getCurrentPositionAsync({});
    const lat = loc?.coords?.latitude;
    const lng = loc?.coords?.longitude;
    return validCoords(lat, lng) ? { status: 'ok', latitude: lat, longitude: lng } : { status: 'unavailable' };
  } catch (e: any) {
    const msg = String(e?.code || e?.message || '');
    return { status: /denied/i.test(msg) ? 'denied' : 'error' };
  }
}

/** Current position for Locate Me on whichever surface is running. Never throws. */
export function getLocateMePosition(os: string = Platform.OS): Promise<LocateResult> {
  return os === 'web' ? webLocatePosition() : nativeLocatePosition();
}
