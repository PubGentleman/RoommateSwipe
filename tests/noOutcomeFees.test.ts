/**
 * Errol's decision (Nov 30 2026 6:54 PM ET, final): flat subscription + top-up bundles.
 * No outcome (placement/rental) fee, no per-claim fee, none in beta, and no switch that could turn one on.
 * Position to be reviewed by Legal/counsel; passing tests are not a legal opinion.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { OUTCOME_FEES_ENABLED, PER_CLAIM_CHARGES_ENABLED, PRICING_FLAG_DEFAULTS, PLANS } from '../supabase/functions/_shared/pricing.ts';
import * as clientFlags from '../constants/featureFlags';
import { AGENT_PLAN_LIMITS, PLAN_LIMITS, getAgentPlanLimits, getPlanLimits, getAutoClaimLimits } from '../constants/planLimits';
import { BETA_MODE } from '../constants/betaConfig';
import { TOP_UP_BUNDLES, TOP_UP_HARD_CAPS, forbiddenTopUpWording, TOP_UP_TERMS_TEXT, effectiveLimits } from '../supabase/functions/_shared/topUps.ts';

const ROOT = join(__dirname, '..');
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => {
  const p = join(d, f);
  if (['node_modules', '.git', 'tests', 'shots-harness', 'report-notes'].includes(f)) return [];
  return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) ? [p] : [];
});
const CODE = walk(ROOT).map((p) => ({ p: p.slice(ROOT.length + 1), s: readFileSync(p, 'utf8') }));

describe('no fee tied to a placement or rental outcome', () => {
  it('constants are literal false and there is no flag/env switch', () => {
    expect(OUTCOME_FEES_ENABLED).toBe(false);
    expect(PER_CLAIM_CHARGES_ENABLED).toBe(false);
    expect(Object.keys(PRICING_FLAG_DEFAULTS)).toEqual([]);
    expect(Object.keys(clientFlags)).not.toContain('PLATFORM_ACCESS_FEE_ENABLED');
    expect(Object.keys(clientFlags)).not.toContain('platformAccessFeeEnabled');
    for (const { p, s } of CODE) {
      expect(s, p).not.toMatch(/PLATFORM_ACCESS_FEE_ENABLED|EXTRA_CLAIM_CHARGES_ENABLED|placementFee\.enabled['"]\s*[:,)]/);
    }
  });
  it('the charge path is gone: no Edge Function, no client invoke, no fulfilment', () => {
    expect(existsSync(join(ROOT, 'supabase/functions/platform-access-charge'))).toBe(false);
    expect(existsSync(join(ROOT, 'supabase/functions/charge-placement-fee'))).toBe(false);
    for (const { p, s } of CODE) {
      expect(s, p).not.toMatch(/invoke\(\s*['"](platform-access-charge|charge-placement-fee)['"]/);
      expect(s, p).not.toMatch(/function chargePlatformAccessFee/);
    }
    expect(readFileSync(join(ROOT, 'supabase/functions/stripe-webhook/index.ts'), 'utf8')).not.toMatch(/agent_placements[\s\S]{0,80}payment_status: 'paid'/);
  });
  it('every plan (normal and beta) has a zero completion fee and zero per-claim price', () => {
    expect(BETA_MODE).toBe(true); // this build runs in beta: beta must not charge either
    for (const [k, l] of Object.entries(AGENT_PLAN_LIMITS)) {
      expect(l.accessFeeCents, k).toBe(0);
      expect(l.extraClaimPriceCents, k).toBe(0);
      expect(getAgentPlanLimits(k).accessFeeCents, `beta ${k}`).toBe(0);
      expect(getAgentPlanLimits(k).extraClaimPriceCents, `beta ${k}`).toBe(0);
      expect(getAutoClaimLimits(k).extraPriceCents, `claims ${k}`).toBe(0);
    }
    for (const k of Object.keys(PLAN_LIMITS)) expect(getPlanLimits(k).extraClaimPriceCents, k).toBe(0);
  });
  it('claims come only from the plan allowance (Errol 7:02 PM ET): no top-up grants claims', () => {
    for (const b of TOP_UP_BUNDLES) expect(b.grants.claims, b.id).toBeUndefined();
    expect(TOP_UP_BUNDLES.map((b) => b.id)).not.toContain('claims_5');
    expect(TOP_UP_HARD_CAPS.claims).toBe(0);
    const legacy = [{ id: 'x', bundleId: 'legacy', grants: { claims: 5 }, purchasedAt: '2026-11-30T00:00:00Z', expiresAt: '2026-12-31T00:00:00Z', status: 'active' as const }];
    expect(effectiveLimits({ listings: 10, piCalls: 10, shortlist: 10, teamSeats: 1, claims: 5 }, legacy as any, new Date('2026-12-01T00:00:00Z')).claims).toBe(5);
    expect(TOP_UP_TERMS_TEXT).toContain('is not a licensed real estate broker and does not act as one');
    expect(TOP_UP_TERMS_TEXT).not.toContain('in these transactions');
    for (const d of Object.values(PLANS)) expect(typeof d.claimsPerMonth).toBe('number');
    expect(TOP_UP_BUNDLES.length).toBeGreaterThan(0);
    for (const b of TOP_UP_BUNDLES) {
      expect(b.priceCents).toBeGreaterThan(0);
      expect(forbiddenTopUpWording(`${b.label} ${b.description ?? ''}`), b.id).toBeNull();
    }
  });
  it('a migration/notes file records the removal and why', () => {
    const m = readFileSync(join(ROOT, 'supabase/migrations/archive/legacy-baseline/20261130000950_remove_outcome_fees.sql'), 'utf8');
    expect(m).toContain("Errol's decision");
    expect(m).toContain('reviewed by Legal/counsel');
    expect(m).toContain('CHECK (coalesce(placement_fee_cents, 0) = 0) NOT VALID');
  });
  it('group completion copy never mentions a fee', () => {
    const s = readFileSync(join(ROOT, 'screens/host/AgentGroupDetailScreen.tsx'), 'utf8');
    expect(s).toContain('No charge applies.');
    expect(s).not.toMatch(/platform access fee of|will be charged/i);
  });
});

describe('pricing copy', () => {
  it('says flat subscription + fixed-price top-ups, no per-claim or placement charges', () => {
    const s = readFileSync(join(ROOT, 'screens/host/PricingScreen.tsx'), 'utf8');
    expect(s).toContain('Flat monthly subscription with a monthly allowance. Need more listings, Pi requests, shortlist spots or seats? Add a fixed-price top-up. More group requests come only with a plan upgrade.');
    expect(s).toContain('No per-claim, per-group, per-renter, per-lease or placement charges.');
  });
});

// Errol, Nov 30 2026 9:52 PM ET ("do all four"): remove ALL per-match and placement fees everywhere.
describe('no per-match / per-unlock / placement fee anywhere', () => {
  const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
  it('match-groups-to-listings has no UNLOCK_FEES table and always writes unlock_fee_cents: 0', () => {
    const s = read('supabase/functions/match-groups-to-listings/index.ts');
    expect(s).not.toMatch(/UNLOCK_FEES/);
    expect(s).toMatch(/unlock_fee_cents:\s*0\b/);
    expect(s).not.toMatch(/unlock_fee_cents:\s*[a-zA-Z]/);
  });
  it('unlock-group-match source never creates a Stripe PaymentIntent, and no client invokes it', () => {
    const s = read('supabase/functions/unlock-group-match/index.ts');
    expect(s).not.toMatch(/paymentIntents\.create|STRIPE_SECRET_KEY|new Stripe\(/);
    for (const { p, s: src } of CODE) {
      if (p.startsWith('supabase/functions/unlock-group-match')) continue;
      expect(src, p).not.toMatch(/['"]unlock-group-match['"]/);
    }
  });
  it('agent plans carry no placement fee', async () => {
    const gates = read('utils/agentPlanGates.ts');
    expect(gates).not.toMatch(/placementFee:\s*\d/);
    const { getAgentPlacementFee } = await import('../utils/agentPlanGates');
    for (const plan of ['pay_per_use', 'free', 'agent_starter', 'agent_pro', 'agent_business']) {
      expect(getAgentPlacementFee(plan), plan).toBe(0);
    }
  });
  it('no client path charges or records a fee for a placement, unlock or rent', () => {
    for (const { p, s } of CODE) {
      if (p.startsWith('supabase/migrations')) continue;
      expect(s, p).not.toMatch(/chargeAgentPlacementFee|recordPlacement\(|placement_fee_cents|placementFeeCents/);
      expect(s, p).not.toMatch(/listing\.price\s*\|\|\s*0\)\s*\*\s*100/);
      expect(s, p).not.toMatch(/Additional unlocks are paid|Unlock Group — \$|placement fee of/i);
    }
    const svc = read('services/piAutoMatchService.ts');
    expect(svc).not.toMatch(/isFree:\s*false,\s*priceCents:\s*limits\.extraPriceCents/);
  });
});
