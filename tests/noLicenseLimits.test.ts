import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { reorderWithPiFirst, piSuggestedCount } from '../utils/piReorder';
import { calculateTrustScore } from '../utils/trustScore';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const exists = (p: string) => fs.existsSync(path.join(root, p));
const walk = (dir: string, out: string[] = []): string[] => {
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) { if (e.name !== 'node_modules') walk(rel, out); }
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(rel);
  }
  return out;
};
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

describe('no-license limits: audit of money paths (repo)', () => {
  it('charge-placement-fee is not in the repo; create-payment-intent and unlock-group-match are 410 stubs with no Stripe', () => {
    expect(exists('supabase/functions/charge-placement-fee')).toBe(false);
    for (const f of ['create-payment-intent', 'unlock-group-match']) {
      const s = read(`supabase/functions/${f}/index.ts`);
      expect(s, f).toMatch(/status:\s*410/);
      expect(stripComments(s), f).not.toMatch(/stripe|paymentIntents|STRIPE_SECRET_KEY|createClient/i);
      expect(s.split('\n').length, f).toBeLessThan(10);
    }
  });
  it('no repo function or client file creates a PaymentIntent with a caller-chosen amount', () => {
    for (const p of [...walk('supabase/functions'), ...walk('services'), ...walk('hooks')]) {
      const s = stripComments(read(p));
      expect(s, p).not.toMatch(/paymentIntents\.create/);
    }
  });
  it('the client service no longer exposes a generic createPaymentIntent', () => {
    // the generic helper is kept only so old imports compile; it targets a retired (410) function
    const s = read('services/paymentService.ts');
    const callers = walk('screens').concat(walk('components'), walk('hooks'), walk('contexts')).filter((p) => /createPaymentIntent/.test(read(p)));
    expect(callers).toEqual([]);
    expect(s).toMatch(/create-payment-intent/);
  });
  it('plan prices are flat monthly/annual numbers; nothing in the catalog varies by lease, match, claim or rent', () => {
    const s = read('supabase/functions/_shared/pricing.ts');
    expect(s).toMatch(/OUTCOME_FEES_ENABLED = false as const/);
    expect(s).toMatch(/PER_CLAIM_CHARGES_ENABLED = false as const/);
    expect(stripComments(s)).not.toMatch(/perLease|per_lease|perMatch|per_match|perClaim|per_claim|placementFee|percentOfRent/);
  });
});

describe('Pi reorders, never filters (Legal G1)', () => {
  const list = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }));
  it('puts Pi suggestions first in Pi order and keeps everyone else after, in their original order', () => {
    const out = reorderWithPiFirst(list, ['d', 'b']);
    expect(out.map((x) => x.id)).toEqual(['d', 'b', 'a', 'c', 'e']);
  });
  it('never changes the length, even when Pi names ids that are not in the list or lists an id twice', () => {
    const out = reorderWithPiFirst(list, ['zzz', 'c', 'c', 'yyy']);
    expect(out).toHaveLength(list.length);
    expect(out.map((x) => x.id).sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(out[0].id).toBe('c');
  });
  it('returns the same order when Pi has no suggestions, and accepts a Set or Map', () => {
    expect(reorderWithPiFirst(list, []).map((x) => x.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(reorderWithPiFirst(list, new Set(['e'])).map((x) => x.id)[0]).toBe('e');
    expect(reorderWithPiFirst(list, new Map([['b', 'why']])).map((x) => x.id)[0]).toBe('b');
    expect(reorderWithPiFirst([], ['a'])).toEqual([]);
  });
  it('does not mutate its input', () => {
    const copy = JSON.stringify(list);
    reorderWithPiFirst(list, ['e']);
    expect(JSON.stringify(list)).toBe(copy);
  });
  it('counts suggested renters', () => {
    expect(piSuggestedCount(list, new Set(['a', 'e', 'x']))).toBe(2);
  });
  it('native and web host browse screens reorder with the helper and never filter by Pi ids', () => {
    const webDeck = stripComments(read('components/host/HostRoommatesDeckD3.tsx'));
    expect(read('screens/web/host/WebHostBrowseRentersScreen.tsx')).toContain('<HostRoommatesDeckD3');
    expect(webDeck).toContain('allCards');
    expect(webDeck).not.toMatch(/!piIds\.has|!piRecommendedIds\.has/);
    const deckFilter = webDeck.slice(webDeck.indexOf('const visibleDeck = useMemo'), webDeck.indexOf('const currentCard'));
    expect(deckFilter).toContain('filters.maxBudget');
    expect(deckFilter).not.toMatch(/piMatch|piRecommended|piIds/);
    for (const f of ['screens/host/BrowseRentersScreen.tsx']) {
      const s = stripComments(read(f));
      expect(s, f).toMatch(/reorderWithPiFirst\(/);
      expect(s, f).not.toMatch(/filter\([^)]*piRecommendedIds\.has/);
      expect(s, f).not.toMatch(/filter\([^)]*piIds\.has/);
      expect(s, f).not.toMatch(/!piIds\.has|!piRecommendedIds\.has/);
    }
  });
  it('copy says order only and keeps a one-tap way back to the default order', () => {
    const native = read('screens/host/BrowseRentersScreen.tsx');
    expect(native).toMatch(/all renters shown/);
    expect(native).toMatch(/Tap for default order/);
    const webDeck = read('components/host/HostRoommatesDeckD3.tsx');
    expect(read('screens/web/host/WebHostBrowseRentersScreen.tsx')).toContain('<HostRoommatesDeckD3');
    expect(webDeck).toContain('Clear filters');
    expect(webDeck).toContain('setFilters({ maxBudget: null, nonSmokerOnly: false, petFriendlyOnly: false })');
    expect(webDeck).not.toMatch(/Top picks for/);
    expect(native).not.toMatch(/Top picks for/);
    expect(read('screens/host/HostDashboardScreen.tsx')).not.toMatch(/>TOP PICKS</);
  });
});

describe('feature flags', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });
  it('defaults: host renter browse ON (current behavior), Pi ranking ON (reorder only), affiliate program OFF', async () => {
    const f = await import('../constants/noLicenseFlags');
    expect(f.HOST_RENTER_BROWSE_ENABLED).toBe(true);
    expect(f.HOST_PI_RANKING_ENABLED).toBe(true);
    expect(f.AFFILIATE_PROGRAM_ENABLED).toBe(false);
  });
  it('only literal true/false env values override; anything else falls back to the default', async () => {
    const { noLicenseFlagValue } = await import('../constants/noLicenseFlags');
    expect(noLicenseFlagValue('false', true)).toBe(false);
    expect(noLicenseFlagValue(' TRUE ', false)).toBe(true);
    expect(noLicenseFlagValue('1', true)).toBe(true);
    expect(noLicenseFlagValue('yes', false)).toBe(false);
    expect(noLicenseFlagValue(undefined, true)).toBe(true);
  });
  it('one env change turns host renter browse off and hides every sidebar link to it', async () => {
    vi.stubEnv('EXPO_PUBLIC_HOST_RENTER_BROWSE_ENABLED', 'false');
    vi.resetModules();
    const f = await import('../constants/noLicenseFlags');
    expect(f.HOST_RENTER_BROWSE_ENABLED).toBe(false);
    for (const k of f.HOST_RENTER_BROWSE_NAV_KEYS) expect(f.navKeyEnabled(k)).toBe(false);
    expect(f.navKeyEnabled('WebMessages')).toBe(true);
  });
  it('with the default, all sidebar links stay', async () => {
    const f = await import('../constants/noLicenseFlags');
    for (const k of f.HOST_RENTER_BROWSE_NAV_KEYS) expect(f.navKeyEnabled(k)).toBe(true);
  });
  it('gateScreen returns the screen untouched when on, and a stand-in when off', async () => {
    const { gateScreen, RENTER_BROWSE_OFF_COPY } = await import('../utils/gateScreen');
    const Real = () => null;
    expect(gateScreen(Real, true, RENTER_BROWSE_OFF_COPY)).toBe(Real);
    const Off = gateScreen(Real, false, RENTER_BROWSE_OFF_COPY);
    expect(Off).not.toBe(Real);
    expect((Off as any).displayName).toMatch(/^FeatureOff\(/);
    expect(RENTER_BROWSE_OFF_COPY.body).not.toMatch(/placed|placement|top pick|recommend/i);
  });
  it('every host renter-browse route and tab is behind the single flag', () => {
    const tabs = read('navigation/HostTabNavigator.tsx');
    expect(tabs).toMatch(/gateScreen\(BrowseRentersScreenImpl, HOST_RENTER_BROWSE_ENABLED/);
    expect(tabs).toMatch(/gateScreen\(RenterProfileDetailScreenImpl, HOST_RENTER_BROWSE_ENABLED/);
    expect(tabs).toMatch(/gateScreen\(BrowseRenterGroupsScreenImpl, HOST_RENTER_BROWSE_ENABLED/);
    expect(tabs.match(/HOST_RENTER_BROWSE_ENABLED \? <Tab\.Screen name="BrowseRenters"/g)).toHaveLength(2);
    const root = read('navigation/RootNavigator.tsx');
    for (const n of ['WebAgentBrowseRenters', 'WebCompanyBrowseRenters', 'WebHostBrowseRenters', 'WebBrowseRenterGroups', 'WebRenterProfileDetail']) {
      expect(root, n).toMatch(new RegExp(`gateScreen\\(${n}ScreenImpl, HOST_RENTER_BROWSE_ENABLED`));
    }
    for (const f of ['screens/web/_shell.tsx', 'screens/web/agent/_shell.tsx', 'screens/web/host/_shell.tsx', 'screens/web/company/_shell.tsx']) {
      expect(read(f), f).toMatch(/navKeyEnabled\(/);
    }
  });
});

describe('affiliate program is on hold', () => {
  it('client service writes throw, hooks no-op, own-record read is null (flag off)', async () => {
    const svc = await import('../services/affiliateService');
    const { calls } = await import('./mocks/supabase');
    calls.length = 0;
    await expect(svc.applyForAffiliate('u1', 'Name')).rejects.toThrow(/on hold/);
    await expect(svc.updatePayoutSettings('a', 'paypal', 'x@y.z')).rejects.toThrow(/on hold/);
    await expect(svc.updateAffiliatePayoutMethod('a', 'paypal', 'x@y.z')).rejects.toThrow(/on hold/);
    await expect(svc.updatePaypalEmail('a', 'x@y.z')).rejects.toThrow(/on hold/);
    await expect(svc.recordAffiliatePayout({ affiliateId: 'a', amount: 1, method: 'paypal', reference: 'r' } as any)).rejects.toThrow(/on hold/);
    await expect(svc.voidAffiliatePayout('p', 'because')).rejects.toThrow(/on hold/);
    await expect(svc.resendPayoutReceiptEmail('p')).rejects.toThrow(/on hold/);
    await expect(svc.emailPayoutSummary('a', 2026)).rejects.toThrow(/on hold/);
    await expect(svc.notifyAffiliateMissingPayoutMethod('a', 'admin')).rejects.toThrow(/on hold/);
    await expect(svc.saveReferralCode('u1', 'CODE')).resolves.toBeUndefined();
    await expect(svc.processReferralCommission('u1', 'plus')).resolves.toBeUndefined();
    await expect(svc.getAffiliateForUser('u1')).resolves.toBeNull();
    expect(calls).toEqual([]); // none of the above touched the database or a function
  });
  it('every affiliate Edge Function answers 410 unless AFFILIATE_PROGRAM_ENABLED=true is set on the deployment', () => {
    for (const f of ['send-affiliate-payout-summary', 'send-affiliate-payout-receipt', 'send-affiliate-payout-void-notice', 'send-affiliate-yearly-summary', 'retry-affiliate-payout-emails']) {
      const s = read(`supabase/functions/${f}/index.ts`);
      const serveIdx = s.indexOf('Deno.serve(async (req) => {');
      const guardIdx = s.indexOf("Deno.env.get('AFFILIATE_PROGRAM_ENABLED') !== 'true'");
      expect(serveIdx, f).toBeGreaterThan(-1);
      expect(guardIdx, f).toBeGreaterThan(serveIdx);
      expect(s.slice(serveIdx, guardIdx).split('\n').length, f).toBeLessThan(4); // guard is the first statement
      expect(s.slice(guardIdx, guardIdx + 300), f).toMatch(/status: 410/);
    }
  });
  it('signup shows no referral-code box and saves no affiliate code; admin has no affiliate links or live screens', () => {
    const su = read('screens/auth/SignUpFlow.tsx');
    expect(su).toMatch(/AFFILIATE_PROGRAM_ENABLED \? \(\s*<View style=\{styles\.field\}>\s*<Text style=\{styles\.fieldLabel\}>REFERRAL CODE/);
    expect(su).toMatch(/AFFILIATE_PROGRAM_ENABLED && state\.referralCode\.trim\(\)/);
    expect(read('screens/admin/AdminDashboardScreen.tsx')).toMatch(/AFFILIATE_PROGRAM_ENABLED \|\| !l\.screen\.startsWith\('AdminAffiliate'\)/);
    const nav = read('navigation/AdminStackNavigator.tsx');
    for (const n of ['AdminAffiliatePayoutsScreen', 'AdminAffiliateReceiptsScreen', 'AdminAffiliateSummaryEmailsScreen']) expect(nav).toMatch(new RegExp(`gateScreen\\(${n}Impl, AFFILIATE_PROGRAM_ENABLED`));
  });
  it('affiliate routes (native and web) still land on the coming-soon page', () => {
    expect(read('navigation/RootNavigator.tsx').match(/name="WebAffiliate(Apply|Dashboard)" component=\{AffiliateComingSoonScreen\}/g)).toHaveLength(4);
    expect(read('navigation/ProfileStackNavigator.tsx').match(/component=\{AffiliateComingSoonScreen\}/g)!.length).toBeGreaterThanOrEqual(3);
  });
  it('the prepared migration revokes client writes, drops self-service policies and unschedules the cron jobs, and carries a rollback', () => {
    const raw = read('supabase/migrations/20261202060000_affiliate_hold_no_license_limits.sql');
    const m = raw;
    expect(m).toMatch(/NOT APPLIED/);
    expect(m).toMatch(/REVOKE ALL ON public\.%I FROM anon/);
    expect(m).toMatch(/REVOKE ALL ON public\.%I FROM authenticated/);
    expect(m).toMatch(/GRANT SELECT ON public\.%I TO authenticated/);
    expect(m).toMatch(/DROP POLICY IF EXISTS "affiliates_insert_self"/);
    expect(m).toMatch(/DROP POLICY IF EXISTS "affiliates_update_own"/);
    expect(m).toMatch(/cron\.unschedule\('retry-affiliate-payout-emails-every-5min'\)/);
    expect(m).toMatch(/cron\.unschedule\('send-affiliate-yearly-summary-january'\)/);
    expect(raw.replace(/^--.*$/gm, '')).not.toMatch(/DROP TABLE|TRUNCATE|DELETE FROM/i);
  });
});

describe('neutral wording (Legal memo rows 10, 14, 16)', () => {
  const uiFiles = [...walk('screens'), ...walk('components'), ...walk('navigation')];
  it('no UI says Mark as Placed, Mark complete, Placed (as a status), criminal clear, Background Clear or credit badges', () => {
    for (const p of uiFiles) {
      const s = stripComments(read(p));
      expect(s, p).not.toMatch(/Mark (as )?Placed/i);
      expect(s, p).not.toMatch(/Mark (as )?complete/i);
      expect(s, p).not.toMatch(/label: 'Placed'/);
      expect(s, p).not.toMatch(/criminal clear|background clear|credit (badge|check passed)/i);
    }
  });
  it('agent screens call the action "Record move-in" and say it is the agent\'s own record with no fee', () => {
    for (const f of ['screens/host/AgentGroupsScreen.tsx', 'screens/host/AgentGroupDetailScreen.tsx', 'screens/web/agent/WebAgentGroupDetailScreen.tsx']) {
      const s = read(f);
      expect(s, f).toMatch(/Record move-in/);
      expect(s, f).not.toMatch(/handleMarkPlaced|handleMarkComplete/);
    }
    expect(read('screens/host/AgentGroupsScreen.tsx')).toMatch(/Rhome does not place renters, and there is no fee/);
    expect(read('screens/host/AgentGroupDetailScreen.tsx')).toMatch(/Rhome does not place renters\. No charge applies\./);
    expect(read('screens/renter/PiAutoMatchSettingsScreen.tsx')).toMatch(/placed: \{ label: 'Moved in'/);
  });
  it('the old-wording words are gone from the static terms pages', () => {
    for (const f of ['terms.html', 'web/terms.html', 'static-pages/terms.html']) expect(read(f), f).not.toMatch(/facilitating placements/);
  });
  it('a "clear" background status adds nothing to the trust score, and the web verification screen never reads criminal_clear', () => {
    const base = { phone: { verified: true }, government_id: { verified: true } } as any;
    const a = calculateTrustScore(base, 'clear', null, 0, undefined);
    const b = calculateTrustScore(base, undefined, null, 0, undefined);
    expect(a.breakdown.backgroundCheck).toBe(0);
    expect(a.overall).toBe(b.overall);
    const w = stripComments(read('screens/web/WebVerificationScreen.tsx'));
    expect(w).not.toMatch(/criminal_clear/);
    expect(w).not.toMatch(/startBackgroundCheck/);
  });
});
