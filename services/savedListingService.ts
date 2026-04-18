import { supabase } from '../lib/supabase';

export async function getSavedListingIds(userId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('saved_listings')
    .select('listing_id')
    .eq('user_id', userId);

  if (error) throw error;
  return (data || []).map((r: any) => String(r.listing_id));
}

export async function saveListing(userId: string, listingId: string): Promise<void> {
  const { error } = await supabase
    .from('saved_listings')
    .upsert(
      { user_id: userId, listing_id: listingId },
      { onConflict: 'user_id,listing_id', ignoreDuplicates: true }
    );
  if (error) throw error;
}

export async function unsaveListing(userId: string, listingId: string): Promise<void> {
  const { error } = await supabase
    .from('saved_listings')
    .delete()
    .eq('user_id', userId)
    .eq('listing_id', listingId);
  if (error) throw error;
}
