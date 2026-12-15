import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { RENTER_PAYWALL_ENABLED } from '../constants/renterPaywall';
import { getRenterAccess, clearRenterAccessCache, NOT_GATED, getRenterSwipeUsage } from '../services/renterPaywallService';
import { onRenterAccessChanged } from '../utils/renterPaywallEvents';
import {
  canUseRenterFeature, canUseEliteExtra, swipeCounterLabel, swipesLeft, type RenterAccess, type RenterFeature, type EliteExtra, type RenterSwipeUsage,
} from '../supabase/functions/_shared/renterPaywall.ts';

/**
 * Current renter's paid-plan access. While the switch is OFF this returns { gated: false } synchronously and never queries.
 * `locked(feature)` is true only when the paywall applies and the plan does not include the feature.
 */
export function useRenterAccess() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [access, setAccess] = useState<RenterAccess>(NOT_GATED);
  const [loading, setLoading] = useState<boolean>(RENTER_PAYWALL_ENABLED && !!userId);
  const [usage, setUsage] = useState<RenterSwipeUsage | null>(null);

  const refresh = useCallback(async (force = true) => {
    if (!RENTER_PAYWALL_ENABLED || !userId) { setAccess(NOT_GATED); setLoading(false); return; }
    if (force) clearRenterAccessCache();
    try { setAccess(await getRenterAccess(userId, { force })); setUsage(getRenterSwipeUsage()); } finally { setLoading(false); }
  }, [userId]);

  useEffect(() => { refresh(false); }, [refresh, user?.subscription?.plan, user?.subscription?.status]);
  useEffect(() => onRenterAccessChanged((kind) => { if (kind === 'usage') setUsage(getRenterSwipeUsage()); else refresh(true); }), [refresh]);

  return {
    enabled: RENTER_PAYWALL_ENABLED,
    loading,
    access,
    tier: access.tier,
    gated: access.gated,
    locked: (feature: RenterFeature) => !canUseRenterFeature(access, feature).allowed,
    eliteLocked: (extra: EliteExtra) => !canUseEliteExtra(access, extra),
    /** Plus: swipes used today / cap; Elite: unlimited. Null while OFF, exempt or free. */
    usage,
    swipeLabel: swipeCounterLabel(access, usage),
    swipesLeft: swipesLeft(access, usage),
    refresh,
  };
}
