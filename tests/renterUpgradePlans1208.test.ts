/** Dec 8 2026: renter Upgrade must never open host plans; host plan prices on the phone match pricing.ts to the cent. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { isHostSide, resolveAppRole } from '../utils/roleAccess';
import { PLANS, RENTER_PAID_PLANS_ENABLED } from '../supabase/functions/_shared/pricing.ts';
import { HOST_PLANS_BY_TYPE } from '../constants/hostPlansByType';
import { HOST_PLAN_CONFIGS } from '../constants/purchaseConfig';
import { billedLine, billedTotal, configForCycle, fmtDollars, perMonth, savingsPercent } from '../utils/hostPlanPriceDisplay';

const ROOT = path.resolve(__dirname, '..');
const read = (p: string) => readFileSync(path.join(ROOT, p), 'utf8');
const profileIsHost = (u: any) => isHostSide(resolveAppRole(u));

describe('renter Upgrade goes to renter screens', () => {
  it('a host account flipped to renter mode is a renter on the Profile tab (the reported bug)', () => {
    expect(profileIsHost({ role: 'host', hostType: 'individual', activeMode: 'renter' })).toBe(false);
  });
  it('real renters, hosts in host mode, agents and companies keep their screens', () => {
    expect(profileIsHost({ role: 'renter', activeMode: 'renter' })).toBe(false);
    expect(profileIsHost({ role: 'renter', activeMode: 'host' })).toBe(true);
    expect(profileIsHost({ role: 'host', hostType: 'individual', activeMode: 'host' })).toBe(true);
    expect(profileIsHost({ role: 'host', hostType: 'agent', activeMode: 'renter' })).toBe(true);
    expect(profileIsHost({ role: 'host', hostType: 'company', activeMode: 'renter' })).toBe(true);
  });
  it('ProfileScreen uses the shared role rule, not role==="host"', () => {
    const s = read('screens/shared/ProfileScreen.tsx');
    expect(s).toContain('isHostSide(resolveAppRole(');
    expect(s).not.toMatch(/const isHost = activeMode === 'host' \|\| user\?\.role === 'host'/);
  });
  it('renter payments are off: no Upgrade pill and no Plus/Elite cards for renters', () => {
    expect(RENTER_PAID_PLANS_ENABLED).toBe(false);
    const s = read('screens/shared/ProfileScreen.tsx');
    expect(s).toContain('RENTER_PAID_PLANS_ENABLED && user?.subscription?.plan === \'basic\'');
    const p = read('screens/shared/PlansScreen.tsx');
    expect(p).toContain('RENTER_PAID_PLANS_ENABLED ? <LegacyRenterPlansScreen /> : <RenterFreePlansScreen />');
    const free = p.slice(p.indexOf('const RenterFreePlansScreen'));
    expect(free).not.toMatch(/14\.99|29\.99|Host Starter|HostSubscription/);
  });
});

describe('host plan prices on the phone', () => {
  const tiers = HOST_PLANS_BY_TYPE.individual.filter((t) => t.monthlyPrice > 0);
  it('monthly, 3-month and annual totals equal pricing.ts exactly', () => {
    const want: Record<string, number> = { starter: PLANS.host_starter.monthlyCents! / 100, pro: PLANS.host_pro.monthlyCents! / 100, business: PLANS.host_business.monthlyCents! / 100 };
    expect(want).toEqual({ starter: 24.99, pro: 54.99, business: 109.99 });
    for (const t of tiers) {
      expect(t.monthlyPrice).toBe(want[t.id]);
      expect(billedTotal(t, 'monthly')).toBe(want[t.id]);
      expect(Math.round(billedTotal(t, 'annual') * 100)).toBe(Math.round(want[t.id] * 1000));
    }
  });
  it('annual card never shows a re-multiplied total (was $249.96 for Starter)', () => {
    const starter = tiers.find((t) => t.id === 'starter')!;
    expect(perMonth(starter, 'annual')).toBe(20.83);
    expect(billedLine(starter, 'annual')).toBe('Billed $249.90/yr (2 months free)');
    expect(billedLine(starter, '3month')).toBe('Billed $74.97 every 3 months');
    expect(billedLine(starter, 'monthly')).toBe('');
  });
  it('confirm sheet follows the chosen billing tab', () => {
    const starter = tiers.find((t) => t.id === 'starter')!;
    const base = HOST_PLAN_CONFIGS.starter;
    expect(base.price).toBe('$24.99/mo');
    expect(configForCycle(base, starter, 'monthly')).toBe(base);
    const a = configForCycle(base, starter, 'annual');
    expect(a.price).toBe('$249.90');
    expect(a.disclaimer).toContain('charged $249.90 today and yearly');
    expect(configForCycle(base, starter, '3month').price).toBe('$74.97');
  });
  it('no "-0%" badge when a tab saves nothing; annual is 17%', () => {
    const pro = tiers.find((t) => t.id === 'pro')!;
    expect(savingsPercent(pro, '3month')).toBe(0);
    expect(savingsPercent(pro, 'annual')).toBe(17);
  });
  it('fmtDollars keeps whole dollars bare', () => {
    expect(fmtDollars(149)).toBe('149');
    expect(fmtDollars(1099.9)).toBe('1,099.90');
  });
  it('host subscription screen has no stale $5/listing overage or per-outcome claim', () => {
    const s = read('screens/host/HostSubscriptionScreen.tsx');
    expect(s).not.toContain('+$5/listing');
    expect(s).not.toContain('Pay for outcomes');
  });
  it('RevenueCat seed prices for host plans match pricing.ts', () => {
    const s = read('scripts/seedRevenueCat.ts');
    expect(s).toMatch(/rhome_host_starter_monthly.*priceMicros: 24990000/);
    expect(s).toMatch(/rhome_host_pro_monthly.*priceMicros: 54990000/);
    expect(s).toMatch(/rhome_host_business_monthly.*priceMicros: 109990000/);
  });
});
