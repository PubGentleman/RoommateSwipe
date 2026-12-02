import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { fetchMinAppVersion } from '../services/minAppVersionService';
import { isBelowMinVersion } from '../utils/appVersion';
import { currentAppVersion, currentPlatform } from '../utils/appVersionRuntime';

/**
 * True when this native build is older than the minimum set in public.app_min_versions (draft 26).
 * Web never blocks (a reload fetches the current bundle). Checked at start and every time the app returns to the foreground.
 * Fails open: no row, no network or a bad answer means the app runs normally.
 * NOTE: a build that does not contain this hook cannot be blocked by it. That is why migration C waits for updated TestFlight builds.
 */
export function useUpdateRequired(): boolean {
  const [required, setRequired] = useState(false);
  useEffect(() => {
    const platform = currentPlatform();
    if (platform !== 'ios' && platform !== 'android') return;
    let alive = true;
    const check = async () => {
      const min = await fetchMinAppVersion(platform);
      if (alive) setRequired(isBelowMinVersion(currentAppVersion(), min));
    };
    check();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') check(); });
    return () => { alive = false; sub.remove(); };
  }, []);
  return required;
}
