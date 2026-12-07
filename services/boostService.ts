import { supabase } from '../lib/supabase';

export async function getActiveBoost(userId: string) {
  if (!userId) return null;

  const { data } = await supabase
    .from('boosts')
    .select('id, user_id, type, is_active, expires_at, created_at, listing_id, includes_top_picks')
    .eq('user_id', userId)
    .eq('is_active', true)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .single();

  return data;
}

/**
 * Profile boosts are off (renter payments off, Errol Dec 7 2026). Client writes to public.boosts are revoked
 * by draft 73, so this can no longer self-grant a boost. Kept so old imports compile.
 */
export async function activateBoost(_userId: string, _durationHours: number): Promise<never> {
  throw new Error('Profile boosts are coming soon.');
}

export async function deactivateExpiredBoosts(userId: string) {
  if (!userId) return;

  await supabase
    .from('boosts')
    .update({ is_active: false })
    .eq('user_id', userId)
    .eq('is_active', true)
    .lt('expires_at', new Date().toISOString());
}
