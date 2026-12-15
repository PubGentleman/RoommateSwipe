/**
 * Buying / restoring / managing a renter plan.
 *  - iOS / Android: RevenueCat (Apple IAP / Google Play), offering 'renter_plans', products rhome_plus_monthly / rhome_elite_monthly.
 *    Restore Purchases + Manage subscription (Apple / Google subscription settings). No web links on iOS (App Store 3.1.1).
 *  - Web: Stripe Checkout through create-checkout-session (plan renter_plus / renter_elite); Manage opens the Stripe billing portal.
 * After a purchase the server webhook writes the subscriptions row; we re-read access a few times until it shows up.
 */
import { useCallback, useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { APPLE_MANAGE_SUBSCRIPTIONS_URL, paywallPlatform } from '../constants/renterPaywall';
import { notifyRenterAccessChanged } from '../utils/renterPaywallEvents';
import { useRevenueCat } from '../contexts/RevenueCatContext';
import { useAuth } from '../contexts/AuthContext';
import { getRenterAccess, clearRenterAccessCache } from '../services/renterPaywallService';
import { startRenterCheckout } from '../services/renterPlanPurchaseService';
import { openBillingPortal } from '../services/billingPortalService';
import type { PaidRenterTier, RenterTier } from '../supabase/functions/_shared/renterPaywall.ts';

export const GOOGLE_MANAGE_SUBSCRIPTIONS_URL = 'https://play.google.com/store/account/subscriptions';

export function useRenterPurchase(opts: { active: boolean; onUnlocked?: () => void }) {
  const [busy, setBusy] = useState<PaidRenterTier | 'restore' | 'manage' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tier, setTier] = useState<RenterTier>('free');
  const { user } = useAuth();
  const rc = useRevenueCat();
  const platform = paywallPlatform();

  useEffect(() => { if (opts.active && user?.id) getRenterAccess(user.id).then((a) => setTier(a.tier)).catch(() => {}); }, [opts.active, user?.id]);

  const reset = useCallback(() => { setError(null); setNotice(null); }, []);

  const waitForPlan = useCallback(async (): Promise<boolean> => {
    for (let i = 0; i < 8; i++) {
      clearRenterAccessCache();
      const a = await getRenterAccess(user?.id, { force: true });
      if (a.tier !== 'free' || !a.gated) { setTier(a.tier); notifyRenterAccessChanged(); return true; }
      await new Promise((r) => setTimeout(r, 1500));
    }
    notifyRenterAccessChanged();
    return false;
  }, [user?.id]);

  const onBuy = useCallback(async (t: PaidRenterTier) => {
    setBusy(t); setError(null); setNotice(null);
    try {
      if (platform === 'web') {
        const url = await startRenterCheckout(t);
        if (typeof window !== 'undefined') window.location.href = url;
        return;
      }
      const r = await rc.purchase(t, 'monthly', 'renter');
      if (!r.success) { if (r.error) setError(r.error); return; }
      const ok = await waitForPlan();
      if (ok) opts.onUnlocked?.();
      else setNotice('Thanks! Your purchase went through. It can take a minute to unlock; reopen the screen in a moment.');
    } catch (e: any) {
      setError(e?.message || 'Something went wrong. You were not charged.');
    } finally { setBusy(null); }
  }, [platform, rc, waitForPlan, opts.onUnlocked]);

  const onRestore = useCallback(async () => {
    setBusy('restore'); setError(null); setNotice(null);
    try {
      const r = await rc.restore();
      if (!r.success) { setError(r.error || 'Nothing to restore.'); return; }
      const ok = await waitForPlan();
      setNotice(ok ? 'Your plan is restored.' : 'No active Rhome Plus or Elite subscription was found for this account.');
      if (ok) opts.onUnlocked?.();
    } finally { setBusy(null); }
  }, [rc, waitForPlan, opts.onUnlocked]);

  const onManage = useCallback(async () => {
    setBusy('manage'); setError(null);
    try {
      if (platform === 'ios') await Linking.openURL(APPLE_MANAGE_SUBSCRIPTIONS_URL);
      else if (platform === 'android') await Linking.openURL(GOOGLE_MANAGE_SUBSCRIPTIONS_URL);
      else await openBillingPortal();
    } catch (e: any) {
      setError(e?.message || 'Could not open subscription settings.');
    } finally { setBusy(null); }
  }, [platform]);

  return { platform, tier, busy, error, notice, reset, onBuy, onRestore: platform === 'web' ? undefined : onRestore, onManage };
}
