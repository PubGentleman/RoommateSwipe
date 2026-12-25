/**
 * P0 Dec 24 2026: a password-reset email link lands on /auth/new-password with the recovery session active, and
 * RootNavigator renders WebNewPasswordScreen directly inside NavigationContainer, OUTSIDE any <Stack.Screen>.
 * <WebPage> drew the account sidebar / role shells, which call useRoute() and throw
 * "Couldn't find a route object. Is your component inside a screen in a navigator?" -> ErrorBoundary.
 */
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';

let current: any = null;
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: current, passwordRecoveryMode: true, clearPasswordRecovery: () => {}, logout: async () => {} }),
}));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('../components/WebBrandLogo', () => ({ WebBrandLogo: () => null }));
vi.mock('@expo/vector-icons', () => import('./mocks/vectorIcons'));
// Exactly like React Navigation 7: inside NavigationContainer but outside a <Stack.Screen>, useNavigation() works
// (falls back to the container ref) while useRoute() throws. The real package cannot be loaded by the node runner.
vi.mock('@react-navigation/native', () => ({
  useRoute: () => { throw new Error("Couldn't find a route object. Is your component inside a screen in a navigator?"); },
  useNavigation: () => ({ navigate: () => {} }),
}));

import WebNewPasswordScreen from '../screens/web/WebNewPasswordScreen';
import { needsTermsConsent } from '../utils/legalConsent';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const render = (user: any) => { current = user; return renderToStaticMarkup(<WebNewPasswordScreen onComplete={() => {}} />); };

describe('password reset screen rendered outside a <Stack.Screen> (recovery mode)', () => {
  const cases: [string, any][] = [
    ['signed-in recovery session, renter who has NOT accepted Terms yet', { id: 'u1', role: 'renter', termsAcceptedAt: null, privacyAcceptedAt: null }],
    ['signed-in recovery session, host', { id: 'u2', role: 'host', hostType: 'landlord' }],
    ['signed-in recovery session, agent', { id: 'u3', role: 'host', hostType: 'agent' }],
    ['signed-in recovery session, company', { id: 'u4', role: 'host', hostType: 'company' }],
    ['signed out (no session)', null],
  ];
  for (const [label, user] of cases) {
    it(`renders the new-password form without throwing: ${label}`, () => {
      let html = '';
      expect(() => { html = render(user); }).not.toThrow();
      expect(html).toContain('Set a new password');
      expect(html).toContain('Confirm password');
      expect(html).toContain('new-password-standalone');
    });
  }

  it('the smoke-test account shape really is one that still needs Terms consent', () => {
    const u = { id: 'u1', role: 'renter', termsAcceptedAt: null, privacyAcceptedAt: null };
    expect(needsTermsConsent(u as any)).toBe(true);
  });

  it('WebNewPasswordScreen uses no WebPage / sidebar / route hooks', () => {
    const s = strip(read('screens/web/WebNewPasswordScreen.tsx'));
    expect(s).not.toMatch(/<WebPage[\s>]/);
    expect(s).not.toMatch(/useRoute\(/);
    expect(s).not.toMatch(/ContextualSidebar|HostShell|AgentShell|CompanyShell/);
  });

  it('native NewPasswordScreen has no route / navigation / sidebar hooks either', () => {
    const s = strip(read('screens/auth/NewPasswordScreen.tsx'));
    expect(s).not.toMatch(/useRoute\(|useNavigation\(|WebPage|Sidebar/);
  });

  it('RootNavigator shows the recovery screens before the Terms consent gate, outside any Stack.Navigator', () => {
    const s = read('navigation/RootNavigator.tsx');
    const rec = s.indexOf('if (passwordRecoveryMode)');
    const consent = s.indexOf('if (needsTermsConsent(user))');
    expect(rec).toBeGreaterThan(-1);
    expect(rec).toBeLessThan(consent);
    const block = s.slice(rec, s.indexOf('if (!user)', rec));
    expect(block).toContain('<WebNewPasswordScreen');
    expect(block).toContain('<NewPasswordScreen');
    expect(block).not.toContain('<Stack.Navigator');
  });
});
