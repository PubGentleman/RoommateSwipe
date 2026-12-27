import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { HOST_TABS, HOST_TAB_LABELS, HOST_WEB_NAV, canAccessRoute } from '../utils/roleAccess';

const read = (f: string) => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8');

// Dec 27 2026 (Errol approved): the redundant host Applications tab is replaced by Inquiries (mobile + web).
describe('host Applications tab replaced by Inquiries', () => {
  it('HOST_TABS is Dashboard, Listings, Inquiries, Messages, Profile and has no Applications',
    () => {
      expect([...HOST_TABS]).toEqual(['Dashboard', 'Listings', 'Inquiries', 'Messages', 'Profile']);
      expect(HOST_TABS as readonly string[]).not.toContain('Applications');
      expect(HOST_TABS[2]).toBe('Inquiries');
      expect(HOST_TAB_LABELS.Inquiries).toBe('Inquiries');
      expect(HOST_TAB_LABELS.Applications).toBeUndefined();
    });

  it('web host menu shows Inquiries (WebHostInquiries) and no Applications', () => {
    expect(HOST_WEB_NAV.map((i) => i.label)).toEqual(['My Listings', 'Inquiries', 'Messages', 'Profile']);
    expect(HOST_WEB_NAV.map((i) => i.key)).not.toContain('WebApplications');
    expect(canAccessRoute('host', 'WebHostInquiries')).toBe(true);
    expect(canAccessRoute('renter', 'WebHostInquiries')).toBe(false);
  });

  it('mobile Inquiries tab renders HostInquiriesScreen inside a stack with its destinations, behind an error boundary', () => {
    const src = read('navigation/HostTabNavigator.tsx');
    expect(src).toContain('<Tab.Screen name="Inquiries" component={HostInquiriesTab} />');
    expect(src).toContain('<FeatureErrorBoundary featureName="Inquiries"><DashboardStackNavigator initialRouteName="Inquiries" />');
    expect(src).toContain('<DashboardStack.Screen name="Inquiries" component={HostInquiriesScreen} />');
    for (const s of ['Chat', 'BrowseRenterGroups', 'RenterGroupDetail', 'CreateEditListing', 'MyListings', 'HostSubscription']) {
      expect(src).toContain(`<DashboardStack.Screen name="${s}"`);
    }
    expect(src).toContain("Inquiries: { icon: 'inbox', label: HOST_TAB_LABELS.Inquiries }");
    expect(src).not.toContain('ApplicationsScreen');
    expect(src).not.toContain('HostApplicationsTab');
  });

  it('Inquiries header drops the Back arrow only when it is the root of the Inquiries tab', () => {
    const src = read('screens/host/HostInquiriesScreen.tsx');
    expect(src).toContain("parentRoute === 'Inquiries' && (stackState?.index ?? 0) === 0");
    expect(src).toContain("mode={isInquiriesTabRoot ? 'tab' : 'back'}");
    // route params stay optional (tab root has no params)
    expect(src).toContain("route.params?.filter || 'all'");
  });

  it('legacy Applications URLs land on Inquiries instead of a 404', () => {
    const app = read('App.tsx');
    expect(app).toContain("'/applications': Platform.OS === 'web' ? '/WebHostInquiries' : '/Inquiries/Inquiries'");
    expect(app).toContain("'/webapplications': Platform.OS === 'web' ? '/WebHostInquiries' : '/Inquiries/Inquiries'");
    expect(app).toContain("Inquiries: 'Inquiries/Inquiries'");
    expect(app).not.toContain("Applications: 'Applications'");
    const root = read('navigation/RootNavigator.tsx');
    expect(root).toContain("component={roleScreen('WebApplications', LegacyWebApplicationsRedirect)}");
    expect(root).toContain("StackActions.replace('WebHostInquiries')");
    expect(root).not.toContain('WebApplicationsScreen');
    // /WebApplications stays linkable so the redirect can run.
    expect(read('navigation/unlinkedWebScreenPaths.ts')).toContain("WebApplications: 'WebApplications'");
  });

  it('sidebar "This week" stat opens Inquiries', () => {
    expect(read('utils/sidebarStats.ts')).toContain("route: 'WebHostInquiries'");
    expect(read('screens/web/host/_shell.tsx')).toContain("WebHostInquiries: 'inbox'");
  });
});
