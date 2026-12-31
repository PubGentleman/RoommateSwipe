import { supabase } from '../lib/supabase';
import { setMyHostSetup } from './accountSetupService';
import { resolveAppRole } from '../utils/roleAccess';

export type SwitchRole = 'renter' | 'host';

export interface RoleSwitchUser {
  id?: string;
  role?: string | null;
  hostType?: string | null;
  activeMode?: string | null;
  hostTypeLockedAt?: string | null;
  hasCompletedHostOnboarding?: boolean | null;
}

/**
 * Shared sidebar role switch (Designer SIDEBAR-SPEC, Dec 31 2026).
 * "Has the other role":
 *  - hosting: the account already went through host setup (host role, a host type, the host-type lock, or completed host onboarding).
 *  - renting: a renter account, or a host account that has used renter mode before (profiles.active_mode = 'renter').
 *    profiles.active_mode defaults to 'renter', so a host who never switched reads as having renter mode; that matches the
 *    existing host drawer, which switched any individual host to renter mode.
 */
export function hasRole(user: RoleSwitchUser | null | undefined, target: SwitchRole): boolean {
  if (!user) return false;
  if (target === 'host') {
    return user.role === 'host'
      || user.activeMode === 'host'
      || user.hostType === 'individual'
      || user.hostType === 'landlord'
      || !!user.hostTypeLockedAt
      || !!user.hasCompletedHostOnboarding;
  }
  if (user.role !== 'host') return true;
  return user.activeMode === 'renter' || user.hostType === 'individual' || user.hostType === 'landlord' || !user.hostType;
}

export function currentRole(user: RoleSwitchUser | null | undefined): SwitchRole {
  return resolveAppRole(user as any) === 'renter' ? 'renter' : 'host';
}

/**
 * Persists the role on the server FIRST (set_my_host_setup RPC + profiles.active_mode) and resolves only when both
 * succeed. Throws on failure so the caller never changes the role locally after a failed server call.
 * Never touches users.onboarding_step.
 */
export async function persistRoleSwitch(userId: string, target: SwitchRole): Promise<void> {
  await setMyHostSetup({ role: target });
  const { error } = await supabase.from('profiles').update({ active_mode: target }).eq('user_id', userId);
  if (error) throw new Error(error.message);
  try {
    const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;
    await AsyncStorage.setItem(`@rhome/active_mode:${userId}`, target);
  } catch { /* device memory only */ }
}
