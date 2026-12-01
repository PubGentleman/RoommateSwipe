import { contrastRatio } from '../utils/contrast';
/**
 * Design tokens — one place for brand colors and the text color that goes ON each fill
 * (Designer review M1, Nov 30 2026). Ratios are WCAG 2.x, checked in tests/designTokens.test.ts.
 * The app's real constants/theme.ts isn't in this local copy, so these are standalone tokens;
 * merge them into theme.ts when the full tree is available.
 */
export const palette = {
  coral: '#FF6B6B',       // brand primary surface
  coralDeep: '#C62F28',   // when white text must sit on coral (5.47:1)
  coralText: '#C2281F',   // coral-family text/links on white (5.81:1)
  ink: '#0F172A',
  ink2: '#334155',
  ink3: '#64748B',        // muted text on white (4.76:1) — replaces ink4 #94A3B8 (2.56:1) for text
  amber: '#F59E0B',
  amberText: '#92400E',   // amber-family text on white (7.09:1)
  green: '#22C55E',
  greenText: '#15803D',   // green-family text on white (5.02:1)
  red: '#B91C1C',
  blue: '#1D4ED8',
  white: '#FFFFFF',
  darkBg: '#141414',
  darkMuted: '#8A8A8A',   // muted text/icons on #141414 (5.34:1) — replaces #555/#666
} as const;

export const tokens = {
  primary: palette.coral,
  onPrimary: palette.ink,          // 6.43:1 on coral
  primaryStrong: palette.coralDeep,
  onPrimaryStrong: palette.white,  // 5.47:1
  primaryText: palette.coralText,
  hostAccent: palette.amber,
  onHostAccent: palette.ink,       // 8.31:1
  hostAccentText: palette.amberText,
  success: palette.green,
  onSuccess: palette.ink,          // 7.83:1
  successText: palette.greenText,
  errorText: palette.red,
  infoText: palette.blue,
  textMuted: palette.ink3,
  textMutedOnDark: palette.darkMuted,
} as const;

/** Badge variants as solid fills with a passing text color (replaces 12% tints, M1). */
export const badgeColors = {
  primary: { bg: palette.coral, fg: palette.ink },
  success: { bg: palette.green, fg: palette.ink },
  warning: { bg: palette.amber, fg: palette.ink },
  error: { bg: palette.red, fg: palette.white },
  info: { bg: palette.blue, fg: palette.white },
  default: { bg: '#E2E8F0', fg: palette.ink },
} as const;

/** Minimum tap target (S3) and readable text floor (S4). */
export const MIN_TAP = 44;
export const MIN_TEXT = 14;
/** hitSlop that brings a visual of `size` up to 44×44. */
export function hitSlopFor(size: number) {
  const pad = Math.max(0, Math.ceil((MIN_TAP - size) / 2));
  return { top: pad, bottom: pad, left: pad, right: pad };
}

/** First candidate reaching `min` contrast on `bg` (#RRGGBB); falls back to the best one. */
export function readableOn(bg: string, candidates: string[], min = 4.5): string {
  if (!/^#[0-9a-f]{6}$/i.test(bg || '')) return candidates[0];
  let best = candidates[0]; let bestR = 0;
  for (const c of candidates) {
    const r = contrastRatio(c, bg);
    if (r >= min) return c;
    if (r > bestR) { best = c; bestR = r; }
  }
  return best;
}

/** Muted text on the app's dark surfaces (#181818 → 7.4:1). Designer R6 suggested #A3A3A3 or lighter. */
export const DARK_MUTED_TEXT = '#A3A3A3';

/** True when a color string is see-through (rgba/hsla with alpha < 1, 8-digit hex with alpha < ff, or 'transparent'). */
export function isTranslucent(color?: string | null): boolean {
  if (!color) return true;
  const c = color.trim().toLowerCase();
  if (c === 'transparent') return true;
  const m = c.match(/^(?:rgba|hsla)\(([^)]+)\)$/);
  if (m) { const parts = m[1].split(','); const a = parseFloat(parts[3] ?? '1'); return a < 1; }
  if (/^#[0-9a-f]{8}$/.test(c)) return c.slice(7) !== 'ff';
  if (/^#[0-9a-f]{4}$/.test(c)) return c[4] !== 'f';
  return false;
}
/** An opaque surface: `preferred` if it's opaque, else `fallback` (Designer R1/R9: no see-through alerts or headers). */
export function opaque(preferred: string | undefined, fallback: string): string {
  return preferred && !isTranslucent(preferred) ? preferred : fallback;
}

/* ------------------------------------------------------------------------------------------
 * Light / dark app palettes (Errol 6:33 PM: Appearance Light / Dark / System).
 * Same keys as the app's existing ThemeColors (constants/theme.ts re-exports these as Colors),
 * plus a few explicit pairs: buttonText is the text ON `primary`, onPi is the text ON `piFill`.
 * Every text key reaches 4.5:1 on every surface key — enforced by tests/theme.test.ts.
 * This is NOT a new visual direction: same coral primary, violet for Pi, same layout.
 * ---------------------------------------------------------------------------------------- */
const darkColorsRaw = {
  text: '#FFFFFF',
  textSecondary: '#A0A0A0',
  buttonText: palette.ink,            // dark text on coral (6.43:1); was white (2.78:1)
  tabIconDefault: '#A0A0A0',
  tabIconSelected: palette.coral,
  link: palette.coral,
  background: '#111111',
  backgroundRoot: '#0D0D0D',
  backgroundDefault: '#1A1A1A',
  backgroundSecondary: '#1A1A1A',
  backgroundTertiary: '#3A3A3A',
  card: '#1A1A1A',
  cardElevated: '#222222',
  primary: palette.coral,             // fill (with buttonText) and text on dark surfaces (≥5.7:1)
  secondary: '#4ECDC4',
  success: '#3ECF8E',
  warning: '#FFA500',
  error: '#FF7A85',                   // was #FF4757 (≈4.3:1 on #222)
  info: '#8EA2FF',                    // was #5B7FFF (≈4.2:1 on #222)
  renterBadge: '#8EA2FF',
  hostBadge: '#3ECF8E',
  pi: '#A78BFA',                      // violet text/icons for Pi
  piFill: '#6D28D9',
  onPi: '#FFFFFF',                    // 7.10:1
  border: '#2A2A2A',
  borderLight: '#2A2A2A',
  cardShadow: 'rgba(0, 0, 0, 0.3)',
  overlay: 'rgba(0, 0, 0, 0.7)',
  inputBackground: '#2A2A2A',
  tabBar: '#1A1A1A',
  headerBackground: '#1A1A1A',
  statusBar: 'light' as 'light' | 'dark',
  surface1: 'rgba(255,255,255,0.04)',
  surface2: 'rgba(255,255,255,0.08)',
  surface3: 'rgba(255,255,255,0.15)',
  borderSubtle: 'rgba(255,255,255,0.07)',
  borderFaint: 'rgba(255,255,255,0.05)',
  textFaint: '#A3A3A3',               // was rgba(255,255,255,0.45) (≈3.9:1 measured on device)
  textMuted: '#B8B8B8',               // was rgba(255,255,255,0.6)
  overlayDark: 'rgba(0,0,0,0.5)',
  overlayStrong: 'rgba(0,0,0,0.7)',
  shimmer: '#2A2A2A',
};

export type AppColors = Record<Exclude<keyof typeof darkColorsRaw, 'statusBar'>, string> & { statusBar: 'light' | 'dark' };
export const darkColors: AppColors = darkColorsRaw;

export const lightColors: AppColors = {
  text: '#1A1A1A',
  textSecondary: '#3A4148',
  buttonText: palette.white,          // white on the darker coral fill (5.47:1)
  tabIconDefault: '#5C656E',          // was #999999 (2.6:1)
  tabIconSelected: palette.coralDeep,
  link: palette.coralDeep,
  background: '#F5F5F5',
  backgroundRoot: '#F5F5F5',
  backgroundDefault: '#FFFFFF',
  backgroundSecondary: '#F0F0F0',
  backgroundTertiary: '#E5E5E5',
  card: '#FFFFFF',
  cardElevated: '#FFFFFF',
  primary: palette.coralDeep,         // darker coral fill so white text passes; also passes as text
  secondary: '#0F766E',
  success: '#166534',
  warning: '#92400E',
  error: '#B91C1C',
  info: '#1D4ED8',
  renterBadge: '#1D4ED8',
  hostBadge: '#166534',
  pi: '#6D28D9',
  piFill: '#6D28D9',
  onPi: '#FFFFFF',
  border: '#D8D8D8',
  borderLight: '#E8E8E8',
  cardShadow: 'rgba(0, 0, 0, 0.12)',
  overlay: 'rgba(0, 0, 0, 0.5)',
  inputBackground: '#EBEBEB',
  tabBar: '#FFFFFF',
  headerBackground: '#FFFFFF',
  statusBar: 'dark',
  surface1: 'rgba(0,0,0,0.04)',
  surface2: 'rgba(0,0,0,0.08)',
  surface3: 'rgba(0,0,0,0.14)',
  borderSubtle: 'rgba(0,0,0,0.12)',
  borderFaint: 'rgba(0,0,0,0.08)',
  textFaint: '#5C656E',
  textMuted: '#4A5159',
  overlayDark: 'rgba(0,0,0,0.5)',
  overlayStrong: 'rgba(0,0,0,0.7)',
  shimmer: '#E9ECEF',
};

/** Text-ish keys and the surfaces they must pass 4.5:1 on (used by tests/theme.test.ts). */
export const TEXT_KEYS = ['text', 'textSecondary', 'textMuted', 'textFaint', 'link', 'primary', 'secondary', 'success', 'warning', 'error', 'info', 'pi', 'tabIconDefault', 'tabIconSelected'] as const;
export const SURFACE_KEYS = ['background', 'backgroundRoot', 'backgroundDefault', 'backgroundSecondary', 'card', 'cardElevated', 'inputBackground', 'headerBackground', 'tabBar'] as const;
export const FILL_PAIRS: Array<[keyof AppColors, keyof AppColors]> = [['buttonText', 'primary'], ['onPi', 'piFill']];

/** Pick the palette for a resolved scheme. */
export const colorsFor = (scheme: 'light' | 'dark'): AppColors => (scheme === 'dark' ? darkColors : lightColors);
