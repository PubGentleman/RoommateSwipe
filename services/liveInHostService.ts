/**
 * Live-in host matching, client side (see supabase/functions/_shared/liveInHost.ts and the livein-host-score Edge Function).
 * Everything here is a no-op while LIVE_IN_HOST_MATCHING_ENABLED is off. Scores are computed on the server only; the app never
 * receives the other person's raw lifestyle answers.
 */
import { useSyncExternalStore } from 'react';
import { supabase } from '../lib/supabase';
import { fetchMyUserRow, fetchMyProfileRow } from '../lib/publicColumns';
import { updateProfile } from './profileService';
import { LIVE_IN_HOST_MATCHING_ENABLED } from '../constants/liveInHostFlag';
import { GENDER_PREFERENCES_ENABLED } from '../constants/featureFlags';
import {
  normalizeHostRenterSearch, hostRenterSearchProfileUpdates, wholeApartmentProfileUpdates, aboutYouFromProfile, aboutYouProfileUpdates, aboutYouDbUpdates,
  aboutYouCoreCount, ABOUT_YOU_MIN_CORE, isLiveInNotAppliedError,
  type HostRenterSearch, type WholeApartmentPrefs, type AboutYouAnswers,
} from '../supabase/functions/_shared/liveInHost';

import { LIVE_IN_FN } from './liveInScoreService';

/* ------------------------------------------------------------------ "What are you looking for?" ---------------------------- */

export type HostRenterSearchState = { available: boolean; choice: HostRenterSearch | null };

/** available = the switch is on AND draft 192 is applied (get_my_user returns the whole own row, so the column shows up). */
export async function loadHostRenterSearch(enabled: boolean = LIVE_IN_HOST_MATCHING_ENABLED): Promise<HostRenterSearchState> {
  if (!enabled) return { available: false, choice: null };
  const { data, error } = await fetchMyUserRow();
  if (error || !data) return { available: false, choice: null };
  if (!Object.prototype.hasOwnProperty.call(data, 'host_renter_search')) return { available: false, choice: null };
  if (data.role !== 'host') return { available: false, choice: null };
  return { available: true, choice: normalizeHostRenterSearch(data.host_renter_search) };
}

async function writeSearchFields(userId: string, fields: Record<string, unknown>) {
  const search = { apartment_search_type: fields.apartment_search_type, listing_type_preference: fields.listing_type_preference };
  // Same two rows a renter's own "What are you looking for?" writes (utils/renterIntent.ts saveRenterIntent), without the
  // renter-onboarding marker in local storage.
  const [u] = await Promise.all([
    supabase.from('users').update(search).eq('id', userId),
  ]);
  if ((u as any)?.error) console.warn('[liveInHost] users search fields', (u as any).error.message);
  await updateProfile(userId, fields as any);
}

/**
 * Save the answer. 'whole_apartment' needs the budget / neighborhoods / move-in step; both write the same renter search fields a
 * renter's own choice writes, so Explore, Apartment fit and Pi apartment picks work unchanged. The RPC stores the answer and
 * turns the roommate profile off for a whole-apartment search.
 */
export async function saveHostRenterSearch(userId: string, choice: HostRenterSearch, prefs?: WholeApartmentPrefs): Promise<HostRenterSearch> {
  if (choice === 'whole_apartment') {
    if (!prefs) throw new Error('Add your budget, neighborhoods and move-in date.');
    await writeSearchFields(userId, wholeApartmentProfileUpdates(prefs));
  } else {
    await writeSearchFields(userId, hostRenterSearchProfileUpdates('with_roommates'));
  }
  const { data, error } = await supabase.rpc('set_my_host_renter_search', { p_choice: choice });
  if (error) {
    if (isLiveInNotAppliedError(error)) throw new Error('This setting is not available yet.');
    throw new Error(error.message || 'Could not save your answer.');
  }
  return (normalizeHostRenterSearch(data) ?? choice);
}

/** This session's saved answer, per user, so the roommate switch and the prompt react at once (the server copy is the source). */
let localSearch: { userId: string; choice: HostRenterSearch } | null = null;
const searchListeners = new Set<() => void>();
export function setHostRenterSearchLocal(choice: HostRenterSearch, userId: string) {
  localSearch = { userId, choice };
  for (const l of [...searchListeners]) l();
}
export function getHostRenterSearchLocal(userId?: string | null): HostRenterSearch | null {
  return localSearch && userId && localSearch.userId === userId ? localSearch.choice : null;
}
export function useHostRenterSearchLocal(userId?: string | null): HostRenterSearch | null {
  return useSyncExternalStore(
    (fn) => { searchListeners.add(fn); return () => { searchListeners.delete(fn); }; },
    () => getHostRenterSearchLocal(userId),
    () => getHostRenterSearchLocal(userId),
  );
}

/** The whole-apartment answers already on the profile (to prefill the step when the host changes their answer later). */
export async function loadWholeApartmentPrefill(): Promise<{ budgetMax: string; neighborhoods: string[]; moveInDate: string }> {
  const { data } = await fetchMyProfileRow();
  const p: any = data || {};
  return {
    budgetMax: Number(p.budget_max) > 0 ? String(p.budget_max) : '',
    neighborhoods: Array.isArray(p.preferred_neighborhoods) ? p.preferred_neighborhoods.filter(Boolean) : [],
    moveInDate: typeof p.move_in_date === 'string' ? p.move_in_date.slice(0, 10) : '',
  };
}

/* ------------------------------------------------------------------ "About you" -------------------------------------------- */

export async function loadMyAboutYou(): Promise<AboutYouAnswers> {
  const { data } = await fetchMyProfileRow();
  return aboutYouFromProfile(data as any);
}

const PET_COLS = ['has_pets', 'pets_okay'];
const missingPetColumn = (e: any) => /has_pets|pets_okay/.test(String(e?.message || '')) && ['42703', 'PGRST204'].includes(String(e?.code || ''));

/**
 * Save the live-in host's answers to their own profile (the same columns renters use), then mark About you as answered when
 * enough core questions are filled in. Returns whether the host score can now be shown.
 */
export async function saveMyAboutYou(userId: string, answers: AboutYouAnswers): Promise<{ answered: boolean }> {
  const updates = aboutYouDbUpdates(aboutYouProfileUpdates(answers, GENDER_PREFERENCES_ENABLED));
  if (Object.keys(updates).length) {
    try {
      await updateProfile(userId, updates as any);
    } catch (e: any) {
      // Pet fact columns come from draft 170; if it is not applied yet, save everything else.
      if (!missingPetColumn(e)) throw e;
      const rest = Object.fromEntries(Object.entries(updates).filter(([k]) => !PET_COLS.includes(k)));
      await updateProfile(userId, rest as any);
    }
  }
  const answered = aboutYouCoreCount(answers) >= ABOUT_YOU_MIN_CORE;
  const { error } = await supabase.rpc('mark_my_host_about_you', { p_answered: answered });
  if (error && !isLiveInNotAppliedError(error)) throw new Error(error.message || 'Could not save About you.');
  return { answered };
}

// Scores and learning signals live in liveInScoreService (re-exported here for screens).
export * from './liveInScoreService';
