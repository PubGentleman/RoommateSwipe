// saved-search-alerts (DRAFT - not deployed, no schedule). Counts NEW active listings that match each saved search since it was last
// checked and sends one push/in-app notification per search that is due. Count only, no listing details in the message.
// Frequency: notify_frequency 'instant' (every run), 'daily' (>= 24 h since last check), 'weekly' (>= 7 days).
// Auth: service-role key or CRON_SECRET. Schedule: hourly (see 11_cron_jobs.sql). Filter keys mirror services/savedSearchService.ts.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { notifyUser } from '../_shared/pushNotifications.ts';
import { verifyCronAuth, jsonResponse, errorResponse } from '../_shared/pi-utils.ts';

const DUE_MS: Record<string, number> = { instant: 0, daily: 23.5 * 3600_000, weekly: 6.9 * 86400_000 };

Deno.serve(async (req) => {
  if (!verifyCronAuth(req)) return errorResponse('Unauthorized', 401);
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const now = Date.now();
  const { data: searches, error } = await admin.from('saved_searches').select('*').eq('notify_enabled', true).limit(1000);
  if (error) return errorResponse(error.message, 500);

  let checked = 0, notified = 0;
  for (const s of searches ?? []) {
    const last = Date.parse(s.last_checked_at) || 0;
    if (now - last < (DUE_MS[s.notify_frequency] ?? DUE_MS.daily)) continue;
    checked++;
    const f = (s.filters ?? {}) as Record<string, any>;
    let q = admin.from('listings').select('id', { count: 'exact', head: true }).eq('is_active', true).gt('created_at', new Date(last).toISOString());
    if (f.city) q = q.eq('city', f.city);
    if (f.neighborhood) q = q.eq('neighborhood', f.neighborhood);
    if (f.minPrice) q = q.gte('rent', f.minPrice);
    if (f.maxPrice) q = q.lte('rent', f.maxPrice);
    if (f.minBedrooms) q = q.gte('bedrooms', f.minBedrooms);
    if (f.minBathrooms) q = q.gte('bathrooms', f.minBathrooms);
    if (Array.isArray(f.listingTypes) && f.listingTypes.length) q = q.in('listing_type', f.listingTypes);
    if (f.noFee) q = q.eq('no_fee', true);
    if (Array.isArray(f.amenities) && f.amenities.length) q = q.contains('amenities', f.amenities);
    if (f.petFriendly) q = q.contains('amenities', ['Pet Friendly']);
    const { count, error: cErr } = await q;
    if (cErr) { console.error('saved search count failed', s.id, cErr.message); continue; }
    await admin.from('saved_searches').update({ last_checked_at: new Date(now).toISOString(), new_match_count: count ?? 0 }).eq('id', s.id);
    if ((count ?? 0) > 0) {
      await notifyUser(admin, s.user_id, {
        type: 'saved_search',
        title: 'New listings match your search',
        body: `${count} new ${count === 1 ? 'listing matches' : 'listings match'} "${String(s.name).slice(0, 40)}".`,
        data: { savedSearchId: s.id },
      });
      notified++;
    }
  }
  return jsonResponse({ checked, notified });
});
