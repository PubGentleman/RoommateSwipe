import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { useAuth } from '../contexts/AuthContext';
import { getAdminWhoami, AdminWhoami } from '../services/adminConsoleService';

// One admin_whoami call per signed-in user, shared by every component (sidebar link, route guard).
const cache = new Map<string, Promise<AdminWhoami>>();
export function clearAdminRoleCache() { cache.clear(); }

/** undefined = still checking, null = not an admin (or signed out), otherwise the admin role. */
export function useAdminRole(): { loading: boolean; whoami: AdminWhoami | null } {
  const { user } = useAuth();
  const uid = user?.id;
  const [state, setState] = useState<{ uid?: string; whoami: AdminWhoami | null; done: boolean }>({ whoami: null, done: false });

  useEffect(() => {
    let alive = true;
    if (!uid || Platform.OS !== 'web') { setState({ uid, whoami: null, done: true }); return; }
    let p = cache.get(uid);
    if (!p) { p = getAdminWhoami(); cache.set(uid, p); }
    p.then((w) => { if (alive) setState({ uid, whoami: w.role ? w : null, done: true }); });
    return () => { alive = false; };
  }, [uid]);

  const loading = !!uid && Platform.OS === 'web' && !(state.done && state.uid === uid);
  return { loading, whoami: loading ? null : state.whoami };
}
