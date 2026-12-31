import { readBatch8, batch8Target } from './helpers/batch8Source';
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { resolveRevenueCatKeys, revenueCatKeyForPlatform, PURCHASES_UNAVAILABLE_MESSAGE } from '../lib/revenueCatKeys';

describe('no RevenueCat key in the build (EAS env has none): fail gracefully', () => {
  it('no key resolves to empty strings, never a hardcoded fallback', () => {
    const k = resolveRevenueCatKeys({});
    expect(k).toEqual({ ios: '', android: '' });
    expect(revenueCatKeyForPlatform(k, 'ios')).toBe('');
  });
  it('the init path skips configuring when there is no key, and every purchase call checks isConfigured first', () => {
    const src = fs.readFileSync('lib/revenueCat.ts', 'utf8');
    expect(src).toMatch(/if \(!apiKey\) \{[\s\S]{0,160}return;/);
    for (const fn of ['getOfferings', 'purchasePackage', 'restorePurchases', 'getCustomerInfo', 'identifyUser', 'logoutRevenueCat']) {
      const body = src.slice(src.indexOf(`function ${fn}`), src.indexOf(`function ${fn}`) + 400);
      expect(body, fn).toMatch(/isConfigured/);
    }
  });
  it('the paid-screen context says "not available" (not "plans are loading") when RevenueCat did not start', () => {
    const ctx = fs.readFileSync('contexts/RevenueCatContext.tsx', 'utf8');
    expect(ctx).toMatch(/if \(!isRevenueCatConfigured\(\)\)[\s\S]{0,200}PURCHASES_UNAVAILABLE_MESSAGE/);
    expect(PURCHASES_UNAVAILABLE_MESSAGE).toMatch(/not available/i);
  });
  it('restore screens show the returned error in an alert instead of throwing', () => {
    for (const f of ['screens/shared/PlanSelectionScreen.tsx', 'screens/shared/PlansScreen.tsx', 'screens/host/HostPricingScreen.tsx']) {
      const s = readBatch8(f);
      expect(s, f).toMatch(/result\.error/);
    }
  });
});
