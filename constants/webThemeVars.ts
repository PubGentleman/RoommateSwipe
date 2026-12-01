/**
 * Web dark mode via CSS variables (react-native-web passes `var(...)` colors through to CSS).
 * The web shell palette (screens/web/_shell.tsx `C`) reads its NEUTRAL colors from these
 * variables with the light value as fallback, so the 140+ web screens follow
 * ThemeProvider (Light / Dark / System) without a remount. Accent colors stay fixed hex
 * because some screens append alpha suffixes (e.g. `tint + '22'`).
 * Dark values come from constants/tokens.ts dark palette; text pairs are ≥4.5:1 on bg/bg2.
 */
export const WEB_VAR_KEYS = ['bg', 'bg2', 'bg3', 'ink', 'ink2', 'ink3', 'ink4', 'line', 'lineLight', 'primaryDark', 'primaryLight', 'secondaryLight'] as const;
export type WebVarKey = typeof WEB_VAR_KEYS[number];

export const WEB_LIGHT: Record<WebVarKey, string> = {
  bg: '#FFFFFF', bg2: '#F7F8FA', bg3: '#EEF0F3',
  ink: '#0F172A', ink2: '#334155', ink3: '#64748B', ink4: '#64748B',
  line: '#E2E8F0', lineLight: '#EDF1F5',
  primaryDark: '#E8444A', primaryLight: '#FFEEEE', secondaryLight: '#E6FAF8',
};
export const WEB_DARK: Record<WebVarKey, string> = {
  bg: '#1A1A1A', bg2: '#111111', bg3: '#2A2A2A',
  ink: '#FFFFFF', ink2: '#D4D4D4', ink3: '#A3A3A3', ink4: '#8A8A8A',
  line: '#2E2E2E', lineLight: '#242424',
  primaryDark: '#FF8A8A', primaryLight: 'rgba(255,107,107,0.16)', secondaryLight: 'rgba(78,205,196,0.16)',
};

const cssName = (k: string) => `--rh-${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}`;
/** `var(--rh-bg, #FFFFFF)` — light fallback keeps SSR/no-JS and native-on-web previews light. */
export const webVar = (k: WebVarKey) => `var(${cssName(k)}, ${WEB_LIGHT[k]})`;

export function webThemeCss(): string {
  const block = (m: Record<WebVarKey, string>) => WEB_VAR_KEYS.map((k) => `${cssName(k)}:${m[k]};`).join('');
  return `:root{${block(WEB_LIGHT)}color-scheme:light;}:root[data-rh-theme="dark"]{${block(WEB_DARK)}color-scheme:dark;}`
    + `:root[data-rh-theme="dark"] body{background:${WEB_DARK.bg2};}`;
}

/** Called by ThemeProvider on web whenever the resolved scheme changes. No-op off web. */
export function applyWebTheme(scheme: 'light' | 'dark'): void {
  if (typeof document === 'undefined') return;
  let el = document.getElementById('rh-theme-vars') as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement('style');
    el.id = 'rh-theme-vars';
    el.textContent = webThemeCss();
    document.head.appendChild(el);
  }
  document.documentElement.setAttribute('data-rh-theme', scheme);
}
