// Public configuration for Google's in-app (native) sign-in on iOS and Android.
// No React Native imports, so it is unit-testable and safe to share with the config plugin logic.
//
// Client IDs are public identifiers, not secrets. They are read from public build config only:
//   EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID      the Web client (default: Rhome's existing web client)
//   EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID      the iOS client for bundle id com.rhome.app (does not exist yet)
//   EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID  the Android client for com.rhome.app (does not exist yet)
// While the platform's client ID is unset, native Google sign-in stays OFF and the app keeps using
// today's Supabase browser Google sign-in. Nothing here invents an ID.

/** Rhome's existing Google Web client. Supabase's Google provider uses this client. */
export const RHOME_GOOGLE_WEB_CLIENT_ID = '646977168344-pg6c04lad1o6oqi27gtno0m8s31jjrtq.apps.googleusercontent.com';

const CLIENT_ID_RE = /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/;

/** A trimmed, well-formed Google OAuth client ID, or null. */
export function normalizeGoogleClientId(raw: string | undefined | null): string | null {
  const v = String(raw ?? '').trim();
  return CLIENT_ID_RE.test(v) ? v : null;
}

export function googleWebClientId(raw: string | undefined | null): string {
  return normalizeGoogleClientId(raw) ?? RHOME_GOOGLE_WEB_CLIENT_ID;
}

/** The reversed iOS client ID that Google uses as the app's callback URL scheme. */
export function reversedIosClientId(iosClientId: string | undefined | null): string | null {
  const id = normalizeGoogleClientId(iosClientId);
  if (!id) return null;
  return 'com.googleusercontent.apps.' + id.replace(/\.apps\.googleusercontent\.com$/, '');
}

export interface NativeGoogleEnv {
  webClientId?: string | null;
  iosClientId?: string | null;
  androidClientId?: string | null;
}

export interface NativeGoogleConfig {
  webClientId: string;
  iosClientId: string | null;
  androidClientId: string | null;
}

export function readNativeGoogleConfig(env: NativeGoogleEnv): NativeGoogleConfig {
  return {
    webClientId: googleWebClientId(env.webClientId),
    iosClientId: normalizeGoogleClientId(env.iosClientId),
    androidClientId: normalizeGoogleClientId(env.androidClientId),
  };
}

/**
 * Native Google sign-in is used only on iOS/Android and only once that platform's own Google client
 * exists in config. Web never uses it.
 */
export function isNativeGoogleSignInEnabled(platform: string, cfg: NativeGoogleConfig): boolean {
  if (platform === 'ios') return !!cfg.iosClientId;
  if (platform === 'android') return !!cfg.androidClientId;
  return false;
}
