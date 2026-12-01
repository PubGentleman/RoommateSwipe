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
  loaded: false,
});

export const useThemeContext = () => useContext(ThemeContext);
export const useThemePreference = () => useContext(ThemeContext);

export const ThemeProvider: React.FC<{ children: React.ReactNode; initialPreference?: ThemePreference }> = ({ children, initialPreference }) => {
  const systemScheme = useColorScheme();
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

  const colorScheme = resolveTheme(themePreference, systemScheme);
  const isDark = colorScheme === 'dark';
  const theme = isDark ? Colors.dark : Colors.light;

  // Web: drive the CSS variables the web shell palette reads (dark mode on web).
  useEffect(() => { if (Platform.OS === 'web') applyWebTheme(colorScheme); }, [colorScheme]);

  const value = useMemo(() => ({ themePreference, setThemePreference, theme, isDark, colorScheme, loaded }),
    [themePreference, setThemePreference, theme, isDark, colorScheme, loaded]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};
