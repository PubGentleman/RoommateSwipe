import { stripLockedUserColumns, SUBSCRIPTION_READ_COLUMNS } from '../lib/lockedColumns';
import { avatarForPhotos } from '../utils/avatar';
import { supabase } from '../lib/supabase';
import {
  PROFILE_PHOTOS_BUCKET, LICENSE_DOCUMENTS_BUCKET, PROFILE_PHOTO_MAX_BYTES, PROFILE_PHOTO_MIME_TYPES,
  LICENSE_DOC_MIME_TYPES, resolveUploadType, safeFileName,
} from '../lib/storageBuckets';
import { withGenderOptIn } from '../utils/genderPreferenceOptIn';
import { fetchMyUserRow, fetchMyProfileRow, fetchUserAndProfileRows, saveOwnProfileRow } from '../lib/publicColumns';
import { withRetry } from '../utils/retry';
import { MIN_PROFILE_PHOTOS } from '../utils/firstProfileWizard';
import { createErrorHandler, logError } from '../utils/errorLogger';
import { stripMatchingGapsColumns } from '../constants/matchingGapsFlags';

export interface ProfileData {
  budget_min?: number;
  budget_max?: number | null;
  move_in_date?: string | null;
  lease_duration?: string;
  /** Matching gaps (draft 193): "No limit" budget and lease flexibility. Stripped while MATCHING_GAPS_ENABLED is off. */
  budget_no_limit?: boolean;
  lease_flexible?: boolean | null;
  room_type?: string;
  looking_for?: string;
  work_location?: string;
  cleanliness?: number;
  noise_tolerance?: number;
  sleep_schedule?: string;
  wake_time?: string;
  sleep_time?: string;
  pets?: string;
  /** Pets (draft 170). */
  has_pets?: boolean | null;
  pet_kinds?: string[] | null;
  pets_okay?: 'yes' | 'no' | 'depends' | null;
  pet_allergy?: boolean | null;
  has_service_animal?: boolean | null;
  pets_needs_review?: boolean;
  smoking?: boolean;
  drinking?: string;
  guests?: string;
  interests?: string[];
  photos?: string[];
  private_bathroom?: boolean;
  bathrooms?: number;
  coordinates?: { lat: number; lng: number };
  profile_note?: string | null;
  profile_note_updated_at?: string | null;
  preferred_neighborhoods?: string[];
  preferred_trains?: string[];
  zip_code?: string;
  ideal_roommate_text?: string;
  pi_parsed_preferences?: Record<string, any>;
  desired_roommate_count?: number;
  desired_bedroom_count?: number;
  household_gender_preference?: 'any' | 'male_only' | 'female_only' | 'same_gender' | 'nonbinary_only' | 'women_and_nonbinary';
  gender_filter_opt_in?: boolean;
  pi_auto_match_enabled?: boolean;
  listing_type_preference?: 'room' | 'entire_apartment' | 'any';
  apartment_search_type?: 'solo' | 'with_partner' | 'with_roommates' | 'have_group' | null;
  cover_photo_url?: string | null;
}

export interface UserData {
  full_name?: string;
  first_name?: string;
  last_name?: string;
  avatar_url?: string;
  bio?: string;
  age?: number;
  birthday?: string;
  zodiac_sign?: string;
  gender?: string;
  occupation?: string;
  location?: string;
  neighborhood?: string;
  zip_code?: string;
  city?: string;
  state?: string;
  onboarding_step?: string;
  role?: string;
}

export async function getMyProfile(userId: string) {
  if (!userId) return null;

  // Own rows: full row (incl. private columns) through the get_my_* RPCs.
  const { data: userData } = await fetchMyUserRow();
  const { data: profileData } = await fetchMyProfileRow();

  const { data: subscription } = await supabase
    .from('subscriptions')
    .select(SUBSCRIPTION_READ_COLUMNS)
    .eq('user_id', userId)
    .maybeSingle();

  return { user: userData, profile: profileData, subscription };
}

export async function getUserProfile(userId: string) {
  // Someone else's rows come back with public columns only; your own id returns the full rows.
  const { userData, profileData } = await fetchUserAndProfileRows(userId);
  return { user: userData, profile: profileData };
}

export async function updateUser(userId: string, updates: UserData) {
  if (!userId) throw new Error('Not authenticated');

  const { error } = await supabase
    .from('users')
    .update(stripLockedUserColumns(updates as Record<string, any>))
    .eq('id', userId)
    .select('id')
    .single();

  if (error) throw error;
  // Return the full own row (private columns are only readable through the RPC).
  const { data } = await fetchMyUserRow();
  return data;
}

export async function updateProfile(userId: string, updates: ProfileData) {
  if (!userId) throw new Error('Not authenticated');

  // At least ONE photo (Errol, Dec 2 2026; was 3, which silently dropped 1-2 uploaded photos on save).
  if (updates.photos && Array.isArray(updates.photos) && updates.photos.length < MIN_PROFILE_PHOTOS) {
    throw new Error('Add at least one photo to save your profile');
  }

  const { data: result, error } = await withRetry(() =>
    saveOwnProfileRow(stripMatchingGapsColumns({ user_id: userId, ...withGenderOptIn(updates), updated_at: new Date().toISOString() }, 'profile'))
  );

  if (error) {
    logError(error, { service: 'profileService', method: 'saveProfile' });
    throw error;
  }

  // Keep users.avatar_url (host profile, chat, headers) in sync with the main profile photo (Dec 14 2026).
  const syncedAvatar = Array.isArray(updates.photos) ? avatarForPhotos(updates.photos) : undefined;
  if (syncedAvatar) {
    const { error: avErr } = await supabase.from('users').update({ avatar_url: syncedAvatar }).eq('id', userId);
    if (avErr) logError(avErr, { service: 'profileService', method: 'syncAvatarUrl' });
  }

  if (
    updates.ideal_roommate_text &&
    updates.ideal_roommate_text.trim().length > 20
  ) {
    triggerPiParsing(updates.ideal_roommate_text).catch(createErrorHandler('profileService', 'triggerPiParsing'));
  }

  const matchingFieldsChanged = hasMatchingFieldChanges(updates);
  if (matchingFieldsChanged) {
    triggerPiCacheInvalidation(userId).catch(createErrorHandler('profileService', 'triggerPiCacheInvalidation'));
  }

  // Return the full own row (private columns are only readable through the RPC).
  const { data: fullRow } = await fetchMyProfileRow();
  return fullRow ?? result;
}

const MATCHING_FIELDS: (keyof ProfileData)[] = [
  'budget_min', 'budget_max', 'budget_no_limit', 'move_in_date', 'lease_duration', 'lease_flexible', 'cleanliness', 'noise_tolerance',
  'sleep_schedule', 'pets', 'has_pets', 'pet_kinds', 'pets_okay', 'pet_allergy', 'has_service_animal', 'smoking', 'drinking', 'guests',
  'interests', 'preferred_neighborhoods', 'zip_code',
  'coordinates', 'ideal_roommate_text',
  'desired_roommate_count', 'desired_bedroom_count',
  'household_gender_preference', 'gender_filter_opt_in', 'pi_auto_match_enabled',
];

function hasMatchingFieldChanges(updates: ProfileData): boolean {
  return MATCHING_FIELDS.some((field) => updates[field] !== undefined);
}

async function triggerPiParsing(text: string): Promise<void> {
  try {
    const { parseIdealRoommateText } = await import('./piMatchingService');
    await parseIdealRoommateText(text);
  } catch {
  }
}

async function triggerPiCacheInvalidation(userId: string): Promise<void> {
  try {
    const { invalidateAllCachesForUser } = await import('./piMatchingService');
    await invalidateAllCachesForUser(userId);
  } catch {
  }
}

/** Bytes of a Blob: blob.arrayBuffer() where available, otherwise FileReader / Response (older native runtimes). */
async function readBlobBytes(blob: Blob): Promise<ArrayBuffer> {
  if (typeof (blob as any).arrayBuffer === 'function') return await (blob as any).arrayBuffer();
  if (typeof FileReader !== 'undefined') {
    return await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error || new Error('Could not read photo'));
      reader.readAsArrayBuffer(blob);
    });
  }
  return await new Response(blob).arrayBuffer();
}

export async function uploadProfilePhoto(userId: string, uri: string, fileName: string) {
  if (!userId) throw new Error('Not authenticated');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  let response: Response;
  try {
    response = await fetch(uri, { signal: controller.signal });
    clearTimeout(timeout);
  } catch {
    clearTimeout(timeout);
    throw new Error('Image fetch timed out');
  }
  // Read the raw bytes. On native, a React Native Blob uploaded through supabase-js lands in Storage as a 0-byte file,
  // so the upload body is an ArrayBuffer (same approach as the license upload and chat attachments).
  let blobType = '';
  let bytes: ArrayBuffer;
  if (typeof (response as any).arrayBuffer === 'function') {
    bytes = await response.arrayBuffer();
  } else {
    const blob = await response.blob();
    blobType = blob.type;
    bytes = await readBlobBytes(blob);
  }
  if (bytes.byteLength === 0) throw new Error('That photo could not be read. Please choose it again.');
  if (bytes.byteLength > PROFILE_PHOTO_MAX_BYTES) throw new Error('That photo is too large. Please choose one under 10 MB.');
  const type = resolveUploadType(blobType || response.headers?.get?.('content-type') || '', fileName || uri, PROFILE_PHOTO_MIME_TYPES);
  if (!type) throw new Error('Please choose a JPEG, PNG, WebP or HEIC photo.');
  // Always <auth.uid()>/<unique>.<ext>: the storage policy only lets you write inside your own folder.
  const base = safeFileName(fileName, 'photo').replace(/\.[A-Za-z0-9]+$/, '') || 'photo';
  const filePath = `${userId}/${Date.now()}_${base}.${type.ext}`;

  const { error: uploadError } = await supabase.storage
    .from(PROFILE_PHOTOS_BUCKET)
    .upload(filePath, bytes, { upsert: true, contentType: type.contentType });

  if (uploadError) throw uploadError;

  const { data: urlData } = supabase.storage
    .from(PROFILE_PHOTOS_BUCKET)
    .getPublicUrl(filePath);

  return urlData.publicUrl;
}

/**
 * Agent license documents are private: they go to the `license-documents` bucket (owner-only policies,
 * reviewers read them with the service role). Returns the storage PATH (not a public URL).
 */
export async function uploadAgentLicenseDocument(userId: string, file: Blob, fileName: string) {
  if (!userId) throw new Error('Not authenticated');
  if (file.size > PROFILE_PHOTO_MAX_BYTES) throw new Error('That file is too large. Please choose one under 10 MB.');
  const type = resolveUploadType(file.type, fileName, LICENSE_DOC_MIME_TYPES);
  if (!type) throw new Error('Please upload an image or a PDF.');
  const filePath = `${userId}/license.${type.ext}`;
  const { error: uploadError } = await supabase.storage
    .from(LICENSE_DOCUMENTS_BUCKET)
    .upload(filePath, file, { upsert: true, contentType: type.contentType });
  if (uploadError) throw uploadError;
  return filePath;
}

export async function deleteProfilePhoto(userId: string, photoUrl: string) {
  if (!userId) throw new Error('Not authenticated');

  const path = photoUrl.split(`${PROFILE_PHOTOS_BUCKET}/`)[1]?.split('?')[0];
  // Only ever delete inside the caller's own folder.
  if (path && path.startsWith(`${userId}/`)) {
    await supabase.storage.from(PROFILE_PHOTOS_BUCKET).remove([path]);
  }
}

export async function recordProfileView(userId: string, viewedUserId: string) {
  if (!userId || userId === viewedUserId) return;

  await supabase
    .from('profile_views')
    .insert({ viewer_id: userId, viewed_id: viewedUserId });
}

export async function getProfileViews(userId: string) {
  if (!userId) return [];

  const { data } = await supabase
    .from('profile_views')
    .select('*, viewer:users!viewer_id(id, display_name, avatar_url)')
    .eq('viewed_id', userId)
    .order('created_at', { ascending: false })
    .limit(50);

  return data || [];
}
