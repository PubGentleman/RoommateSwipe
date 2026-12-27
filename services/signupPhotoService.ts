// Sign-up writes that used to fail silently.
//
// Before: SignUpFlow ran `users.update({ avatar_url, photos })` and `users.update({ city, state, neighborhood, borough, lat, lng, ... })`.
// public.users has NO `photos`, `borough`, `lat` or `lng` column, and PostgREST rejects an UPDATE naming an unknown column as a whole,
// so the sign-up photo and the chosen city/state/neighborhood were never saved (the error was swallowed).
// Where each value really lives:
//   avatar_url                                   users.avatar_url   (the account picture, public bucket today)
//   photos (renter profile photos, first = main)  profiles.photos    (what the swipe cards and the profile screen read)
//   city / state / neighborhood                   users.city, users.state, users.neighborhood
//   lat / lng                                     profiles.coordinates {lat, lng}   (renters only; a host's coordinates live on the listing)
//   apartment_search_type, listing_type_preference  users and profiles (both have them)
// `borough` has no column anywhere; it is dropped.
import { supabase } from '../lib/supabase';
import { saveOwnProfileRow } from '../lib/publicColumns';

export interface SignupLocationState {
  city?: string;
  locationState?: string;
  locationNeighborhood?: string;
  locationLat?: number;
  locationLng?: number;
  accountType?: string;
  renterIntent?: string | null;
  renterListingPref?: string | null;
  renterHousehold?: number | null;
}

/** Fields for `users.update(...)`: only columns that exist. */
export function buildSignupUserUpdates(s: SignupLocationState): Record<string, any> {
  const u: Record<string, any> = {};
  if (s.city) {
    u.city = s.city;
    if (s.locationState) u.state = s.locationState;
    if (s.locationNeighborhood) u.neighborhood = s.locationNeighborhood;
  }
  if (s.accountType === 'renter' && s.renterIntent) {
    u.apartment_search_type = s.renterIntent;
    if (s.renterListingPref) u.listing_type_preference = s.renterListingPref;
  }
  return u;
}

/** Fields for the renter's `profiles` row. */
export function buildSignupProfileUpdates(s: SignupLocationState): Record<string, any> {
  const p: Record<string, any> = {};
  if (s.accountType !== 'renter') return p;
  if (s.renterIntent) {
    p.apartment_search_type = s.renterIntent;
    if (s.renterListingPref) p.listing_type_preference = s.renterListingPref;
  }
  if (typeof s.locationLat === 'number' && typeof s.locationLng === 'number' && Number.isFinite(s.locationLat) && Number.isFinite(s.locationLng)) {
    p.coordinates = { lat: s.locationLat, lng: s.locationLng };
  }
  return p;
}

/** Save the sign-up choices (location, search intent). Never throws; returns the first error message for logging. */
export async function saveSignupChoices(userId: string, s: SignupLocationState): Promise<string | null> {
  let firstError: string | null = null;
  const userUpdates = buildSignupUserUpdates(s);
  if (Object.keys(userUpdates).length > 0) {
    const { error } = await supabase.from('users').update(userUpdates).eq('id', userId);
    if (error) firstError = error.message;
  }
  const profileUpdates = buildSignupProfileUpdates(s);
  if (Object.keys(profileUpdates).length > 0) {
    const { error } = await saveOwnProfileRow({ user_id: userId, ...profileUpdates });
    if (error && !firstError) firstError = error.message;
  }
  return firstError;
}

/** Save the sign-up photo: the account avatar for everyone, plus the first profile photo for renters. */
export async function saveSignupPhoto(userId: string, photoUrl: string, isRenter: boolean): Promise<string | null> {
  let firstError: string | null = null;
  const { error } = await supabase.from('users').update({ avatar_url: photoUrl }).eq('id', userId);
  if (error) firstError = error.message;
  if (isRenter) {
    const r = await saveOwnProfileRow({ user_id: userId, photos: [photoUrl] });
    if (r.error && !firstError) firstError = r.error.message;
  }
  return firstError;
}
