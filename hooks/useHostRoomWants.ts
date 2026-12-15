/**
 * Host inquiries: which room(s) each renter wants (Rooms for rent, draft 195). Reads the room rows and the room picks on the
 * host's own listings (RLS returns only those). Off / empty when ROOMS_FOR_RENT_ENABLED is off or the draft isn't applied.
 */
import { useEffect, useMemo, useState } from 'react';
import { ROOMS_FOR_RENT_ENABLED } from '../constants/roomsForRentFlag';
import { fetchRoomsForListings, fetchRoomInterestsForListings, type RoomInterestRow } from '../services/listingRoomsService';
import { wantedRoomsText, type ListingRoom } from '../utils/roomsForRent';

export function useHostRoomWants(listingIds: Array<string | null | undefined>) {
  const key = [...new Set(listingIds.filter((x): x is string => !!x))].sort().join(',');
  const [rooms, setRooms] = useState<Record<string, ListingRoom[]>>({});
  const [rows, setRows] = useState<RoomInterestRow[]>([]);
  useEffect(() => {
    if (!ROOMS_FOR_RENT_ENABLED || !key) return;
    let cancelled = false;
    const ids = key.split(',');
    Promise.all([fetchRoomsForListings(ids), fetchRoomInterestsForListings(ids)])
      .then(([r, i]) => { if (!cancelled) { setRooms(r); setRows(i); } })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [key]);
  return useMemo(() => ({
    /** "Wants: Back bedroom ($1,100)" (plus " · for their group") or null = whole listing / no rooms. */
    wantsText(listingId: string | null | undefined, userId: string | null | undefined): string | null {
      if (!listingId || !userId) return null;
      const mine = rows.filter((r) => r.listing_id === listingId && r.user_id === userId);
      if (!mine.length) return null;
      const text = wantedRoomsText([...new Set(mine.map((r) => r.room_id))], rooms[listingId] ?? []);
      if (!text) return null;
      return mine.some((r) => r.group_id) ? text + ' · for their group' : text;
    },
  }), [rooms, rows]);
}
