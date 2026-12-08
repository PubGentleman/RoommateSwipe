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
