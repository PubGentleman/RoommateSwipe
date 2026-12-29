import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { acceptsAgentOffers, filterAcceptingAgentOffers, filterEligibleAgentRenters } from '../utils/agentOffers';
import { getLegalLinkingScreens, getLegalPathAliases, legalRouteName } from '../utils/legalRoutes';
import { notifySidebarActiveListings, subscribeSidebarActiveListings, getActiveListingsGeneration, resolveRefreshedActiveListings } from '../utils/sidebarRefresh';
import { resolveDiscoverTab } from '../utils/discoverTab';
import { filterLocalInviteRenterIds } from '../services/agentMatchmakerService';
import { existsSync, mkdtempSync, readdirSync, statSync, writeFileSync, mkdirSync, cpSync } from 'fs';
import { tmpdir } from 'os';
import { execFileSync } from 'child_process';
import { countActiveFromListingRows } from '../services/listingService';
import { summarizeReviews } from '../services/reviewService';
import {
  PROFILE_SELECT_COLUMNS,
  BLOCKED_AI_PROFILE_FIELDS,
  buildSafeUserContext,
  disabledResponseBody,
} from '../supabase/functions/ai-neighborhood-info/listingQuery';
import { DEFAULT_OFF_FEATURES } from '../supabase/functions/_shared/ai';
import { TERMS_VERSION } from '../utils/legalConsent';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

describe('Bug 1: Discover tab-switch stability', () => {
  it('param-sync useEffect does not depend on activeTab (prevents bounce on async/no-op setParams)', () => {
    const src = read('screens/web/WebDiscoverScreen.tsx') + read('utils/discoverTab.ts');
    expect(src).toMatch(/const paramChanged = paramTab !== prevParamTabRef\.current;/);
    expect(src).not.toMatch(/\}, \[[^\]]*activeTab[^\]]*\]\);/);
    expect(src).toContain('export function resolveDiscoverTab(');
  });

  it('resolveDiscoverTab honors wholeOnly, route param, and initialTab alias correctly', () => {
    const src = read('utils/discoverTab.ts');
    expect(src).toContain("if (opts.wholeOnly || opts.allowRoommates === false) return 'rooms';");
    expect(src).toContain("if (opts.paramTab === 'roommates') return 'roommates';");
    expect(src).toContain("if (opts.paramTab === 'rooms') return 'rooms';");
    expect(src).toContain("return opts.initialTab === 'roommates' ? 'roommates' : 'rooms';");
  });
});

describe('Bug 2: accept_agent_offers strict explicit opt-in', () => {
  it('acceptsAgentOffers allows ONLY boolean true', () => {
    expect(acceptsAgentOffers(true)).toBe(true);
    expect(acceptsAgentOffers(false)).toBe(false);
    expect(acceptsAgentOffers(null)).toBe(false);
    expect(acceptsAgentOffers(undefined)).toBe(false);
    expect(acceptsAgentOffers('true')).toBe(false);
    expect(acceptsAgentOffers(1)).toBe(false);
    expect(acceptsAgentOffers(0)).toBe(false);
  });

  it('filterAcceptingAgentOffers excludes false, null, and undefined rows', () => {
    const rows = [
      { id: 'yes', accept_agent_offers: true },
      { id: 'no', accept_agent_offers: false },
      { id: 'null', accept_agent_offers: null },
      { id: 'undef' },
    ];
    expect(filterAcceptingAgentOffers(rows).map((r) => r.id)).toEqual(['yes']);
    expect(filterAcceptingAgentOffers(null)).toEqual([]);
  });

  it('filterEligibleAgentRenters excludes false, null, and undefined renters', () => {
    const renters = [
      { id: 'yes', acceptAgentOffers: true },
      { id: 'no', acceptAgentOffers: false },
      { id: 'null', acceptAgentOffers: null },
      { id: 'undef' },
    ];
    expect(filterEligibleAgentRenters(renters).map((r) => r.id)).toEqual(['yes']);
    expect(filterEligibleAgentRenters(undefined)).toEqual([]);
  });

  it('services and browse screens enforce strict opt-in (no !== false or === false leaks)', () => {
    const files = [
      'services/agentMatchmakerService.ts',
      'services/companyMatchmakerService.ts',
      'screens/web/host/WebHostBrowseRentersScreen.tsx',
      'components/host/HostRoommatesDeckD3.tsx',
      'screens/host/BrowseRentersScreen.tsx',
      'screens/host/AgentGroupBuilderScreen.tsx',
      'screens/host/AgentGroupsScreen.tsx',
      'screens/web/company/WebCompanyBrowseRentersScreen.tsx',
      'screens/web/agent/WebAgentBrowseRentersScreen.tsx',
    ];
    for (const f of files) {
      const s = read(f);
      expect(s, f).not.toMatch(/accept_agent_offers\s*!==\s*false/);
      expect(s, f).not.toMatch(/accept_agent_offers\s*===\s*false/);
      expect(s, f).not.toMatch(/acceptAgentOffers\s*!==\s*false/);
      expect(s, f).not.toMatch(/acceptAgentOffers\s*===\s*false/);
    }
    expect(read('screens/web/host/WebHostBrowseRentersScreen.tsx')).toContain('<HostRoommatesDeckD3');
    expect(read('components/host/HostRoommatesDeckD3.tsx')).toContain(".eq('accept_agent_offers', true)");
    expect(read('components/host/HostRoommatesDeckD3.tsx')).toContain('acceptsAgentOffers(u.accept_agent_offers)');
    expect(read('screens/host/BrowseRentersScreen.tsx')).toContain(".eq('accept_agent_offers', true)");
    expect(read('services/agentMatchmakerService.ts')).toContain(".eq('accept_agent_offers', true)");
    expect(read('services/piMatchingService.ts')).not.toContain('accept_agent_offers: true');
  });
});

describe('Bug 3: Slow/stale host web screens & active listing count', () => {
  it('countActiveFromListingRows matches My Listings status rules including null booleans', () => {
    const rows = [
      { id: 'live-explicit', is_active: true, is_paused: false, is_rented: false, is_archived: false },
      { id: 'live-nulls', is_active: true, is_paused: null, is_rented: null, is_archived: null },
      { id: 'paused', is_active: true, is_paused: true, is_rented: false },
      { id: 'rented', is_active: true, is_paused: false, is_rented: true },
      { id: 'rented-date', is_active: true, rented_date: '2026-12-01' },
      { id: 'draft', is_active: true, is_draft: true },
      { id: 'archived', is_active: true, is_archived: true },
      { id: 'inactive', is_active: false },
    ];
    expect(countActiveFromListingRows(rows)).toBe(2);
    expect(countActiveFromListingRows([])).toBe(0);
    expect(countActiveFromListingRows(null)).toBe(0);
  });

  it('countActiveListings handles null is_paused/is_rented/is_archived safely', () => {
    const svc = read('services/listingService.ts');
    expect(svc).toContain(".or('is_paused.is.null,is_paused.eq.false')");
    expect(svc).toContain(".or('is_rented.is.null,is_rented.eq.false')");
    expect(svc).toContain(".or('is_archived.is.null,is_archived.eq.false')");
  });

  it('summarizeReviews computes average, count, and star buckets cleanly', () => {
    expect(summarizeReviews([])).toEqual({
      averageRating: null,
      reviewCount: 0,
      starBreakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    });
    expect(summarizeReviews([{ rating: 5 }, { rating: 4 }, { rating: 5 }])).toEqual({
      averageRating: 14 / 3,
      reviewCount: 3,
      starBreakdown: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 2 },
    });
    expect(summarizeReviews([{ rating: Number.NaN }]).starBreakdown).toEqual({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
  });

  it('notifySidebarActiveListings notifies listeners with clamped non-negative integer', () => {
    const seen: Array<[string, number]> = [];
    const unsub = subscribeSidebarActiveListings((uid, n) => seen.push([uid, n]));
    notifySidebarActiveListings('host-1', 2);
    notifySidebarActiveListings('host-1', -5);
    unsub();
    notifySidebarActiveListings('host-1', 9);
    expect(seen).toEqual([['host-1', 2], ['host-1', 0]]);
  });

  it('host dashboard parallelizes reviews/feed/contacts and review screens issue a single query', () => {
    expect(read('screens/web/WebHostDashboardScreen.tsx')).toContain('<HostDashboardD3');
    const dash = read('components/host/HostDashboardD3.tsx');
    const parallel = dash.slice(dash.indexOf('await Promise.all(['), dash.indexOf('const listingRows'));
    for (const call of ['getMyListings(user.id)', 'getReceivedInterestCards(user.id)', 'loadHostPlanUsage(user)', 'getFeedEvents(user.id, 5)', 'fetchHostListingContacts(user.id)']) {
      expect(parallel).toContain(call);
    }
    expect(dash).toContain('notifySidebarActiveListings(user.id, activeCount)');

    const myListings = read('screens/web/WebMyListingsScreen.tsx');
    expect(myListings.indexOf('setListings(mapped)')).toBeLessThan(myListings.indexOf('listing_view_stats'));
    expect(myListings).toContain('notifySidebarActiveListings(user.id, liveActive)');

    const hostRev = read('screens/web/WebHostReviewsScreen.tsx');
    expect(hostRev).not.toContain('getHostReviewSummary(');
    expect(hostRev).toContain('summarizeReviews(res.data)');

    const propRev = read('screens/web/WebPropertyReviewsScreen.tsx');
    expect(propRev).not.toContain('getReviewSummary(');
    expect(propRev).toContain('summarizeReviews(res.data)');

    expect(read('components/web/SidebarPanel.tsx')).toContain('subscribeSidebarActiveListings(');
  });
});

describe('Bug 4: Logged-out native rhome://privacy, terms, and fair-housing deep links', () => {
  it('maps legal deep links to native screens on iOS/Android and web screens on web', () => {
    expect(getLegalLinkingScreens('ios')).toEqual({
      PrivacyPolicy: 'privacy',
      TermsOfService: 'terms',
      FairHousing: 'fair-housing',
    });
    expect(getLegalLinkingScreens('android')).toEqual({
      PrivacyPolicy: 'privacy',
      TermsOfService: 'terms',
      FairHousing: 'fair-housing',
    });
    expect(getLegalLinkingScreens('web')).toEqual({
      WebPrivacyPolicy: 'privacy',
      WebTermsOfService: 'terms',
      WebFairHousing: 'fair-housing',
    });
    // Dec 27 2026 (Errol): /fair-housing is standalone on web.
    expect(getLegalPathAliases('web')['/fair-housing']).toBeUndefined();
    expect(getLegalPathAliases('ios')['/fair-housing']).toBeUndefined();
    expect(legalRouteName('fairHousing', 'ios')).toBe('FairHousing');
    expect(legalRouteName('fairHousing', 'web')).toBe('WebFairHousing');
  });

  it('RootNavigator mounts PrivacyPolicy, TermsOfService, and FairHousing in signed-out and signed-in stacks', () => {
    const rn = read('navigation/RootNavigator.tsx');
    const signedOutStart = rn.indexOf('<Stack.Screen name="Login" component={LoginScreen} />');
    const signedOutEnd = rn.indexOf('<Stack.Screen name="NotFound"', signedOutStart);
    const signedOutBlock = rn.slice(signedOutStart, signedOutEnd);
    expect(signedOutBlock).toContain('name="PrivacyPolicy"');
    expect(signedOutBlock).toContain('name="TermsOfService"');
    expect(signedOutBlock).toContain('name="FairHousing"');

    // Signed-in stack: the native legal routes must be registered OUTSIDE the web-only block.
    const signedInNav = rn.indexOf('<Stack.Navigator', rn.indexOf('name="Main" component={MainScreen}'));
    const webBlockStart = rn.indexOf("{Platform.OS === 'web' ? (", signedInNav);
    const webBlockEnd = rn.indexOf(') : (', webBlockStart);
    const signedInBlock = rn.slice(webBlockEnd, rn.indexOf('</Stack.Navigator>', webBlockEnd));
    expect(rn.slice(webBlockStart, webBlockEnd)).not.toContain('name="FairHousing"');
    expect(signedInBlock).toContain('name="PrivacyPolicy"');
    expect(signedInBlock).toContain('name="TermsOfService"');
    expect(signedInBlock).toContain('name="FairHousing"');

    const login = read('screens/auth/LoginScreen.tsx');
    expect(login).toContain("navigation.navigate('PrivacyPolicy')");
    expect(login).toContain("navigation.navigate('TermsOfService')");
    expect(login).toContain("navigation.navigate('FairHousing')");
  });
});

describe('Bug 5: ai-neighborhood-info privacy audit (feature flag stays OFF)', () => {
  it('PROFILE_SELECT_COLUMNS excludes all restricted personal fields', () => {
    for (const field of BLOCKED_AI_PROFILE_FIELDS) {
      expect(PROFILE_SELECT_COLUMNS).not.toContain(field);
    }
    const idx = read('supabase/functions/ai-neighborhood-info/index.ts');
    const idxCode = idx.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(idxCode).toContain('PROFILE_SELECT_COLUMNS');
    expect(idxCode).not.toMatch(/\.occupation\b/);
    expect(idxCode).not.toMatch(/what_i_do/);
    expect(idxCode).not.toMatch(/zodiac_sign/);
    expect(idx).toContain('buildSafeUserContext(profile, requestType)');
  });

  it('buildSafeUserContext returns empty string for shared briefings and strips restricted fields in chat', () => {
    const leakyProfile = {
      work_style: 'remote',
      occupation: 'Software Engineer',
      what_i_do: 'Secret job detail',
      age: 29,
      birthday: '1997-01-01',
      dob: '1997-01-01',
      date_of_birth: '1997-01-01',
      zodiac_sign: 'Capricorn',
      gender: 'female',
      gender_identity: 'woman',
      pronouns: 'she/her',
      budget_min: 1500,
      budget_max: 2500,
      neighborhoods: ['Astoria', 'Greenpoint'],
    };

    expect(buildSafeUserContext(leakyProfile, 'briefing')).toBe('');

    const ctx = buildSafeUserContext(leakyProfile, 'chat');
    expect(ctx).toContain('Work style: remote');
    expect(ctx).toContain('$1500-$2500/mo');
    expect(ctx).toContain('Astoria, Greenpoint');
    for (const secretVal of ['Software Engineer', 'Secret job detail', '29', '1997-01-01', 'Capricorn', 'female', 'woman', 'she/her']) {
      expect(ctx).not.toContain(secretVal);
    }
    expect(ctx.toLowerCase()).not.toContain('occupation');
    expect(ctx.toLowerCase()).not.toContain('zodiac');
    expect(ctx.toLowerCase()).not.toContain('gender');
  });

  it('ai-neighborhood-info remains OFF by default', () => {
    expect(DEFAULT_OFF_FEATURES).toContain('ai-neighborhood-info');
    expect(disabledResponseBody().disabled).toBe(true);
  });
});

describe('Bug 6: Static cache headers', () => {
  it('applies immutable only to content-hashed paths and revalidates unhashed files', () => {
    const headers = read('public/_headers');
    const blocks = headers.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
    const immutablePaths = blocks
      .filter((b) => b.includes('immutable'))
      .map((b) => b.split('\n').filter((l) => !l.startsWith('#'))[0]?.trim());

    expect(immutablePaths).toEqual(['/_expo/static/*', '/assets/*']);
    for (const unhashed of ['/', '/*.html', '/tokens.css', '/manifest.webmanifest', '/robots.txt', '/fonts/*', '/rhome-logo-*.png', '/favicon*', '/apple-touch-icon.png', '/og-image.png']) {
      expect(headers).toContain('\n' + unhashed + '\n');
    }
    expect(headers).toContain('must-revalidate');
    expect(headers).toContain('X-Robots-Tag: noindex, nofollow');
  });
});

describe('Standing guardrails unchanged', () => {
  it('preserves TERMS_VERSION, noindex, robots Disallow, and beta flags off', () => {
    expect(TERMS_VERSION).toBe('2026-12-24');
    const siteCfg = JSON.parse(read('config/site.json'));
    expect(siteCfg.allowIndexing).toBe(false);
    expect(read('public/robots.txt')).toContain('Disallow: /');
    const eas = JSON.parse(read('eas.json'));
    expect(eas.build.production.env.EXPO_PUBLIC_RENTER_PAYWALL_ENABLED).toBe('false');
    expect(eas.build.production.env.EXPO_PUBLIC_TOP_UPS_ENABLED).toBe('false');
  });
});

describe('QA Pass 15 follow-up: Discover role gate and param re-resolution', () => {
  it('resolveDiscoverTab clamps non-renters and whole-apartment renters to rooms', () => {
    expect(resolveDiscoverTab({ paramTab: 'roommates', allowRoommates: false })).toBe('rooms');
    expect(resolveDiscoverTab({ initialTab: 'roommates', allowRoommates: false })).toBe('rooms');
    expect(resolveDiscoverTab({ paramTab: 'roommates', wholeOnly: true })).toBe('rooms');
    expect(resolveDiscoverTab({ paramTab: 'roommates', allowRoommates: true })).toBe('roommates');
  });

  it('resolveDiscoverTab handles undefined, invalid, and uppercase params via the route alias', () => {
    expect(resolveDiscoverTab({ paramTab: undefined, initialTab: 'roommates' })).toBe('roommates');
    expect(resolveDiscoverTab({ paramTab: undefined, initialTab: 'rooms' })).toBe('rooms');
    expect(resolveDiscoverTab({ paramTab: 'ROOMS', initialTab: 'roommates' })).toBe('roommates');
    expect(resolveDiscoverTab({ paramTab: 'bogus', initialTab: 'rooms' })).toBe('rooms');
    expect(resolveDiscoverTab({ paramTab: 'rooms', initialTab: 'roommates' })).toBe('rooms');
  });

  it('re-resolves route intent when wholeOnly flips true -> false', () => {
    const mounted = resolveDiscoverTab({ paramTab: 'roommates', initialTab: 'roommates', wholeOnly: true });
    expect(mounted).toBe('rooms');
    const after = resolveDiscoverTab({ paramTab: 'roommates', initialTab: 'roommates', wholeOnly: false, allowRoommates: true });
    expect(after).toBe('roommates');
  });

  it('Discover hub hides the Roommates tab and never mounts WebRoommatesScreen for non-renters', () => {
    const src = read('screens/web/WebDiscoverScreen.tsx');
    expect(src).toContain("canAccessRoute(resolveAppRole(user as any), 'WebRoommates')");
    expect(src).toContain('{!roomsOnly ? (');
    expect(src).toContain("activeTab === 'rooms' || roomsOnly ? (");
    expect(src).toContain('if (paramChanged || wholeChanged || allowChanged || userChanged)');
  });
});

describe('QA Pass 15 follow-up: cache headers after build', () => {
  const HASHED = /\.[0-9a-f]{8,}(@[234]x)?\.[a-z0-9]+$/i;
  const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
    const f = join(dir, n);
    return statSync(f).isDirectory() ? walk(f) : [f];
  });

  it('apply-site-config keeps X-Robots-Tag when a comment sits above /*', () => {
    const dir = mkdtempSync(join(tmpdir(), 'rhome-headers-'));
    const src = read('public/_headers').split('\n').filter((l) => !/^\s*X-Robots-Tag:/i.test(l)).join('\n');
    writeFileSync(join(dir, '_headers'), '# leading comment\n' + src);
    writeFileSync(join(dir, 'index.html'), '<html><head></head><body></body></html>');
    execFileSync(process.execPath, [join(__dirname, '..', 'scripts', 'apply-site-config.js'), dir]);
    const out = readFileSync(join(dir, '_headers'), 'utf8');
    expect(out).toContain('X-Robots-Tag: noindex, nofollow');
    expect(out.match(/X-Robots-Tag:/g)?.length).toBe(1);
  });

  it('built dist/_headers carries noindex and every dist/assets file is content-hashed', () => {
    const distHeaders = join(__dirname, '..', 'dist', '_headers');
    const distAssets = join(__dirname, '..', 'dist', 'assets');
    if (!existsSync(distHeaders) || !existsSync(distAssets)) return; // dist is produced by scripts/build-web.sh
    const h = readFileSync(distHeaders, 'utf8');
    expect(h.match(/X-Robots-Tag: noindex, nofollow/g)?.length).toBe(1);
    const files = walk(distAssets);
    expect(files.length).toBeGreaterThan(0);
    const unhashed = files.filter((f) => !HASHED.test(f));
    expect(unhashed).toEqual([]);
  });
});

describe('QA Pass 15 follow-up: signed-in native legal routes', () => {
  it('registers FairHousing in the Profile stack next to Privacy and Terms', () => {
    const ps = read('navigation/ProfileStackNavigator.tsx');
    expect(ps).toContain('name="FairHousing"');
    expect(ps).toContain('component={FairHousingScreen}');
  });

  it('App.tsx uses utils/legalRoutes for linking screens and path aliases', () => {
    const app = read('App.tsx');
    expect(app).toContain('utils/legalRoutes');
    expect(app).toContain('...getLegalLinkingScreens(Platform.OS)');
    expect(app).toContain('...getLegalPathAliases(Platform.OS)');
    expect(app).not.toContain("PrivacyPolicy: 'privacy'");
  });

  it('native legal screens have a cold-open back fallback', () => {
    const helper = read('navigation/legalHeaderOptions.tsx');
    expect(helper).toContain('canGoBack');
    expect(helper).toContain('goBack()');
    expect(read('navigation/RootNavigator.tsx')).toContain('nativeLegalScreenOptions(');
  });
});

describe('QA Pass 15 follow-up: review summaries and active-count parity', () => {
  it('summarizeReviews ignores null, undefined, and non-finite ratings', () => {
    const res = summarizeReviews([
      { rating: 5 },
      { rating: null },
      { rating: undefined },
      { rating: Number.NaN },
      { rating: 3 },
    ] as any);
    expect(res.reviewCount).toBe(2);
    expect(res.averageRating).toBe(4);
    expect(res.starBreakdown[1]).toBe(0);
    expect(summarizeReviews([{ rating: null }, { rating: Number.NaN }] as any)).toEqual({
      averageRating: null,
      reviewCount: 0,
      starBreakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    });
    const outOfRange = summarizeReviews([{ rating: 0 }, { rating: 9 }]);
    expect(outOfRange.starBreakdown[1]).toBe(1);
    expect(outOfRange.starBreakdown[5]).toBe(1);
    expect(Number.isFinite(outOfRange.averageRating as number)).toBe(true);
  });

  it('countActiveFromListingRows excludes inactive, archived, and rented_date rows but keeps null is_active', () => {
    expect(countActiveFromListingRows([{ is_active: null }])).toBe(1);
    expect(countActiveFromListingRows([{ is_active: false }])).toBe(0);
    expect(countActiveFromListingRows([{ is_active: true, is_archived: true }])).toBe(0);
    expect(countActiveFromListingRows([{ is_active: true, rented_date: '2026-01-01' }])).toBe(0);
    const svc = read('services/listingService.ts');
    const fn = svc.slice(svc.indexOf('export async function countActiveListings('), svc.indexOf('export async function countActiveListingsWithRetry'));
    expect(fn).toContain(".or('is_active.is.null,is_active.eq.true')");
    expect(fn).toContain(".is('rented_date', null)");
    expect(fn).not.toContain(".eq('is_active', true)");
  });

  it('sidebar generation guard keeps a pushed count over a stale in-flight refresh', () => {
    const before = getActiveListingsGeneration('guard-host');
    notifySidebarActiveListings('guard-host', 4);
    const after = getActiveListingsGeneration('guard-host');
    expect(after).toBe(before + 1);
    expect(resolveRefreshedActiveListings({ fetched: 7, previous: 4, startedGeneration: before, currentGeneration: after })).toBe(4);
    expect(resolveRefreshedActiveListings({ fetched: 7, previous: 4, startedGeneration: after, currentGeneration: after })).toBe(7);
    expect(resolveRefreshedActiveListings({ fetched: null, previous: 4, startedGeneration: after, currentGeneration: after })).toBe(4);
  });

  it('local/mock invite path only invites renters with accept_agent_offers === true', () => {
    const users = [
      { id: 'a', acceptAgentOffers: true },
      { id: 'b', accept_agent_offers: true },
      { id: 'c', acceptAgentOffers: false },
      { id: 'd', acceptAgentOffers: null },
      { id: 'e' },
      { id: 'f', acceptAgentOffers: 'true' },
    ];
    expect(filterLocalInviteRenterIds(['a', 'b', 'c', 'd', 'e', 'f', 'missing'], users)).toEqual(['a', 'b']);
    const svc = read('services/agentMatchmakerService.ts');
    expect(svc).toContain('filterLocalInviteRenterIds(renterIds, localUsers');
  });
});
