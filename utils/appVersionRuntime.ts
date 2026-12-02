import { Platform } from 'react-native';
import Constants from 'expo-constants';

/** The installed app's marketing version (app.json "version"; native builds and OTA bundles of that runtime). */
export function currentAppVersion(): string | null {
  return (Constants.expoConfig?.version as string | undefined) ?? null;
}

export function currentPlatform(): string {
  return Platform.OS;
}
