import { readBatch8, batch8Target } from './helpers/batch8Source';
/**
 * Renter payments stay off until Errol says go (Elon approved the next-build disable, Dec 2 2026).
 * Buttons are Coming soon + disabled + unwired; handlers refuse; server refuses one-off types.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { RENTER_PAYMENTS_ENABLED, RENTER_UPGRADES_COMING_COPY } from '../supabase/functions/_shared/pricing.ts';
import { refuseRenterOneOffPurchase, isRenterOneOffPurchaseType, PurchaseError } from '../supabase/functions/_shared/billing.ts';

const ROOT = path.resolve(__dirname, '..');
const read = readBatch8;
const FIXES = '/home/box/shared/roommateswipe/fixes';

describe('renter payments stay off', () => {
  it('legacy one-off super_interest is refused with 403; the 24-Hour Pass and message credits are OFF for the beta (Dec 24 2026)', () => {
    expect(RENTER_PAYMENTS_ENABLED).toBe(false); // legacy native in-app flag, unrelated to the Stripe web checkout
    expect(RENTER_UPGRADES_COMING_COPY).toBeTruthy();
    for (const typ of ['super_interest', 'super_interests']) {
      const e = refuseRenterOneOffPurchase(typ);
      expect(e).toBeInstanceOf(PurchaseError);
      expect(e!.status).toBe(403);
    }
    for (const typ of ['undo_pass', 'message_credit', '24hr_pass']) expect(refuseRenterOneOffPurchase(typ)?.status).toBe(403);
    expect(refuseRenterOneOffPurchase('boost')).toBeNull();
    expect(refuseRenterOneOffPurchase('subscription')).toBeNull();
    expect(isRenterOneOffPurchaseType('BOOST')).toBe(false);
    expect(isRenterOneOffPurchaseType('super_interest')).toBe(true);
  });

  it('AuthContext purchase handlers refuse before granting', () => {
    const s = read('contexts/AuthContext.tsx');
    const undo = s.slice(s.indexOf('const purchaseUndoPass'), s.indexOf('const hasActiveUndoPass'));
    expect(undo).toContain('RENTER_PAYMENTS_ENABLED');
    expect(undo.indexOf('RENTER_PAYMENTS_ENABLED')).toBeLessThan(undo.indexOf('undoPassData'));
    expect(undo).toContain('RENTER_UPGRADES_COMING_COPY');

    // Dec 7 2026 (Errol 6:18 PM ET): the browser-storage Super Interest purchase is removed. Packs are bought through
    // Stripe Checkout on the web and credited by the webhook (draft 75); this handler never grants anything.
    const start = s.indexOf('const purchaseSuperInterest');
    const end = s.indexOf('const hostType = user', start);
    const superFn = s.slice(start, end);
    expect(superFn).toContain('success: false');
    expect(superFn).not.toContain('StorageService');
    expect(superFn).not.toContain('superInterestsRemaining');
  });

  it('native purchase buttons are disabled and not wired to handlers', () => {
    const banned: Record<string, string[]> = {
      'screens/renter/RoommatesScreen.tsx': ['Get 24hr Pass - $1.99', '3 Super Interests for $1.99', 'Or $0.99 each'],
      'screens/renter/GroupsScreen.tsx': ['Get 24hr Pass - $1.99', 'Send Message - $0.99'],
      'screens/host/HostPricingScreen.tsx': ['Purchase Super Interest for $0.99?'],
    };
    for (const [f, phrases] of Object.entries(banned)) {
      const s = read(f);
      for (const b of phrases) expect(s, `${f} still has: ${b}`).not.toContain(b);
      if (f === 'screens/host/HostPricingScreen.tsx') {
        expect(s).toContain('Free during beta · Coming soon');
        expect(s).not.toMatch(/(buy|bought) (at|on) rhomeapp\.io/i);
        expect(s).toContain('<B8Button label={BETA_LINE} variant="disabled" testID="manage-review-confirm" />');
        expect(read('components/batch8/b8primitives.tsx')).toContain('accessibilityState={{ disabled: off }}');
        continue;
      }
      expect(s, f).toMatch(/Coming soon|Not available in the app yet/);
      expect(s, f).not.toMatch(/(buy|bought) (at|on) rhomeapp\.io/i);
      expect(s, f).toMatch(/disabled\s*\n\s*accessibilityState=\{\{ disabled: true \}\}/);
    }

    const roommates = read('screens/renter/RoommatesScreen.tsx');
    expect(roommates).not.toMatch(/onPress=\{handlePurchaseUndoPass\}/);
    expect(roommates).not.toMatch(/await purchaseSuperInterest\(\)/);

    const groups = read('screens/renter/GroupsScreen.tsx');
    expect(groups).not.toMatch(/onPress=\{handlePurchaseUndoPass\}/);
    expect(groups).not.toMatch(/onPress=\{handlePurchaseMessageCredit\}/);
    const msgFn = groups.slice(groups.indexOf('const handlePurchaseMessageCredit'), groups.indexOf('const handleUpgradeForMessaging'));
    expect(msgFn).toMatch(/return;/);
    expect(msgFn).not.toContain('setTimeout');
    expect(msgFn).not.toContain('handleSendDirectMessage');

    // Dec 7 2026 boost fix: every native one-time purchase row (boost, verification, super interest) is a
    // disabled Coming soon button; nothing "purchases" without a real checkout.
    const host = read('screens/host/HostPricingScreen.tsx');
    expect(host).not.toContain('handlePurchase');
    // The retired host pricing route renders the combined subscription panel.
    // Plan changes during beta stop before any checkout or subscription write.
    expect(host).toMatch(/const confirmPlanChange = async \(\) => \{\s*if \(BETA_MODE[^)]*\) return;/);
    expect(host).toContain('<B8Button label={label} variant="outline" onPress={() => setReview(c)}');
    expect(host).not.toMatch(/12 hours of boosted visibility|\$4\.99 \(12 hours\)/);
    // Dec 7 2026 fix list item 16 (Errol t399u): hosts have no super like, so the host one-time list has no Super Interest row.
    expect(host).not.toMatch(/id: 'super'/);
    expect(host).not.toContain("name: 'Super Interest'");
    expect(host).not.toMatch(/Super Interest for \$0\.99/);
    for (const f of ['screens/web/WebHostPricingScreen.tsx', 'screens/web/WebHostSubscriptionScreen.tsx']) {
      expect(read(f), f).not.toMatch(/super ?interest|super ?like/i);
    }
  });

  it('checkout and webhooks refuse or skip renter one-offs; payment-intent stays retired', () => {
    const checkout = read('supabase/functions/create-checkout-session/index.ts');
    expect(checkout).toContain('refuseRenterOneOffPurchase');
    expect(checkout).toContain('Unsupported purchase type');
    const ev = read('supabase/functions/_shared/stripeEvents.ts');
    expect(ev).toContain("skipped: 'renter_one_off_not_sold'");
    expect(ev).toContain('isRenterOneOffPurchaseType');
    expect(read('supabase/functions/create-payment-intent/index.ts')).toMatch(/status: 410/);
  });

  it('unapplied drafts 66 and 67 exist with rollbacks and are not in applied migrations', () => {
    for (const name of [
      '66_refuse_renter_one_off_purchases.sql',
      '66_refuse_renter_one_off_purchases.rollback.sql',
      '67_subscription_guard_renter_exception_text.sql',
      '67_subscription_guard_renter_exception_text.rollback.sql',
    ]) {
      expect(existsSync(path.join(FIXES, name)), name).toBe(true);
    }
    const d66 = readFileSync(path.join(FIXES, '66_refuse_renter_one_off_purchases.sql'), 'utf8');
    expect(d66).toContain('guard_renter_one_off_grants');
    expect(d66).toMatch(/not for sale yet/);
    const d67 = readFileSync(path.join(FIXES, '67_subscription_guard_renter_exception_text.sql'), 'utf8');
    expect(d67).toContain("RAISE EXCEPTION 'Rhome is free to use for renters. Optional paid upgrades are coming; they are not available to purchase yet.'");
    expect(d67).not.toMatch(/RAISE EXCEPTION 'renters are free; no paid renter plans'/);
    const rollback67 = readFileSync(path.join(FIXES, '67_subscription_guard_renter_exception_text.rollback.sql'), 'utf8');
    expect(rollback67).toContain('renters are free; no paid renter plans');

    const migrations = readdirSync(path.join(ROOT, 'supabase/migrations'));
    expect(migrations.some((f) => f.includes('66_refuse_renter_one_off') || f.includes('67_subscription_guard_renter'))).toBe(false);
  });
});
