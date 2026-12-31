import { readBatch8, batch8Target } from './helpers/batch8Source';
/** Host alert gaps (Dec 15 2026): push-tap routing, "Strong renter matches" switch, individual hosts saving lease_term. */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { hostAlertsWanted, hostHighMatchPushTarget } from '../supabase/functions/_shared/matching/hostAlerts';
import { showHostMatchAlertsPref, HOST_MATCH_ALERTS_PREF, HOST_MATCH_ALERTS_ENABLED } from '../constants/matchingGapsFlags';

const read = readBatch8;

describe('hostAlertsWanted', () => {
  it('explicit hostMatchAlerts wins', () => {
    expect(hostAlertsWanted({ hostMatchAlerts: false })).toBe(false);
    expect(hostAlertsWanted({ hostMatchAlerts: true, matches: false })).toBe(true);
  });
  it('falls back to the New Matches switch, default on', () => {
    expect(hostAlertsWanted({ matches: false })).toBe(false);
    expect(hostAlertsWanted({})).toBe(true);
    expect(hostAlertsWanted(null)).toBe(true);
  });
});

describe('hostHighMatchPushTarget', () => {
  it('routes to Dashboard > BrowseRenters with the listing preselected', () => {
    expect(hostHighMatchPushTarget({ type: 'host_high_match', listingId: 'L1', count: 2 })).toEqual({
      name: 'Main', params: { screen: 'Dashboard', params: { screen: 'BrowseRenters', params: { listingId: 'L1' } } },
    });
  });
  it('no listing id still opens Browse Renters', () => {
    expect(hostHighMatchPushTarget({ type: 'host_high_match' })?.params.params.params).toEqual({});
  });
  it('ignores other pushes', () => {
    expect(hostHighMatchPushTarget({ type: 'new_message', matchId: 'x' })).toBeNull();
    expect(hostHighMatchPushTarget(undefined)).toBeNull();
  });
  it('uses the same param the in-app row and BrowseRentersScreen use (listingId)', () => {
    expect(read('screens/shared/NotificationsScreen.tsx')).toMatch(/navigate\('BrowseRenters'[^\n]*listingId: notification\.data\.listingId/);
    expect(read('screens/host/BrowseRentersScreen.tsx')).toMatch(/route\.params\?\.listingId/);
  });
  it('App.tsx push listener handles host_high_match via the helper', () => {
    const src = read('App.tsx');
    expect(src).toMatch(/data\?\.type === 'host_high_match'/);
    expect(src).toMatch(/hostHighMatchPushTarget\(data/);
  });
  it('the digest push carries type so the tap can be routed', () => {
    expect(read('supabase/functions/notify-host-match-alerts/index.ts')).toMatch(/data: \{ type: 'host_high_match', screen: 'BrowseRenters', listingId: l\.id/);
    expect(read('supabase/functions/notify-host-match-alerts/index.ts')).toMatch(/hostAlertsWanted\(prefs\)/);
  });
  it('push sender honors the hostMatchAlerts switch (and the mirror matches)', () => {
    const live = read('supabase/functions/_shared/pushNotifications.ts');
    expect(live).toMatch(/'host_high_match': 'hostMatchAlerts'/);
    expect(read('supabase/drafts/fixes/functions/_shared/pushNotifications.ts')).toBe(live);
  });
});

describe('Strong renter matches switch', () => {
  it('flag defaults off', () => { expect(HOST_MATCH_ALERTS_ENABLED).toBe(false); });
  it('shows only for hosts and only with the flag on', () => {
    expect(showHostMatchAlertsPref({ role: 'host' }, true)).toBe(true);
    expect(showHostMatchAlertsPref({ role: 'renter', activeMode: 'host' }, true)).toBe(true);
    expect(showHostMatchAlertsPref({ role: 'renter' }, true)).toBe(false);
    expect(showHostMatchAlertsPref({ role: 'host' }, false)).toBe(false);
    expect(showHostMatchAlertsPref(null, true)).toBe(false);
    expect(showHostMatchAlertsPref({ role: 'host' })).toBe(false); // default flag
  });
  it('copy and key', () => {
    expect(HOST_MATCH_ALERTS_PREF.key).toBe('hostMatchAlerts');
    expect(HOST_MATCH_ALERTS_PREF.label).toBe('Strong renter matches');
  });
  for (const f of ['screens/shared/NotificationPreferencesScreen.tsx', 'screens/web/WebNotificationPreferencesScreen.tsx']) {
    it(f + ' wires the gated switch', () => {
      const src = read(f);
      expect(src).toMatch(/showHostMatchAlertsPref\(user/);
      expect(src).toMatch(/HOST_MATCH_ALERTS_PREF/);
      expect(src).toMatch(/hostAlertsWanted\((?:preferences|prefs)/);
      expect(src).toMatch(/HOST_ALERTS_SECTION\] : \[\]\)|showHostMatchAlertsPref\(user as any\) \? \[\{ \.\.\.\(HOST_MATCH_ALERTS_PREF as any\) \}\] : \[\]/);
    });
  }
  it('native Enable/Disable All include the switch when shown', () => {
    const src = read('screens/shared/NotificationPreferencesScreen.tsx');
    expect(src).toMatch(/showHostAlerts \? \{ hostMatchAlerts: true \}/);
    expect(src).toMatch(/if \(showHostAlerts\) allDisabled\.hostMatchAlerts = false/);
  });
});

describe('native individual hosts save lease_term', () => {
  const src = read('screens/host/CreateEditListingScreen.tsx');
  it('lease_term is written for every host type (outside the professional block)', () => {
    expect(src).toMatch(/supaData\.lease_term = leaseTermForSave\(leaseTerm\);\n\s*if \(isProfessionalHost\) \{/);
    expect(src.match(/supaData\.lease_term =/g)?.length).toBe(1);
  });
  it('the Lease Term chips render in Details (professionals) and Living (individuals)', () => {
    expect(src.match(/\{renderLeaseTermField\(\)\}/g)?.length).toBe(2);
  });
  it('offered terms always keep the main term; review shows it for individuals', () => {
    expect(src).toMatch(/normalizeOfferedTerms\(leaseTermsOffered, leaseTermForSave\(leaseTerm\)\)/);
    expect(src).not.toMatch(/mainTerm=\{null\}/);
    expect(src).toMatch(/Lease term: \$\{leaseTermLabel\(leaseTerm\)\}/);
  });
});
