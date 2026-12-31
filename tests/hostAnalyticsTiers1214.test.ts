import d3Fs from 'fs';
import d3Path from 'path';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import {
  clientAnalyticsTier, hasFeature, maxDaysFor, clampDays, lockedPrompt, pctChange, collectingNote, toCsv, rollup, fmtHours,
  analyticsRowDetail, type AnalyticsFeature, type HostAnalyticsPayload,
} from '../utils/hostAnalyticsTiers';
import { formatWeeklyEmail } from '../utils/hostWeeklyEmail';

const ALL: AnalyticsFeature[] = ['history', 'daily', 'weekly_email', 'trends', 'compare', 'response', 'funnel', 'revenue', 'csv', 'rollup'];
const read = (p: string) => readFileSync(p, 'utf8');

const base: HostAnalyticsPayload = {
  tier: 'starter', days: 7, max_days: 90, from: '2026-12-08', to: '2026-12-14', events_since: '2026-12-15T00:00:00Z',
  features: { daily: true, weekly_email: true },
  listings: [{ id: 'a', title: 'Sunny, "big" room', status: 'active', views: 10, saves: 2, inquiries: 1 }],
};

describe('host analytics tiers', () => {
  it('maps users to tiers; agents and companies keep their existing analytics', () => {
    expect(clientAnalyticsTier({ hostType: 'individual', hostSubscription: { plan: 'free' } })).toBe('free');
    expect(clientAnalyticsTier({ hostSubscription: { plan: 'pay_per_use' } })).toBe('free');
    expect(clientAnalyticsTier({ hostType: 'individual', hostSubscription: { plan: 'starter' } })).toBe('starter');
    expect(clientAnalyticsTier({ hostType: 'individual', hostSubscription: { plan: 'pro' } })).toBe('pro');
    expect(clientAnalyticsTier({ hostType: 'individual', hostSubscription: { plan: 'business' } })).toBe('business');
    expect(clientAnalyticsTier({ hostType: 'agent', hostSubscription: { plan: 'agent_pro' } })).toBeNull();
    expect(clientAnalyticsTier({ hostType: 'company', hostSubscription: { plan: 'company_pro' } })).toBeNull();
    expect(clientAnalyticsTier(null)).toBeNull();
  });
  it('gates features per tier', () => {
    expect(ALL.filter((f) => hasFeature('free', f))).toEqual([]);
    expect(ALL.filter((f) => hasFeature('starter', f)).sort()).toEqual(['daily', 'history', 'weekly_email']);
    expect(ALL.every((f) => hasFeature('pro', f) && hasFeature('business', f))).toBe(true);
    expect(maxDaysFor('free')).toBe(7); expect(maxDaysFor('starter')).toBe(90);
    expect(clampDays('free', 90)).toBe(7); expect(clampDays('pro', 400)).toBe(90);
  });
  it('locked prompts are App Store safe (no links, prices or outside purchase)', () => {
    for (const f of ALL) {
      const p = lockedPrompt(f); const s = (p.title + ' ' + p.body + ' ' + p.cta).toLowerCase();
      expect(s).not.toMatch(/http|www|\.io|\.com|website|browser|\$|price|cheaper|buy|purchase|online/);
      expect(p.cta).toBe('See plans');
    }
  });
  it('never invents baselines or numbers', () => {
    expect(pctChange(5, 0)).toBeNull();
    expect(pctChange(15, 10)).toBe(50);
    expect(fmtHours(undefined)).toBe('No replies yet');
    expect(collectingNote(base)).toMatch(/^Collecting data since Dec 14, 2026|^Collecting data since Dec 1[45], 2026/);
    expect(collectingNote({ ...base, events_since: '2026-12-01T00:00:00Z' })).toBeNull();
    expect(collectingNote({ ...base, events_since: undefined })).toMatch(/Collecting data/);
  });
  it('CSV escapes and contains only listing-level numbers', () => {
    const csv = toCsv(base);
    expect(csv.split('\n')[0]).toBe('listing,status,from,to,views,saves,inquiries,matches,save_rate,inquiry_rate');
    expect(csv).toContain('"Sunny, ""big"" room",active,2026-12-08,2026-12-14,10,2,1,,20%,10%');
    expect(rollup(base.listings!)).toEqual({ views: 10, saves: 2, inquiries: 1, matches: 0 });
  });
  it('weekly email only for Starter and above, and the draft function never sends', () => {
    expect(formatWeeklyEmail('Ana', { ...base, tier: 'free', features: {} })).toBeNull();
    const m = formatWeeklyEmail('Ana', base)!;
    expect(m.subject).toBe('Your Rhome listings this week: 10 views, 1 inquiries');
    expect(m.text).toContain('- Sunny, "big" room: 10 views, 2 saves, 1 inquiries');
    expect(m.text).not.toMatch(/http|rhomeapp\.io/);
    const fn = read('supabase/drafts/fixes/functions/host-weekly-analytics/index.ts');
    expect(fn).toContain("HOST_WEEKLY_EMAIL_ENABLED') === 'true'");
    expect(fn).not.toMatch(/resend|sendgrid|postmark|smtp|fetch\(/i);
    expect(fn).toContain('dry_run: true, sent: 0');
  });
  it('dashboard usage card links to analytics with the plan summary', () => {
    expect(analyticsRowDetail({ hostSubscription: { plan: 'free' } })).toBe('Host Free: last 7 days');
    expect(analyticsRowDetail({ hostType: 'agent' })).toBe('Your listing performance');
    const file = (f: string) => d3Fs.readFileSync(d3Path.join(__dirname, '..', f), 'utf8');
    expect(read('screens/host/HostDashboardScreen.tsx')).toContain('<HostDashboardD3');
    expect(read('screens/web/WebHostDashboardScreen.tsx')).toContain('<HostDashboardD3');
    const dash = file('components/host/HostDashboardD3.tsx');
    expect(dash).toContain('loadHostPlanUsage(user)');
    expect(dash).toContain('Group claims · {claimsUsed} of {claimsLimit} used this month');
    expect(dash).toContain("navigation.navigate('WebHostPricing' as any)");
    expect(dash).toContain("navigation.navigate('HostSubscription' as any)");
  });
  it('app and web screens gate the same way', () => {
    const app = read('screens/host/HostAnalyticsScreen.tsx');
    const web = read('screens/web/WebHostAnalyticsScreen.tsx');
    for (const s of [app, web]) { expect(s).toContain('clientAnalyticsTier(user as any)'); expect(s).toContain(s === web ? '<HostAnalyticsB6' : '<HostTieredAnalytics'); }
    expect(web).toMatch(/if \(tier\) \{[\s\S]*<HostAnalyticsB6 \/>/);
    expect(app).toContain('<WebHostAnalyticsScreen />');
    expect(app).toContain('!canAccessAnalytics(hostPlan)');
    expect(web).toContain('!canAccessAnalytics(getHostPlan())');
    expect(read('screens/web/WebListingDetailScreen.tsx')).toContain('recordListingView(authUser.id, listingId)');
    const comp = read('components/HostTieredAnalytics.tsx');
    expect(comp).not.toMatch(/rhomeapp\.io|Linking\.openURL/);
  });
  it('draft 183 enforces tiers server side and keeps renter data out', () => {
    const sql = read('supabase/drafts/fixes/applied/183_host_analytics_tiers.sql');
    expect(sql).toMatch(/revoke all on function public\.host_analytics_for\(uuid, integer\) from public, anon, authenticated/);
    expect(sql).toMatch(/when 'free' then 7|v_max := case/);
    expect(sql).not.toMatch(/\b(gender|age|ethnicity|race|religion|zodiac_sign|date_of_birth|birth_date)\b/i);
    expect(read('supabase/drafts/fixes/applied/183_host_analytics_tiers.rollback.sql')).toContain('drop table if exists public.listing_analytics_events');
  });
});
