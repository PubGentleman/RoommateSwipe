import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import {
  usageRows, resetLine, resetLabel, nextMonthlyReset, claimsExhaustedText, claimsPill, claimsRow, boostsRow, listingsRow,
} from '../utils/hostPlanUsage';

const read = (p: string) => readFileSync(p, 'utf8');
const DEC = new Date('2026-12-14T23:00:00Z');

describe('host plan usage helpers', () => {
  it('resets on the 1st of next month in New York, rolling the year', () => {
    expect(nextMonthlyReset(DEC)).toEqual({ y: 2027, m: 1 });
    expect(resetLabel(DEC)).toBe('Jan 1');
    // 02:00 UTC Jan 1 is still Dec 31 in New York
    expect(resetLabel(new Date('2027-01-01T02:00:00Z'))).toBe('Jan 1');
    expect(resetLabel(new Date('2027-01-01T06:00:00Z'))).toBe('Feb 1');
  });
  it('claims: counts, unlimited, and no "0 of 0" for plans without claims', () => {
    expect(claimsRow({ used: 2, total: 5 }).value).toBe('2 of 5');
    expect(claimsRow({ used: 5, total: 5 }).detail).toMatch(/All used/);
    expect(claimsRow({ used: 3, total: -1 }).value).toBe('Unlimited');
    expect(claimsRow({ used: 0, total: Infinity }).value).toBe('Unlimited');
    const free = claimsRow({ used: 0, total: 0 });
    expect(free.value).toBe('Not on your plan');
    expect(free.value + free.detail).not.toContain('0 of 0');
  });
  it('boosts and listings', () => {
    expect(boostsRow({ remaining: 1, perMonth: 2 }).value).toBe('1 left');
    expect(boostsRow({ remaining: 0, perMonth: 0 }).value).toBe('Off during beta');
    expect(boostsRow({ remaining: 0, perMonth: 0 }, { paidBoostsEnabled: true }).value).toBe('None on your plan');
    expect(boostsRow({ remaining: 0, perMonth: -1 }).value).toBe('Unlimited');
    expect(listingsRow({ active: 1, limit: 1 }).value).toBe('1 of 1');
    expect(listingsRow({ active: 4, limit: -1 }).detail).toMatch(/Unlimited/);
    expect(listingsRow({ active: 0, limit: 1 }).tappable).toBe(false);
  });
  it('a failed source hides only its row, never a fake number', () => {
    expect(usageRows({ claims: null, boosts: { remaining: 1, perMonth: 1 }, listings: null }).map((r) => r.key)).toEqual(['boosts']);
    expect(usageRows({ claims: null, boosts: null, listings: null })).toEqual([]);
    expect(resetLine({ claims: null, boosts: null, listings: { active: 1, limit: 1 } }, DEC)).toBeNull();
    expect(resetLine({ claims: { used: 0, total: 3 }, boosts: { remaining: 1, perMonth: 1 }, listings: null }, DEC)).toBe('Claims and free boosts reset on Jan 1.');
  });
  it('honest exhausted copy and pills', () => {
    expect(claimsExhaustedText(5, DEC)).toBe('All 5 claims used this month. They reset on Jan 1. Upgrade for more.');
    expect(claimsPill(2, -1)).toBe('Unlimited');
    expect(claimsPill(0, 0)).toBe('Not on your plan');
    expect(claimsPill(7, 5)).toBe('5 / 5');
  });
});

describe('plan usage card wiring', () => {
  it('service uses the real sources and returns null on failure', () => {
    const s = read('services/hostPlanUsageService.ts');
    expect(s).toContain("from('pi_group_claims')");
    expect(s).toContain("rpc('get_my_boost_balance')");
    expect(s).toContain('countActiveListings');
    expect(s).toContain('getAutoClaimLimits');
    expect(s).toMatch(/if \(error\) return null/);
  });
  it('both dashboards render the card with claims and boosts links', () => {
    expect(read('screens/host/HostDashboardScreen.tsx')).toContain('<HostDashboardD3');
    expect(read('screens/web/WebHostDashboardScreen.tsx')).toContain('<HostDashboardD3');
    const dash = read('components/host/HostDashboardD3.tsx');
    expect(dash).toContain('loadHostPlanUsage(user)');
    expect(dash).toContain('Group claims · {claimsUsed} of {claimsLimit} used this month');
    expect(dash).toContain('onPress={navToPlan}');
    expect(dash).not.toContain('Boosts off during beta');
    const nav = read('navigation/HostTabNavigator.tsx');
    expect(nav).toMatch(/DashboardStack\.Screen name="PiMatchedGroups"/);
    expect(nav).toMatch(/DashboardStack\.Screen name="BoostManagement"/);
  });
});

describe('no paid-claim wording', () => {
  for (const p of ['screens/host/PiMatchedGroupsScreen.tsx', 'screens/host/HostGroupMatchesScreen.tsx', 'screens/web/WebGroupMatchesScreen.tsx']) {
    it(p, () => {
      const s = read(p);
      expect(s).not.toContain('Additional claims are paid');
      expect(s).not.toContain('Next claim is free');
      expect(s).not.toMatch(/Claim for \$|Pay \$|\(priceCents|extra claim/i);
      expect(s).toContain('claimsExhaustedText');
    });
  }
});
