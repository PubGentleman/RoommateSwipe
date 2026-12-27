/**
 * ONE source of truth for plan limits and prices (Errol, Nov 30 2026 6:05 PM ET).
 * Fails if any client table, server copy, generated SQL or pricing-screen value disagrees with
 * supabase/functions/_shared/pricing.ts, or if pricing.ts drifts from Brainstorm §1.2.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PLANS, plansFor, priceLabel, RENTER_PI_PER_DAY, resolveAccountPlan, type PlanId } from '../supabase/functions/_shared/pricing.ts';
import { PLAN_LIMITS, PLAN_KEY_TO_ID, AGENT_PLAN_LIMITS, COMPANY_PI_LIMITS, getAutoClaimLimits } from '../constants/planLimits';
import { HOST_PLANS, HOST_PLAN_KEY_TO_ID } from '../utils/hostPricing';
import { HOST_PLAN_CONFIGS } from '../constants/purchaseConfig';
import { RENTER_PLAN_LIMITS } from '../constants/renterPlanLimits';
import { getPlanLimits as serverPlanLimits } from '../supabase/functions/_shared/planEnforcement.ts';
import { planCatalogSql, PLAN_SQL_PATH } from '../scripts/generate-plan-sql.ts';
import { PricingScreen, planFacts } from '../screens/host/PricingScreen';

const ROOT = path.resolve(__dirname, '..');

/** Brainstorm pricing-suggestion.md §1.2 + host tiers (§2/§6), as approved. */
const EXPECTED: Record<string, { monthly: number | null; claims: number; groups: number; listings: number; seats: number; outreach: number; pi: number }> = {
  agent_free:         { monthly: 0,     claims: 0,  groups: 0,  listings: 1,   seats: 1,  outreach: 0,  pi: 10 },
  agent_solo:         { monthly: 4900, claims: 5,  groups: 3,  listings: 10,  seats: 1,  outreach: 5,  pi: 150 },
  agent_pro:          { monthly: 9900, claims: 15, groups: 10, listings: -1,  seats: 1,  outreach: 10, pi: 300 },
  agent_business:     { monthly: 17900, claims: 40, groups: -1, listings: -1,  seats: 1,  outreach: 20, pi: 600 },
  company_starter:    { monthly: 12900, claims: 12, groups: 10, listings: 25,  seats: 3,  outreach: 10, pi: 300 },
  company_pro:        { monthly: 24900, claims: 40, groups: -1, listings: 100, seats: 10, outreach: 20, pi: 800 },
  company_enterprise: { monthly: null,  claims: -1, groups: -1, listings: -1,  seats: -1, outreach: -1, pi: -1 },
};
const HOST_EXPECTED: Record<string, { monthly: number; listings: number }> = {
  host_free: { monthly: 0, listings: 1 }, host_starter: { monthly: 1999, listings: 5 },
  host_pro: { monthly: 3999, listings: -1 }, host_business: { monthly: 7999, listings: -1 },
};

describe('pricing.ts matches the approved tables', () => {
  it('agents and companies match Brainstorm §1.2', () => {
    for (const [id, e] of Object.entries(EXPECTED)) {
      const p = PLANS[id as PlanId];
      expect({ monthly: p.monthlyCents, claims: p.claimsPerMonth, groups: p.activeGroups, listings: p.listings, seats: p.seats, outreach: p.outreachPerDay, pi: p.piCallsPerMonth }, id).toEqual(e);
      if (p.monthlyCents) expect(p.annualCents).toBe(p.monthlyCents * 10);
    }
  });
  it('hosts: Free, $19.99, $39.99, $79.99; listings 1/5/∞/∞', () => {
    for (const [id, e] of Object.entries(HOST_EXPECTED)) {
      expect({ monthly: PLANS[id as PlanId].monthlyCents, listings: PLANS[id as PlanId].listings }, id).toEqual(e);
    }
  });
  it('no Pay Per Use, no paid renter plan', () => {
    expect(Object.keys(PLANS)).not.toContain('agent_pay_per_use');
    expect(plansFor('renter').every((p) => p.monthlyCents === 0)).toBe(true);
    expect(resolveAccountPlan({ hostType: 'agent', agentPlan: 'pay_per_use' })).toBe('agent_free');
  });
  const doc = '/home/box/shared/roommateswipe/pricing-suggestion.md';
  it.skipIf(!existsSync(doc))('the §1.2 table in pricing-suggestion.md still says the same', () => {
    const t = readFileSync(doc, 'utf8');
    const sec = t.slice(t.indexOf('### 1.2'), t.indexOf('### 1.3'));
    const rows = sec.split('\n').filter((l) => l.startsWith('| **'));
    const num = (c: string) => (/unlimited/i.test(c) ? -1 : Number(c.replace(/[^0-9]/g, '')));
    const byLabel: Record<string, string> = { 'Agent Free (listings only)': 'agent_free', 'Agent Solo': 'agent_solo', 'Agent Pro': 'agent_pro', 'Agent Business': 'agent_business', 'Company Starter': 'company_starter', 'Company Pro': 'company_pro' };
    let checked = 0;
    for (const r of rows) {
      const c = r.split('|').slice(1, -1).map((x) => x.replace(/\*/g, '').trim());
      const id = byLabel[c[0]]; if (!id) continue;
      const p = PLANS[id as PlanId];
      // Dec 27 2026 (Errol, 5:25 AM ET): Agent/Company monthly prices were lowered for launch, so the historical
      // brainstorm doc keeps the old prices. Allowances (claims, groups, listings, seats, outreach, Pi) must still match.
      expect([num(c[3]), num(c[4]), num(c[5]), num(c[6]), num(c[7]), num(c[8])], id)
        .toEqual([p.claimsPerMonth, p.activeGroups, p.listings, p.seats, p.outreachPerDay, p.piCallsPerMonth]);
      checked++;
    }
    expect(checked).toBe(6);
  });
});

describe('client copies are generated from pricing.ts', () => {
  it('PLAN_LIMITS (every legacy key)', () => {
    for (const [k, id] of Object.entries(PLAN_KEY_TO_ID)) {
      const l = PLAN_LIMITS[k], p = PLANS[id];
      expect([l.maxListings, l.proactiveOutreachPerDay, l.piCallsPerMonth, l.freeAutoClaimsPerMonth, l.activeGroupsLimit, l.teamSeats, l.freeBoostsPerMonth, l.simultaneousBoosts, l.price, l.extraClaimPriceCents], k)
        .toEqual([p.listings, p.outreachPerDay, p.piCallsPerMonth, p.claimsPerMonth, p.activeGroups, p.seats, p.freeBoostsPerMonth, p.simultaneousBoosts, priceLabel(p), 0]);
    }
  });
  it('AGENT_PLAN_LIMITS', () => {
    for (const l of Object.values(AGENT_PLAN_LIMITS)) {
      const p = PLANS[l.planId];
      expect(p.accountType).toBe('agent');
      expect([l.listingLimit, l.activeGroupsLimit, l.piCallsPerMonth, l.freeAutoClaimsPerMonth, l.teamSeats, l.shortlistLimit, l.monthlyPrice, l.accessFeeCents, l.extraClaimPriceCents, l.monthlyCompletionLimit])
        .toEqual([p.listings, p.activeGroups, p.piCallsPerMonth, p.claimsPerMonth, p.seats, p.shortlist, priceLabel(p), 0, 0, -1]);
    }
    expect(AGENT_PLAN_LIMITS.pay_per_use.planId).toBe('agent_free');
    expect(AGENT_PLAN_LIMITS.starter.planId).toBe('agent_solo');
  });
  it('COMPANY_PI_LIMITS', () => {
    for (const l of Object.values(COMPANY_PI_LIMITS)) {
      const p = PLANS[l.planId];
      expect([l.maxListings, l.piCallsPerMonth, l.freeAutoClaimsPerMonth, l.maxTeamMembers, l.shortlistLimit, l.extraClaimPriceCents])
        .toEqual([p.listings, p.piCallsPerMonth, p.claimsPerMonth, p.seats, p.shortlist, 0]);
    }
  });
  it('getAutoClaimLimits uses the same allowance for every account type', () => {
    expect(getAutoClaimLimits('starter', 'agent').freePerMonth).toBe(PLANS.agent_solo.claimsPerMonth);
    expect(getAutoClaimLimits('company_pro', 'company').freePerMonth).toBe(PLANS.company_pro.claimsPerMonth);
    expect(getAutoClaimLimits('business').freePerMonth).toBe(PLANS.host_business.claimsPerMonth);
  });
  it('utils/hostPricing HOST_PLANS', () => {
    for (const [k, id] of Object.entries(HOST_PLAN_KEY_TO_ID)) {
      const h = (HOST_PLANS as any)[k], p = PLANS[id];
      expect([Math.round(h.price * 100), h.listingsIncluded === Infinity ? -1 : h.listingsIncluded, h.freeBoosts, h.simultaneousBoosts, h.overagePerListing], k)
        .toEqual([p.monthlyCents ?? 0, p.listings, p.freeBoostsPerMonth, p.simultaneousBoosts, 0]);
    }
  });
  it('purchase confirm sheets (prices, disclaimers, perks)', () => {
    const ids: Record<string, PlanId> = { starter: 'host_starter', pro: 'host_pro', business: 'host_business', agent_starter: 'agent_solo', agent_pro: 'agent_pro', agent_business: 'agent_business', company_starter: 'company_starter', company_pro: 'company_pro' };
    for (const [k, id] of Object.entries(ids)) {
      const c = HOST_PLAN_CONFIGS[k], p = PLANS[id];
      expect(c.price).toBe(priceLabel(p));
      expect(c.targetLabel).toBe(p.label);
      expect(c.disclaimer).toContain(priceLabel(p).replace('/mo', ''));
      expect(c.perks!.join(' ')).toContain(p.listings === -1 ? 'Unlimited property listings' : `List up to ${p.listings} propert`);
    }
  });
  it('renter Pi daily caps have one source', () => {
    expect(RENTER_PLAN_LIMITS.free.piMessagesPerDay).toBe(RENTER_PI_PER_DAY.free);
    expect(RENTER_PLAN_LIMITS.plus.piMessagesPerDay).toBe(RENTER_PI_PER_DAY.plus);
    expect(RENTER_PLAN_LIMITS.elite.piMessagesPerDay).toBe(RENTER_PI_PER_DAY.elite);
  });
});

describe('pricing screen shows pricing.ts values', () => {
  for (const t of ['agent', 'company', 'host'] as const) {
    it(`${t} plans`, () => {
      const html = renderToStaticMarkup(React.createElement(PricingScreen, { accountType: t }));
      for (const p of plansFor(t)) {
        const price = html.match(new RegExp(`data-testid="plan-${p.id}-price"[^>]*>([^<]*)<`))![1];
        expect(price).toBe(priceLabel(p));
        for (const [k, , v] of planFacts(p)) {
          const got = html.match(new RegExp(`data-testid="plan-${p.id}-${k}"[^>]*>([^<]*)<`))![1];
          expect(got, `${p.id}.${k}`).toBe(v);
        }
      }
    });
  }
  it('renters see no paid plan', () => {
    const html = renderToStaticMarkup(React.createElement(PricingScreen, { accountType: 'renter' }));
    expect(html).toContain('pricing-renter-free');
    // Dec 24 2026: the renter line now states Errol's final Dec 14-15 pricing (Plus $14.99/mo, Elite $29.99/mo,
    // Super Interest packs 1/$0.99, 3/$1.99, 10/$4.99). No paid plan cards or buy buttons are shown to renters.
    const renterText = html.replace(/<[^>]+>/g, ' ');
    const allowed = ['$14.99/mo', '$29.99/mo', '$0.99', '$1.99', '$4.99'];
    let rest = renterText;
    for (const a of allowed) rest = rest.split(a).join('');
    expect(rest).not.toMatch(/\$\d/);
    expect(html).not.toMatch(/<button/i);
  });
});

describe('server copies are generated from / validated against pricing.ts', () => {
  it('_shared/planEnforcement.ts reads pricing.ts', () => {
    for (const p of Object.values(PLANS)) {
      const s = serverPlanLimits(p.id);
      expect([s.maxListings, s.outreachPerDay, s.piMatchesPerMonth, s.simultaneousBoosts, s.teamSeats, s.claimsPerMonth, s.activeGroups], p.id)
        .toEqual([p.listings, p.outreachPerDay, p.piCallsPerMonth, p.simultaneousBoosts, p.seats, p.claimsPerMonth, p.activeGroups]);
    }
  });
  it('the generated plan_catalog migration is up to date', () => {
    expect(readFileSync(path.join(ROOT, PLAN_SQL_PATH), 'utf8')).toBe(planCatalogSql());
  });
  it('no Edge Function keeps its own literal plan-limit table', () => {
    const dir = path.join(ROOT, 'supabase/functions');
    const files: string[] = [];
    const walk = (d: string) => { for (const f of readdirSync(d)) { const p = path.join(d, f); statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') && files.push(p); } };
    walk(dir);
    const allowed = new Set(['_shared/pricing.ts', '_shared/topUps.ts']);
    const planKey = /(?:^|[{,\s])['"]?(free|basic|none|starter|pro|business|enterprise|plus|elite|pay_per_use|agent_(?:free|solo|starter|pro|business|pay_per_use)|company_(?:starter|pro|enterprise)|host_(?:free|starter|pro|business))['"]?\s*:\s*-?\d/m;
    const offenders = files.filter((f) => !allowed.has(path.relative(dir, f).replace(/\\/g, '/')) && planKey.test(readFileSync(f, 'utf8')))
      .map((f) => path.relative(ROOT, f));
    expect(offenders).toEqual([]);
  });
  it('checkout prices come from pricing.ts', () => {
    const src = readFileSync(path.join(ROOT, 'supabase/functions/create-checkout-session/index.ts'), 'utf8');
    expect(src).toMatch(/from '\.\.\/_shared\/pricing\.ts'/);
    expect(src).not.toMatch(/\b(1499|2999|4900|14900|19900|39900)\b/);
  });
});
