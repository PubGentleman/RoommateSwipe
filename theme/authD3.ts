/** Wave 2 Batch 2A auth & password recovery D3 tokens (web, iOS, Android). */
import { Platform } from 'react-native';

export const AUTH_D3 = {
  canvas: '#F2F3F5',
  card: '#FFFFFF',
  ink: '#111111',
  muted: '#4A4F55',
  coral: '#FF5A4A',
  onCoral: '#111111',
  link: '#C62F28',
  coralTint: '#FFE9E6',
  amberTint: '#FFF1D6',
  amberText: '#7A4B00',
  inputBorder: '#C9CDD3',
  outline: '#D0D3D8',
  hairline: 'rgba(17,17,17,0.07)',
  success: '#166534',
  successBg: '#E7F6EE',
  error: '#B91C1C',
  errorBg: '#FDECEC',
  radius: 16,
} as const;

/** Minimum tap target: 48dp on Android, 44 elsewhere. */
export const AUTH_TAP = Platform.OS === 'android' ? 48 : 44;
export const AUTH_INPUT_H = Platform.OS === 'android' ? 52 : 48;
export const AUTH_BTN_H = Platform.OS === 'web' ? 48 : 52;

export const AUTH_FONT_DISPLAY: any = Platform.OS === 'web' ? { fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } : {};
export const AUTH_FONT_BODY: any = Platform.OS === 'web' ? { fontFamily: "'Inter', system-ui, sans-serif" } : {};

export const AUTH_CARD_SHADOW: any = Platform.select({
  web: { boxShadow: '0 1px 2px rgba(17,17,17,0.04), 0 6px 18px rgba(17,17,17,0.05)' },
  ios: { shadowColor: '#111111', shadowOpacity: 0.07, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  android: { elevation: 2 },
  default: {},
});
