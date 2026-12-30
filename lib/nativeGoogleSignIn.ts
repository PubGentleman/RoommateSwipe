// Web stub for the native Google sign-in wrapper. The web keeps its own Google sign-in, and the
// native library (react-native-nitro-google-signin / react-native-nitro-modules) is never imported
// here, so it cannot enter the web bundle. Metro picks nativeGoogleSignIn.native.ts on iOS/Android.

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

export function loadNativeGoogleLibrary(): NativeGoogleLibrary | null {
  return null;
}

export function nativeGoogleErrorCode(_error: unknown): string | null {
  return null;
}
