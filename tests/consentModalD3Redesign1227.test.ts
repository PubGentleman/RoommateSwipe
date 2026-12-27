import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { CONSENT_COPY } from '../utils/legalConsent';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
const src = read('screens/auth/ConsentGateScreen.tsx');

function lum(hex: string) {
  const h = hex.replace('#', '');
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a: string, b: string) {
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

describe('Dec 27 2026: "Before you start" consent gate D3 visual redesign (Designer spec)', () => {
  it('keeps 100% verbatim copy and element parity', () => {
    expect(CONSENT_COPY.title).toBe('Before you start');
    expect(CONSENT_COPY.body).toBe('Rhome is a free NYC beta for adults 18+. Please read and accept our Terms and Privacy Policy.');
    expect(CONSENT_COPY.termsLabel).toBe('I agree to the Terms of Service and Privacy Policy.');
    expect(CONSENT_COPY.piLabel).toBe('Optional, and separate from agreeing to the Terms: let Pi learn from my chats to give better suggestions when that feature launches. Pi does not read chats today. Leaving this unchecked keeps it off. You can change this any time in Settings.');
    expect(CONSENT_COPY.continue).toBe('Continue');
    expect(CONSENT_COPY.mustAgree).toBe('Please check the box to agree to the Terms and Privacy Policy.');
    expect(CONSENT_COPY.failed).toBe('Could not save. Check your connection and try again.');
    for (const s of ['{COPY.title}', '{COPY.body}', '{COPY.termsLabel}', '{COPY.piLabel}', '{COPY.continue}', 'COPY.mustAgree', 'COPY.failed',
      'Optional — not required to continue', '>Log out<', '<RhomeLogo size="lg"']) expect(src).toContain(s);
    expect(src).toContain('<Link label="Read the Terms" onPress={() => openDoc(\'terms\')} />');
    expect(src).toContain('<Link label="Read the Privacy Policy" onPress={() => openDoc(\'privacy\')} />');
    expect(src).toContain('<Link label="Fair Housing Notice" onPress={() => openDoc(\'fair_housing\')} />');
    for (const id of ['testID="consent-gate"', 'testID="consent-terms"', 'testID="consent-pi-learning"', 'testID="consent-pi-learning-group"', 'testID="consent-continue"']) expect(src).toContain(id);
    for (const role of ['accessibilityRole="header"', 'accessibilityRole="link"', 'accessibilityRole="checkbox"', 'accessibilityRole="button"', 'accessibilityRole="alert"']) expect(src).toContain(role);
  });

  it('keeps behavior: link destinations, Continue disabled until Terms checked, Pi optional/off by default, Log out', () => {
    expect(src).toContain("which === 'privacy' ? 'WebPrivacyPolicy' : 'WebTermsOfService'");
    expect(src).toContain("which === 'terms' ? 'TermsOfService' : which === 'privacy' ? 'PrivacyPolicy' : 'FairHousing'");
    expect(src).toContain("{ section: 'fair-housing' }");
    expect(src).toContain('disabled={saving || !agree}');
    expect(src).toContain('a11yState({ disabled: saving || !agree })');
    expect(src).toContain('const [agree, setAgree] = useState(false);');
    expect(src).toContain('const [piLearning, setPiLearning] = useState(false);');
    expect(src).toContain('acceptTerms(TERMS_VERSION, piLearning)');
    expect(src).toContain('setAgree(!agree); setError(\'\');');
    expect(src).toContain('onPress={() => logout()}');
    expect(src).not.toMatch(/disabled=\{[^}]*piLearning/);
  });

  it('uses the D3 canvas, centered 540px card, 16px radius and hairline border', () => {
    expect(src).toContain("canvas: '#F2F3F5'");
    expect(src).toContain("card: '#FFFFFF'");
    expect(src).toContain("hairlineCard: 'rgba(17,17,17,0.08)'");
    expect(src).toMatch(/shadowWrap: \{[\s\S]*?maxWidth: 540,[\s\S]*?borderRadius: 16,/);
    expect(src).toMatch(/card: \{ width: '100%', borderRadius: 16, borderWidth: 1, borderColor: D3\.hairlineCard/);
  });

  it('legal links are deep-coral underlined 44px tap targets in a wrapping centered row', () => {
    expect(src).toContain("deepCoral: '#C62F28'");
    expect(src).toMatch(/link: \{[^}]*textDecorationLine: 'underline', color: D3\.deepCoral/);
    expect(src).toMatch(/linkTap: \{ minHeight: 44/);
    expect(src).toMatch(/links: \{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center'/);
    expect(contrast('#C62F28', '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
  });

  it('checkbox rows: checked tint + deep-coral edge, coral box with ink check (not white), grey unchecked box, Pi row on #F7F8FA', () => {
    expect(src).toContain("checkedTint: '#FFF5F4'");
    expect(src).toContain("optionalFill: '#F7F8FA'");
    expect(src).toContain("uncheckedBox: '#6B7280'");
    expect(src).toContain('<Feather name="check" size={16} color={D3.ink} />');
    expect(src).not.toContain('name="check" size={16} color="#fff"');
    expect(src).toMatch(/rowOn: \{ backgroundColor: D3\.checkedTint, borderColor: D3\.deepCoral \}/);
    expect(src).toMatch(/boxOn: \{ backgroundColor: D3\.coral, borderWidth: 1\.5, borderColor: D3\.deepCoral \}/);
    expect(src).toContain('optional && !on ? st.rowOptional : null');
    expect(src).toMatch(/row: \{[\s\S]*?borderRadius: 12/);
    expect(contrast('#111111', '#FF5A4A')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#6B7280', '#FFFFFF')).toBeGreaterThanOrEqual(3);
    expect(contrast('#6B7280', '#F7F8FA')).toBeGreaterThanOrEqual(3);
  });

  it('optional heading is 14px bold sentence case (no uppercase transform)', () => {
    expect(src).toMatch(/optionalHeading: \{ fontSize: 14, fontWeight: '700'/);
    expect(src).not.toContain("textTransform: 'uppercase'");
  });

  it('Continue: ink on coral when enabled, solid grey with #4B5563 ink when disabled (no 0.5 opacity)', () => {
    expect(src).toMatch(/btnOn: \{ backgroundColor: D3\.coral \}/);
    expect(src).toMatch(/btnOff: \{ backgroundColor: D3\.disabledFill \}/);
    expect(src).toContain("disabledFill: '#E5E7EB'");
    expect(src).toContain("disabledInk: '#4B5563'");
    expect(src).toMatch(/btnText: \{ color: D3\.ink/);
    expect(src).not.toContain('opacity: agree && !saving ? 1 : 0.5');
    expect(src).not.toMatch(/btn[^\n]*opacity/);
    expect(contrast('#111111', '#FF5A4A')).toBeCloseTo(6.13, 1);
    expect(contrast('#4B5563', '#E5E7EB')).toBeCloseTo(6.10, 1);
  });

  it('Log out is centered, secondary ink, and a >=44px tap target', () => {
    expect(src).toMatch(/logout: \{[^}]*alignSelf: 'center'[^}]*minHeight: 44, minWidth: 44/);
    expect(src).toMatch(/logoutText: \{ color: D3\.secondary, fontSize: 15/);
    expect(contrast('#4A4F55', '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
  });

  it('has no text under 14px', () => {
    const sizes = [...src.matchAll(/fontSize: ([0-9.]+)/g)].map((m) => Number(m[1]));
    expect(sizes.length).toBeGreaterThan(5);
    expect(sizes.filter((n) => n < 14)).toEqual([]);
  });

  it('native iOS/Android: safe-area padding + ScrollView; Android elevation 4 on a wrapper without overflow hidden', () => {
    expect(src).toContain("import { useSafeAreaInsets } from 'react-native-safe-area-context';");
    expect(src).toContain('const insets = useSafeAreaInsets();');
    expect(src).toContain("paddingTop: gutter + (Platform.OS === 'web' ? 0 : insets.top)");
    expect(src).toContain("paddingBottom: gutter + (Platform.OS === 'web' ? 0 : insets.bottom)");
    expect(src).toContain('<ScrollView');
    expect(src).toMatch(/android: \{ elevation: 4 \}/);
    expect(src).toMatch(/ios: \{ shadowColor: '#111111', shadowOpacity: 0\.08, shadowRadius: 16/);
    expect(src).toContain("boxShadow: '0 12px 32px rgba(17,17,17,0.08)'");
    expect(src).not.toContain("overflow: 'hidden'");
  });

  it('is shared by web and native (RootNavigator renders the same ConsentGateScreen in the gate stack)', () => {
    const nav = read('navigation/RootNavigator.tsx');
    expect(nav).toContain("import ConsentGateScreen from '../screens/auth/ConsentGateScreen';");
    expect(nav).toContain('<Stack.Screen name="ConsentGate" component={ConsentGateScreen} />');
  });
});
