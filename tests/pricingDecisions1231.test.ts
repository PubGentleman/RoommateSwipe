import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';


import { RENTER_PLAN_LIMITS, getRenterPlanLimits, isRenterBillingOff, canSwipe, canJoinGroup } from '../constants/renterPlanLimits';
import { BETA_MODE } from '../constants/betaConfig';
import {
  PLANS, RENTER_PAID_PLANS, RENTER_PI_PER_DAY, RENTER_PAYMENTS_ENABLED, RENTER_PAID_PLANS_ENABLED,
  renterPiDailyLimit, planAllowedForAccount,
} from '../supabase/functions/_shared/pricing.ts';
import { HOST_BILLING_BETA_MODE } from '../supabase/functions/_shared/hostBillingBeta.ts';
import { RENTER_SUPER_MESSAGE_PLANS, SUPER_MESSAGE_DAILY_LIMIT } from '../supabase/functions/_shared/superMessageCatalog.ts';

const ROOT = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function consumers(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) consumers(rel, out);
    else if (/\.(ts|tsx|js|jsx)$/.test(e.name) && /constants\/renterPlanLimits/.test(read(rel))) out.push(rel);
  }
  return out;
}

describe('Dec 31 pricing decisions', () => {
  it('lists Plus at $14.99 with 25 Pi messages/day', () => {
    expect(RENTER_PLAN_LIMITS.plus.price).toBe('$14.99');
    expect(RENTER_PLAN_LIMITS.plus.piMessagesPerDay).toBe(25);
    expect(RENTER_PI_PER_DAY.plus).toBe(25);
    expect(RENTER_PAID_PLANS.renter_plus.monthlyCents).toBe(1499);
    expect(RENTER_PLAN_LIMITS.elite.price).toBe('$29.99');
    expect(RENTER_PLAN_LIMITS.free.price).toBe('$0');
  });

  it('preserves beta access and existing Plus Pi limits', () => {
    expect(BETA_MODE).toBe(true);
    expect(isRenterBillingOff()).toBe(true);
    for (const plan of ['free', 'plus', 'elite'] as const) {
      const live = getRenterPlanLimits(plan);
      expect(live.price).toBe('$0 (Beta)');
      expect(live.dailySwipes).toBe(-1);
      expect(live.piMessagesPerDay).toBe(RENTER_PLAN_LIMITS.elite.piMessagesPerDay);
      expect(canSwipe(plan, 10000)).toBe(true);
      expect(canJoinGroup(plan, 10000)).toBe(true);
    }
    expect(renterPiDailyLimit('plus')).toBe(50);
    expect(renterPiDailyLimit('free')).toBe(5);
    expect(renterPiDailyLimit('elite')).toBe(200);
    expect(read('services/piMatchingService.ts')).toContain(
      "if (normalized === 'plus' && isRenterBillingOff()) return RENTER_PI_PLUS_UNBILLED_PER_DAY;",
    );
    // Batch 8 billing history lists only recorded transactions and never estimates a plan charge.
    expect(read('screens/web/WebBillingHistoryScreen.tsx')).toContain("'../shared/BillingHistoryB8Screen'");
    const billing = read('screens/shared/BillingHistoryB8Screen.tsx');
    expect(billing).toContain('getRecentTransactions(user.id, 20)');
    expect(billing).toContain('{BETA_MODE ? <B8Notice>{BETA_LINE} No payment method is required and no invoices have been issued yet.</B8Notice> : null}');
    expect(billing).toContain('{formatCents(Math.abs(t.amountCents))}');
    expect(billing).not.toMatch(/monthlyCents|planPrice\(/);
  });

  it('keeps all renter payments and beta checkout off', () => {
    expect(RENTER_PAYMENTS_ENABLED).toBe(false);
    expect(RENTER_PAID_PLANS_ENABLED).toBe(false);
    expect(HOST_BILLING_BETA_MODE).toBe(true);
    for (const id of ['renter_plus', 'plus', 'renter_elite', 'elite']) {
      expect(planAllowedForAccount(id, { role: 'renter' }).ok).toBe(false);
    }
    expect(read('supabase/functions/create-checkout-session/index.ts')).toContain('if (HOST_BILLING_BETA_MODE)');
    expect(read('supabase/functions/create-subscription/index.ts')).toContain('if (HOST_BILLING_BETA_MODE)');
  });

  it('no renter plan consumer gates access or charging on the listed price', () => {
    const files = ['components', 'screens', 'services', 'utils', 'hooks', 'contexts', 'navigation', 'constants']
      .filter((d) => fs.existsSync(path.join(ROOT, d)))
      .flatMap((d) => consumers(d));
    expect(files.length).toBeGreaterThan(20);
    for (const f of files) {
      const src = read(f);
      expect(src, f).not.toContain('(not sold)');
      if (!['screens/web/WebBillingHistoryScreen.tsx', 'screens/shared/PlansScreen.tsx', 'screens/web/marketing/WebPricingScreen.tsx'].includes(f)) {
        expect(src, f).not.toMatch(/RENTER_PLAN_LIMITS[^\n]*\.price\b/);
      }
    }
  });

  it('keeps Free renter weekly Super messages at zero and beta daily allowance unchanged', () => {
    expect(RENTER_SUPER_MESSAGE_PLANS.find((p) => p.id === 'free')?.weekly).toBe(0);
    expect(SUPER_MESSAGE_DAILY_LIMIT).toBe(5);
    const pricing = read('screens/web/marketing/WebPricingScreen.tsx');
    const start = pricing.indexOf('const RENTER_FREE_FEATURES');
    const card = pricing.slice(start, pricing.indexOf('];', start));
    expect(card).not.toContain('5 Super messages/week');
    expect(pricing).toMatch(/free Super messages\/day during beta/);
  });

  it('keeps the Plus limit unchanged in the client Pi service during beta', async () => {
    // The test config replaces piMatchingService with an empty module; evaluate its actual limit function.
    const ts = await import('typescript');
    const service = read('services/piMatchingService.ts');
    const begin = service.indexOf('export function getRenterPiDailyLimit');
    const finish = service.indexOf('export function getHostPiMonthlyLimit');
    expect(begin).toBeGreaterThanOrEqual(0);
    expect(finish).toBeGreaterThan(begin);
    const js = ts.transpileModule(service.slice(begin, finish), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    const exports: { getRenterPiDailyLimit?: (plan: string) => number } = {};
    new Function('exports', 'RENTER_PLAN_LIMITS', 'isRenterBillingOff', 'RENTER_PI_PLUS_UNBILLED_PER_DAY', js)(
      exports, RENTER_PLAN_LIMITS, isRenterBillingOff, 50,
    );
    expect(exports.getRenterPiDailyLimit!('plus')).toBe(50);
    expect(exports.getRenterPiDailyLimit!('free')).toBe(5);
    expect(exports.getRenterPiDailyLimit!('elite')).toBe(200);
  });
})
