import { supabase } from './supabase';

/**
 * Starter profiles row created at sign-up (e-mail register() and first social sign-in).
 * Cleanliness and noise tolerance are NOT pre-filled any more (Errol, Dec 2 2026): a 3 the user never chose looked like an answer.
 * Both columns are nullable in the schema (001_schema.sql). If the live table ever rejects the insert as NOT NULL (23502), we retry once with the
 * previous payload so sign-up can never break because of this change.
 */
export const STARTER_PROFILE_BASE = {
  budget_min: 0,
  budget_max: 0,
  sleep_schedule: 'flexible',
  smoking: 'no',
  pets: 'no_pets',
  drinking: 'sometimes',
  guests: 'sometimes',
} as const;

export const LEGACY_STARTER_SCALES = { cleanliness: 3, noise_tolerance: 3 } as const;

export async function upsertStarterProfile(userId: string): Promise<{ error: any; usedLegacyDefaults: boolean }> {
  const opts = { onConflict: 'user_id', ignoreDuplicates: true } as const;
  const first: any = await supabase.from('profiles').upsert({ user_id: userId, ...STARTER_PROFILE_BASE }, opts);
  if (!first?.error) return { error: null, usedLegacyDefaults: false };
  if (first.error?.code !== '23502') return { error: first.error, usedLegacyDefaults: false };
  const retry: any = await supabase.from('profiles').upsert({ user_id: userId, ...STARTER_PROFILE_BASE, ...LEGACY_STARTER_SCALES }, opts);
  return { error: retry?.error ?? null, usedLegacyDefaults: true };
}
