/**
 * Listing inquiries that are "Contact host" threads (QA leftover, Dec 22 2026).
 * A renter's "Contact host" / "I'm Interested" can create a 1:1 `matches` row with listing_id set and no interest card.
 * /WebMyListings counts those (countListingInquiries), but Inquiries, Applications and the dashboard's Recent Activity
 * only read interest_cards, so a host with 4 such threads saw "4 inquiries" next to "No inquiries yet".
 */
import { supabase } from '../lib/supabase';

export interface HostListingContact {
  matchId: string;
  listingId: string;
  listingTitle: string;
  renterId: string;
  renter: { id: string; display_name?: string | null; avatar_url?: string | null } | null;
  createdAt: string | null;
}

export async function fetchHostListingContacts(hostId: string): Promise<HostListingContact[]> {
  if (!hostId) return [];
  const { data: listings } = await supabase.from('listings').select('id, title').eq('host_id', hostId);
  const titles = new Map<string, string>();
  for (const l of (listings || []) as any[]) titles.set(String(l.id), l.title || 'Your listing');
  if (!titles.size) return [];
  const { data: matches, error } = await supabase
    .from('matches')
    .select('id, listing_id, user_id_1, user_id_2, created_at, match_type')
    .in('listing_id', [...titles.keys()])
    .or(`user_id_1.eq.${hostId},user_id_2.eq.${hostId}`);
  if (error || !matches) return [];
  const rows = (matches as any[]).filter((m) => m.listing_id && titles.has(String(m.listing_id)));
  const renterIds = [...new Set(rows.map((m) => String(m.user_id_1 === hostId ? m.user_id_2 : m.user_id_1)).filter((id) => id && id !== hostId))];
  const users = new Map<string, any>();
  if (renterIds.length) {
    const { data } = await supabase.from('users').select('id, display_name, avatar_url').in('id', renterIds);
    for (const u of (data || []) as any[]) users.set(String(u.id), u);
  }
  // One row per renter + listing (keep the newest), so a renter who also sent a card is de-duplicated by the caller.
  const seen = new Map<string, HostListingContact>();
  for (const m of rows) {
    const renterId = String(m.user_id_1 === hostId ? m.user_id_2 : m.user_id_1);
    if (!renterId || renterId === hostId) continue;
    const key = `${m.listing_id}:${renterId}`;
    const prev = seen.get(key);
    if (prev && String(prev.createdAt || '') >= String(m.created_at || '')) continue;
    seen.set(key, {
      matchId: String(m.id),
      listingId: String(m.listing_id),
      listingTitle: titles.get(String(m.listing_id)) || 'Your listing',
      renterId,
      renter: users.get(renterId) || null,
      createdAt: m.created_at || null,
    });
  }
  return [...seen.values()].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

/** Contacts whose renter has no interest card for the same listing (cards are already listed). */
export function contactsWithoutCard<T extends { listingId: string; renterId: string }>(
  contacts: T[],
  cards: Array<{ listing_id?: string | null; sender_id?: string | null; listingId?: string | null; senderId?: string | null }>,
): T[] {
  const have = new Set(cards.map((c) => `${c.listing_id ?? c.listingId}:${c.sender_id ?? c.senderId}`));
  return contacts.filter((c) => !have.has(`${c.listingId}:${c.renterId}`));
}
