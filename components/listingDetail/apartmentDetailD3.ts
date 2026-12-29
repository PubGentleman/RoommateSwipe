/**
 * Apartment Detail (ListingDetail) D3 tap-through tokens — Dec 27 2026.
 * Matches the locked A1 Clean Marketplace card and the Roommate Detail D3 tap-through.
 * Shared by mobile web, desktop web, native iOS and native Android.
 */
import { Platform } from 'react-native';

export const APT_D3 = {
  canvas: '#F2F3F5',
  card: '#FFFFFF',
  border: 'rgba(17,17,17,0.08)',
  hairline: '#E4E6EB',
  fallback: '#E4E6EB',
  chip: '#F5F6F8',
  ink: '#111111',
  ink2: '#374151',
  muted: '#4A4F55',
  coral: '#FF5A4A',
  onCoral: '#111111',
  link: '#C62F28',
  softCoral: '#FFF0EE',
  dealGreen: '#166534',
  piAmber: '#FFE9E6',
  piSurface: '#FFF1EF',
  piInk: '#C62F28',
  superBg: '#FFF7E6',
  avatarBg: '#C62F28',
  onAvatar: '#FFFFFF',
  interestedBg: '#ECFDF5',
  interestedBorder: '#A7F3D0',
  interestedInk: '#065F46',
  radius: 16,
  shellMaxWidth: 1120,
} as const;

export const APT_D3_DARK = {
  ...APT_D3,
  canvas: '#121212',
  card: '#1C1C1E',
  border: 'rgba(255,255,255,0.12)',
  hairline: '#2E2E2E',
  fallback: '#262626',
  chip: 'rgba(255,255,255,0.08)',
  ink: '#F4F4F2',
  ink2: '#D1D5DB',
  muted: '#B8B8B8',
  link: '#FF8B7F',
  softCoral: 'rgba(255,90,74,0.2)',
  dealGreen: '#6EE7B7',
  piSurface: 'rgba(255,90,74,0.14)',
  piInk: '#FF8B7F',
  superBg: 'rgba(245,158,11,0.2)',
  interestedBg: 'rgba(22,163,74,0.22)',
  interestedBorder: 'rgba(22,163,74,0.45)',
  interestedInk: '#86EFAC',
} as const;

export type AptD3Palette = { [K in keyof typeof APT_D3]: (typeof APT_D3)[K] };

export function apartmentDetailD3(isDark = false): AptD3Palette {
  return (isDark ? APT_D3_DARK : APT_D3) as AptD3Palette;
}

export const APT_D3_FONT_DISPLAY = Platform.OS === 'web'
  ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any)
  : {};
export const APT_D3_FONT_BODY = Platform.OS === 'web'
  ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any)
  : {};

/** Card shadow. Web uses boxShadow; iOS uses shadow props; Android elevation goes on a wrapper without overflow hidden. */
export const APT_D3_CARD_SHADOW = Platform.OS === 'web'
  ? ({ boxShadow: '0 2px 8px rgba(17,17,17,0.06)' } as any)
  : Platform.OS === 'android'
    ? ({ elevation: 2 } as any)
    : ({ shadowColor: '#111111', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } } as any);
