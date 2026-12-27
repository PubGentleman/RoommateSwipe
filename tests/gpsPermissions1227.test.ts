import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const nativeMock = {
  requestForegroundPermissionsAsync: vi.fn(),
  getCurrentPositionAsync: vi.fn(),
};
vi.mock('expo-location', () => nativeMock);

import {
  getLocateMePosition,
  webLocatePosition,
  nativeLocatePosition,
  LOCATE_TIMEOUT_MS,
} from '../utils/locateMe';

const read = (p: string) => readFileSync(p, 'utf8');
const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

function setNavigator(value: any) {
  Object.defineProperty(globalThis, 'navigator', { value, configurable: true, writable: true });
}

beforeEach(() => {
  nativeMock.requestForegroundPermissionsAsync.mockReset();
  nativeMock.getCurrentPositionAsync.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
  else delete (globalThis as any).navigator;
});

describe('app.json Android location permissions (foreground only)', () => {
  const app = JSON.parse(read('app.json')).expo;

  it('is valid JSON and declares explicit coarse + fine location under expo.android', () => {
    expect(Array.isArray(app.android.permissions)).toBe(true);
    expect(app.android.permissions).toContain('ACCESS_COARSE_LOCATION');
    expect(app.android.permissions).toContain('ACCESS_FINE_LOCATION');
    expect(app.android.package).toBe('com.rhome.app');
  });

  it('never asks for background location or a location foreground service', () => {
    const all = JSON.stringify(app);
    expect(all).not.toContain('ACCESS_BACKGROUND_LOCATION');
    expect(all).not.toContain('FOREGROUND_SERVICE_LOCATION');
    expect(app.android.blockedPermissions ?? []).not.toContain('ACCESS_FINE_LOCATION');
  });

  it('configures the expo-location plugin with the existing iOS copy and background disabled', () => {
    const entry = app.plugins.find((p: any) => Array.isArray(p) && p[0] === 'expo-location');
    expect(entry).toBeTruthy();
    expect(entry[1].locationWhenInUsePermission).toBe('Rhome uses your location to show apartments and roommates in your city.');
    expect(entry[1].locationWhenInUsePermission).toBe(app.ios.infoPlist.NSLocationWhenInUseUsageDescription);
    expect(entry[1].isAndroidBackgroundLocationEnabled).toBe(false);
    expect(entry[1].isAndroidForegroundServiceEnabled).toBe(false);
    expect(entry[1].isIosBackgroundLocationEnabled ?? false).toBe(false);
    expect(app.ios.infoPlist.UIBackgroundModes ?? []).not.toContain('location');
  });

  it('keeps expo-location installed', () => {
    expect(JSON.parse(read('package.json')).dependencies['expo-location']).toBe('~19.0.8');
  });
});

describe('Locate Me on web (mobile + desktop browsers)', () => {
  it('uses navigator.geolocation with a timeout and a bounded cache age', async () => {
    const getCurrentPosition = vi.fn((ok: any, _err: any, opts: any) => {
      expect(opts.timeout).toBe(LOCATE_TIMEOUT_MS);
      expect(opts.maximumAge).toBeLessThanOrEqual(5 * 60 * 1000);
      ok({ coords: { latitude: 40.84, longitude: -73.86 } });
    });
    setNavigator({ geolocation: { getCurrentPosition } });
    await expect(getLocateMePosition('web')).resolves.toEqual({ status: 'ok', latitude: 40.84, longitude: -73.86 });
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(nativeMock.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });

  it('works when navigator.permissions is missing (expo-location web would throw there)', async () => {
    setNavigator({ geolocation: { getCurrentPosition: (ok: any) => ok({ coords: { latitude: 25.76, longitude: -80.19 } }) } });
    await expect(webLocatePosition()).resolves.toEqual({ status: 'ok', latitude: 25.76, longitude: -80.19 });
  });

  it('maps a denied permission to denied', async () => {
    setNavigator({ geolocation: { getCurrentPosition: (_ok: any, err: any) => err({ code: 1 }) } });
    await expect(webLocatePosition()).resolves.toEqual({ status: 'denied' });
  });

  it('maps position-unavailable and browser timeout codes', async () => {
    setNavigator({ geolocation: { getCurrentPosition: (_ok: any, err: any) => err({ code: 2 }) } });
    await expect(webLocatePosition()).resolves.toEqual({ status: 'unavailable' });
    setNavigator({ geolocation: { getCurrentPosition: (_ok: any, err: any) => err({ code: 3 }) } });
    await expect(webLocatePosition()).resolves.toEqual({ status: 'timeout' });
  });

  it('reports unavailable when the browser has no geolocation', async () => {
    setNavigator({});
    await expect(webLocatePosition()).resolves.toEqual({ status: 'unavailable' });
  });

  it('rejects invalid coordinates', async () => {
    setNavigator({ geolocation: { getCurrentPosition: (ok: any) => ok({ coords: { latitude: NaN, longitude: 10 } }) } });
    await expect(webLocatePosition()).resolves.toEqual({ status: 'unavailable' });
  });

  it('gives up if the browser never calls back', async () => {
    vi.useFakeTimers();
    setNavigator({ geolocation: { getCurrentPosition: () => {} } });
    const p = webLocatePosition(1000);
    await vi.advanceTimersByTimeAsync(3001);
    await expect(p).resolves.toEqual({ status: 'timeout' });
  });

  it('resolves error instead of throwing when getCurrentPosition throws', async () => {
    setNavigator({ geolocation: { getCurrentPosition: () => { throw new Error('boom'); } } });
    await expect(webLocatePosition()).resolves.toEqual({ status: 'error' });
  });
});

describe('Locate Me on native iOS/Android', () => {
  it('asks for foreground permission through expo-location and returns the position', async () => {
    nativeMock.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' });
    nativeMock.getCurrentPositionAsync.mockResolvedValue({ coords: { latitude: 40.7, longitude: -73.9 } });
    const getCurrentPosition = vi.fn();
    setNavigator({ geolocation: { getCurrentPosition } });
    for (const os of ['ios', 'android']) {
      await expect(getLocateMePosition(os)).resolves.toEqual({ status: 'ok', latitude: 40.7, longitude: -73.9 });
    }
    expect(nativeMock.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(2);
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it('returns denied without reading a position when permission is refused', async () => {
    nativeMock.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'denied' });
    await expect(nativeLocatePosition()).resolves.toEqual({ status: 'denied' });
    expect(nativeMock.getCurrentPositionAsync).not.toHaveBeenCalled();
  });

  it('never throws when the native module fails', async () => {
    nativeMock.requestForegroundPermissionsAsync.mockRejectedValue(new Error('native failure'));
    await expect(nativeLocatePosition()).resolves.toEqual({ status: 'error' });
  });
});

describe('wiring', () => {
  it('the map Locate Me button goes through the shared helper', () => {
    const src = read('components/InteractiveMapView.tsx');
    expect(src).toContain('getLocateMePosition()');
    expect(src).not.toContain("import('expo-location')");
  });

  it('leaves session city auto-detection unchanged', () => {
    const src = read('utils/geoCity.ts');
    expect(src).toContain("Platform.OS === 'web' ? webGetPosition : nativeGetPosition");
  });
});
