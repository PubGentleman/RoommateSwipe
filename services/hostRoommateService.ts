/**
 * Host roommate profile: the "Show my roommate profile" switch for hosts in renter mode (Errol, Dec 14 2026).
 * The opt-in lives in users.roommate_profile_visible (draft 191). It is written only through the SECURITY DEFINER RPC
 * public.set_my_roommate_profile_visible, which only accepts the caller's own row and only for role = 'host'.
 * Pausing listings uses the same update hosts already use from My Listings (is_paused = true, is_active = true).
 */
import { supabase } from '../lib/supabase';
import { fetchMyUserRow, fetchMyProfileRow } from '../lib/publicColumns';
import { updateListing } from './listingService';
import { HOST_ROOMMATE_PROFILE_ENABLED } from '../constants/hostRoommateFlag';
import { LIVE_IN_HOST_MATCHING_ENABLED } from '../constants/liveInHostFlag';
import { roommateSwitchAllowedForSearch } from '../supabase/functions/_shared/liveInHost';
import { isHostSide, resolveAppRole } from '../utils/roleAccess';
import {
  roommateProfileMissingSteps, shouldShowHostLivesInTip, liveListingIds, isNotAppliedYetError, type RoommateProfileStep,
} from '../supabase/functions/_shared/hostRoommate';

/** Where "Fill in my roommate profile" should take the host. */
export type RoommateProfileFillTarget = 'apartment_preferences' | 'questionnaire';

/**
 * "Fill in my roommate profile" routing (flag-livein-1222). Budget and "where you want to live" are edited in Apartment
 * preferences: the questionnaire hides them for hosts, and while MATCHING_GAPS_ENABLED is off nobody sees budget there.
 * Photos and lifestyle answers are edited in the profile questionnaire. When both kinds are missing, Apartment preferences
 * comes first (it holds the fields the questionnaire cannot show); on return the prompt lists what is still missing.
 */
export function roommateProfileFillTarget(missing: readonly RoommateProfileStep[] | null | undefined): RoommateProfileFillTarget {
  const m = missing ?? [];
  return m.includes('budget') || m.includes('neighborhoods') ? 'apartment_preferences' : 'questionnaire';
}

/** Route names for that target on web (root stack) and native (Profile stack). */
export function roommateProfileFillRoute(missing: readonly RoommateProfileStep[] | null | undefined, platform: 'web' | 'native' | string): 'WebApartmentPreferences' | 'WebProfileQuestionnaire' | 'ApartmentPreferences' | 'ProfileQuestionnaire' {
  const apartment = roommateProfileFillTarget(missing) === 'apartment_preferences';
  if (platform === 'web') return apartment ? 'WebApartmentPreferences' : 'WebProfileQuestionnaire';
  return apartment ? 'ApartmentPreferences' : 'ProfileQuestionnaire';
}

export type HostOwnListing = { id: string; title?: string | null; host_lives_in?: boolean | null; is_active?: boolean | null; is_paused?: boolean | null; is_rented?: boolean | null; is_archived?: boolean | null };

export type HostRoommateState = {
  /** False when the feature switch is off or draft 191 is not applied yet: the switch is not shown. */
  available: boolean;
  visible: boolean;
  missing: RoommateProfileStep[];
  listings: HostOwnListing[];
  liveListingIds: string[];
  showLivesInTip: boolean;
};

export const EMPTY_HOST_ROOMMATE_STATE: HostRoommateState = { available: false, visible: false, missing: [], listings: [], liveListingIds: [], showLivesInTip: false };

/** The switch is shown only to a host account (users.role = 'host', i.e. not agent/company) while it is in renter mode. */
export function shouldRenderHostRoommateSwitch(user: { role?: string | null; hostType?: string | null; activeMode?: string | null } | null | undefined, enabled: boolean = HOST_ROOMMATE_PROFILE_ENABLED): boolean {
  if (!enabled || !user || user.role !== 'host') return false;
  return !isHostSide(resolveAppRole(user as any));
}

/** Pending "turn it on after the questionnaire" marker, per user and device. */
export const pendingKey = (userId: string) => `@rhome/host_roommate_pending:${userId}`;

export async function loadHostRoommateState(userId: string, enabled: boolean = HOST_ROOMMATE_PROFILE_ENABLED): Promise<HostRoommateState> {
  if (!enabled || !userId) return EMPTY_HOST_ROOMMATE_STATE;
  const [u, p, l] = await Promise.all([
    fetchMyUserRow(),
    fetchMyProfileRow(),
    supabase.from('listings').select('id, title, host_lives_in, is_active, is_paused, is_rented, is_archived').eq('host_id', userId),
  ]);
  if (u.error) throw u.error;
  const row = u.data || {};
  // get_my_user returns the whole own row; without the column the migration is not applied yet, so the switch stays hidden.
  if (!Object.prototype.hasOwnProperty.call(row, 'roommate_profile_visible')) return EMPTY_HOST_ROOMMATE_STATE;
  if (row.role !== 'host') return EMPTY_HOST_ROOMMATE_STATE;
  // "What are you looking for?" = a whole apartment (draft 192): no roommate-profile switch.
  if (LIVE_IN_HOST_MATCHING_ENABLED && !roommateSwitchAllowedForSearch(row.host_renter_search)) return EMPTY_HOST_ROOMMATE_STATE;
  const listings: HostOwnListing[] = (l.data as HostOwnListing[] | null) || [];
  return {
    available: true,
    visible: row.roommate_profile_visible === true,
    missing: roommateProfileMissingSteps(p.data, row.avatar_url),
    listings,
    liveListingIds: liveListingIds(listings),
    showLivesInTip: shouldShowHostLivesInTip(listings),
  };
}

/** Turn the roommate profile on or off. Off takes effect at once: every roommate query filters on this column on the server. */
export async function setMyRoommateProfileVisible(visible: boolean): Promise<boolean> {
  const { data, error } = await supabase.rpc('set_my_roommate_profile_visible', { p_visible: visible });
  if (error) {
    if (isNotAppliedYetError(error)) throw new Error('This setting is not available yet.');
    throw new Error(error.message || 'Could not save this setting.');
  }
  return data === true;
}

/** "Pause my listing": the existing pause (is_paused = true, is_active = true) on each live listing. Returns how many paused. */
export async function pauseMyLiveListings(userId: string, ids: string[]): Promise<number> {
  let n = 0;
  for (const id of ids) {
    await updateListing(id, { is_paused: true, is_active: true } as any, userId);
    n += 1;
  }
  return n;
}
