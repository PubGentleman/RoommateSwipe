import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { HOST_WEB_NAV, RENTER_WEB_NAV, canAccessRoute, profileMenuFor, type AppRole } from '../utils/roleAccess';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const keys = (role: AppRole, admin = false) => profileMenuFor(role, admin).flatMap((s) => s.links.map((l) => l.key));

describe('Profile menu (everything that is not a tab)', () => {
  it('renter: the old sidebar sections (Discover, Matching, Saved, Account) and sign-out/mode live in the menu', () => {
    const titles = profileMenuFor('renter').map((s) => s.title);
    expect(titles).toEqual(['Discover', 'Matching', 'Saved', 'Verify and invite', 'Account']);
    for (const label of ['Events', 'Activity feed', 'Open groups', 'My matches', 'Pi auto-match', 'Who liked me', 'Saved listings',
      'Saved searches', 'Profile views', 'Verification', 'Invite friends', 'Settings', 'Notifications', 'Blocked users', 'Billing history']) {
      expect(profileMenuFor('renter').flatMap((s) => s.links.map((l) => l.label)), label).toContain(label);
    }
  });

  it('host: listing tools, insights and account are in the menu (analytics, boosts, pricing, billing ...)', () => {
    const k = keys('host');
    for (const key of ['WebHostDashboard', 'WebHostInquiries', 'WebHostReviews', 'WebBoostManagement', 'WebHostAnalytics',
      'WebListingPerformance', 'WebComparativeInsights', 'WebInquiryTrends', 'WebRevenueOverview', 'WebHostPricing', 'WebBillingHistory', 'WebSettings']) {
      expect(k, key).toContain(key);
    }
  });

  it('every link is one the role may open (same route table as the guard) and none duplicates a tab', () => {
    for (const role of ['renter', 'host'] as AppRole[]) {
      const tabKeys: string[] = (role === 'renter' ? RENTER_WEB_NAV : HOST_WEB_NAV).map((n) => n.key);
      for (const key of keys(role, true)) {
        expect(canAccessRoute(role, key), `${role} -> ${key}`).toBe(true);
        expect(tabKeys, `${role} duplicates tab ${key}`).not.toContain(key);
      }
    }
  });

  it('renter menu has no host tools and host menu has no renter tools', () => {
    expect(keys('renter')).not.toContain('WebHostDashboard');
    expect(keys('renter')).not.toContain('WebHostPricing');
    for (const key of ['WebMatchesList', 'WebWhoLikedMe', 'WebOpenGroups', 'WebSavedListings', 'WebMatchPriorities']) {
      expect(keys('host'), key).not.toContain(key);
    }
  });

  it('every link is a registered signed-in route; agent/company get no menu; admin link only for admins', () => {
    const src = read('navigation/RootNavigator.tsx');
    const signedIn = src.slice(src.indexOf('<Stack.Screen name="Main" component={MainScreen} />'));
    for (const key of [...keys('renter', true), ...keys('host', true)]) {
      expect(signedIn, key).toMatch(new RegExp(`<Stack\\.Screen name="${key}" component=`));
    }
    expect(profileMenuFor('agent')).toEqual([]);
    expect(profileMenuFor('company')).toEqual([]);
    expect(keys('renter')).not.toContain('WebAdmin');
    expect(keys('renter', true)).toContain('WebAdmin');
  });

  it('sidebars carry only the role tabs: no secondary sections, no switch/sign-out rows', () => {
    const web = read('components/WebSidebar.tsx');
    for (const old of ['DISCOVER', 'MATCHING', 'SAVED', 'ACCOUNT', 'ADMIN', 'EARN', 'VERIFY', 'Sign out', 'useAdminRole', 'switchMode']) {
      expect(web, old).not.toContain(old);
    }
    const host = read('screens/web/host/_shell.tsx');
    expect(host).not.toContain('Sign out');
    expect(host).not.toContain('Switch to Renter');
    expect(host).toContain('HOST_WEB_NAV.map');
  });

  it('Profile page shows the menu for both roles, and sign-out / mode switch are in it', () => {
    const profile = read('screens/web/WebProfileScreen.tsx');
    expect(profile).toContain('<ProfileMenu />');
    expect(profile).toContain('<WebHostAccountPage />');
    expect(read('screens/web/_hostAccount.tsx')).toContain('<ProfileMenu />');
    const menu = read('screens/web/_profileMenu.tsx');
    expect(menu).toContain('profileMenuFor(role');
    expect(menu).toContain('menu-sign-out');
    expect(menu).toContain('Become a Host');
    expect(read('hooks/useModeActions.ts')).toContain('ROLE_HOME_WEB');
  });

  it('new files stay small', () => {
    for (const f of ['components/WebSidebar.tsx', 'screens/web/_profileMenu.tsx', 'screens/web/_hostAccount.tsx',
      'screens/web/WebProfileScreen.tsx', 'hooks/useModeActions.ts', 'hooks/useProfileMedia.ts', 'utils/roleAccess.ts']) {
      expect(read(f).split('\n').length, f).toBeLessThanOrEqual(300);
    }
  });
});
