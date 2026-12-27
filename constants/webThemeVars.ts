/**
 * Web Direction 3 Marketplace CSS variables.
 * Light mode is active in Phase 1; dark mode tokens are scaffolded for Phase 2.
 * Hex values live in theme/rhomeTokens.ts.
 */
import { getRhomeColors } from '../theme/rhomeTokens';

const LIGHT = getRhomeColors('light');
const DARK = getRhomeColors('dark');

export const WEB_VAR_KEYS = ['bg', 'bg2', 'bg3', 'ink', 'ink2', 'ink3', 'ink4', 'line', 'lineLight', 'primaryDark', 'primaryLight', 'secondaryLight'] as const;
export type WebVarKey = typeof WEB_VAR_KEYS[number];

export const WEB_LIGHT: Record<WebVarKey, string> = {
  bg: LIGHT.surface, bg2: LIGHT.bg, bg3: LIGHT.surface2,
  ink: LIGHT.ink, ink2: LIGHT.muted, ink3: LIGHT.muted, ink4: LIGHT.muted,
  line: LIGHT.rule, lineLight: '#E4E6EB',
  primaryDark: LIGHT.coralText, primaryLight: LIGHT.coralTint, secondaryLight: LIGHT.amberTint,
};
export const WEB_DARK: Record<WebVarKey, string> = {
  bg: DARK.surface, bg2: DARK.bg, bg3: DARK.surface2,
  ink: DARK.ink, ink2: DARK.muted, ink3: DARK.muted, ink4: DARK.borderStrong,
  line: DARK.rule, lineLight: '#2E2E2E',
  primaryDark: DARK.coralText, primaryLight: DARK.coralTint, secondaryLight: DARK.amberTint,
};

const cssName = (k: string) => `--rh-${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}`;
export const webVar = (k: WebVarKey) => `var(${cssName(k)}, ${WEB_LIGHT[k]})`;

export function webThemeCss(): string {
  const block = (m: Record<WebVarKey, string>) => WEB_VAR_KEYS.map((k) => `${cssName(k)}:${m[k]};`).join('');
  return `:root{${block(WEB_LIGHT)}color-scheme:light;}:root[data-rh-theme="dark"]{${block(WEB_DARK)}color-scheme:dark;}`
    + `:root[data-rh-theme="dark"] body{background:${WEB_DARK.bg2};}`;
}

export function applyWebTheme(scheme: 'light' | 'dark'): void {
  if (typeof document === 'undefined') return;
  let el = document.getElementById('rh-theme-vars') as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement('style');
    el.id = 'rh-theme-vars';
    el.textContent = webThemeCss();
    document.head.appendChild(el);
  }
  // D3 web is light-only for now (dark tokens are scaffolded for Phase 2). Ignore 'dark' so OS dark mode never
  // turns signed-in web screens into low-contrast dark slabs.
  void scheme;
  document.documentElement.setAttribute('data-rh-theme', 'light');
}
