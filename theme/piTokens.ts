/**
 * Pi Daily Feed tokens — synced with Direction 3 Marketplace.
 * Light is active. Dark values are scaffolded and stay off until approved.
 * Colors come from central rhomeTokens so Pi surfaces never hardcode coral or amber hex.
 */
import { getRhomeColors, rhomeTokens, type RhomeThemeMode } from './rhomeTokens';

export const PI_FONT_MIN = 14;
export const PI_INPUT_SIZE = 16;

export const piSpace = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const piRadius = { none: 0, chip: 999, control: 16, card: 16 } as const;
export const piSize = {
  badgeInline: 20,
  badgeNav: 28,
  badgeHeader: 36,
  badgeComposer: 40,
  touchMin: 44,
  buttonHeight: 48,
  iconButton: 44,
  sendButton: 44,
  inputHeight: 48,
  tabBar: 64,
  feedColumn: 680,
  rail: 320,
} as const;

export function getPiColors(mode: RhomeThemeMode = rhomeTokens.activeMode) {
  const c = getRhomeColors(mode);
  return {
    // Pi controls use Rhome coral (Dec 29 2026); key names are kept for existing callers.
    amber: '#FF5A4A',
    onAmber: '#111111',
    amberText: mode === 'dark' ? '#FF8B7F' : '#C62F28',
    amberTint: mode === 'dark' ? 'rgba(255,90,74,0.14)' : '#FFF1EF',
    badgeBorder: '#FF5A4A',
    border: c.rule,
    borderStrong: c.borderStrong,
    bg: c.bg,
    surface: c.surface,
    surfaceMuted: c.surface2,
    text: c.ink,
    muted: c.muted,
    onInk: c.bg,
    action: c.coral,
    actionPressed: c.coralPressed,
    onAction: c.onCoral,
    actionText: c.coralText,
    success: c.success,
    error: c.error,
  };
}

export type PiColors = ReturnType<typeof getPiColors>;
