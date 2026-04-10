import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { useColorScheme as useSystemColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const THEME_PREF_KEY = 'rhome_theme_preference';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

interface ThemeContextType {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setPreference: (pref: ThemePreference) => void;
  initialized: boolean;
}

const ThemeContext = createContext<ThemeContextType>({
  preference: 'system',
  resolvedTheme: 'dark',
  setPreference: () => {},
  initialized: false,
});

export const useThemePreference = () => useContext(ThemeContext);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const systemScheme = useSystemColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(THEME_PREF_KEY)
      .then((saved) => {
        if (saved === 'light' || saved === 'dark' || saved === 'system') {
          setPreferenceState(saved);
        }
      })
      .catch(() => {})
      .finally(() => setInitialized(true));
  }, []);

  const setPreference = useCallback((pref: ThemePreference) => {
    setPreferenceState(pref);
    AsyncStorage.setItem(THEME_PREF_KEY, pref).catch(() => {});
  }, []);

  const resolvedTheme: ResolvedTheme =
    preference === 'system'
      ? (systemScheme === 'light' ? 'light' : 'dark')
      : preference;

  return (
    <ThemeContext.Provider value={useMemo(() => ({ preference, resolvedTheme, setPreference, initialized }), [preference, resolvedTheme, setPreference, initialized])}>
      {children}
    </ThemeContext.Provider>
  );
};
