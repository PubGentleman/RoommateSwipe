import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  handleLegalBack,
  resolveLegalBackTarget,
  nativeLegalScreenOptions,
  LEGAL_ROUTE_NAMES,
} from '../navigation/legalHeaderOptions';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

function nav(opts: { canGoBack: boolean; routeNames?: unknown; reset?: boolean; replace?: boolean }) {
  return {
    canGoBack: vi.fn(() => opts.canGoBack),
    goBack: vi.fn(),
    getState: vi.fn(() => (opts.routeNames === undefined ? {} : { routeNames: opts.routeNames })),
    reset: opts.reset === false ? undefined : vi.fn(),
    replace: opts.replace === false ? undefined : vi.fn(),
    navigate: vi.fn(),
  };
}

describe('native legal back fallback (cold-open deep links)', () => {
  it('goes back when the stack has a previous screen', () => {
    const n = nav({ canGoBack: true, routeNames: ['Login', 'PrivacyPolicy'] });
    handleLegalBack(n);
    expect(n.goBack).toHaveBeenCalledTimes(1);
    expect(n.reset).not.toHaveBeenCalled();
    expect(n.navigate).not.toHaveBeenCalled();
  });

  const cases: Array<[string, string[], string]> = [
    ['signed-in main stack', ['Main', 'NotFound', 'TermsOfService', 'PrivacyPolicy', 'FairHousing'], 'Main'],
    ['profile stack', ['ProfileMain', 'Payment', 'PrivacyPolicy', 'TermsOfService', 'FairHousing', 'About'], 'ProfileMain'],
    ['signed-out stack (Login registered after web routes)', ['WebLanding', 'SignUp', 'WebPrivacyPolicy', 'Login', 'TermsOfService', 'PrivacyPolicy', 'FairHousing'], 'Login'],
    ['consent gate', ['ConsentGate', 'TermsOfService', 'PrivacyPolicy', 'FairHousing'], 'ConsentGate'],
    ['renter intent onboarding', ['OnboardingIntent', 'TermsOfService', 'PrivacyPolicy', 'FairHousing'], 'OnboardingIntent'],
    ['create profile / questionnaire onboarding', ['OnboardingProfile', 'TermsOfService', 'PrivacyPolicy', 'FairHousing'], 'OnboardingProfile'],
    ['host type onboarding', ['OnboardingHostType', 'HostCompanySetup', 'HostAgentSetup', 'TermsOfService', 'PrivacyPolicy', 'FairHousing'], 'OnboardingHostType'],
    ['plan onboarding', ['OnboardingPlan', 'TermsOfService', 'PrivacyPolicy', 'FairHousing'], 'OnboardingPlan'],
    ['birthday onboarding', ['OnboardingBirthday', 'PrivacyPolicy'], 'OnboardingBirthday'],
    ['legal registered first, home later', ['PrivacyPolicy', 'TermsOfService', 'FairHousing', 'WebTermsOfService', 'RoleSelection'], 'RoleSelection'],
  ];

  for (const [label, routeNames, expected] of cases) {
    it(`cold open resets to the stack home: ${label} -> ${expected}`, () => {
      const n = nav({ canGoBack: false, routeNames });
      handleLegalBack(n);
      expect(n.goBack).not.toHaveBeenCalled();
      expect(n.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: expected }] });
      expect(n.navigate).not.toHaveBeenCalled();
    });
  }

  it('prefers Main over ProfileMain/Login when several homes are registered', () => {
    expect(resolveLegalBackTarget(['Login', 'ProfileMain', 'Main'])).toBe('Main');
    expect(resolveLegalBackTarget(['Login', 'ProfileMain'])).toBe('ProfileMain');
  });

  it('never targets a legal route', () => {
    for (const legal of LEGAL_ROUTE_NAMES) expect(resolveLegalBackTarget([legal])).toBeUndefined();
    expect(resolveLegalBackTarget([...LEGAL_ROUTE_NAMES])).toBeUndefined();
  });

  it('does nothing and does not throw when there is no other route or no state', () => {
    for (const routeNames of [[], ['PrivacyPolicy'], undefined, null, 'nope', [1, 2]]) {
      const n = nav({ canGoBack: false, routeNames });
      expect(() => handleLegalBack(n)).not.toThrow();
      expect(n.reset).not.toHaveBeenCalled();
      expect(n.replace).not.toHaveBeenCalled();
      expect(n.navigate).not.toHaveBeenCalled();
    }
    expect(() => handleLegalBack(undefined)).not.toThrow();
    expect(() => handleLegalBack({})).not.toThrow();
    const throwing = { canGoBack: () => { throw new Error('boom'); } };
    expect(() => handleLegalBack(throwing)).not.toThrow();
  });

  it('falls back to replace, then navigate, when reset is unavailable', () => {
    const r = nav({ canGoBack: false, routeNames: ['OnboardingProfile', 'PrivacyPolicy'], reset: false });
    handleLegalBack(r);
    expect(r.replace).toHaveBeenCalledWith('OnboardingProfile');

    const g = nav({ canGoBack: false, routeNames: ['OnboardingProfile', 'PrivacyPolicy'], reset: false, replace: false });
    handleLegalBack(g);
    expect(g.navigate).toHaveBeenCalledWith('OnboardingProfile');
  });

  it('every navigator that registers native legal screens uses the shared back header', () => {
    const root = read('navigation/RootNavigator.tsx');
    const count = (root.match(/options=\{nativeLegalScreenOptions\(/g) || []).length;
    const screens = (root.match(/component=\{(TermsOfServiceScreen|PrivacyPolicyScreen|FairHousingScreen)\}/g) || []).length;
    expect(screens).toBeGreaterThan(0);
    expect(count).toBe(screens);
    const profile = read('navigation/ProfileStackNavigator.tsx');
    expect((profile.match(/legalBackHeaderLeft\(navigation/g) || []).length).toBe(3);
    const opts = nativeLegalScreenOptions('Privacy Policy')({ navigation: {} });
    expect(opts.headerShown).toBe(true);
    expect(opts.headerBackVisible).toBe(false);
    expect(typeof opts.headerLeft).toBe('function');
  });
});

describe('native legal header contrast', () => {
  it('back chevron is themed, not hardcoded white, with a 44pt target and Back label', () => {
    const src = read('navigation/legalHeaderOptions.tsx');
    expect(src).not.toContain("'#FFFFFF'");
    expect(src).toContain('tintColor ?? theme.text');
    expect(src).toContain('minWidth: 44');
    expect(src).toContain('minHeight: 44');
    expect(src).toContain('accessibilityRole="button"');
    expect(src).toContain('accessibilityLabel="Back"');
    expect(src).toContain('headerStyle: { backgroundColor: theme.headerBackground }');
    expect(src).toContain('headerTitleStyle: { color: theme.text }');
  });
});

describe('native Terms of Service theme + copyright', () => {
  const src = read('screens/shared/TermsOfServiceScreen.tsx');

  it('screen background follows the active theme (no hardcoded near-black)', () => {
    expect(src).not.toMatch(/backgroundColor:\s*['"]#0a0a0a['"]/i);
    // Dec 27 2026: Legal Screens D3 renders on the fixed light D3 canvas (#F2F3F5).
    expect(src).toContain('LegalD3Page');
    expect(read('components/legal/LegalD3.tsx')).toContain("canvas: '#F2F3F5',");
  });

  it('has no hardcoded dark-only or washed-out greys for text', () => {
    for (const hex of ['#0a0a0a', '#0d0d0d', '#141414', '#9ca3af']) {
      expect(src.toLowerCase()).not.toContain(`'${hex}'`);
    }
    expect(src).toContain('LEGAL_D3.secondary');
  });

  it('has no stale 2025 Rhome copyright', () => {
    expect(src).not.toContain('2025 Rhome');
    expect(src).toContain('© 2026 Rhome. All rights reserved.');
  });

  it('Privacy and Fair Housing native screens use theme backgrounds too', () => {
    for (const f of ['screens/shared/PrivacyPolicyScreen.tsx', 'screens/shared/FairHousingScreen.tsx']) {
      const s = read(f);
      expect(s).toContain('LegalD3Page');
      expect(s).not.toMatch(/backgroundColor:\s*['"]#(0a0a0a|0d0d0d|141414|111111)['"]/i);
    }
  });
});

describe('Login logo pill', () => {
  it('horizontal RhomeLogo uses the transparent logo assets, not the opaque white-background PNG', () => {
    const src = read('components/RhomeLogo.tsx');
    expect(src).toContain('assets/web/rhome-logo-onlight.png');
    expect(src).toContain('assets/web/rhome-logo-ondark.png');
    expect(src).not.toContain("require('../assets/rhome-logo-light.png')");
    expect(read('screens/auth/LoginScreen.tsx')).not.toMatch(/logoWrap:\s*\{[^}]*backgroundColor/);
  });
});
