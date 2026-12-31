import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');

describe('Profile remainder (CTO-69)', () => {
  it('company public profile has no hardcoded demo data', () => {
    const s = read('screens/web/company/WebCompanyProfileScreen.tsx');
    for (const bad of ['Brooklyn Property Group', '124 verified renter reviews', 'Williamsburg', 'since 2012', "notify('Profile updated')"]) expect(s).not.toContain(bad);
    expect(s).toContain('companyServiceAreas');
    expect(s).toContain('await updateUser(');
  });
  it('agent and company accounts can sign out and delete on web', () => {
    const a = read('screens/web/agent/WebAgentSettingsScreen.tsx');
    expect(a).toContain('await softDeleteAccount()');
    expect(a).toContain("label={deleting ? 'Deleting…' : 'Delete account'}");
    expect(a).not.toContain('Export my data');
    const c = read('screens/web/company/WebCompanySettingsScreen.tsx');
    expect(c).toContain("label={signingOut ? 'Signing out…' : 'Sign out'}");
    expect(c).toMatch(/softDeleteAccount\(\);[\s\S]{0,200}await logout\(\)/);
  });
  it('web subscription card: renters free, no upsell or cancel; host plan only if real', () => {
    const s = read('screens/web/WebSettingsScreen.tsx');
    expect(s).not.toContain('Renters can buy optional upgrades');
    expect(s).toContain("go('WebManageSubscription')");
    expect(s).toContain("hostPlanStatus === 'active' ? (");
  });
  it('web email edit is real (Supabase confirmation link)', () => {
    const s = read('screens/web/WebSettingsScreen.tsx');
    expect(s).not.toContain("notify('Email change requires verification')");
    // Dec 14 2026: the Email row opens the shared EmailSettingsSheet, which calls updateUser({ email }).
    expect(s).toContain('<EmailSettingsSheet');
    expect(read('components/EmailSettingsSheet.tsx')).toContain('supabase.auth.updateUser({ email: normalizeEmail(next) })');
  });
  it('dead routes fixed', () => {
    expect(read('screens/shared/ProfileScreen.tsx')).not.toContain("navigateToSub('SavedListings')");
    expect(read('screens/shared/NotificationsScreen.tsx')).not.toContain("screen: 'SavedSearches'");
    expect(read('screens/renter/RoommatesScreen.tsx')).not.toContain("screen: 'Subscription'");
    expect(read('hooks/useModeActions.ts')).not.toContain("navigate('WebLanding'");
    expect(read('screens/renter/ExploreScreen.tsx')).toContain("(route.params as any)?.viewMode");
  });
  it('host in renter mode loads the stats for the mode on screen', () => {
    const s = read('screens/shared/ProfileScreen.tsx');
    expect(s).not.toContain("if (userRole === 'host') {");
    expect(s).toContain('          if (isHost) {');
    expect(s).toContain('useEffect(() => { profileLastLoadedRef.current = 0; }, [activeMode]);');
  });
});
