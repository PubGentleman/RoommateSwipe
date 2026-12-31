import { supabase } from '../lib/supabase';
import { listMyApartmentInquiries } from './apartmentInquiryService';

// Existing notifications written by host_respond_apartment_inquiry. Some of these types
// are also sent to hosts, so only inquiries where this user is the renter are included.
const STATUS_TYPES = [
  'apartment_tour_scheduled',
  'apartment_tour_proposed',
  'apartment_inquiry_declined',
  'apartment_inquiry_closed',
];
const PAGE = 500;

type UnreadUpdate = { id: string; inquiryId: string };
const listeners = new Set<() => void>();
let clearing: Promise<void> = Promise.resolve();

export function subscribeApartmentUpdates(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

async function unreadApartmentUpdates(userId: string): Promise<UnreadUpdate[]> {
  const notes: { id: string; data: any }[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase
      .from('notifications')
      .select('id, data')
      .eq('user_id', userId)
      .eq('read', false)
      .in('type', STATUS_TYPES)
      .order('id', { ascending: true })
      .range(offset, offset + PAGE - 1);
    if (error) throw error;
    notes.push(...((data || []) as { id: string; data: any }[]));
    if (!data || data.length < PAGE) break;
  }
  if (!notes.length) return [];
  const mine = await listMyApartmentInquiries();
  const ids = new Set(mine.rows.map((r) => String(r.id)));
  return notes
    .map((n) => ({ id: n.id, inquiryId: String(n.data?.inquiry_id || '') }))
    .filter((n) => n.inquiryId && ids.has(n.inquiryId));
}

/** Number of renter apartment items with at least one unread status change. */
export async function countApartmentUpdates(userId: string): Promise<number> {
  if (!userId) return 0;
  await clearing;
  const updates = await unreadApartmentUpdates(userId);
  return new Set(updates.map((n) => n.inquiryId)).size;
}

/** Opening My apartments marks only the status notifications that were present as read. */
export function clearApartmentUpdates(userId: string): Promise<void> {
  if (!userId) return Promise.resolve();
  const run = clearing.then(async () => {
    const updates = await unreadApartmentUpdates(userId);
    try {
      for (let i = 0; i < updates.length; i += 100) {
        const { error } = await supabase
          .from('notifications')
          .update({ read: true })
          .eq('user_id', userId)
          .in('id', updates.slice(i, i + 100).map((n) => n.id));
        if (error) throw error;
      }
    } finally {
      listeners.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
    }
  });
  clearing = run.catch(() => {});
  return run;
}
