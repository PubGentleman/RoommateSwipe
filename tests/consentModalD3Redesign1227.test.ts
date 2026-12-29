import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { CONSENT_COPY } from '../utils/legalConsent';
import { PI_PROFILE_LEGAL_STRINGS } from '../constants/piProfileStrings';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const src = read('screens/auth/ConsentGateScreen.tsx');

describe('Dec 29 2026: "Before you start" consent gate D3 visual design + Legal Pi disclosure', () => {
  it('uses verbatim Legal copy (Terms checkbox + Pi activity disclosure) and removes "Pi does not read chats today"', () => {
    expect(CONSENT_COPY.title).toBe('Before you start');
    expect(CONSENT_COPY.termsLabel).toContain('Privacy Policy');
    expect(PI_PROFILE_LEGAL_STRINGS.prompt_body_1).toContain('Pi learns your housing preferences from your activity in Rhome.');
    expect(src).toContain('COPY.termsLabel');
    expect(src).toContain('COPY.piPromptTitle');
    expect(src).not.toMatch(/does not read chats today/i);
  });

  it('keeps behavior: link destinations, Continue disabled until Terms & AI choice selected, Log out', () => {
    expect(src).toContain('WebTermsOfService');
    expect(src).toContain('WebPrivacyPolicy');
    expect(src).toContain('disabled={saving || !agree}');
    expect(src).toContain('if (!agree) { setError(COPY.mustAgree); return; }');
    expect(src).toContain('acceptTerms(');
    expect(src).toContain('logout()');
  });

  it('uses D3 canvas, centered card, 16px radius, and hairline border', () => {
    expect(src).toContain("canvas: '#F2F3F5'");
    expect(src).toContain("coral: '#FF5A4A'");
    expect(src).toContain('maxWidth: 540');
    expect(src).toContain('borderRadius: 16');
  });

  it('has no text under 14px', () => {
    const sizes = [...src.matchAll(/fontSize: ([0-9.]+)/g)].map((m) => Number(m[1]));
    expect(sizes.length).toBeGreaterThan(5);
    expect(sizes.filter((n) => n < 14)).toEqual([]);
  });

  it('native iOS/Android: safe-area padding + ScrollView; shared by web and native in RootNavigator', () => {
    expect(src).toContain("import { useSafeAreaInsets } from 'react-native-safe-area-context';");
    expect(src).toContain('<ScrollView');
    const nav = read('navigation/RootNavigator.tsx');
    expect(nav).toContain("import ConsentGateScreen from '../screens/auth/ConsentGateScreen';");
    expect(nav).toContain('<Stack.Screen name="ConsentGate" component={ConsentGateScreen} />');
  });
});
