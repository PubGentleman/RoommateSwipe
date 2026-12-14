/**
 * One set of listing kind values for the app and the web (host listings audit Dec 11, Wave 1 items 1, 2 and 4).
 *
 * room_type: the phone form writes 'room' | 'shared_room' | 'entire'; the web form used to write 'private' | 'shared' | 'entire'.
 *   Canonical (written by both forms from Wave 1 on): 'room' | 'shared_room' | 'entire'. Readers accept every old spelling.
 * listing_type: DB CHECK allows only 'room' | 'entire_apartment' (migration 050). It is derived from room_type
 *   (draft 138 does the same server-side with a trigger; until it is applied the forms send it themselves).
 * property_type: the phone stores the lease kind ('lease' | 'sublet'); the web used to store the building
 *   ('apartment' | 'condo' | 'house' | 'townhouse'). Canonical: the lease kind. A building value reads as 'lease'.
 * Pure: no imports, no network.
 */
export type RoomKind = 'room' | 'shared_room' | 'entire';
export type ListingTypeValue = 'room' | 'entire_apartment';
export type LeaseKind = 'lease' | 'sublet';

const ROOM = ['room', 'private', 'private_room', 'private room', 'roommate'];
const SHARED = ['shared_room', 'shared', 'shared room'];
const ENTIRE = ['entire', 'entire_apartment', 'entire_unit', 'entire_place', 'entire place', 'entire unit', 'apartment', 'whole', 'studio'];

/** Canonical room type, or null when the value is empty/unknown. */
export function canonicalRoomType(raw: unknown): RoomKind | null {
  const r = String(raw ?? '').trim().toLowerCase();
  if (!r) return null;
  if (ROOM.includes(r)) return 'room';
  if (SHARED.includes(r)) return 'shared_room';
  if (ENTIRE.includes(r)) return 'entire';
  return null;
}

/** Room type of a listing row/object: room_type first, then listing_type. Unknown reads as 'entire' (old default). */
export function roomKindOf(l: { room_type?: unknown; roomType?: unknown; listing_type?: unknown; type?: unknown } | null | undefined): RoomKind {
  if (!l) return 'entire';
  return canonicalRoomType(l.roomType ?? l.room_type) ?? canonicalRoomType(l.listing_type) ?? canonicalRoomType(l.type) ?? 'entire';
}

/** listings.listing_type value for a room type (only the two values the DB CHECK allows). */
export function listingTypeForRoomType(raw: unknown): ListingTypeValue {
  return canonicalRoomType(raw) === 'entire' || canonicalRoomType(raw) === null ? 'entire_apartment' : 'room';
}

/** Lease kind from listings.property_type. Old web building values ('apartment', 'condo', ...) and empty read as 'lease'. */
export function leaseKindOf(raw: unknown): LeaseKind {
  return String(raw ?? '').trim().toLowerCase() === 'sublet' ? 'sublet' : 'lease';
}

/** True when a room type is a room in a shared home (private or shared room). */
export const isRoomInSharedHome = (raw: unknown): boolean => {
  const k = canonicalRoomType(raw);
  return k === 'room' || k === 'shared_room';
};
