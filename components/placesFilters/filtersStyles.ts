/**
 * Places filters D3 styles, copied from Designer's 08-filters spec (section 14 React Native style object
 * and filters.css). Do not restyle here; Designer owns these values.
 */
import { Platform } from 'react-native';

export const DISPLAY_FONT: any = Platform.OS === 'web'
  ? { fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" }
  : { fontFamily: 'PlusJakartaSans-ExtraBold' };

export const filtersD3 = {
  filtersPill: { minHeight: 44, paddingHorizontal: 14, borderRadius: 999, backgroundColor: '#111111', flexDirection: 'row', alignItems: 'center', gap: 6 },
  filtersPillText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  option: { minHeight: 44, minWidth: 44, paddingHorizontal: 16, borderRadius: 999, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(17,17,17,0.18)', alignItems: 'center', justifyContent: 'center' },
  optionOn: { backgroundColor: '#111111', borderColor: '#111111' },
  optionText: { color: '#111111', fontSize: 14, fontWeight: '600' },
  optionTextOn: { color: '#FFFFFF', fontWeight: '700' },
  lineBadge: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: '#111111', alignItems: 'center', justifyContent: 'center' },
  lineBadgeOn: { backgroundColor: '#111111', borderWidth: 2, borderColor: '#FFFFFF' },
  lineText: { color: '#111111', fontSize: 16, fontWeight: '800' },
  lineTextOn: { color: '#FFFFFF' },
  triTrack: { flexDirection: 'row', padding: 2, gap: 2, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(17,17,17,0.18)', backgroundColor: '#FFFFFF' },
  triSegment: { minWidth: 52, height: 44, borderRadius: 999, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 3 },
  triAnyOn: { backgroundColor: '#F2F3F5' },
  triNiceOn: { backgroundColor: '#FFFFFF', borderWidth: 2, borderColor: '#111111' },
  triMustOn: { backgroundColor: '#111111' },
  triText: { fontSize: 14, fontWeight: '600', color: '#111111' },
  triMustTextOn: { color: '#FFFFFF', fontWeight: '800' },
  priceInput: { height: 48, borderWidth: 1, borderColor: 'rgba(17,17,17,0.24)', borderRadius: 12, paddingHorizontal: 12, fontSize: 16, color: '#111111' },
  appliedChip: { minHeight: 44, borderRadius: 999, backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: 'rgba(17,17,17,0.12)', paddingLeft: 12, flexDirection: 'row', alignItems: 'center' },
  appliedChipRemove: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(17,17,17,0.08)', backgroundColor: '#FFFFFF' },
  reset: { minHeight: 48, minWidth: 64, justifyContent: 'center' },
  resetText: { color: '#C62F28', fontSize: 15, fontWeight: '700', textDecorationLine: 'underline' },
  show: { flex: 1, minHeight: 48, borderRadius: 999, backgroundColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center' },
  showText: { color: '#111111', fontSize: 16, fontWeight: '800' },
  sectionTitle: { ...DISPLAY_FONT, fontSize: 18, fontWeight: '800', color: '#111111' },
} as const;

export const FILTERS_COLORS = {
  ink: '#111111',
  muted: '#5F6368',
  canvas: '#F2F3F5',
  coral: '#FF5A4A',
  hairline: 'rgba(17,17,17,0.08)',
  track: '#D9DCE1',
  link: '#C62F28',
} as const;
