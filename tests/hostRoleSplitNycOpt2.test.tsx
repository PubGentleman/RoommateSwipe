import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  HOST_LISTING_ROLES,
  storedHostTypeForRole,
  isHostListingRoleComingSoon,
} from '../utils/signupHostRoles';

const root = path.join(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

const picker = read('components/host/HostRolePicker.tsx');
const native = read('screens/host/onboarding/HostTypeSelectScreen.tsx');
const web = read('screens/web/WebHostOnboardingScreen.tsx');

describe('Option 2 Split NYC host role selection (Dec 27 2026)', () => {
  it('is shared by the gate picker (mobile web, desktop web, iOS, Android) and web host onboarding step 1', () => {
    expect(native).toContain("from '../../../components/host/HostRolePicker'");
    expect(native).toContain('<HostRolePicker');
    expect(web).toContain("from '../../components/host/HostRolePicker'");
    expect(web).toContain('step === 1 && !loading');
    expect(web).toContain('<HostRolePicker');
  });

  it('renders all four roles from the shared metadata with unchanged titles and descriptions', () => {
    expect(picker).toContain('HOST_LISTING_ROLES.map');
    expect(HOST_LISTING_ROLES.map((r) => r.title)).toEqual([
      'Live-in Host',
      'Landlord / Owner',
      'Licensed Agent',
      'Management Company',
    ]);
    expect(HOST_LISTING_ROLES.map((r) => r.description)).toEqual([
      'Renting a spare room in the home you live in',
      "Renting whole apartments or units you don't live in",
      'Licensed NYC real estate agent or broker',
      'Property management company or brokerage team',
    ]);
    expect(picker).toContain('{role.title}');
    expect(picker).toContain('{role.description}');
    expect(picker).toContain('Which describes you best?');
    expect(picker).toContain("This shapes your host experience and can't be changed later.");
  });

  it('uses the Option 2 split on desktop web only (>= 960px): NYC photo left, role panel right', () => {
    expect(picker).toContain("WEB && width >= HOST_ROLE_SPLIT_BREAKPOINT");
    expect(picker).toContain('HOST_ROLE_SPLIT_BREAKPOINT = 960');
    expect(picker).toContain("width: '42%'");
    expect(picker).toContain("require('../../assets/photos/williamsburg-living.jpg')");
    expect(picker).toContain('Welcome, host.');
    expect(picker).toContain('your space.');
    expect(picker).toContain("Tell us who you are and we'll tailor the listing tools, questions, and dashboard to fit.");
    expect(picker).toContain('Step 1 of 3');
    expect(picker).toContain("Pick the option that matches how you'll list.");
    expect(fs.existsSync(path.join(root, 'assets/photos/williamsburg-living.jpg'))).toBe(true);
    expect(fs.statSync(path.join(root, 'assets/photos/williamsburg-living.jpg')).size).toBeLessThan(300 * 1024);
  });

  it('uses the mobile layout (top bar, Host setup, docked Continue) for mobile web and native', () => {
    expect(picker).toContain('host-role-mobile');
    expect(picker).toContain('Host setup');
    expect(picker).toContain('s.dock');
    expect(picker).toContain('insets.bottom');
    expect(picker).toContain("require('../../assets/web/rhome-logo-host-setup.png')");
  });

  it('uses the Designer role colors and has no legacy violet', () => {
    expect(picker).toContain("live_in_host: { icon: 'home', color: '#C62F28', tile: '#FFF0EE' }");
    expect(picker).toContain("landlord: { icon: 'key', color: '#111111', tile: '#F2F3F5' }");
    expect(picker).toContain("agent: { icon: 'award', color: '#9A5B00', tile: '#FFF4DC' }");
    expect(picker).toContain("company: { icon: 'building', color: '#166534', tile: '#ECFDF3' }");
    for (const src of [picker, native]) {
      expect(src.toUpperCase()).not.toContain('#6C63FF');
      expect(src.toUpperCase()).not.toContain('#7C3AED');
      expect(src.toUpperCase()).not.toContain('#8B5CF6');
    }
  });

  it('marks Licensed Agent and Management Company Coming soon, faded icon/text only, and not selectable', () => {
    expect(isHostListingRoleComingSoon('agent')).toBe(true);
    expect(isHostListingRoleComingSoon('company')).toBe(true);
    expect(picker).toContain('disabled={soon}');
    expect(picker).toContain("cursor: soon ? 'not-allowed' : 'pointer'");
    expect(picker).toContain('aria-disabled={soon ? true : undefined}');
    expect(picker).toContain('fade: { opacity: 0.78 }');
    expect(picker).toContain("soonText: { ...BODY, fontSize: 14, fontWeight: '600', color: '#4B5563' }");
    expect(picker).toContain('<ComingSoonPill');
    // Legal hold still enforced by the screens that save.
    expect(native).toContain('isHostListingRoleComingSoon(typeId)');
    expect(native).toContain('isHostListingRoleComingSoon(selected)');
    expect(web).toContain('isHostListingRoleComingSoon(s.hostType)');
  });

  it('selected card uses coral border, coral tint, and a coral radio with an ink check', () => {
    expect(picker).toContain("borderColor: CORAL, backgroundColor: '#FFF5F4'");
    expect(picker).toContain("radioSelected: { borderColor: DEEP_CORAL, backgroundColor: CORAL }");
    expect(picker).toContain('<Feather name="check" size={15} color={INK} />');
  });

  it('Continue: ink on coral when active, #4B5563 on #E5E7EB when disabled, never white on coral', () => {
    expect(picker).toContain("ctaOn: { backgroundColor: CORAL");
    expect(picker).toContain("ctaOff: { backgroundColor: '#E5E7EB' }");
    expect(picker).toContain('color: canContinue ? INK : \'#4B5563\'');
    expect(picker).toContain("const INK = '#111111'");
    expect(picker).toContain("const CORAL = '#FF5A4A'");
    expect(picker).not.toMatch(/ctaText[\s\S]{0,80}#fff/i);
    expect(picker).toContain('disabled={!canContinue}');
  });

  it('keeps saving Live-in Host as individual and Landlord / Owner as landlord', () => {
    expect(storedHostTypeForRole('live_in_host')).toBe('individual');
    expect(storedHostTypeForRole('landlord')).toBe('landlord');
    expect(native).toContain('saveHostListingRole(user!.id, role');
    expect(web).toContain('saveHostListingRole(user.id, s.hostType)');
  });

  it('keeps the existing benefits and host-only notice on the gate picker', () => {
    expect(native).toContain('Why list on Rhome?');
    expect(native).toContain('Host-only account.');
    expect(native).toContain('Your Host Type');
  });
});
