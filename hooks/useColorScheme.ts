import { useThemeContext } from '@/contexts/ThemeContext';

/** The resolved app scheme (respects the Appearance setting). Was hardcoded to 'dark'. */
export function useColorScheme(): 'light' | 'dark' {
  return useThemeContext().colorScheme;
}
