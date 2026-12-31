import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseSettingsSection, hasRenterQuickProfile, ALLOWED_ONBOARDING_STEPS } from '../utils/batch1Helpers';
import { unsubscribeTokenFromSearch } from '../services/marketingPrefsService';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

const BATCH1_FILES = [
  'components/d3/batch1Tokens.tsx',
  'components/roleSwitch/HostToRenterQuickSetupModal.tsx',
  'components/profile/D3ProfileAndSettingsView.tsx',
  'screens/web/WebProfileScreen.tsx',
  'screens/web/_hostAccount.tsx',
  'screens/web/WebSettingsScreen.tsx',
  'screens/web/_profileMenu.tsx',
  'screens/web/WebUnsubscribeScreen.tsx',
  'screens/shared/D3NativeProfileScreen.tsx',
];

describe('Batch 1 D3 Redesign (CTO-255)', () => {
  it('uses strict D3 tokens: #FF5A4A coral with #111111 ink, zero banned colors, and 14px minimum text', () => {
    const tokens = read('components/d3/batch1Tokens.tsx');
    expect(tokens).toContain("coral: '#FF5A4A'");
    expect(tokens).toContain("coralInk: '#111111'");
    expect(tokens).toContain("canvas: '#F2F3F5'");
    expect(tokens).toContain("link: '#C62F28'");

    for (const f of BATCH1_FILES) {
      const src = read(f);
      expect(src, `banned color in ${f}`).not.toMatch(/#(F08080|FF6B6B|1A1A2E|FFB000)\b/i);
      const smallFonts = [...src.matchAll(/fontSize:\s*(\d+(?:\.\d+)?)/g)].filter((m) => Number(m[1]) < 14);
      expect(smallFonts.map((m) => m[0]), `fontSize < 14 in ${f}`).toEqual([]);
    }
  });

  it('Screen 1 & 2 share D3SettingsCards with Privacy & blocking and ?section= deep links', () => {
    expect(parseSettingsSection('?section=notifications')).toBe('notifications');
    expect(parseSettingsSection('privacy')).toBe('privacy');
    expect(parseSettingsSection('?section=unknown')).toBeNull();
    expect(parseSettingsSection('')).toBeNull();

    const ws = read('screens/web/WebSettingsScreen.tsx');
    expect(ws).toContain('Privacy &amp; blocking');
    expect(ws).toContain('← Profile &amp; settings');
    expect(ws).toContain('Rhome updates as notifications');
    expect(ws).toContain('Free to start for hosts and renters.');

    const wp = read('screens/web/WebProfileScreen.tsx');
    const ha = read('screens/web/_hostAccount.tsx');
    const np = read('screens/shared/D3NativeProfileScreen.tsx');
    expect(wp).toContain('D3ProfileAndSettingsView');
    expect(ha).toContain('D3ProfileAndSettingsView');
    expect(np).toContain('D3ProfileAndSettingsView');
  });

  it('Host-to-renter 2-step quick setup checks profile completeness and restricts onboarding_step', () => {
    expect(hasRenterQuickProfile(null)).toBe(false);
    expect(hasRenterQuickProfile({ budget_max: 0, preferred_neighborhoods: [] })).toBe(false);
    expect(hasRenterQuickProfile({ budget_max: 2200, preferred_neighborhoods: ['Williamsburg'] })).toBe(true);
    expect(hasRenterQuickProfile({ budget_max: 2200, move_in_date: '2027-02-01' })).toBe(true);
    expect([...ALLOWED_ONBOARDING_STEPS]).toEqual(['profile', 'plan', 'complete']);

    const modal = read('components/roleSwitch/HostToRenterQuickSetupModal.tsx');
    expect(modal).toContain('updateProfile(');
    expect(modal).toContain('setMyHostSetup(');
    expect(modal).toContain('updateUser(');
    expect(modal).toContain("onboarding_step: 'complete'");
  });

  it('Screen 5 host listing wizard has 7-step progress bar, Live preview, and Edit Save changes toast', () => {
    const wiz = read('screens/web/WebCreateListingScreen.tsx');
    expect(wiz).toContain('wizard-progress-card');
    expect(wiz).toContain('wizard-live-preview-card');
    expect(wiz).toContain('Changes saved · View listing');
    expect(wiz).toContain("isEdit ? 'Save changes' : 'Publish listing'");
    expect(wiz).toContain('FAIR_HOUSING_NOTICE');
  });

  it('Screen 6 /unsubscribe implements all 4 states and preserves token parsing', () => {
    const goodTok = 'a'.repeat(48);
    expect(unsubscribeTokenFromSearch(`?t=${goodTok}`)).toBe(goodTok);
    expect(unsubscribeTokenFromSearch('?t=short')).toBeNull();
    expect(unsubscribeTokenFromSearch('')).toBeNull();

    const unsub = read('screens/web/WebUnsubscribeScreen.tsx');
    expect(unsub).toContain("You&apos;re unsubscribed from Rhome marketing emails");
    expect(unsub).toContain('Updating your preferences…');
    expect(unsub).toContain("We couldn&apos;t update your preferences right now");
    expect(unsub).toContain('This unsubscribe link is invalid or expired');
    expect(unsub).toContain('/settings?section=notifications');
    expect(unsub).toContain('/invite-optout');
  });

  it('Sidebar Switch to renting opens the 2-step quick setup when the host has no renter profile, then lands on Places', () => {
    const drawer = read('components/navigation/RhomeAccountDrawer.tsx');
    expect(drawer).toContain("role === 'host' && target === 'renter'");
    expect(drawer).toContain('!hasRenterQuickProfile(profile)');
    expect(drawer).toContain('setQuickSetupRequest({');
    expect(drawer).toContain('<HostToRenterQuickSetupHost />');
    expect(drawer).toContain("req.navigation.navigate('WebDiscover' as any)");
    expect(drawer).toContain("req.navigation.navigate('Main' as any, { screen: 'Discover' } as any)");
    // Multiple chrome components mount overlay hosts; only the stable App host may show the modal.
    expect(read('App.tsx')).toContain('<RoleSwitchOverlayHost primary />');
    expect(drawer).toContain('if (!s.visible) return primary ? <HostToRenterQuickSetupHost /> : null;');
    for (const f of ['components/NativeRenterChrome.tsx', 'components/host/HostChrome.tsx', 'components/web/SidebarPanel.tsx', 'navigation/HostTabNavigator.tsx', 'navigation/RenterTabNavigator.tsx']) {
      expect(read(f), f).not.toContain('<RoleSwitchOverlayHost primary');
    }
    // Quick setup is checked before the fallback that opens full renter onboarding.
    const idx = drawer.indexOf("role === 'host' && target === 'renter'");
    expect(idx).toBeLessThan(drawer.indexOf('if (!hasRole(user, target)) {'));
  });

  it('Merged Profile & settings keeps the role profile menu destinations', () => {
    expect(read('screens/web/WebProfileScreen.tsx')).toContain('<ProfileMenu />');
    expect(read('screens/shared/D3NativeProfileScreen.tsx')).toContain('<ProfileMenu />');
  });
  it('Designer profile rulings: confirmed email, no mobile profile title, outlined Edit profile, subscription link', () => {
    const view = read('components/profile/D3ProfileAndSettingsView.tsx');
    expect(view).toMatch(/label="Edit profile"\s+variant="outline"/);
    const settings = read('screens/web/WebSettingsScreen.tsx');
    expect(settings).toMatch(/<Pressable\s+accessibilityRole="link"[\s\S]{0,600}testID="settings-manage-subscription"/);
    expect(settings).toContain("'WebManageSubscription'");
    expect(settings).toContain("'ManageSubscription'");
    expect(read('utils/emailSettings.ts')).toContain("' · Confirmed'");
    expect(read('components/web/SidebarPanel.tsx')).toContain("['WebProfile', 'Profile', 'ProfileMain'].includes(activeKey) ? null");
    expect(read('components/NativeRenterChrome.tsx')).toContain("routeName === 'Profile' || routeName === 'ProfileMain' ? null");
  });
  it('quick setup reuses the shared Batch 2 form with a sticky footer', () => {
    const fields = read('components/roleSwitch/QuickSetupPrefsFields.tsx');
    expect(fields).toContain("from '../onboarding/ApartmentPrefsForm'");
    expect(fields).toContain("sections={['budget', 'areas']}");
    expect(fields).toContain("sections={['movein']}");
    expect(fields).not.toContain('<TextInput');
    const shared = read('components/onboarding/ApartmentPrefsForm.tsx');
    expect(shared).toContain("sections = ALL_SECTIONS");
    expect(shared).toContain('neighborhoodOptions.slice(0, 8)');
    expect(shared).toContain('More neighborhoods');
    expect(shared).toContain("@react-native-community/datetimepicker");
    const modal = read('components/roleSwitch/HostToRenterQuickSetupModal.tsx');
    expect(modal).toContain('label="Next"');
    expect(modal).toContain('label="Browse places"');
    expect(modal).toContain('label="Back"');
    expect(modal).toContain('variant="outline"');
    expect(modal.indexOf('testID="quick-setup-footer"')).toBeGreaterThan(modal.indexOf('</ScrollView>'));
    expect(modal).toContain("width: 480");
    expect(shared).toContain("stacked: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },");
  });
});
