import { useEffect, useState } from 'react';
import { fetchSocialAvailability } from '../services/socialAuthService';
import { NO_SOCIAL_PROVIDERS, type SocialAvailability } from '../lib/socialAuthConfig';

/** Social providers that are enabled in Supabase right now (all false until the lookup finishes or if it fails). */
export function useSocialProviders(): SocialAvailability & { loaded: boolean; any: boolean } {
  const [state, setState] = useState<{ a: SocialAvailability; loaded: boolean }>({ a: NO_SOCIAL_PROVIDERS, loaded: false });
  useEffect(() => {
    let alive = true;
    fetchSocialAvailability().then((a) => { if (alive) setState({ a, loaded: true }); });
    return () => { alive = false; };
  }, []);
  return { ...state.a, loaded: state.loaded, any: state.a.google || state.a.apple || state.a.facebook };
}
