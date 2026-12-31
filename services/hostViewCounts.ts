import { supabase } from '../lib/supabase';

/**
 * CTO-242 fix 2: one shared source for host listing view counts.
 *
 * A "view" is one row in listing_analytics_events with event_type = 'view': at most one per
 * listing, viewer and New York calendar day, never counting the host's own views. This is the
 * definition the Analytics screen (get_host_analytics) already uses.
 *
 * Read through public.get_host_listing_view_counts (own listings only). days = null means all time;
 * otherwise the last N New York calendar days including today.
 *
 * If the RPC is not deployed yet (PGRST202) or fails, callers get null and keep their previous
 * numbers, and the failure is logged.
 */
export interface HostListingViewCounts {
  listingId: string;
  views: number;
  uniqueViewers: number;
  saves: number;
  inquiries: number;
  daily: { day: string; views: number; saves: number; inquiries: number }[] | null;
  /** Window the server actually used, after applying the caller's plan. Null for all time. */
  windowDays?: number | null;
}

export const HOST_VIEW_COUNTS_MAX_IDS = 200;

let missingRpcLogged = false;

export async function fetchHostListingViewCounts(
  listingIds: string[] | null,
  days: number | null,
): Promise<Map<string, HostListingViewCounts> | null> {
  if (listingIds && listingIds.length === 0) return new Map();
  const out = new Map<string, HostListingViewCounts>();
  const chunks: (string[] | null)[] = [];
  if (listingIds) {
    const unique = Array.from(new Set(listingIds.filter(Boolean)));
    for (let i = 0; i < unique.length; i += HOST_VIEW_COUNTS_MAX_IDS) chunks.push(unique.slice(i, i + HOST_VIEW_COUNTS_MAX_IDS));
  } else {
    chunks.push(null);
  }
  try {
    for (const chunk of chunks) {
      const { data, error } = await (supabase as any).rpc('get_host_listing_view_counts', {
        p_listing_ids: chunk,
        p_days: days,
      });
      if (error) {
        const missing = error.code === 'PGRST202' || /could not find the function/i.test(String(error.message || ''));
        if (!missing || !missingRpcLogged) {
          console.warn('[HostViewCounts] get_host_listing_view_counts failed; keeping previous view counts', {
            code: error.code ?? null,
            message: error.message ?? String(error),
          });
        }
        if (missing) missingRpcLogged = true;
        return null;
      }
      if (!Array.isArray(data)) {
        console.warn('[HostViewCounts] unexpected response; keeping previous view counts');
        return null;
      }
      for (const r of data as any[]) {
        if (!r?.listing_id) continue;
        out.set(String(r.listing_id), {
          listingId: String(r.listing_id),
          views: Number(r.views) || 0,
          uniqueViewers: Number(r.unique_viewers) || 0,
          saves: Number(r.saves) || 0,
          inquiries: Number(r.inquiries) || 0,
          windowDays: r.window_days != null && Number.isFinite(Number(r.window_days)) && Number(r.window_days) > 0
            ? Number(r.window_days)
            : days != null && Array.isArray(r.daily) && r.daily.length > 0 ? r.daily.length : null,
          daily: Array.isArray(r.daily)
            ? r.daily.map((d: any) => ({
                day: String(d.day),
                views: Number(d.views) || 0,
                saves: Number(d.saves) || 0,
                inquiries: Number(d.inquiries) || 0,
              }))
            : null,
        });
      }
    }
    return out;
  } catch (e: any) {
    console.warn('[HostViewCounts] get_host_listing_view_counts threw; keeping previous view counts', e?.message || e);
    return null;
  }
}
