import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Platform, useColorScheme } from 'react-native';
import { applyWebTheme } from '@/constants/webThemeVars';
import { Colors, ThemeColors } from '@/constants/theme';
import {
  DEFAULT_THEME_PREFERENCE, loadThemePreference, resolveTheme, saveThemePreference,
  type ThemePreference, type ResolvedTheme,
} from './themePreference';

export type { ThemePreference, ResolvedTheme } from './themePreference';

interface ThemeContextType {
  themePreference: ThemePreference;
  setThemePreference: (pref: ThemePreference) => void;
  theme: ThemeColors;
  isDark: boolean;
  colorScheme: ResolvedTheme;
  /** Raw OS/device color scheme ('light' | 'dark'), independent of user override. */
  systemColorScheme: ResolvedTheme;
  /** false until the saved preference has been read (avoid a flash of the wrong theme). */
  loaded: boolean;
}

// Default: System (Errol 6:33 PM). Was 'dark' in the context default and 'light' in provider state.
const ThemeContext = createContext<ThemeContextType>({
  themePreference: DEFAULT_THEME_PREFERENCE,
  setThemePreference: () => {},
  theme: Colors.dark,
  isDark: true,
  colorScheme: 'dark',
  systemColorScheme: 'light',
  loaded: false,
});

export const useThemeContext = () => useContext(ThemeContext);
export const useThemePreference = () => useContext(ThemeContext);

function readWebSystemScheme(fallback: string | null | undefined): ResolvedTheme {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    try { return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } catch { /* ignore */ }
  }
  return fallback === 'light' ? 'light' : 'dark';
}

export const ThemeProvider: React.FC<{ children: React.ReactNode; initialPreference?: ThemePreference }> = ({ children, initialPreference }) => {
  const rnSystemScheme = useColorScheme();
  const [webSystemScheme, setWebSystemScheme] = useState<ResolvedTheme>(() => readWebSystemScheme(rnSystemScheme));
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => setWebSystemScheme(mq.matches ? 'dark' : 'light');
    sync();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }
    return undefined;
  }, []);
  const systemColorScheme: ResolvedTheme = Platform.OS === 'web' ? webSystemScheme : (rnSystemScheme === 'light' ? 'light' : 'dark');
  const [themePreference, setThemePreferenceState] = useState<ThemePreference>(initialPreference ?? DEFAULT_THEME_PREFERENCE);
  const [loaded, setLoaded] = useState(!!initialPreference);

  useEffect(() => {
    if (initialPreference) return;
    let alive = true;
    loadThemePreference().then((p) => { if (alive) { setThemePreferenceState(p); setLoaded(true); } });
    return () => { alive = false; };
  }, [initialPreference]);

  const setThemePreference = useCallback((pref: ThemePreference) => {
    setThemePreferenceState(pref);
    void saveThemePreference(pref);
  }, []);

  // Web is pinned to the D3 light palette (Dec 27 2026): OS dark mode on iPhone was flipping signed-in web screens
  // (Groups, Messages, Profile...) to low-contrast dark slabs. Native keeps the Light / Dark / System preference.
  const colorScheme: ResolvedTheme = Platform.OS === 'web' ? 'light' : resolveTheme(themePreference, systemColorScheme);
  const isDark = colorScheme === 'dark';
  const theme = isDark ? Colors.dark : Colors.light;

  // Web: drive the CSS variables the web shell palette reads (dark mode on web).
  useEffect(() => { if (Platform.OS === 'web') applyWebTheme(colorScheme); }, [colorScheme]);

  const value = useMemo(() => ({ themePreference, setThemePreference, theme, isDark, colorScheme, systemColorScheme, loaded }),
    [themePreference, setThemePreference, theme, isDark, colorScheme, systemColorScheme, loaded]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};
