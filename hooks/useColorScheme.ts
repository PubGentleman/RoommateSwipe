import { useThemePreference } from '../contexts/ThemeContext';

export function useColorScheme(): 'light' | 'dark' {
  const { resolvedTheme } = useThemePreference();
  return resolvedTheme;
}
