/**
 * RevenueCat public SDK key resolution (pure, unit-tested).
 * Replit/EAS define EXPO_PUBLIC_REVENUECAT_IOS_API_KEY / _ANDROID_API_KEY; the app
 * used to read *_IOS_KEY / *_ANDROID_KEY and fall back to keys hardcoded in source
 * (QA High). Now: the *_API_KEY names win, the old names are accepted as a fallback,
 * and there is NO hardcoded key — if nothing is set, RevenueCat is not initialized.
 * The hardcoded keys that were in git history should be rotated (TODO for Errol).
 */
export interface RevenueCatEnv {
  iosApiKey?: string;
  iosLegacy?: string;
  androidApiKey?: string;
  androidLegacy?: string;
}

const clean = (v?: string) => (typeof v === 'string' && v.trim() ? v.trim() : '');

export function resolveRevenueCatKeys(env: RevenueCatEnv): { ios: string; android: string } {
  return {
    ios: clean(env.iosApiKey) || clean(env.iosLegacy),
    android: clean(env.androidApiKey) || clean(env.androidLegacy),
  };
}

export function revenueCatKeyForPlatform(keys: { ios: string; android: string }, os: string): string {
  if (os === 'ios') return keys.ios;
  if (os === 'android') return keys.android;
  return '';
}

/** Shown on paid screens when RevenueCat could not start (no key in this build, Expo Go, or the SDK failed to configure). Never a crash. */
export const PURCHASES_UNAVAILABLE_MESSAGE = 'Purchases are not available in this version of the app right now. Please try again later.';

/**
 * RevenueCat Test Store keys (`test_...`) and secret keys (`sk_...`) must never be configured in a
 * release build: the SDK shows "Wrong API Key ... The app will close now" and kills the app on launch
 * (iOS build 646 crash, Dec 8 2026). In release, such a key counts as "no key", so purchases are
 * simply disabled (PURCHASES_UNAVAILABLE_MESSAGE) and the app opens. In __DEV__ a test key is fine.
 */
export function usableRevenueCatKey(key: string, isDev: boolean): string {
  const k = (key || '').trim();
  if (!k) return '';
  if (/^sk_/i.test(k)) return '';
  if (!isDev && /^test_/i.test(k)) return '';
  return k;
}
