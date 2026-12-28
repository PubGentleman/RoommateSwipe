/**
 * Batched public host lookup for property card host rows (Dec 27 2026).
 * Reads PUBLIC users columns only (CARD_HOST_PUBLIC_SELECT): name, avatar, host type, verification, host rating.
 * Never email, phone, income, credit, age or occupation.
 */
import { supabase } from '../lib/supabase';
import { CARD_HOST_PUBLIC_SELECT, cardHostFromRow, type CardHostIdentity } from '../utils/cardHostIdentity';

export async function fetchListingHostPreviews(
  rows: Array<{ host_id?: string | null; host_profile_id?: string | null; host_name?: string | null; average_rating?: number | null; review_count?: number | null }>,
): Promise<Record<string, CardHostIdentity>> {
  const out: Record<string, CardHostIdentity> = {};
  const ids = Array.from(new Set(rows.map((r) => r.host_profile_id || r.host_id).filter((x): x is string => !!x)));
  const users = new Map<string, any>();
  // Option H1 browse-before-signup: anon has no SELECT on users, so signed-out visitors skip this lookup
  // (avoids a 401 in the console) and the host row falls back to the listing's public host_name.
  let signedIn = false;
  try { signedIn = !!(await supabase.auth.getSession())?.data?.session?.user?.id; } catch { signedIn = false; }
  if (ids.length && signedIn) {
    try {
      const { data } = await supabase.from('users').select(CARD_HOST_PUBLIC_SELECT).in('id', ids);
      (data || []).forEach((u: any) => users.set(String(u.id), u));
    } catch { /* host row falls back to the listing's host_name */ }
  }
  for (const r of rows) {
    const hid = r.host_profile_id || r.host_id;
    if (!hid) continue;
    const host = cardHostFromRow(users.get(String(hid)) ?? null, r);
    if (host) out[String(hid)] = host;
  }
  return out;
}

export function hostKeyOf(r: { host_id?: string | null; host_profile_id?: string | null; hostId?: string | null; hostProfileId?: string | null }): string | null {
  return r.host_profile_id || r.hostProfileId || r.host_id || r.hostId || null;
}
