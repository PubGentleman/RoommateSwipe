/** CTO-66: hooks for free/earned profile boosts and referral boosts. UI comes from Designer's 10-boost spec. */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  activateFreeProfileBoost, getMyProfileBoostStats, getMyProfileBoostStatus, getMyReferralsOverview,
  serverSecondsRemaining, submitInviteCode,
  type ActivateBoostResult, type BoostGrantSource, type ProfileBoostStats, type ProfileBoostStatus, type ReferralClaimStatus, type ReferralsOverview,
} from '../services/profileBoostGrantsService';

export function useProfileBoostStatus(enabled = true) {
  const [status, setStatus] = useState<ProfileBoostStatus | null>(null);
  const [stats, setStats] = useState<ProfileBoostStats | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const alive = useRef(true);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    const [s, st] = await Promise.all([getMyProfileBoostStatus(), getMyProfileBoostStats()]);
    if (!alive.current) return;
    setStatus(s);
    setStats(st);
    setSecondsLeft(serverSecondsRemaining(s));
    setLoading(false);
  }, [enabled]);

  useEffect(() => { alive.current = true; void refresh(); return () => { alive.current = false; }; }, [refresh]);

  useEffect(() => {
    if (!status?.isBoosted) return;
    const id = setInterval(() => {
      const left = serverSecondsRemaining(status);
      setSecondsLeft(left);
      if (left <= 0) { clearInterval(id); void refresh(); }
    }, 1000);
    return () => clearInterval(id);
  }, [status, refresh]);

  const activate = useCallback(async (source?: BoostGrantSource | 'earned'): Promise<ActivateBoostResult> => {
    const r = await activateFreeProfileBoost(source);
    await refresh();
    return r;
  }, [refresh]);

  return { status, stats, loading, secondsLeft, refresh, activate, paidBoosts: 'coming_soon' as const };
}

export function useReferralsOverview(enabled = true) {
  const [overview, setOverview] = useState<ReferralsOverview | null>(null);
  const [loading, setLoading] = useState(enabled);
  const refresh = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    setOverview(await getMyReferralsOverview());
    setLoading(false);
  }, [enabled]);
  useEffect(() => { void refresh(); }, [refresh]);
  const enterCode = useCallback(async (code: string): Promise<ReferralClaimStatus> => {
    const r = await submitInviteCode(code, true);
    await refresh();
    return r;
  }, [refresh]);
  return { overview, loading, refresh, enterCode };
}
