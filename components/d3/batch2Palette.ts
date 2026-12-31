import { Platform } from 'react-native';

export const D3B2 = {
  canvas: '#F2F3F5',
  surface: '#FFFFFF',
  ink: '#111111',
  ink2: '#4A4F55',
  coral: '#FF5A4A',
  link: '#C62F28',
  tint: '#FFF1EF',
  checkedTint: '#FFF5F4',
  line: 'rgba(17,17,17,0.08)',
  lineInput: '#CBD0D6',
  hairline: '#E4E6EB',
  borderChoice: '#D1D5DB',
  uncheckedBox: '#6B7280',
  disabledFill: '#E5E7EB',
  disabledInk: '#4B5563',
  switchOff: '#C9CDD3',
  switchOn: '#111111',
  placeholderBg: '#F7F8FA',
  placeholderBorder: '#9CA3AF',
  googleBorder: '#747775',
  googleInk: '#1F1F1F',
  appleBg: '#000000',
  appleInk: '#FFFFFF',
} as const;

export const FONT_DISPLAY: any = Platform.OS === 'web'
  ? { fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" }
  : {};

export const FONT_SANS: any = Platform.OS === 'web'
  ? { fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, system-ui, sans-serif" }
  : {};
