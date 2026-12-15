import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { RENTER_PAYWALL_ENABLED } from '../constants/renterPaywall';
import { getRenterAccess, clearRenterAccessCache, NOT_GATED } from '../services/renterPaywallService';
import { onRenterAccessChanged } from '../utils/renterPaywallEvents';
import {
  canUseRenterFeature, canUseEliteExtra, type RenterAccess, type RenterFeature, type EliteExtra,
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

  const refresh = useCallback(async (force = true) => {
    if (!RENTER_PAYWALL_ENABLED || !userId) { setAccess(NOT_GATED); setLoading(false); return; }
    if (force) clearRenterAccessCache();
    try { setAccess(await getRenterAccess(userId, { force })); } finally { setLoading(false); }
  }, [userId]);

  useEffect(() => { refresh(false); }, [refresh, user?.subscription?.plan, user?.subscription?.status]);
  useEffect(() => onRenterAccessChanged(() => { refresh(true); }), [refresh]);

  return {
    enabled: RENTER_PAYWALL_ENABLED,
    loading,
    access,
    tier: access.tier,
    gated: access.gated,
    locked: (feature: RenterFeature) => !canUseRenterFeature(access, feature).allowed,
    eliteLocked: (extra: EliteExtra) => !canUseEliteExtra(access, extra),
    refresh,
  };
}
