/**
 * "Rooms for rent" data access (draft 195: listing_rooms + listing_room_interests). Every call is a no-op (empty result)
 * while ROOMS_FOR_RENT_ENABLED is off, and tolerates the tables not existing yet (draft not applied).
 * RLS (draft 195): anyone who can see a listing can read its rooms; only the listing owner can write them.
 */
import { supabase } from '../lib/supabase';
import { ROOMS_FOR_RENT_ENABLED } from '../constants/roomsForRentFlag';
import { type ListingRoom, type RoomDraft, normalizeRoom, sortRooms, draftToRow, roomChoiceSummary } from '../utils/roomsForRent';

export const ROOMS_NOT_LIVE_TEXT = 'Rooms for rent is not switched on yet.';

const ROOM_COLS = 'id, listing_id, position, label, rent, size_sqft, notes, private_bath, available_date, photo_urls, status, rented_at';

export function isMissingRoomsTable(e: any): boolean {
  const code = String(e?.code || '');
  const msg = String(e?.message || '');
  return code === '42P01' || code === 'PGRST205' || code === 'PGRST200' || /could not find the table|relation .* does not exist|listing_room/i.test(msg) && /exist|find/i.test(msg);
}

function friendly(e: any, fallback: string): string {
  const msg = String(e?.message || '');
  if (!msg) return fallback;
  if (/row-level security|42501|permission denied/i.test(msg + ' ' + (e?.code || ''))) return 'Only the listing owner can change its rooms.';
  // Server messages from the draft 195 triggers are written for people; pass them through.
  if (/room|deposit|listing/i.test(msg) && msg.length < 220) return msg;
  return fallback;
}

export async function fetchListingRooms(listingId: string, enabled = ROOMS_FOR_RENT_ENABLED): Promise<ListingRoom[]> {
  if (!enabled || !listingId) return [];
  const { data, error } = await supabase.from('listing_rooms').select(ROOM_COLS).eq('listing_id', listingId).order('position', { ascending: true });
  if (error) { if (!isMissingRoomsTable(error)) console.warn('[rooms] load failed', error.message); return []; }
  return sortRooms((data || []).map(normalizeRoom).filter((r): r is ListingRoom => !!r));
}

export async function fetchRoomsForListings(listingIds: string[], enabled = ROOMS_FOR_RENT_ENABLED): Promise<Record<string, ListingRoom[]>> {
  const out: Record<string, ListingRoom[]> = {};
  const ids = [...new Set(listingIds.filter(Boolean))];
  if (!enabled || !ids.length) return out;
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase.from('listing_rooms').select(ROOM_COLS).in('listing_id', ids.slice(i, i + 100));
    if (error) { if (!isMissingRoomsTable(error)) console.warn('[rooms] batch load failed', error.message); return out; }
    for (const row of data || []) {
      const r = normalizeRoom(row);
      if (r) (out[r.listing_id] = out[r.listing_id] || []).push(r);
    }
  }
  for (const k of Object.keys(out)) out[k] = sortRooms(out[k]);
  return out;
}

/**
 * Save the editor's rooms for a listing (owner only, RLS). Order: delete removed rooms, park re-numbered rooms on spare
 * positions, update, then insert new ones (the server caps the number of rows at the listing's open rooms).
 * Passing [] removes every room (back to one price for the listing).
 */
export async function saveListingRooms(listingId: string, drafts: RoomDraft[], enabled = ROOMS_FOR_RENT_ENABLED): Promise<ListingRoom[]> {
  if (!enabled) throw new Error(ROOMS_NOT_LIVE_TEXT);
  if (!listingId) throw new Error('Save the listing first.');
  const { data: existingRows, error: loadErr } = await supabase.from('listing_rooms').select('id, position').eq('listing_id', listingId);
  if (loadErr) throw new Error(isMissingRoomsTable(loadErr) ? ROOMS_NOT_LIVE_TEXT : friendly(loadErr, 'Could not load rooms.'));
  const existing = new Map((existingRows || []).map((r: any) => [String(r.id), Number(r.position)]));
  const keepIds = new Set(drafts.map((d) => d.id).filter((x): x is string => !!x && existing.has(x)));
  const removeIds = [...existing.keys()].filter((id) => !keepIds.has(id));
  if (removeIds.length) {
    const { error } = await supabase.from('listing_rooms').delete().in('id', removeIds);
    if (error) throw new Error(friendly(error, 'Could not remove a room.'));
  }
  // Park rows whose position changes on 20, 19, ... so the (listing_id, position) unique key never collides mid-way.
  const moving = drafts.map((d, i) => ({ d, pos: i + 1 })).filter(({ d, pos }) => d.id && keepIds.has(d.id) && existing.get(d.id) !== pos);
  let spare = 20;
  for (const { d } of moving) {
    const { error } = await supabase.from('listing_rooms').update({ position: spare-- }).eq('id', d.id as string);
    if (error) throw new Error(friendly(error, 'Could not reorder rooms.'));
  }
  for (let i = 0; i < drafts.length; i++) {
    const d = drafts[i];
    if (!d.id || !keepIds.has(d.id)) continue;
    const row = draftToRow(d, listingId, i + 1);
    delete (row as any).listing_id;
    const { error } = await supabase.from('listing_rooms').update(row).eq('id', d.id);
    if (error) throw new Error(friendly(error, 'Could not save ' + (d.label.trim() || 'Room ' + (i + 1)) + '.'));
  }
  const inserts = drafts.map((d, i) => ({ d, i })).filter(({ d }) => !d.id || !keepIds.has(d.id));
  for (const { d, i } of inserts) {
    const { error } = await supabase.from('listing_rooms').insert(draftToRow(d, listingId, i + 1));
    if (error) throw new Error(friendly(error, 'Could not add ' + (d.label.trim() || 'Room ' + (i + 1)) + '.'));
  }
  return fetchListingRooms(listingId, enabled);
}

/** Mark one room rented / open again (owner only). Returns the updated room. */
export async function setListingRoomStatus(roomId: string, status: 'open' | 'rented', enabled = ROOMS_FOR_RENT_ENABLED): Promise<ListingRoom> {
  if (!enabled) throw new Error(ROOMS_NOT_LIVE_TEXT);
  const { data, error } = await supabase.from('listing_rooms').update({ status }).eq('id', roomId).select(ROOM_COLS).maybeSingle();
  if (error) throw new Error(isMissingRoomsTable(error) ? ROOMS_NOT_LIVE_TEXT : friendly(error, 'Could not update the room.'));
  const r = normalizeRoom(data);
  if (!r) throw new Error('Only the listing owner can change its rooms.');
  return r;
}

// ---------------------------------------------------------------- room interests

export interface RoomInterestRow { listing_id: string; room_id: string; user_id: string; group_id: string | null; created_at?: string }

/** The signed-in renter's room picks on one listing (for themselves when groupId is null, else for that group). */
export async function fetchMyRoomInterests(listingId: string, userId: string, groupId: string | null = null, enabled = ROOMS_FOR_RENT_ENABLED): Promise<string[]> {
  if (!enabled || !listingId || !userId) return [];
  let q = supabase.from('listing_room_interests').select('room_id').eq('listing_id', listingId).eq('user_id', userId);
  q = groupId ? q.eq('group_id', groupId) : q.is('group_id', null);
  const { data, error } = await q;
  if (error) { if (!isMissingRoomsTable(error)) console.warn('[rooms] my interests failed', error.message); return []; }
  return (data || []).map((r: any) => String(r.room_id));
}

/**
 * Replace the renter's room picks on a listing. roomIds = [] means "the whole listing / any room" (no rows).
 * groupId = a preformed group the renter has joined: the picks are for the group (draft 195 RLS checks membership).
 */
export async function setMyRoomInterests(args: { listingId: string; userId: string; roomIds: string[]; groupId?: string | null }, enabled = ROOMS_FOR_RENT_ENABLED): Promise<void> {
  if (!enabled) return;
  const groupId = args.groupId ?? null;
  let del = supabase.from('listing_room_interests').delete().eq('listing_id', args.listingId).eq('user_id', args.userId);
  del = groupId ? del.eq('group_id', groupId) : del.is('group_id', null);
  const { error: delErr } = await del;
  if (delErr) { if (isMissingRoomsTable(delErr)) return; throw new Error(friendly(delErr, 'Could not save your room choice.')); }
  const ids = [...new Set(args.roomIds.filter(Boolean))];
  if (!ids.length) return;
  const { error } = await supabase.from('listing_room_interests').insert(ids.map((room_id) => ({ listing_id: args.listingId, room_id, user_id: args.userId, group_id: groupId })));
  if (error) throw new Error(friendly(error, 'Could not save your room choice.'));
}

/** Host view: every room pick on the host's listings (RLS returns only rows on listings they own, plus their own rows). */
export async function fetchRoomInterestsForListings(listingIds: string[], enabled = ROOMS_FOR_RENT_ENABLED): Promise<RoomInterestRow[]> {
  const ids = [...new Set(listingIds.filter(Boolean))];
  if (!enabled || !ids.length) return [];
  const { data, error } = await supabase.from('listing_room_interests').select('listing_id, room_id, user_id, group_id, created_at').in('listing_id', ids);
  if (error) { if (!isMissingRoomsTable(error)) console.warn('[rooms] host interests failed', error.message); return []; }
  return (data || []) as RoomInterestRow[];
}

/** Per-room interest counts: distinct renters (a group counts once). */
export function roomInterestCounts(rows: RoomInterestRow[]): Record<string, number> {
  const seen: Record<string, Set<string>> = {};
  for (const r of rows) (seen[r.room_id] = seen[r.room_id] || new Set()).add(r.group_id ? 'g:' + r.group_id : 'u:' + r.user_id);
  const out: Record<string, number> = {};
  for (const k of Object.keys(seen)) out[k] = seen[k].size;
  return out;
}

/** Room ids one renter (or their group) picked on one listing. */
export function roomIdsWantedBy(rows: RoomInterestRow[], listingId: string, userId: string): string[] {
  return [...new Set(rows.filter((r) => r.listing_id === listingId && r.user_id === userId).map((r) => r.room_id))];
}

/**
 * Resolve the chosen room label (e.g. "Room B ($1,650/mo)") for a listing + participant pair.
 * Safe for both renter and host: RLS on listing_room_interests returns only the renter's own picks or picks on the host's listings.
 */
export async function fetchRoomLabelForListingUsers(
  listingId: string,
  userIds: Array<string | null | undefined>,
  enabled = ROOMS_FOR_RENT_ENABLED,
): Promise<string | null> {
  const uids = [...new Set(userIds.filter((x): x is string => !!x))];
  if (!enabled || !listingId || !uids.length) return null;
  const [rooms, interests] = await Promise.all([
    fetchListingRooms(listingId, enabled),
    fetchRoomInterestsForListings([listingId], enabled),
  ]);
  if (!rooms.length || !interests.length) return null;
  for (const uid of uids) {
    const pickedIds = roomIdsWantedBy(interests, listingId, uid);
    if (pickedIds.length) {
      const label = roomChoiceSummary(pickedIds, rooms);
      if (label) return label;
    }
  }
  return null;
}

/** Resolve room labels keyed by listing_id for a single renter's sent interest cards. */
export async function fetchMyRoomLabelsByListing(
  userId: string,
  listingIds: Array<string | null | undefined>,
  enabled = ROOMS_FOR_RENT_ENABLED,
): Promise<Record<string, string>> {
  const ids = [...new Set(listingIds.filter((x): x is string => !!x))];
  const out: Record<string, string> = {};
  if (!enabled || !userId || !ids.length) return out;
  const [roomsByListing, interests] = await Promise.all([
    fetchRoomsForListings(ids, enabled),
    fetchRoomInterestsForListings(ids, enabled),
  ]);
  for (const lid of ids) {
    const pickedIds = roomIdsWantedBy(interests, lid, userId);
    if (!pickedIds.length) continue;
    const label = roomChoiceSummary(pickedIds, roomsByListing[lid] ?? []);
    if (label) out[lid] = label;
  }
  return out;
}
