import AsyncStorage from '@react-native-async-storage/async-storage';
import { rememberRenterIntent } from './renterOnboardingFlow';
import { supabase } from '../lib/supabase';

export type RenterIntentUpdates = { apartment_search_type: string; listing_type_preference: string; household_size?: number; desired_bedrooms?: number };

/** Web "What are you looking for?" card id -> the stored search type + listing preference (same values the native screen writes). */
const WEB_PATHS: Record<string, RenterIntentUpdates> = {
  roommates: { apartment_search_type: 'with_roommates', listing_type_preference: 'room' },
  have_group: { apartment_search_type: 'have_group', listing_type_preference: 'entire_apartment' },
  with_partner: { apartment_search_type: 'with_partner', listing_type_preference: 'room' },
  solo: { apartment_search_type: 'solo', listing_type_preference: 'room' },
  entire_apartment: { apartment_search_type: 'entire_apartment', listing_type_preference: 'entire_apartment' },
  // "I'm not sure yet" (Errol, Dec 2 2026): a real, saved choice (no new value): roommate matching stays available and listings are not narrowed.
  not_sure: { apartment_search_type: 'with_roommates', listing_type_preference: 'any' },
};

export function intentUpdatesForWebPath(id: string): RenterIntentUpdates {
  return WEB_PATHS[id] ?? WEB_PATHS.roommates;
}

/** Background save used by the native and web intent screens: DB rows plus the local copy RootNavigator/AuthContext read back. */
/** users has no household_size / desired_bedrooms columns: those go to profiles only. */
function splitIntentUpdates(userId: string, updates: RenterIntentUpdates): { userUpdates: Record<string, unknown>; profileUpdates: Record<string, unknown> } {
  const { household_size, desired_bedrooms, ...base } = updates;
  // Household fields are written separately and best-effort, so a missing column can never block the intent save.
  const household: Record<string, unknown> = {};
  if (household_size !== undefined) household.household_size = household_size;
  if (desired_bedrooms !== undefined) household.desired_bedrooms = desired_bedrooms;
  if (Object.keys(household).length > 0) {
    Promise.resolve(supabase.from('profiles').update(household).eq('user_id', userId)).catch(() => { /* best effort */ });
  }
  return { userUpdates: { ...base }, profileUpdates: { ...base } };
}

export function saveRenterIntent(userId: string, updates: RenterIntentUpdates): Promise<unknown> {
  rememberRenterIntent(userId, updates.apartment_search_type);
  const { userUpdates, profileUpdates } = splitIntentUpdates(userId, updates);
  return Promise.allSettled([
    supabase.from('users').update(userUpdates).eq('id', userId),
    supabase.from('profiles').update(profileUpdates).eq('user_id', userId),
    AsyncStorage.setItem('@rhome/renter_intent', JSON.stringify(updates)),
  ]);
}

/** Strict single-path intent save: throws if either users or profiles update fails on the server. */
export async function saveRenterIntentStrict(userId: string, updates: RenterIntentUpdates): Promise<void> {
  const { userUpdates, profileUpdates } = splitIntentUpdates(userId, updates);
  const [userRes, profileRes] = await Promise.all([
    supabase.from('users').update(userUpdates).eq('id', userId),
    supabase.from('profiles').update(profileUpdates).eq('user_id', userId),
  ]);
  const err = (userRes as any)?.error || (profileRes as any)?.error;
  if (err) {
    throw new Error(err?.message || 'Could not save search mode');
  }
  try {
    await AsyncStorage.setItem('@rhome/renter_intent', JSON.stringify(updates));
  } catch { /* non-fatal local mirror */ }
}
