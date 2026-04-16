import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Colors, ThemeColors } from '@/constants/theme';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = '@rhome_theme_preference';

interface ThemeContextType {
  themePreference: ThemePreference;
  setThemePreference: (pref: ThemePreference) => void;
  theme: ThemeColors;
  isDark: boolean;
  colorScheme: ResolvedTheme;
}

const ThemeContext = createContext<ThemeContextType>({
  themePreference: 'dark',
  setThemePreference: () => {},
  theme: Colors.dark,
  isDark: true,
  colorScheme: 'dark',
});

export const useThemeContext = () => useContext(ThemeContext);
export const useThemePreference = () => useContext(ThemeContext);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const systemScheme = useColorScheme();
  const [themePreference, setThemePreferenceState] = useState<ThemePreference>('dark');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((val) => {
      if (val === 'light' || val === 'dark' || val === 'system') {
        setThemePreferenceState(val);
      }
      setLoaded(true);
    }).catch(() => setLoaded(true));
  }, []);

  const setThemePreference = useCallback((pref: ThemePreference) => {
    setThemePreferenceState(pref);
    AsyncStorage.setItem(STORAGE_KEY, pref).catch(() => {});
  }, []);

  const colorScheme: ResolvedTheme = useMemo(() => {
    if (themePreference === 'system') {
      return systemScheme === 'light' ? 'light' : 'dark';
    }
    return themePreference;
  }, [themePreference, systemScheme]);

  const isDark = colorScheme === 'dark';
  const theme = isDark ? Colors.dark : Colors.light;

  const value = useMemo(() => ({
    themePreference,
    setThemePreference,
    theme,
    isDark,
    colorScheme,
  }), [themePreference, setThemePreference, theme, isDark, colorScheme]);

  if (!loaded) return null;

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
};
