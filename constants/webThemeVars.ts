/**
 * Web Direction A "Transit Grid" CSS variables.
 * Light mode is active in Phase 1; dark mode tokens are scaffolded for Phase 2.
 */
export const WEB_VAR_KEYS = ['bg', 'bg2', 'bg3', 'ink', 'ink2', 'ink3', 'ink4', 'line', 'lineLight', 'primaryDark', 'primaryLight', 'secondaryLight'] as const;
export type WebVarKey = typeof WEB_VAR_KEYS[number];

export const WEB_LIGHT: Record<WebVarKey, string> = {
  bg: '#FFFFFF', bg2: '#F4F4F2', bg3: '#E8E8E4',
  ink: '#111111', ink2: '#4A4F55', ink3: '#4A4F55', ink4: '#4A4F55',
  line: '#111111', lineLight: '#D4D4CE',
  primaryDark: '#C62F28', primaryLight: '#FFE9E6', secondaryLight: '#FFF1D6',
};
export const WEB_DARK: Record<WebVarKey, string> = {
  bg: '#1A1A1A', bg2: '#111111', bg3: '#262626',
  ink: '#F4F4F2', ink2: '#B8B8B8', ink3: '#B8B8B8', ink4: '#8A8A8A',
  line: '#F4F4F2', lineLight: '#2E2E2E',
  primaryDark: '#FF5A4A', primaryLight: '#35201E', secondaryLight: '#3A2E12',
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
  document.documentElement.setAttribute('data-rh-theme', scheme);
}
