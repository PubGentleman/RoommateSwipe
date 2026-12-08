import { useCallback, useEffect, useState } from 'react';
import { fetchMyProfileRow } from '../lib/publicColumns';
import { getMyCommutePrefs, EMPTY_COMMUTE_PREFS, type CommutePrefs } from '../services/commutePrefsService';
import { normTrains } from '../supabase/functions/_shared/matching/transit';
import type { TransitPrefsLite } from '../utils/transitFit';

export interface MyTransit extends TransitPrefsLite {
  loaded: boolean;
  prefs: CommutePrefs;
  /** True when the renter answered at least one transit question. */
  any: boolean;
  reload: () => void;
}

let cache: { at: number; lines: string[]; prefs: CommutePrefs } | null = null;
export const resetMyTransitCache = () => { cache = null; };

/** The signed-in renter's own transit answers (preferred lines from the profile, private commute prefs). Never exposes anyone else's. */
export function useMyTransit(): MyTransit {
  const [state, setState] = useState<{ lines: string[]; prefs: CommutePrefs; loaded: boolean }>(
    cache ? { lines: cache.lines, prefs: cache.prefs, loaded: true } : { lines: [], prefs: EMPTY_COMMUTE_PREFS, loaded: false },
  );
  const load = useCallback(async () => {
    try {
      const [p, prefs] = await Promise.all([fetchMyProfileRow(), getMyCommutePrefs()]);
      const lines = normTrains(p?.data?.preferred_trains);
      cache = { at: Date.now(), lines, prefs };
      setState({ lines, prefs, loaded: true });
    } catch { setState((s) => ({ ...s, loaded: true })); }
  }, []);
  useEffect(() => { if (!cache || Date.now() - cache.at > 60000) load(); }, [load]);
  const reload = useCallback(() => { cache = null; load(); }, [load]);
  const { lines, prefs, loaded } = state;
  return {
    loaded, prefs, reload,
    preferredLines: lines,
    maxWalkMin: prefs.maxWalkMin,
    maxCommuteMin: prefs.maxCommuteMin,
    dest: prefs.dest,
    any: lines.length > 0 || !!prefs.dest || !!prefs.maxWalkMin,
  };
}
