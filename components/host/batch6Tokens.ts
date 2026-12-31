import { Platform } from 'react-native';

/**
 * Redesign Batch 6 (host core) shared D3 tokens and wording helpers.
 * Values come from redesign-sweep-1231/batch-6 (BATCH-6-SPEC.md and the render CSS).
 */
export const B6 = {
  canvas: '#F2F3F5',
  card: '#FFFFFF',
  ink: '#111111',
  muted: '#5F6368',
  secondary: '#4B5563',
  coral: '#FF5A4A',
  tint: '#FFF1EF',
  link: '#C62F28',
  line: 'rgba(17,17,17,0.08)',
  lineStrong: 'rgba(17,17,17,0.16)',
  okBg: '#E8F6EE',
  okInk: '#146C3C',
  toggleOff: '#D1D5DB',
} as const;

export const B6_DISPLAY = Platform.OS === 'web'
  ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any)
  : ({} as any);
export const B6_BODY = Platform.OS === 'web'
  ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any)
  : ({} as any);

/** Face-safe crop for expo-image (PrivateImage). */
export const FACE_SAFE_POSITION = { top: '25%', left: '50%' } as const;

/** Dec 30 wording: "Studio" (never "0 BR"), otherwise "{n} bed". */
export function bedsLabelB6(bedrooms: unknown): string | null {
  if (bedrooms == null || bedrooms === '') return null;
  const n = Number(bedrooms);
  if (!Number.isFinite(n)) return null;
  if (n === 0) return 'Studio';
  return n + ' bed';
}

export function bathsLabelB6(bathrooms: unknown): string | null {
  if (bathrooms == null || bathrooms === '') return null;
  const n = Number(bathrooms);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n + ' bath';
}

export function viewsAllTimeLabel(n: number): string {
  return n + ' ' + (n === 1 ? 'view' : 'views') + ', all time';
}

export function inquiriesLabel(n: number): string {
  return n + ' ' + (n === 1 ? 'inquiry' : 'inquiries');
}

/** Trend delta: "↓ 75%" / "↑ 12%", never "↓ -75%". Null when there is no baseline. */
export function deltaLabelB6(current: number, previous: number): string | null {
  if (!previous || previous <= 0) return null;
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return '0%';
  return (pct < 0 ? '↓ ' : '↑ ') + Math.abs(pct) + '%';
}
