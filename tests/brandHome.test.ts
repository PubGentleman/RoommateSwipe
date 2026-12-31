import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { brandHomeTarget, PUBLIC_HOME_ROUTE, BRAND_HOME_LABEL } from '../utils/brandHome';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('Rhome logo -> home (Errol, Dec 7 2026)', () => {
  const signedOutStack = ['WebHome', 'WebPricing', 'WebSignUp', 'Login'];
  const signedInStack = ['Main', 'WebDiscover', 'WebExplore', 'WebHostDashboard', 'WebMyListings', 'WebAgentGroups', 'WebCompanyDashboard'];
  const gateStack = ['OnboardingProfile'];

  it('signed-out visitors go to the public landing page', () => {
    expect(brandHomeTarget({ signedIn: false, routeNames: signedOutStack })).toBe(PUBLIC_HOME_ROUTE);
    expect(PUBLIC_HOME_ROUTE).toBe('WebHome');
  });
  it("signed-in users go to their role's main app home", () => {
    expect(brandHomeTarget({ signedIn: true, user: { role: 'renter' }, routeNames: signedInStack })).toBe('WebDiscover');
    expect(brandHomeTarget({ signedIn: true, user: { role: 'host' }, routeNames: signedInStack })).toBe('WebHostDashboard');
    expect(brandHomeTarget({ signedIn: true, user: { role: 'host', hostType: 'agent' }, routeNames: signedInStack })).toBe('WebAgentGroups');
    expect(brandHomeTarget({ signedIn: true, user: { role: 'host', hostType: 'company' }, routeNames: signedInStack })).toBe('WebCompanyDashboard');
    expect(brandHomeTarget({ signedIn: true, user: { role: 'host' }, activeMode: 'renter', routeNames: signedInStack })).toBe('WebDiscover');
  });
  it('in a setup gate (no home route mounted) the logo does not skip ahead', () => {
    expect(brandHomeTarget({ signedIn: true, user: { role: 'renter' }, routeNames: gateStack })).toBeNull();
  });

  it('web brand logo is a labelled link with a pointer cursor', () => {
    const src = read('components/WebBrandLogo.tsx');
    expect(src).toContain('testID="brand-home-link"');
    expect(src).toContain('accessibilityRole="link"');
    expect(src).toContain('accessibilityLabel={BRAND_HOME_LABEL}');
    expect(src).toContain("cursor: 'pointer'");
    expect(BRAND_HOME_LABEL).toBe('Rhome home');
  });
  it('the old landing-page logo no longer opens login', () => {
    expect(read('screens/WebLandingScreen.tsx')).not.toContain('<WebBrandLogo height={38} onPress={onLogin} />');
  });
  it('sign-in, sign-up and the web setup gates show the logo', () => {
    for (const f of ['screens/web/WebLoginScreen.tsx', 'screens/web/WebSignUpScreen.tsx', 'screens/web/WebWhatAreYouLookingForScreen.tsx', 'screens/web/firstProfile/FirstProfileWizardView.tsx']) {
      expect(read(f).includes('<WebBrandLogo') || read(f).includes('<D3AuthShell'), f).toBe(true);
    }
    expect(read('screens/auth/BirthdayGateScreen.tsx')).toContain('<RhomeLogo');
    expect(read('components/RhomeLogo.tsx')).toContain("Platform.OS === 'web' && (linkHome ?? true)");
  });
});
