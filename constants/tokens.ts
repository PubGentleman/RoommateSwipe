import { contrastRatio } from '../utils/contrast';
/**
 * Design tokens — Direction A "Transit Grid" (locked Dec 25, 2026).
 * Light mode is active. Dark mode is scaffolded for Phase 2.
 * Brand coral #FF5A4A ALWAYS carries #111111 ink text (onCoral). Never white on coral.
 * Pi uses flat amber #FFB000 with #111111 ink (violet retired).
 */
export const palette = {
  coral: '#FF5A4A',       // brand primary fill surface (carry #111111 ink, 1px #111111 border on light)
  coralDeep: '#BD2B24',   // coral-family text/links on light (passes >= 4.5:1)
  coralText: '#BD2B24',   // coral-family text/links on white/paper
  ink: '#111111',
  ink2: '#4A4F55',
  ink3: '#4A4F55',        // muted text on light (passes >= 4.5:1)
  amber: '#FFB000',       // flat Pi badge fill only
  amberText: '#7A4B00',   // amber-family text on light (passes >= 4.5:1)
  green: '#22C55E',
  greenText: '#166534',
  red: '#B91C1C',
  blue: '#1D4ED8',
  white: '#FFFFFF',
  paper: '#F4F4F2',
  surface2: '#E8E8E4',
  darkBg: '#111111',
  darkMuted: '#B8B8B8',
} as const;

export const tokens = {
  primary: palette.coral,
  onPrimary: palette.ink,          // #111111 on #FF5A4A (>= 6:1; never white)
  primaryStrong: palette.coralDeep,
  onPrimaryStrong: palette.white,
  primaryText: palette.coralText,
  hostAccent: palette.amber,
  onHostAccent: palette.ink,       // #111111 on #FFB000 (>= 9.8:1)
  hostAccentText: palette.amberText,
  success: palette.green,
  onSuccess: palette.ink,
  successText: palette.greenText,
  errorText: palette.red,
  infoText: palette.blue,
  textMuted: palette.ink3,
  textMutedOnDark: palette.darkMuted,
} as const;

/** Badge variants as flat solid fills with passing text color. */
export const badgeColors = {
  primary: { bg: palette.coral, fg: palette.ink },
  success: { bg: '#22C55E', fg: palette.ink },
  warning: { bg: palette.amber, fg: palette.ink },
  error: { bg: palette.red, fg: palette.white },
  info: { bg: palette.blue, fg: palette.white },
  default: { bg: palette.surface2, fg: palette.ink },
} as const;

/** Minimum tap target (S3) and readable text floor (S4). */
export const MIN_TAP = 44;
export const MIN_TEXT = 14;
export function hitSlopFor(size: number) {
  const pad = Math.max(0, Math.ceil((MIN_TAP - size) / 2));
  return { top: pad, bottom: pad, left: pad, right: pad };
}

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

export const DARK_MUTED_TEXT = '#B8B8B8';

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
export function opaque(preferred: string | undefined, fallback: string): string {
  return preferred && !isTranslucent(preferred) ? preferred : fallback;
}

/* ----------------------------------------------------------------------------------------
 * Light (active) / Dark (Phase 2 scaffold) Direction A palettes.
 * Every text key reaches >= 4.5:1 on every surface key (enforced by tests/theme.test.ts).
 * ---------------------------------------------------------------------------------------- */
const darkColorsRaw = {
  text: '#F4F4F2',
  textSecondary: '#B8B8B8',
  buttonText: palette.ink,            // #111111 on #FF5A4A
  tabIconDefault: '#B8B8B8',
  tabIconSelected: palette.coral,
  link: palette.coral,
  background: '#111111',
  backgroundRoot: '#111111',
  backgroundDefault: '#1A1A1A',
  backgroundSecondary: '#1A1A1A',
  backgroundTertiary: '#262626',
  card: '#1A1A1A',
  cardElevated: '#262626',
  primary: palette.coral,
  secondary: '#4ECDC4',
  success: '#3ECF8E',
  warning: '#FFB000',
  error: '#FF7A85',
  info: '#8EA2FF',
  renterBadge: '#8EA2FF',
  hostBadge: '#3ECF8E',
  pi: '#FFB000',                      // flat amber Pi (violet retired)
  piFill: '#FFB000',
  onPi: '#111111',
  border: '#F4F4F2',
  borderLight: '#2E2E2E',
  cardShadow: 'rgba(0, 0, 0, 0)',
  overlay: 'rgba(17, 17, 17, 0.7)',
  inputBackground: '#262626',
  tabBar: '#1A1A1A',
  headerBackground: '#1A1A1A',
  statusBar: 'light' as 'light' | 'dark',
  surface1: 'rgba(255,255,255,0.04)',
  surface2: 'rgba(255,255,255,0.08)',
  surface3: 'rgba(255,255,255,0.15)',
  borderSubtle: 'rgba(244,244,242,0.18)',
  borderFaint: 'rgba(244,244,242,0.10)',
  textFaint: '#B8B8B8',
  textMuted: '#B8B8B8',
  overlayDark: 'rgba(17,17,17,0.5)',
  overlayStrong: 'rgba(17,17,17,0.75)',
  shimmer: '#262626',
};

export type AppColors = Record<Exclude<keyof typeof darkColorsRaw, 'statusBar'>, string> & { statusBar: 'light' | 'dark' };
export const darkColors: AppColors = darkColorsRaw;

export const lightColors: AppColors = {
  text: '#111111',
  textSecondary: '#4A4F55',
  buttonText: '#FFFFFF',              // text on primary (coralText #C62F28) for legacy native buttons; Direction A coral fills use #FF5A4A + #111111
  tabIconDefault: '#4A4F55',
  tabIconSelected: palette.coralText,
  link: palette.coralText,
  background: '#F4F4F2',
  backgroundRoot: '#F4F4F2',
  backgroundDefault: '#FFFFFF',
  backgroundSecondary: '#E8E8E4',
  backgroundTertiary: '#E8E8E4',
  card: '#FFFFFF',
  cardElevated: '#FFFFFF',
  primary: palette.coralText,         // passes >= 4.5:1 as text on all light surfaces
  secondary: '#0D6B63',
  success: '#166534',
  warning: '#7A4B00',
  error: '#B91C1C',
  info: '#1D4ED8',
  renterBadge: '#1D4ED8',
  hostBadge: '#166534',
  pi: '#7A4B00',                      // amberText on light surfaces (>= 5.4:1; violet retired)
  piFill: '#FFB000',                  // flat amber Pi badge fill
  onPi: '#111111',                    // ink pi glyph on amber (>= 9.8:1)
  border: '#111111',
  borderLight: '#D4D4CE',
  cardShadow: 'rgba(0, 0, 0, 0)',
  overlay: 'rgba(17, 17, 17, 0.5)',
  inputBackground: '#E8E8E4',
  tabBar: '#FFFFFF',
  headerBackground: '#FFFFFF',
  statusBar: 'dark',
  surface1: 'rgba(17,17,17,0.04)',
  surface2: 'rgba(17,17,17,0.08)',
  surface3: 'rgba(17,17,17,0.14)',
  borderSubtle: 'rgba(17,17,17,0.18)',
  borderFaint: 'rgba(17,17,17,0.10)',
  textFaint: '#4A4F55',
  textMuted: '#4A4F55',
  overlayDark: 'rgba(17,17,17,0.5)',
  overlayStrong: 'rgba(17,17,17,0.75)',
  shimmer: '#E8E8E4',
};

export const TEXT_KEYS = ['text', 'textSecondary', 'textMuted', 'textFaint', 'link', 'primary', 'secondary', 'success', 'warning', 'error', 'info', 'pi', 'tabIconDefault', 'tabIconSelected'] as const;
export const SURFACE_KEYS = ['background', 'backgroundRoot', 'backgroundDefault', 'backgroundSecondary', 'card', 'cardElevated', 'inputBackground', 'headerBackground', 'tabBar'] as const;
export const FILL_PAIRS: Array<[keyof AppColors, keyof AppColors]> = [['buttonText', 'primary'], ['onPi', 'piFill']];

export const colorsFor = (scheme: 'light' | 'dark'): AppColors => (scheme === 'dark' ? darkColors : lightColors);
