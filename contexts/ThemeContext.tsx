import React, { createContext, useContext, useMemo } from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

interface ThemeContextType {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setPreference: (pref: ThemePreference) => void;
  initialized: boolean;
}

const ThemeContext = createContext<ThemeContextType>({
  preference: 'dark',
  resolvedTheme: 'dark',
  setPreference: () => {},
  initialized: true,
});

export const useThemePreference = () => useContext(ThemeContext);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const value = useMemo(() => ({
    preference: 'dark' as ThemePreference,
    resolvedTheme: 'dark' as ResolvedTheme,
    setPreference: () => {},
    initialized: true,
  }), []);

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
};
