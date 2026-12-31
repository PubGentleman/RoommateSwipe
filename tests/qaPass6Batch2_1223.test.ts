import { PLANS, resolvePlanId } from '../supabase/functions/_shared/pricing.ts';
import { readBatch8, batch8Target } from './helpers/batch8Source';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dedupeNotifications } from '../utils/webNotificationCopy';

const ROOT = join(__dirname, '..');
const read = readBatch8;

describe('Pass 6 Batch 2 regressions (Dec 23, 2026)', () => {
  it('1. WebCreateListing separates savingDraft and publishing states & improves gallery × button', () => {
    const src = read('screens/web/WebCreateListingScreen.tsx');
    expect(src).toContain('const [savingDraft, setSavingDraft] = useState(false);');
    expect(src).toContain("savingDraft ? 'Saving\\u2026'");
    expect(src).toContain("publishing ? 'Publishing…'");
    expect(src).toContain('hitSlop={8}');
    expect(src).toContain('zIndex: 10');
  });

  it('2. listings_select_own and check_mutual_match migrations exist and listingAnalyticsService uses boost_history', () => {
    const m1 = read('supabase/migrations/20261223144033_listings_select_own_policy.sql');
    expect(m1).toContain('listings_select_own');
    expect(m1).toContain('host_id = (select auth.uid())');

    const m2 = read('supabase/migrations/20261223144034_check_mutual_match_preserve_listing_id.sql');
    expect(m2).toContain('v_reverse_listing_id');
    expect(m2).toContain('coalesce(new.listing_id, v_reverse_listing_id)');

    const svc = read('services/listingAnalyticsService.ts');
    expect(svc).not.toContain(".from('listing_boosts')");
    expect(svc).toContain(".from('boost_history')");
  });

  it('3. WebBrowseRenterGroups and WebPiGroups render WebGroupMatchesScreen directly (never return null)', () => {
    expect(read('screens/web/WebBrowseRenterGroupsScreen.tsx')).toContain('return <WebGroupMatchesScreen />;');
    expect(read('screens/web/WebPiGroupsScreen.tsx')).toContain('return <WebGroupMatchesScreen />;');
  });

  it('4. Listing performance / outreach routes avoid undefined UUIDs and guard queries', () => {
    const app = read('App.tsx');
    expect(app).toContain("'/host/listings/undefined/performance': '/host/performance'");
    expect(app).toContain("'/host/listings/undefined/outreach': '/host/outreach'");
    expect(app).toContain("WebListingPerformance: 'host/performance'");
    expect(app).toContain("WebGroupOutreach: 'host/outreach'");

    const perf = read('screens/web/WebListingPerformanceScreen.tsx');
    expect(perf).toContain('UUID_RE.test(String(rawRouteId))');

    const card = read('screens/web/host/_listingCard.tsx');
    expect(card).toContain("go('WebListingPerformance', { id: p.id, listingId: p.id })");
    expect(card).toContain('1 of ${totalRooms} rooms');
  });

  it('5. WebBillingHistory handles preview-domain Stripe portal error cleanly', () => {
    const bh = read('screens/web/WebBillingHistoryScreen.tsx');
    expect(bh).toContain('/approved rhome domain/i');
    expect(bh).toContain('rhomeapp.io');
  });

  it('6. WebVerification gates Verify with Stripe behind SELFIE_CHECK_ACTIVE', () => {
    const vs = read('screens/web/WebVerificationScreen.tsx');
    expect(vs).not.toContain('Verify with Stripe');
    expect(vs).toContain('ID verification is coming soon.');
  });

  it('7. WebHostSubscription says Free host plan and hides Cancel plan on Free plans with confirm', () => {
    const sub = read('screens/web/WebHostSubscriptionScreen.tsx');
    expect(sub).not.toContain('Free renter plan');
    expect(PLANS[resolvePlanId('basic', 'host')].label).toBe('Host Free');
    expect(PLANS[resolvePlanId('free', 'host')].label).toBe('Host Free');
    expect(sub).toContain("return resolvePlanId(raw || 'free', 'host');");
    expect(sub).toContain('await confirmAction(msg,');
    expect(sub).toContain('const isFreeCurrent = (current?.monthlyCents ?? 0) === 0;');
    expect(sub).toContain('const hasPaidSubscription = !!sub?.stripe_subscription_id || (!!sub && !isFreeCurrent);');
    expect(sub).toContain('{!isFreeCurrent || hasPaidSubscription ? (');
  });

  it('8. Boost packs and listing boost gate paid buys behind TOP_UPS_ENABLED', () => {
    const bp = read('screens/web/WebBoostPacksScreen.tsx');
    expect(bp).toContain('TOP_UPS_ENABLED');
    expect(bp).toContain('disabled={!TOP_UPS_ENABLED || !paidBoostLive || busy}');

    const lb = read('screens/web/WebListingBoostScreen.tsx');
    expect(lb).toContain('TOP_UPS_ENABLED');
    expect(lb).toContain('Paid boosts coming soon');
  });

  it('9. Host pricing computes cycle savings dynamically and comparison clarifies Your price', () => {
    const hp = read('screens/web/WebHostPricingScreen.tsx');
    expect(hp).not.toContain('3 months · save 10%');
    expect(hp).not.toContain('Yearly · save 20%');
    // Batch 8 displays the exact total for every cycle; three months has no discount.
    expect(hp).toContain("if (cycle === '3month') return m * 3;");
    expect(hp).toContain("if (cycle === 'annual') return annualCents ?? m * 10;");
    expect(hp).toContain('usd(cycleCents(c.monthlyCents, c.annualCents, cy.id))');
    expect(hp).toContain('plansFor(accountType)');

    const ci = read('screens/web/WebComparativeInsightsScreen.tsx');
    expect(ci).toContain('You: ${position.yourPrice.toLocaleString()}');
  });

  it('10. Back buttons have canGoBack fallbacks across affected screens', () => {
    for (const f of [
      'screens/web/WebRenterProfileDetailScreen.tsx',
      'screens/web/WebGroupMatchesScreen.tsx',
      'screens/web/WebGroupOutreachScreen.tsx',
      'screens/web/WebComparativeInsightsScreen.tsx',
      'screens/web/WebPrivacySecurityScreen.tsx',
      'screens/web/WebSharedMediaScreen.tsx',
      'screens/web/WebListingPerformanceScreen.tsx',
      'screens/web/WebBillingHistoryScreen.tsx',
      'screens/web/WebPiGroupDetailScreen.tsx',
    ]) {
      const source = read(f);
      if (batch8Target(f) !== f) {
        expect(source, f).toContain('<B8Page');
        expect(read('components/batch8/b8ui.tsx')).toContain('navigation.canGoBack?.()');
      } else {
        expect(source, f).toContain('canGoBack');
      }
    }
  });

  it('11. HostRenterSearchPrompt has close button and Escape handler', () => {
    const p = read('components/HostRenterSearchPrompt.tsx');
    expect(p).toContain('accessibilityLabel="Close"');
    expect(p).toContain("e.key === 'Escape'");
  });

  it('12. BrowseRenters list view hides $0/mo, Dashboard avoids stuck Loading reviews, Inquiries picker sets zIndex', () => {
    expect(read('screens/web/host/WebHostBrowseRentersScreen.tsx')).toContain('<HostRoommatesDeckD3');
    const deck = read('components/host/HostRoommatesDeckD3.tsx');
    const picker = deck.slice(deck.indexOf('Choose listing'), deck.indexOf('Filter renters'));
    expect(picker).toContain('l.rent > 0 ?');
    expect(picker).toContain('l.rent.toLocaleString()');
    expect(picker).toContain("'Price not set'");
    const dash = read('components/host/HostDashboardD3.tsx');
    expect(read('screens/web/WebHostDashboardScreen.tsx')).toContain('<HostDashboardD3');
    expect(dash).toContain('getFeedEvents(user.id, 5).catch(() => [])');
    expect(dash).toMatch(/finally \{\s*setLoading\(false\);/);
    expect(read('screens/web/WebHostInquiriesScreen.tsx')).toContain("position: 'relative' as any, zIndex: 50");
  });

  it('13. Legacy aliases and UUID validation on JoinTeam', () => {
    const app = read('App.tsx');
    for (const a of ['/notifications', '/occupationpicker', '/lifestylequestions', '/jointeam', '/profile/edit']) {
      expect(app).toContain(a);
    }
    expect(read('screens/web/WebJoinTeamScreen.tsx')).toContain('UUID_RE.test(String(inviteId))');
    expect(read('screens/host/JoinTeamScreen.tsx')).toContain('UUID_RE.test(String(inviteId))');
  });

  it('14. dedupeNotifications coalesces interest_received + super_interest from same sender keeping super_interest', () => {
    const now = '2026-12-23T10:00:00.000Z';
    const items = [
      { id: '1', type: 'interest_received', body: 'Someone sent you interest', data: { sender_id: 'u1' }, created_at: now, is_read: false },
      { id: '2', type: 'super_interest', body: 'Someone sent you a Super Interest', data: { sender_id: 'u1' }, created_at: '2026-12-23T10:00:05.000Z', is_read: false },
      { id: '3', type: 'interest_received', body: 'Someone sent you interest', data: { sender_id: 'u2' }, created_at: now, is_read: false },
    ];
    const out = dedupeNotifications(items);
    expect(out).toHaveLength(2);
    expect(out[0].type).toBe('super_interest');
    expect(out[1].data.sender_id).toBe('u2');

    const wn = read('screens/web/WebNotificationsScreen.tsx');
    expect(wn).toContain("navigation.navigate('WebChat' as any, { matchId: d.matchId || d.match_id })");
  });

  it('15. EventDetail gates Verified host, SavedListings shows title, NewPassword checks recovery session, MarketingShell hides Login when signed in, FAQ avoids duplicate CTA, duplicate signup skips auto-login, signedMedia caches misses', () => {
    expect(read('services/eventService.ts')).toContain('creatorVerified:');
    expect(read('screens/web/WebEventDetailScreen.tsx')).toContain('event.creatorVerified ?');
    expect(read('screens/web/WebSavedListingsScreen.tsx')).toContain('{l.title ?');
    expect(read('screens/web/WebNewPasswordScreen.tsx')).toContain('invalid-reset-link');
    expect(read('screens/web/marketing/_shell.tsx')).toContain('Open App');
    expect(read('screens/web/marketing/WebFAQScreen.tsx')).toContain('{sections.length > 0 ? (');
    expect(read('contexts/AuthContext.tsx')).not.toContain('attempting sign in');
    expect(read('services/signedMediaService.ts')).toContain('missingCache');
  });
});
