import AsyncStorage from '@react-native-async-storage/async-storage';
import { saveHostListingRole } from './signupHostRoles';

/**
 * "A roommate for my place" (Designer, Dec 31 2026): this person already has a place and is a live-in host.
 * It does not save a renter goal. solo stays a renter value ("Find a room") and is not written by this card.
 * The local host role changes only after saveHostListingRole succeeds (set_my_host_setup runs first).
 */
export const PENDING_LIVE_IN_HOST_ONBOARDING_KEY = '@rhome/pending_live_in_host_onboarding';

export async function becomeLiveInHostFromLookingFor(userId: string): Promise<Record<string, unknown>> {
  const settings = await saveHostListingRole(userId, 'live_in_host');
  try { await AsyncStorage.setItem(PENDING_LIVE_IN_HOST_ONBOARDING_KEY, userId); } catch { /* navigation can still be attempted */ }
  return settings;
}

export async function consumePendingLiveInHostOnboarding(userId: string): Promise<boolean> {
  try {
    const saved = await AsyncStorage.getItem(PENDING_LIVE_IN_HOST_ONBOARDING_KEY);
    if (saved !== userId) return false;
    await AsyncStorage.removeItem(PENDING_LIVE_IN_HOST_ONBOARDING_KEY);
    return true;
  } catch {
    return false;
  }
}

export async function hasPendingLiveInHostOnboarding(userId: string): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(PENDING_LIVE_IN_HOST_ONBOARDING_KEY)) === userId;
  } catch {
    return false;
  }
}

const listeners = new Set<() => void>();
export function subscribeLiveInHostOnboarding(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
export async function clearPendingLiveInHostOnboarding(): Promise<void> {
  try { await AsyncStorage.removeItem(PENDING_LIVE_IN_HOST_ONBOARDING_KEY); } catch { /* ignore */ }
  listeners.forEach((fn) => fn());
}
