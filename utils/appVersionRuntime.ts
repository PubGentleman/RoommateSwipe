import { Platform } from 'react-native';
import Constants from 'expo-constants';

/**
 * The version of the JS client that is running: app.json extra.clientVersion, which travels with OTA updates (eas update), falling back to the store
 * version. The store version cannot be used alone: runtimeVersion policy is "appVersion", so it must stay 1.0.0 for OTA updates to reach the builds testers already have.
 */
export function currentAppVersion(): string | null {
  const extra = (Constants.expoConfig?.extra ?? {}) as { clientVersion?: string };
  return extra.clientVersion ?? ((Constants.expoConfig?.version as string | undefined) ?? null);
}

export function currentPlatform(): string {
  return Platform.OS;
}
