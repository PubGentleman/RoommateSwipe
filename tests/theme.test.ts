/** Appearance (Light / Dark / System): palette contrast + preference persistence. */
import { describe, it, expect, beforeEach } from 'vitest';
import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { contrastRatio } from '../utils/contrast';
import { lightColors, darkColors, TEXT_KEYS, SURFACE_KEYS, FILL_PAIRS, colorsFor, type AppColors } from '../constants/tokens';
import { Colors } from '../constants/theme';
import {
  THEME_STORAGE_KEY, DEFAULT_THEME_PREFERENCE, loadThemePreference, saveThemePreference, resolveTheme, isThemePreference,
} from '../contexts/themePreference';
import { ThemeProvider } from '../contexts/ThemeContext';
import { AppearancePicker } from '../components/AppearancePicker';

const HEX = /^#[0-9a-f]{6}$/i;
const palettes: Array<[string, AppColors]> = [['light', lightColors], ['dark', darkColors]];

describe('theme palettes: WCAG 4.5:1 text contrast', () => {
  for (const [name, p] of palettes) {
    for (const tk of TEXT_KEYS) for (const sk of SURFACE_KEYS) {
      it(`${name}: ${tk} on ${sk} ≥ 4.5`, () => {
        expect(p[tk], `${tk} must be opaque hex`).toMatch(HEX);
        expect(p[sk], `${sk} must be opaque hex`).toMatch(HEX);
        expect(contrastRatio(p[tk], p[sk])).toBeGreaterThanOrEqual(4.5);
      });
    }
    for (const [fg, bg] of FILL_PAIRS) {
      it(`${name}: ${String(fg)} on ${String(bg)} fill ≥ 4.5`, () => {
        expect(contrastRatio(p[fg] as string, p[bg] as string)).toBeGreaterThanOrEqual(4.5);
      });
    }
    it(`${name}: same keys as the other palette`, () => {
      expect(Object.keys(p).sort()).toEqual(Object.keys(darkColors).sort());
    });
  }
  it('Direction A coral primary in both (dark: coral fill + ink text; light: coralText on surface)', () => {
    expect(darkColors.primary).toBe('#FF5A4A');
    expect(darkColors.buttonText).toBe('#111111');
    expect(lightColors.primary).toBe('#BD2B24');
    expect(lightColors.buttonText).toBe('#FFFFFF');
  });
  it('coral for Pi in both (violet and amber retired)', () => {
    expect(lightColors.piFill).toBe('#FFE9E6');
    expect(lightColors.onPi).toBe('#C62F28');
    expect(darkColors.piFill).toBe('#FFE9E6');
    expect(darkColors.onPi).toBe('#C62F28');
    expect(lightColors.pi.toLowerCase()).not.toMatch(/^#(a78bfa|6d28d9)$/);
    expect(darkColors.pi.toLowerCase()).not.toMatch(/^#(a78bfa|6d28d9)$/);
  });
  it('constants/theme Colors re-export the token palettes (one source)', () => {
    expect(Colors.light).toBe(lightColors);
    expect(Colors.dark).toBe(darkColors);
    expect(colorsFor('light')).toBe(lightColors);
  });
});

describe('appearance preference', () => {
  beforeEach(async () => { await AsyncStorage.removeItem(THEME_STORAGE_KEY); });

  it('defaults to System when nothing is saved', async () => {
    expect(DEFAULT_THEME_PREFERENCE).toBe('system');
    expect(await loadThemePreference()).toBe('system');
  });
  it('persists each choice per device and reads it back', async () => {
    for (const p of ['light', 'dark', 'system'] as const) {
      await saveThemePreference(p);
      expect(await AsyncStorage.getItem(THEME_STORAGE_KEY)).toBe(p);
      expect(await loadThemePreference()).toBe(p);
    }
  });
  it('ignores a corrupt saved value (falls back to System)', async () => {
    await AsyncStorage.setItem(THEME_STORAGE_KEY, 'purple');
    expect(await loadThemePreference()).toBe('system');
  });
  it('rejects invalid values on save', async () => {
    await expect(saveThemePreference('purple' as any)).rejects.toThrow();
    expect(isThemePreference('dark')).toBe(true);
  });
  it('System follows the device; explicit choices win', () => {
    expect(resolveTheme('system', 'light')).toBe('light');
    expect(resolveTheme('system', 'dark')).toBe('dark');
    expect(resolveTheme('system', null)).toBe('dark');
    expect(resolveTheme('light', 'dark')).toBe('light');
    expect(resolveTheme('dark', 'light')).toBe('dark');
  });
  it('Settings picker renders three radios with the saved one checked', () => {
    const html = renderToStaticMarkup(React.createElement(ThemeProvider as any, { initialPreference: 'light' }, React.createElement(AppearancePicker)));
    for (const v of ['light', 'dark', 'system']) expect(html).toContain(`data-testid="appearance-${v}"`);
    expect((html.match(/role="radio"/g) || []).length).toBe(3);
    expect(html).toMatch(/aria-checked="true"[^>]*data-testid="appearance-light"|data-testid="appearance-light"[^>]*aria-checked="true"/);
  });
});
