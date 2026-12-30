// The ONLY file in Rhome that imports react-native-nitro-google-signin. Everything else talks to
// this wrapper, so the library can be swapped later without touching the sign-in logic.
//
// Only the interactive calls are exposed. The library's signIn() is deliberately not wrapped:
// on iOS it returns the current or previously restored Google user without showing any UI, so its
// ID token can carry an earlier attempt's nonce.

import { Platform } from 'react-native';

export type NativeGoogleLibraryResult =
  | { type: 'success'; idToken: string }
  | { type: 'cancelled' }
  | { type: 'noSavedCredentialFound' };

export interface NativeGoogleLibrary {
  configure(params: { webClientId: string; iosClientId?: string | null; nonce: string }): void;
  checkPlayServices(showErrorResolutionDialog?: boolean): Promise<void>;
  presentExplicitSignIn(): Promise<NativeGoogleLibraryResult>;
  signOut(): Promise<void>;
}

let cached: NativeGoogleLibrary | null | undefined;

export function loadNativeGoogleLibrary(): NativeGoogleLibrary | null {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return null;
  if (cached !== undefined) return cached;
  try {
    // Loaded lazily so a missing native module (for example Expo Go) turns native sign-in off
    // instead of crashing the login screen.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('react-native-nitro-google-signin');
    const api = mod?.GoogleOneTapSignIn;
    if (!api) { cached = null; return null; }
    cached = {
      configure: (params) => api.configure({
        webClientId: params.webClientId,
        iosClientId: params.iosClientId ?? undefined,
        nonce: params.nonce,
        offlineAccess: false,
        autoSelectOnSignIn: false,
      }),
      checkPlayServices: (show) => api.checkPlayServices(show),
      presentExplicitSignIn: async () => {
        const res = await api.presentExplicitSignIn();
        if (res?.type === 'success' && res.data?.idToken) return { type: 'success', idToken: String(res.data.idToken) };
        if (res?.type === 'cancelled') return { type: 'cancelled' };
        if (res?.type === 'noSavedCredentialFound') return { type: 'noSavedCredentialFound' };
        return { type: 'success', idToken: '' };
      },
      signOut: () => api.signOut(),
    };
  } catch {
    cached = null;
  }
  return cached;
}

/** The library puts its status code in the error text as "[CODE] message"; error.code is also checked. */
export function nativeGoogleErrorCode(error: unknown): string | null {
  const e = error as any;
  if (e && typeof e.code === 'string' && /^[A-Z_]+$/.test(e.code)) return e.code;
  const msg = String(e?.message ?? e ?? '');
  const m = /\[([A-Z_]+)\]/.exec(msg);
  return m ? m[1] : null;
}
