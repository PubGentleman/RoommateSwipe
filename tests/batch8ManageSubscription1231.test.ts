import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { BETA_MODE } from '../constants/betaConfig';
import { BETA_LINE } from '../components/batch8/b8primitives';
import { PLANS, RENTER_PAID_PLANS } from '../supabase/functions/_shared/pricing.ts';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

describe('Batch 8 Manage subscription during beta', () => {
  const panel = read('components/batch8/ManageSubscriptionPanel.tsx');

  it('uses outlined plan-change buttons and a disabled beta confirmation', () => {
    expect(BETA_MODE).toBe(true);
    expect(BETA_LINE).toBe("Free during beta. You won't be charged.");
    expect(panel).toContain('<B8Button label={label} variant="outline" onPress={() => setReview(c)}');
    expect(panel).toContain('<B8Button label={BETA_LINE} variant="disabled" testID="manage-review-confirm" />');
    expect(panel).toMatch(/const confirmPlanChange = async \(\) => \{\s*if \(BETA_MODE/);
  });

  it('retires old host management screens in favor of the combined panel', () => {
    for (const p of [
      'screens/web/WebHostSubscriptionScreen.tsx',
      'screens/web/WebHostPricingScreen.tsx',
      'screens/host/HostSubscriptionScreen.tsx',
      'screens/host/HostPricingScreen.tsx',
      'screens/shared/ManageSubscriptionScreen.tsx',
      'screens/web/WebManageSubscriptionScreen.tsx',
    ]) {
      expect(read(p)).toContain('<ManageSubscriptionPanel />');
    }
  });

  it('keeps canonical pricing and limits', () => {
    expect(RENTER_PAID_PLANS.renter_plus.monthlyCents).toBe(1499);
    expect(RENTER_PAID_PLANS.renter_plus.piPerDay).toBe(25);
    const hosts = [PLANS.host_free, PLANS.host_starter, PLANS.host_pro, PLANS.host_business];
    expect(hosts.map((p) => p.claimsPerMonth)).toEqual([1, 5, 15, 40]);
    expect(hosts.map((p) => p.activeGroups)).toEqual([1, 3, 5, 10]);
    expect(panel).toContain("Platform.OS === 'ios'");
    expect(panel).toContain('Super message usage is unavailable right now.');
  });

  it('keeps redesigned pricing for normal visits and removes the temporary billing link', () => {
    for (const p of ['screens/web/WebHostPricingScreen.tsx', 'screens/host/HostPricingScreen.tsx']) {
      const source = read(p);
      if (source.includes('legacyManagement?: boolean')) {
        expect(source, p).toContain('<ManageSubscriptionPanel />');
        expect(source, p).toMatch(/<HostPricingRedesign \/>|<NativeHostPricingRedesign \/>|<WebPricingScreen \/>/);
      }
    }
    for (const p of ['screens/web/WebManageSubscriptionScreen.tsx', 'screens/shared/ManageSubscriptionScreen.tsx', 'components/batch8/ManageSubscriptionPanel.tsx']) {
      expect(read(p), p).not.toContain('Billing cycles and plan options');
    }
  });


});
