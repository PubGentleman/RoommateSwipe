import { supabase } from '../lib/supabase';

/**
 * Ask the non-AI edge function listing-walkscore to save Walk Score / Transit Score for a listing the caller hosts.
 * Fire-and-forget: never blocks or fails a listing save. The function itself skips the Walk Score call when the listing
 * already has scores for its current address (cache), so calling it on every save is cheap.
 */
export function requestListingWalkScore(listingId: string | null | undefined): void {
  if (!listingId) return;
  try {
    void supabase.functions
      .invoke('listing-walkscore', { body: { listingId } })
      .then(({ data, error }: any) => {
        if (error) console.warn('[listing-walkscore] request failed', error?.message || error);
        else if (data?.keySet === false) console.warn('[listing-walkscore] Walk Score key not set');
      })
      .catch(() => {});
  } catch { /* ignore */ }
}

const LOCATION_FIELDS = ['address', 'city', 'state', 'zip_code', 'coordinates'];

/** True when an update touches the listing's location (so its scores may need refreshing). */
export function updateTouchesLocation(updates: Record<string, unknown> | null | undefined): boolean {
  if (!updates) return false;
  return LOCATION_FIELDS.some((k) => Object.prototype.hasOwnProperty.call(updates, k));
}
