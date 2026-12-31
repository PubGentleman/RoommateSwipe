import { BETA_LINE } from '../components/batch8/b8primitives';
import { readBatch8, batch8Target } from './helpers/batch8Source';
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { BETA_MODE } from '../constants/betaConfig';
import { HOST_BILLING_BETA_MODE, HOST_BILLING_BETA_MESSAGE } from '../supabase/functions/_shared/hostBillingBeta';

const read = readBatch8;

describe('host plans are not charged during beta', () => {
  it('server beta flag matches the app', () => {
    expect(HOST_BILLING_BETA_MODE).toBe(BETA_MODE);
    expect(HOST_BILLING_BETA_MESSAGE).toBe('Free during beta · Coming soon');
  });

  it.each([
    'screens/web/WebHostPricingScreen.tsx',
    'screens/web/WebPaymentScreen.tsx',
    'screens/host/HostPricingScreen.tsx',
    'screens/host/HostSubscriptionScreen.tsx',
    'screens/shared/PlanSelectionScreen.tsx',
    'screens/shared/PlanComparisonScreen.tsx',
  ])('%s shows the beta notice', (p) => {
    const source = read(p);
    if (source.includes('legacyManagement?: boolean')) {
      expect(source).toContain('<ManageSubscriptionPanel />');
      const pricing = read(p.startsWith('screens/web/') ? 'screens/web/marketing/WebPricingScreen.tsx' : 'screens/host/NativeHostPricingRedesign.tsx');
      expect(pricing).toContain('pricing-beta-notice');
      expect(pricing).toContain('Free during beta · Coming soon');
    } else if (batch8Target(p) !== p) {
      expect(source).toMatch(/<B8Notice[^>]*>\{BETA_LINE\}<\/B8Notice>/);
      expect(BETA_LINE).toBe("Free during beta. You won't be charged.");
    } else {
      expect(source).toContain('<BetaPlanNotice />');
    }
  });

  it('checkout screen returns before rendering Stripe checkout', () => {
    const wrapper = read('screens/web/WebPaymentScreen.tsx');
    expect(wrapper).toContain("if (!BETA_MODE) return Platform.OS === 'web' ? <WebPaymentCheckoutScreen {...props} /> : <NativePostBetaPayment />;");
    expect(wrapper).not.toContain('createCheckoutSession');
    const s = read('screens/web/WebPaymentCheckoutScreen.tsx');
    expect(s.indexOf('if (BETA_MODE) {')).toBeGreaterThan(-1);
    expect(s.indexOf('if (BETA_MODE) {')).toBeLessThan(s.indexOf('Continue to Stripe'));
    expect(s.indexOf('if (BETA_MODE) return;')).toBeLessThan(s.indexOf('await createCheckoutSession'));
  });

  it('create-checkout-session refuses every purchase type right after authentication', () => {
    const s = read('supabase/functions/create-checkout-session/index.ts');
    const auth = s.indexOf("if (authError || !user || !user.email)");
    const guard = s.indexOf('if (HOST_BILLING_BETA_MODE)');
    expect(auth).toBeGreaterThan(-1);
    expect(guard).toBeGreaterThan(auth);
    expect(guard).toBeLessThan(s.indexOf('const rawPurchaseType'));
    expect(guard).toBeLessThan(s.indexOf('await stripe.'));
  });

  it.each(['supabase/functions/create-subscription/index.ts'])(
    '%s refuses subscriptions before creating a Stripe customer', (p) => {
      const s = read(p);
      const resolve = s.indexOf('await resolvePurchase(admin, user.id, body)');
      const guard = s.indexOf('if (HOST_BILLING_BETA_MODE)', resolve);
      const customer = s.indexOf('await ensureStripeCustomer', resolve);
      expect(resolve).toBeGreaterThan(-1);
      expect(guard).toBeGreaterThan(resolve);
      expect(customer).toBeGreaterThan(guard);
    });
});
