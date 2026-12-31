import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const PENDING_SOCIAL_SIGNUP_KEY = 'rhome.pending_social_signup';
export const PENDING_SOCIAL_SIGNUP_TTL_MS = 15 * 60 * 1000;
export const NEW_SOCIAL_ACCOUNT_WINDOW_MS = 10 * 60 * 1000;

export interface PendingSocialSignupChoice {
  role: 'renter' | 'host';
  renterIntent?: string | null;
  renterListingPref?: string | null;
  renterBedrooms?: number | null;
}

export interface PendingSocialSignupRecord extends PendingSocialSignupChoice {
  savedAt: number;
}

let memPending: PendingSocialSignupRecord | null = null;

function sanitizeChoice(input: PendingSocialSignupChoice): PendingSocialSignupChoice {
  const role: 'renter' | 'host' = input.role === 'host' ? 'host' : 'renter';
  if (role === 'host') {
    return { role: 'host' };
  }
  const renterIntent = typeof input.renterIntent === 'string' && input.renterIntent.trim()
    ? input.renterIntent.trim()
    : null;
  const renterListingPref = typeof input.renterListingPref === 'string' && input.renterListingPref.trim()
    ? input.renterListingPref.trim()
    : null;
  const renterBedrooms = typeof input.renterBedrooms === 'number' && Number.isFinite(input.renterBedrooms) && input.renterBedrooms >= 1
    ? Math.floor(input.renterBedrooms)
    : null;
  return { role: 'renter', renterIntent, renterListingPref, renterBedrooms };
}

export async function savePendingSocialSignup(
  choice: PendingSocialSignupChoice,
  now: number = Date.now(),
): Promise<void> {
  const record: PendingSocialSignupRecord = { ...sanitizeChoice(choice), savedAt: now };
  memPending = record;
  const raw = JSON.stringify(record);
  try {
    if (Platform.OS === 'web' && typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(PENDING_SOCIAL_SIGNUP_KEY, raw);
    } else {
      await AsyncStorage.setItem(PENDING_SOCIAL_SIGNUP_KEY, raw);
    }
  } catch { /* in-memory fallback already populated */ }
}

export async function clearPendingSocialSignup(): Promise<void> {
  memPending = null;
  try {
    if (Platform.OS === 'web' && typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(PENDING_SOCIAL_SIGNUP_KEY);
    } else {
      await AsyncStorage.removeItem(PENDING_SOCIAL_SIGNUP_KEY);
    }
  } catch { /* ignore */ }
}

export async function consumePendingSocialSignup(
  now: number = Date.now(),
): Promise<PendingSocialSignupChoice | null> {
  let raw: string | null = null;
  try {
    if (Platform.OS === 'web' && typeof sessionStorage !== 'undefined') {
      raw = sessionStorage.getItem(PENDING_SOCIAL_SIGNUP_KEY);
    } else {
      raw = await AsyncStorage.getItem(PENDING_SOCIAL_SIGNUP_KEY);
    }
  } catch { /* fall back to memory */ }

  let record: PendingSocialSignupRecord | null = memPending;
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && typeof parsed.savedAt === 'number') {
        record = parsed as PendingSocialSignupRecord;
      }
    } catch { /* ignore malformed */ }
  }

  await clearPendingSocialSignup();

  if (!record) return null;
  if (now - record.savedAt > PENDING_SOCIAL_SIGNUP_TTL_MS || record.savedAt > now + 60_000) {
    return null;
  }
  return sanitizeChoice(record);
}

/**
 * Guard so an existing account that taps "Sign up with Google/Apple" never has its
 * role or renter intent overwritten. Returns true only for a brand-new social sign-up.
 */
export function isNewSocialAccount(params: {
  userData: {
    onboarding_step?: string | null;
    onboarding_completed?: boolean | null;
    host_type?: string | null;
    role?: string | null;
    apartment_search_type?: string | null;
  };
  sessionUser?: {
    created_at?: string | null;
    last_sign_in_at?: string | null;
  } | null;
  hadProfileBefore: boolean;
  wasJustCreated: boolean;
  now?: number;
}): boolean {
  const { userData, sessionUser, hadProfileBefore, wasJustCreated } = params;
  const now = params.now ?? Date.now();

  if (userData.onboarding_completed) return false;
  if (userData.host_type) return false;
  if (userData.role && userData.role !== 'renter') return false;
  if (userData.onboarding_step && userData.onboarding_step !== 'profile') return false;
  if (hadProfileBefore && !wasJustCreated) return false;

  const createdMs = sessionUser?.created_at ? Date.parse(sessionUser.created_at) : NaN;
  if (Number.isFinite(createdMs)) {
    if (now - createdMs > NEW_SOCIAL_ACCOUNT_WINDOW_MS) return false;
    const lastSignInMs = sessionUser?.last_sign_in_at ? Date.parse(sessionUser.last_sign_in_at) : NaN;
    if (Number.isFinite(lastSignInMs) && lastSignInMs - createdMs > NEW_SOCIAL_ACCOUNT_WINDOW_MS) {
      return false;
    }
  } else if (!wasJustCreated) {
    return false;
  }

  return true;
}
