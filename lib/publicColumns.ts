/**
 * Column-level privacy for public.users / public.profiles (migration
 * 20261202005009_restrict_pii_columns_users_profiles).
 *
 * Signed-in clients can only SELECT the columns listed in *_PUBLIC_COLUMNS from other people's rows.
 * Reading `*` (or any private column) from users or profiles is a "permission denied" error, so:
 *   - other people's rows  -> USER_PUBLIC_SELECT / PROFILE_PUBLIC_SELECT (explicit lists, never '*')
 *   - your own full row    -> fetchMyUserRow() / fetchMyProfileRow() (SECURITY DEFINER RPCs)
 * New columns are not readable until they are added to the migration grant AND to these lists.
 *
 * Names: other people's names are shown as `display_name` ("First L.", draft 16_display_name.sql; utils/displayName.ts).
 * `full_name` and `last_name` are NOT in this list (Elon's decision (5), Dec 2 2026): no last names from the API for anyone. Draft 24 (migration C) revokes
 * them from `authenticated`; until C is applied the columns are still readable by old builds, but this build never selects them.
 * Your own full name comes from fetchMyUserRow(); staff read names through admin_user_names / admin_search_users (draft 23).
 * Order: drafts 16 and 21 first (display_name, business names), this build, then draft 24 only after the gates in plan-last-name-privacy.md.
 */
import { supabase } from './supabase';

export const USER_PUBLIC_COLUMNS = [
  'id', 'role', 'display_name', 'avatar_url', 'bio', 'age', 'zodiac_sign', 'occupation',
  'location', 'neighborhood', 'city', 'state', 'onboarding_step', 'created_at', 'updated_at',
  'verification', 'license_number', 'agency_name', 'company_name', 'license_state',
  'license_verified', 'license_verification_status', 'first_name', 'response_rate',
  'preferred_neighborhoods', 'preferred_bedrooms', 'amenity_preferences',
  'nice_to_have_amenities', 'move_in_timeline', 'apartment_search_type',
  'listing_type_preference', 'host_badge', 'accept_agent_offers', 'host_avg_rating',
  'host_review_count', 'parent_company_id', 'selfie_verified', 'renter_avg_rating',
  'renter_review_count', 'account_restricted', 'public_profile_enabled', 'profile_slug',
  'profile_tagline', 'profile_stats', 'last_seen_at', 'is_online', 'notification_preferences',
  'last_active_at', 'host_type', 'zip_code', 'what_i_do', 'host_is_verified_agent',
  'agent_plan', 'identity_verified', 'adult_verified', 'brokerage_name',
] as const;

export const USER_PRIVATE_COLUMNS = [
  'birthday', 'privacy_settings', 'host_type_locked_at', 'host_type_change_requested',
  'license_document_url', 'license_verified_at', 'referred_by_code', 'type_onboarding_complete',
  'free_message_unlock_used', 'free_message_unlock_conversation_id',
  'free_message_unlock_used_at', 'selfie_verified_at', 'restricted_reason', 'referral_code',
  'referral_credits', 'host_plan', 'host_listings_included', 'host_free_boosts_remaining',
  'host_agent_verification_paid', 'identity_verified_at', 'background_check_status',
  'gender_self_description', 'status', 'premium_until', 'email',
] as const;

export const PROFILE_PUBLIC_COLUMNS = [
  'id', 'user_id', 'budget_min', 'budget_max', 'move_in_date', 'lease_duration', 'room_type',
  'looking_for', 'work_location', 'cleanliness', 'noise_tolerance', 'sleep_schedule',
  'wake_time', 'sleep_time', 'pets', 'smoking', 'drinking', 'guests', 'interests', 'photos',
  'private_bathroom', 'bathrooms', 'created_at', 'updated_at', 'active_mode',
  'has_completed_host_onboarding', 'apartment_search_type', 'listing_type_preference',
  'is_group_lead', 'pi_parsed_preferences', 'desired_roommate_count', 'desired_bedroom_count',
  'preferred_neighborhoods', 'dealbreakers', 'max_roommates',
  'search_paused', 'search_paused_at', 'pet_type', 'guest_policy', 'zip_code',
  'desired_bedrooms', 'budget_per_person_min', 'budget_per_person_max', 'preferred_trains',
  'amenity_must_haves', 'location_flexible', 'wfh', 'apartment_prefs_complete',
  'instagram_handle', 'space_photos', 'profile_note', 'host_tier', 'cover_photo_url',
  'work_hours', 'wfh_days', 'home_during_day', 'drugs_in_home',
  'zodiac_sign_selected', 'zodiac_show_opt_in', 'zodiac_count_opt_in',
  // Pets (draft 170): has pets + kinds + okay-with-pets. pet_allergy / service_animal stay private (roommate_pet_flags RPC, draft 172).
  'has_pets', 'pet_kinds', 'pets_okay',
] as const;

export const PROFILE_PRIVATE_COLUMNS = [
  'coordinates', 'ideal_roommate_text', 'pi_auto_match_enabled', 'pi_last_match_attempt',
  'search_paused_reason', 'safety_mode_enabled', 'age_range_opt_in', 'preferred_age_min',
  'preferred_age_max', 'household_gender_preference', 'gender_filter_opt_in',
] as const;

/** Attach only genders returned by the server for this viewer. Disallowed or blank genders add no field. */
export async function attachVisibleUserGenders(rows: any[]): Promise<void> {
  if (!Array.isArray(rows) || rows.length === 0) return;
  const ids = [...new Set(rows.map((r) => r?.id).filter((id): id is string => typeof id === 'string' && id.length > 0))];
  for (const row of rows) if (row && typeof row === 'object') delete row.gender;
  if (ids.length === 0 || !(await currentUserId())) return;
  const values = new Map<string, string>();
  try {
    for (let i = 0; i < ids.length; i += 500) {
      const { data, error } = await (supabase as any).rpc('get_visible_user_genders', { p_user_ids: ids.slice(i, i + 500) });
      if (error || !Array.isArray(data)) continue;
      for (const item of data) {
        if (item?.user_id && typeof item.gender === 'string' && item.gender.trim()) values.set(item.user_id, item.gender.trim());
      }
    }
  } catch {
    return;
  }
  for (const row of rows) {
    const gender = row && values.get(row.id);
    if (gender) row.gender = gender;
  }
}

export const USER_PUBLIC_SELECT = USER_PUBLIC_COLUMNS.join(', ');
export const PROFILE_PUBLIC_SELECT = PROFILE_PUBLIC_COLUMNS.join(', ');
/** `users` + embedded `profile`, public columns only. Replaces the old wildcard select. */
export const USER_WITH_PROFILE_PUBLIC_SELECT = `${USER_PUBLIC_SELECT}, profile:profiles(${PROFILE_PUBLIC_SELECT})`;

/**
 * users.gender is available to other signed-in users only through get_visible_user_genders (Dec 29 2026);
 * anon still cannot read it, and gender_self_description stays private.
 * A renter's roommate gender preference (profiles.household_gender_preference, profiles.gender_filter_opt_in) is PRIVATE since draft 89
 * (column privilege revoked from anon + authenticated). Nobody can read another person's preference from the
 * API; the roommate filter runs on the server (draft 52, SECURITY DEFINER). You read YOUR OWN preference through fetchMyProfileRow()
 * (get_my_profile), never by selecting household_gender_preference from the table. Writes (update/insert) are unchanged.
 * The host-view names below are kept for the host screens; they are now the same lists as the public ones.
 */
export const RENTER_GENDER_PREFERENCE_COLUMNS = ['household_gender_preference', 'gender_filter_opt_in'] as const;
export const PROFILE_HOST_VIEW_COLUMNS = PROFILE_PUBLIC_COLUMNS.filter(
  (c) => !(RENTER_GENDER_PREFERENCE_COLUMNS as readonly string[]).includes(c),
);
export const PROFILE_HOST_VIEW_SELECT = PROFILE_HOST_VIEW_COLUMNS.join(', ');
/** `users` + embedded `profile` as a host may see a renter: public columns (the roommate gender preference is private). */
export const USER_WITH_PROFILE_HOST_VIEW_SELECT = `${USER_PUBLIC_SELECT}, profile:profiles(${PROFILE_HOST_VIEW_SELECT})`;

/**
 * Host-side renter browse (Dec 24 2026): the host view WITHOUT gender, age, occupation, what_i_do or zodiac_sign.
 * Gender for an eligible live-in host comes only from the gated RPC live_in_host_renter_genders (draft 196).
 */
export const HOST_HIDDEN_RENTER_COLUMNS = ['gender', 'age', 'occupation', 'what_i_do', 'zodiac_sign'] as const;
/**
 * Pass 14 polish (Dec 25 2026): the embedded profiles row in host-side renter queries also drops the zodiac columns
 * (zodiac_sign_selected, zodiac_show_opt_in, zodiac_count_opt_in), which QA Pass 14 saw in the /host/browse-renters payload.
 */
export const HOST_HIDDEN_RENTER_PROFILE_COLUMNS = ['zodiac_sign_selected', 'zodiac_show_opt_in', 'zodiac_count_opt_in'] as const;
export const PROFILE_HOST_SAFE_COLUMNS = PROFILE_HOST_VIEW_COLUMNS.filter(
  (c) => !(HOST_HIDDEN_RENTER_PROFILE_COLUMNS as readonly string[]).includes(c),
);
export const PROFILE_HOST_SAFE_SELECT = PROFILE_HOST_SAFE_COLUMNS.join(', ');
/** users columns a host may read about a renter (no gender, age, occupation, what_i_do or zodiac_sign). */
export const USER_HOST_SAFE_SELECT = USER_PUBLIC_COLUMNS.filter((c) => !(HOST_HIDDEN_RENTER_COLUMNS as readonly string[]).includes(c)).join(', ');
export const USER_WITH_PROFILE_HOST_SAFE_SELECT = `${USER_HOST_SAFE_SELECT}, profile:profiles(${PROFILE_HOST_SAFE_SELECT})`;

/** The signed-in user's own full public.users row (incl. email, birthday, plan fields). */
/**
 * RPC calls are POST. In supabase-js 2.x, .maybeSingle() on POST still sends
 * Accept: application/vnd.pgrst.object+json, so 0 rows is HTTP 406 (PGRST116).
 * Ask for the JSON array and pick the first row instead.
 */
async function firstRpcRow(call: () => PromiseLike<{ data: any; error: any }>): Promise<{ data: any; error: any }> {
  const { data, error } = await call();
  if (error) return { data: null, error };
  if (Array.isArray(data)) return { data: data[0] ?? null, error: null };
  return { data: data ?? null, error: null };
}
export const fetchMyUserRow = async (): Promise<{ data: any; error: any }> => {
  if (!(await currentUserId())) return { data: null, error: null };
  return firstRpcRow(() => supabase.rpc('get_my_user') as any);
};
/** The signed-in user's own full public.profiles row. */
export const fetchMyProfileRow = async (): Promise<{ data: any; error: any }> => {
  // Pass 22: anon cannot execute get_my_profile (401). Skip the call when there is no session.
  if (!(await currentUserId())) return { data: null, error: null };
  return firstRpcRow(() => supabase.rpc('get_my_profile') as any);
};
/** Resolve a referral code to the referrer's user id without reading other people's referral_code. */
export const findReferrerId = async (code: string): Promise<string | null> => {
  const { data } = await supabase.rpc('find_referrer_id', { p_code: code });
  return (data as string | null) ?? null;
};

const currentUserId = async (): Promise<string | null> => {
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.user?.id ?? null;
  } catch {
    return null;
  }
};

/**
 * users + profiles rows for `userId`. Your own id returns the full rows (private fields included);
 * anyone else's id returns the public columns only.
 */
export async function fetchUserAndProfileRows(userId: string): Promise<{ userData: any; profileData: any }> {
  const me = await currentUserId();
  if (me && me === userId) {
    const [u, p] = await Promise.all([fetchMyUserRow(), fetchMyProfileRow()]);
    return { userData: u.data ?? null, profileData: p.data ?? null };
  }
  const [u, p] = await Promise.all([
    supabase.from('users').select(USER_PUBLIC_SELECT).eq('id', userId).maybeSingle(),
    supabase.from('profiles').select(PROFILE_PUBLIC_SELECT).eq('user_id', userId).maybeSingle(),
  ]);
  if (u.data) await attachVisibleUserGenders([u.data as any]);
  return { userData: u.data ?? null, profileData: p.data ?? null };
}

/** Your own full users row when `userId` is you, otherwise `{ data: null }` (private columns of others are never readable). */
export async function fetchOwnUserRowIfSelf(userId: string): Promise<{ data: any; error: any }> {
  const me = await currentUserId();
  if (!me || me !== userId) return { data: null, error: null };
  const r = await fetchMyUserRow();
  return { data: r.data ?? null, error: r.error ?? null };
}

/**
 * Save fields on the signed-in user's own profiles row (insert if it does not exist yet).
 *
 * Do NOT use `.upsert(..., { onConflict })` for this: Postgres needs SELECT on every column named in an
 * ON CONFLICT DO UPDATE (EXCLUDED.col), so an upsert that includes a private profiles column
 * (coordinates, ideal_roommate_text, age_range_opt_in, ...) is rejected with 42501.
 * Update first, insert when no row was updated, and retry the update if a concurrent insert won the race.
 */
export async function saveOwnProfileRow(
  fields: Record<string, any> & { user_id: string },
): Promise<{ data: { user_id: string } | null; error: any }> {
  const { user_id: userId, ...incoming } = fields;
  const rest: Record<string, any> = { ...incoming };
  delete rest.personality_answers; // Not a production column.
  const update = async () => {
    if (Object.keys(rest).length === 0) {
      return supabase.from('profiles').select('user_id').eq('user_id', userId);
    }
    return supabase.from('profiles').update(rest).eq('user_id', userId).select('user_id');
  };
  const first: any = await update();
  if (first.error) return { data: null, error: first.error };
  if (first.data && first.data.length > 0) return { data: first.data[0], error: null };
  const ins: any = await supabase.from('profiles').insert({ user_id: userId, ...rest }).select('user_id').maybeSingle();
  if (!ins.error) return { data: ins.data ?? { user_id: userId }, error: null };
  if (ins.error.code === '23505') {
    const again: any = await update();
    if (!again.error && again.data && again.data.length > 0) return { data: again.data[0], error: null };
    return { data: null, error: again.error ?? ins.error };
  }
  return { data: null, error: ins.error };
}

/**
 * Host-facing renter detail (Pass 14 polish, Dec 25 2026): another person's users + profiles rows with the host-safe columns only,
 * so age, occupation, what_i_do, zodiac and gender never come back in the API payload. Your own id still returns your full rows.
 */
export async function fetchHostSafeUserAndProfileRows(userId: string): Promise<{ userData: any; profileData: any }> {
  const me = await currentUserId();
  if (me && me === userId) {
    const [u, p] = await Promise.all([fetchMyUserRow(), fetchMyProfileRow()]);
    return { userData: u.data ?? null, profileData: p.data ?? null };
  }
  const [u, p] = await Promise.all([
    supabase.from('users').select(USER_HOST_SAFE_SELECT).eq('id', userId).maybeSingle(),
    supabase.from('profiles').select(PROFILE_HOST_SAFE_SELECT).eq('user_id', userId).maybeSingle(),
  ]);
  return { userData: u.data ?? null, profileData: p.data ?? null };
}
