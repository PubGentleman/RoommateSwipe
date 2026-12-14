import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../contexts/AuthContext';
import { ROLE_HOME_WEB } from '../utils/roleAccess';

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
    const ok = typeof window !== 'undefined' && typeof window.confirm === 'function'
      ? window.confirm('Switch to Host mode? You can list rooms and find renters. You can switch back anytime.')
      : true;
    if (!ok) return;
    try {
      const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;
      await AsyncStorage.setItem(`@rhome/active_mode:${user.id}`, 'host');
      await updateUser({
        role: 'host', hostType: 'individual', hostTypeLockedAt: new Date().toISOString(),
        hasCompletedHostOnboarding: true, activeMode: 'host', hostSubscription: { plan: 'free', status: 'active' },
      } as any);
    } catch { /* no-op */ }
    goHome('host');
  };

  const signOut = async () => {
    try { if (typeof window !== 'undefined' && !window.confirm('Sign out of Rhome?')) return; } catch { /* no-op */ }
    try { await logout(); } catch { /* no-op */ }
    // CTO-69: 'WebLanding' is not a route; the signed-out home is WebHome.
    try { navigation.navigate('WebHome' as any); } catch { /* no-op */ }
  };

  return { canSwitchMode, switchTo, becomeHost, signOut };
}
