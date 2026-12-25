import { useNavigation } from '@react-navigation/native';
import { Platform } from 'react-native';
import { useAuth } from '../contexts/AuthContext';
import { confirmAction } from '../screens/web/_actions';
import { ROLE_HOME_WEB } from '../utils/roleAccess';
import { resetUrlAfterCrossTabSignOut, type CrossTabNavLike, type CrossTabWindowLike } from '../utils/crossTabSignOutUrl';
import { supabaseAuthStorageKey } from '../utils/authSignOut';

/** Account-level actions shown on the Profile page (they used to live in the sidebars): switch mode, become a host, sign out. */
export function useModeActions() {
  const { user, canSwitchMode, switchMode, updateUser, logout } = useAuth();
  const navigation = useNavigation<any>();
  const goHome = (role: 'renter' | 'host') => { try { navigation.navigate(ROLE_HOME_WEB[role] as any); } catch { /* no-op */ } };

  const switchTo = async (mode: 'renter' | 'host') => {
    if (user && switchMode) { try { await switchMode(mode); } catch { /* no-op */ } }
    goHome(mode);
  };

  const becomeHost = async () => {
    if (!user) return;
    const ok = Platform.OS === 'web'
      ? await confirmAction('Switch to Host mode? You can list rooms and find renters. You can switch back anytime.', { title: 'Switch to Host mode', confirmText: 'Switch' })
      : true;
    if (!ok) return;
    try {
      const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;
      const { setMyHostSetup } = await import('../services/accountSetupService');
      await setMyHostSetup({ role: 'host', hostType: 'individual', lock: true });
      await AsyncStorage.setItem(`@rhome/active_mode:${user.id}`, 'host');
      await updateUser({
        role: 'host', hostType: 'individual', hostTypeLockedAt: new Date().toISOString(),
        hasCompletedHostOnboarding: true, activeMode: 'host', hostSubscription: { plan: 'free', status: 'active' },
      } as any);
      goHome('host');
    } catch (e: any) {
      if (typeof window !== 'undefined' && typeof window.alert === 'function') {
        window.alert(e?.message || 'Could not switch to Host mode.');
      }
    }
  };

  const signOut = async () => {
    try { if (Platform.OS === 'web' && !(await confirmAction('Sign out of Rhome?', { title: 'Sign out', confirmText: 'Sign out' }))) return; } catch { /* no-op */ }
    try { await logout(); } catch { /* no-op */ }
    // Pass13 Bug #5: after logout() swaps to the signed-out stack, the calling screen's navigation hook may be unmounted
    // while React Navigation keeps the member route URL (trapping on "Members only"). Reset root nav cleanly to /login on web.
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      try {
        const { navigationRef } = await import('../navigation/navigationRef');
        resetUrlAfterCrossTabSignOut(navigationRef as unknown as CrossTabNavLike, window as unknown as CrossTabWindowLike, {
          targetRoute: 'Login',
          targetPath: '/login',
          isSignedInAgain: () => {
            const base = supabaseAuthStorageKey(process.env.EXPO_PUBLIC_SUPABASE_URL);
            if (!base) return false;
            try {
              if (window.localStorage?.getItem(base)) return true;
              for (let i = 0; i < 3; i += 1) if (window.localStorage?.getItem(base + '.' + i)) return true;
            } catch { /* ignore */ }
            return false;
          },
        });
        return;
      } catch { /* fall through */ }
    }
    // CTO-69: 'WebLanding' is not a route; the signed-out home is WebHome.
    try { navigation.navigate('WebHome' as any); } catch { /* no-op */ }
  };

  return { canSwitchMode, switchTo, becomeHost, signOut };
}
