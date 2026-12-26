import { Platform } from 'react-native';

/**
 * Pass 20: card width accounts for the 16px grid gap, so two 48% cards + gap no longer overflow onto one column on
 * 390px mobile, and three desktop cards fit one row.
 */
export function listingCardWidth(cols: number): { width: any } {
  const gaps = Math.max(0, cols - 1) * 16;
  if (Platform.OS === 'web') return { width: `calc((100% - ${gaps}px) / ${cols})` };
  return { width: cols === 3 ? '31.8%' : '48%' };
}

