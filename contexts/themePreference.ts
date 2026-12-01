/**
 * Appearance preference (Light / Dark / System), saved per device in AsyncStorage.
 * Pure helpers so persistence and resolution are unit-testable without React.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = '@rhome_theme_preference';
export const DEFAULT_THEME_PREFERENCE: ThemePreference = 'system';
export const THEME_OPTIONS: Array<{ value: ThemePreference; label: string; hint: string }> = [
  { value: 'light', label: 'Light', hint: 'Always use the light appearance' },
  { value: 'dark', label: 'Dark', hint: 'Always use the dark appearance' },
  { value: 'system', label: 'System', hint: "Match this device's setting" },
];

export function isThemePreference(v: unknown): v is ThemePreference {
  return v === 'light' || v === 'dark' || v === 'system';
}

/** System 'light' → light; 'dark' → dark; unknown/null system → dark (the app's historic look). */
export function resolveTheme(pref: ThemePreference, system: string | null | undefined): ResolvedTheme {
  if (pref === 'system') return system === 'light' ? 'light' : 'dark';
  return pref;
}

export async function loadThemePreference(): Promise<ThemePreference> {
  try {
    const v = await AsyncStorage.getItem(THEME_STORAGE_KEY);
    return isThemePreference(v) ? v : DEFAULT_THEME_PREFERENCE;
  } catch {
    return DEFAULT_THEME_PREFERENCE;
  }
}

export async function saveThemePreference(pref: ThemePreference): Promise<void> {
  if (!isThemePreference(pref)) throw new Error(`Invalid theme preference: ${String(pref)}`);
  try { await AsyncStorage.setItem(THEME_STORAGE_KEY, pref); } catch { /* storage full/unavailable: keep in-memory choice */ }
}
