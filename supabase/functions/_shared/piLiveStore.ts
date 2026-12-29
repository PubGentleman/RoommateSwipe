/**
 * Supabase-backed PiLiveStore shared by pi-live-qa and pi-listing-breakdown.
 * Breakdown cache: public.pi_listing_breakdown_cache (draft 201, NOT applied). Until that table exists, an isolate-memory cache is used,
 * and DB cache errors are swallowed so the feature keeps working.
 */
import {
  PI_LIVE_LISTING_COLUMNS, PI_LIVE_PROFILE_COLUMNS, PI_LIVE_USAGE_FEATURE, listingIsVisible, type ListingBreakdown,
} from './piLiveCore.ts';
import type { PiLiveStore } from './piLiveHandler.ts';
import { isPiProfileCollectionActive } from './piProfileConfig.ts';
import { scrubFreeTextForPiProfile } from './piProfileFilter.ts';

const memoryCache = new Map<string, ListingBreakdown>();
const memKey = (id: string, updatedAt: string | null) => `${id}@${updatedAt ?? 'unknown'}`;

export function createSupabasePiLiveStore(supabase: any): PiLiveStore {
  return {
    async getProfile(userId) {
      const { data } = await supabase.from('profiles').select(PI_LIVE_PROFILE_COLUMNS).eq('user_id', userId).maybeSingle();
      return data ?? null;
    },
    async getListing(listingId) {
      const { data } = await supabase.from('listings').select(PI_LIVE_LISTING_COLUMNS).eq('id', listingId).maybeSingle();
      return data ?? null;
    },
    async getListingLocation(listingId) {
      // Service role only. Address is read solely so the answer can be checked for an address leak; it is never returned.
      const { data } = await supabase.from('listings').select('id, neighborhood, city, coordinates, address').eq('id', listingId).maybeSingle();
      return data ?? null;
    },
    async getSavedListings(userId, limit) {
      const { data: saved } = await supabase.from('saved_listings').select('listing_id, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(limit);
      const ids = (saved ?? []).map((s: any) => String(s.listing_id)).filter((s: string) => /^[0-9a-f-]{36}$/i.test(s));
      if (!ids.length) return [];
      const { data: rows } = await supabase.from('listings').select(PI_LIVE_LISTING_COLUMNS).in('id', ids);
      const byId = new Map<string, any>((rows ?? []).map((r: any) => [String(r.id), r]));
      return ids.map((id: string) => byId.get(id)).filter((r: any) => r && listingIsVisible(r));
    },
    async countUserCallsToday(userId, sinceIso) {
      const { count, error } = await supabase.from('pi_usage_log').select('id', { count: 'exact', head: true })
        .eq('user_id', userId).eq('feature', PI_LIVE_USAGE_FEATURE).gte('created_at', sinceIso);
      if (error) throw new Error('usage count unavailable');
      return count ?? 0;
    },
    async recordUserCall(userId, tokens, model) {
      await supabase.from('pi_usage_log').insert({ user_id: userId, feature: PI_LIVE_USAGE_FEATURE, tokens_used: tokens, model_used: model });
    },
    async getCachedBreakdown(listingId, updatedAt) {
      const mem = memoryCache.get(memKey(listingId, updatedAt));
      if (mem) return mem;
      if (!updatedAt) return null;
      try {
        const { data, error } = await supabase.from('pi_listing_breakdown_cache').select('breakdown')
          .eq('listing_id', listingId).eq('listing_updated_at', updatedAt).maybeSingle();
        if (error || !data?.breakdown) return null;
        memoryCache.set(memKey(listingId, updatedAt), data.breakdown);
        return data.breakdown as ListingBreakdown;
      } catch { return null; }
    },
    async putCachedBreakdown(listingId, updatedAt, breakdown) {
      memoryCache.set(memKey(listingId, updatedAt), breakdown);
      if (memoryCache.size > 500) memoryCache.delete(memoryCache.keys().next().value as string);
      if (!updatedAt) return;
      try {
        await supabase.from('pi_listing_breakdown_cache').upsert(
          { listing_id: listingId, listing_updated_at: updatedAt, breakdown, created_at: new Date().toISOString() },
          { onConflict: 'listing_id,listing_updated_at' },
        );
      } catch { /* table not applied yet */ }
    },
    async learningOptIn(userId) {
      if (!isPiProfileCollectionActive()) return false;
      const { data } = await supabase.from('users').select('pi_learning_enabled,pi_ai_summary_allowed').eq('id', userId).maybeSingle();
      return data?.pi_learning_enabled === true && data?.pi_ai_summary_allowed === true;
    },
    async storeLearningNote(userId, note) {
      if (!isPiProfileCollectionActive()) return;
      const scrubbed = scrubFreeTextForPiProfile(note, 400);
      if (!scrubbed) return;
      await supabase.rpc('pi_profile_enqueue', { p_user: userId, p_events: [{ type: 'pi_chat', payload: { text: scrubbed } }] });
    },
  };
}

export async function authenticatePiLive(supabase: any, req: Request): Promise<string | null> {
  const header = req.headers.get('Authorization') || '';
  const token = header.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  try {
    const { data: { user }, error } = await supabase.auth.getUser(token);
    if (error || !user) return null;
    return user.id as string;
  } catch { return null; }
}
