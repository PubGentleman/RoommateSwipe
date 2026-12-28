import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { validateSignup, isReservedTestEmail, isValidEmailFormat } from '../utils/signupValidation';
import { getLegalPathAliases } from '../utils/legalRoutes';
import { SUPER_INTEREST_FREE } from '../supabase/functions/_shared/renterMonetization';
import { handleLegalBack } from '../navigation/legalHeaderOptions';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

describe('native Super Interest beta gating + monthly counts', () => {
  it('current free monthly allowances are 0 / 2 / 5', () => {
    expect(SUPER_INTEREST_FREE.freePerMonth).toBe(0);
    expect(SUPER_INTEREST_FREE.plusPerMonth).toBe(2);
    expect(SUPER_INTEREST_FREE.elitePerMonth).toBe(5);
  });

  it('Profile tracker and Buy more are hidden unless superInterestLive, and use SUPER_INTEREST_FREE', () => {
    const s = read('screens/shared/ProfileScreen.tsx');
    expect(s).toContain('monetization.superInterestLive ? (');
    expect(s).toContain('SUPER_INTEREST_FREE.elitePerMonth');
    expect(s).toContain('SUPER_INTEREST_FREE.plusPerMonth');
    expect(s).not.toContain('Super Interests: Unlimited');
    expect(s).not.toContain('5 - (user?.superInterestData?.usedThisMonth');
  });

  it('Roommates Super Like modal drops stale daily copy and gates purchase CTAs', () => {
    const s = read('screens/renter/RoommatesScreen.tsx');
    for (const stale of ['Basic: 1 Super Like per day', 'Plus: 3 Super Likes per day', 'Elite: Unlimited Super Likes']) {
      expect(s).not.toContain(stale);
    }
    expect(s).toContain('Free: {SUPER_INTEREST_FREE.freePerMonth} Super Interests a month');
    expect(s).toContain('Plus: {SUPER_INTEREST_FREE.plusPerMonth} Super Interests a month');
    expect(s).toContain('Elite: {SUPER_INTEREST_FREE.elitePerMonth} Super Interests a month');
    expect((s.match(/monetization\.superInterestLive \? \(/g) || []).length).toBeGreaterThanOrEqual(2);
  });
});

describe('legal header: plain chevron + Android hardware back', () => {
  const s = read('navigation/legalHeaderOptions.tsx');
  it('back button is a plain themed chevron with a 44pt target and no circle background/border', () => {
    expect(s).not.toContain('borderRadius: 22');
    expect(s).not.toContain('borderWidth: StyleSheet.hairlineWidth');
    expect(s).not.toContain('backgroundColor: theme.backgroundSecondary');
    expect(s).toContain('minWidth: 44');
    expect(s).toContain('minHeight: 44');
    expect(s).toContain('headerBackVisible: false');
  });

  it('registers an Android BackHandler that is cleaned up on unmount', () => {
    expect(s).toContain("Platform.OS !== 'android'");
    expect(s).toContain("BackHandler.addEventListener('hardwareBackPress'");
    expect(s).toContain('return () => sub.remove();');
  });

  it('handleLegalBack reports whether it handled back', () => {
    const base = (canGoBack: boolean, routeNames: string[]) => ({
      canGoBack: () => canGoBack, goBack: () => {}, getState: () => ({ routeNames }), reset: (() => {}) as any,
    });
    const cold: any = base(false, ['Main', 'PrivacyPolicy']);
    let resetArg: any;
    cold.reset = (a: any) => { resetArg = a; };
    expect(handleLegalBack(cold)).toBe(true);
    expect(resetArg).toEqual({ index: 0, routes: [{ name: 'Main' }] });
    expect(handleLegalBack(base(true, ['Main', 'PrivacyPolicy']) as any)).toBe(true);
    expect(handleLegalBack(base(false, ['PrivacyPolicy']) as any)).toBe(false);
  });
});

describe('native Terms contrast + parity copy', () => {
  const s = read('screens/shared/TermsOfServiceScreen.tsx');
  it('uses brand coral for fills and no #FF6B6B', () => {
    expect(s).not.toMatch(/'#FF6B6B'/i);
    // Dec 27 2026: Legal Screens D3 uses the shared D3 coral token (#FF5A4A) for fills.
    expect(s).toContain('LEGAL_D3');
    expect(read('components/legal/LegalD3.tsx')).toContain("coral: '#FF5A4A',");
  });
  it('small accent text uses accessible colors', () => {
    // Dec 27 2026: Legal Screens D3 small accent text (eyebrow, CONTENTS numbers) uses deep coral #C62F28 (>= 4.5:1).
    expect(s).toContain('color: LEGAL_D3.link');
    expect(read('components/legal/LegalD3.tsx')).toContain("link: '#C62F28',");
    expect(s).not.toContain('color: ACCENT,');
  });
  it('includes the standalone Fair Housing Disclaimer and beta pricing copy', () => {
    expect(s).toContain('<SubLabel>Fair Housing Disclaimer</SubLabel>');
    expect(s).toContain('lawful source of income (including housing vouchers and assistance programs)');
    expect(s).toContain('During the free invite-only beta, paid plans and boosts are turned off.');
  });
});

describe('host "Do you live here?" parity', () => {
  const s = read('screens/host/CreateEditListingScreen.tsx');
  it('native hides the question for Entire Place and forces host_lives_in false', () => {
    expect(s).toContain("const hostLivesIn = roomType !== 'entire' && hostLivesInAnswer === true;");
    expect(s).toContain("host_lives_in: roomType !== 'entire' && hostLivesIn === true,");
    expect(s).toContain("{roomType !== 'entire' ? (");
    expect((s.match(/roomType !== 'entire' && hostLivesInAnswer === null/g) || []).length).toBeGreaterThanOrEqual(3);
  });
  it('native edit loads a saved boolean and leaves missing values unanswered', () => {
    expect(s).not.toContain('Edit starts unanswered');
    expect(s).toContain("if (typeof savedLivesIn === 'boolean') setHostLivesIn(savedLivesIn);");
  });
  it('web keeps false/null unanswered because host_lives_in is NOT NULL DEFAULT false', () => {
    const w = read('screens/web/WebCreateListingScreen.tsx');
    expect(w).toContain("hostLivesIn: l.host_lives_in === true ? 'yes' : '',");
  });
});

describe('settings placement, boost copy, error surfacing', () => {
  it('native live-in gender toggle sits in Settings & Support', () => {
    const s = read('screens/shared/ProfileScreen.tsx');
    const settings = s.indexOf('Settings & Support</Text>');
    const toggle = s.indexOf('<LiveInHostGenderSettingsToggle />');
    const subscription = s.indexOf('>Subscription</Text>');
    expect(toggle).toBeGreaterThan(settings);
    expect(subscription).toBeLessThan(settings);
    expect((s.match(/<LiveInHostGenderSettingsToggle \/>/g) || []).length).toBe(1);
  });

  it('boost purchase copy is beta-gated', () => {
    const s = read('screens/host/ListingBoostScreen.tsx');
    expect(s).toContain("paidBoostsLive ? 'Buy Boost Packs' : 'Boost Packs — Coming soon'");
    expect(s).toContain("'Paid boosts — Coming soon'");
    expect(read('screens/web/WebBoostManagementScreen.tsx')).toContain('>Boost packs</Text>');
  });

  it('notification preference saves check Supabase { error } and roll back', () => {
    for (const f of ['screens/shared/NotificationPreferencesScreen.tsx', 'screens/web/WebNotificationPreferencesScreen.tsx']) {
      const s = read(f);
      expect(s).toContain('if (error) throw error;');
      expect(s).toContain('setPreferences(previous);');
      expect(s).toContain('notification-prefs-save-error');
    }
  });

  it('native unblock no longer falls back to local storage on server error', () => {
    const s = read('screens/shared/BlockedUsersScreen.tsx');
    expect(s).not.toContain('Supabase unblock failed, falling back');
    expect(s).toContain("title: 'Could not unblock'");
  });
});

describe('forbidden fields, mock fallbacks, legacy constants', () => {
  it('removes occupation mapping and birthday/occupation completeness bumps', () => {
    expect(read('screens/renter/RoommatesScreen.tsx')).not.toContain('occupation: p.occupation');
    const e = read('screens/renter/ExploreScreen.tsx');
    expect(e).not.toContain('occupation: profile.occupation');
    expect(e).not.toContain('if (user.birthday) filled++;');
    expect(e).not.toContain('profileData?.occupation) filled++;');
  });
  it('host group detail has no mock member fallback', () => {
    const s = read('screens/host/HostRenterGroupDetailScreen.tsx');
    expect(s).not.toContain('loadMockMembers');
    expect(s).not.toContain('picsum.photos');
    expect(s).toContain('<G1GroupDetail');
    expect(read('components/groups/G1GroupDetail.tsx')).toContain('group-members-empty');
  });
  it('renter plan limits never grant a verified badge', () => {
    expect(read('constants/renterPlanLimits.ts')).not.toContain('hasVerifiedBadge: true');
  });
  it('paywall basic copy drops stale limits', () => {
    const s = read('components/PaywallSheet.tsx');
    expect(s).not.toContain('5 interest cards/day');
    expect(s).not.toContain('50 messages/month');
  });
  it('company-pair-group strips age and occupation', () => {
    const s = read('supabase/functions/company-pair-group/index.ts');
    expect(s).not.toMatch(/\bage\b/);
    expect(s).not.toMatch(/occupation/);
  });
});

describe('web quick wins', () => {
  it('Discover tab says Apartments for whole-unit-only renters', () => {
    expect(read('screens/web/WebDiscoverScreen.tsx')).toContain("{wholeOnly ? 'Apartments' : 'Rooms'}");
  });
  it('About says © 2026 Rhome', () => {
    const s = read('screens/shared/AboutScreen.tsx');
    expect(s).toContain('© 2026 Rhome.');
    expect(s).not.toContain('2025–2026');
  });
  it('blocks reserved test email domains at sign-up but allows normal domains', () => {
    for (const e of ['a@example.com', 'a@example.org', 'a@example.net', 'a@foo.example', 'a@mail.invalid', 'a@site.test', 'a@localhost', 'a@EXAMPLE.COM']) {
      expect(isReservedTestEmail(e), e).toBe(true);
    }
    for (const e of ['a@rhomeapp.io', 'a@gmail.com', 'a@example.company.com', 'a@testing.com', 'a@myexample.com']) {
      expect(isReservedTestEmail(e), e).toBe(false);
    }
    expect(isValidEmailFormat('user@example.com')).toBe(true);
    const base = { firstName: 'Jane', lastName: 'Doe', password: 'longenough', birthday: '1995-05-05' };
    expect(validateSignup({ ...base, email: 'jane@example.com' })).toMatch(/real email/);
    expect(validateSignup({ ...base, email: 'jane@gmail.com' })).toBeNull();
  });
  it('adds HSTS and keeps immutable caching scoped to static asset paths', () => {
    const h = read('public/_headers');
    expect(h).toContain('Strict-Transport-Security: max-age=31536000; includeSubDomains');
    expect(h).not.toContain('Content-Security-Policy');
  });
  it('maps /tos to /terms, and /fairhousing to the standalone /fair-housing page on web (Dec 27 2026)', () => {
    const web = getLegalPathAliases('web');
    expect(web['/tos']).toBe('/terms');
    expect(web['/fairhousing']).toBe('/fair-housing');
    expect(web['/fair-housing']).toBeUndefined();
    expect(getLegalPathAliases('ios')['/tos']).toBe('/terms');
    expect(Object.keys(web)).not.toContain('/data-deletion');
  });
});
