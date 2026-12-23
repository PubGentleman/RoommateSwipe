/**
 * Host "Rooms for rent" panel on a listing (web + phone host listing detail): each room's price, date and status, how many
 * renters want it (host analytics), and Mark rented / Mark open again. Marking a room rented lowers the listing's open
 * rooms (draft 195 trigger -> listings.open_rooms_count); when the last open room is rented the host is asked whether to
 * mark the whole listing rented. Renders nothing when the listing has no room rows.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { Btn, Hint, type Palette } from '../wholeApartment/ui';
import { type ListingRoom, roomName, roomMetaText, roomsOpenText, openRooms } from '../../utils/roomsForRent';
import { fetchListingRooms, fetchRoomInterestsForListings, roomInterestCounts, setListingRoomStatus } from '../../services/listingRoomsService';

const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');

export default function RoomsManager({ p, listingId, onEditRooms, onMarkListingRented, onChanged, testIDPrefix = 'host-rooms', containerStyle }: {
  p: Palette;
  listingId: string;
  onEditRooms?: () => void;
  /** Called when the host confirms "mark the whole listing rented" after the last room. */
  onMarkListingRented?: () => Promise<void> | void;
  onChanged?: (rooms: ListingRoom[]) => void;
  testIDPrefix?: string;
  /** Style of the outer box (e.g. a card), applied only when there are rooms to show. */
  containerStyle?: any;
}) {
  const [rooms, setRooms] = useState<ListingRoom[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [askListing, setAskListing] = useState(false);

  const load = useCallback(async () => {
    const [rs, ints] = await Promise.all([fetchListingRooms(listingId), fetchRoomInterestsForListings([listingId])]);
    setRooms(rs);
    setCounts(roomInterestCounts(ints));
  }, [listingId]);
  useEffect(() => { load().catch(() => setRooms([])); }, [load]);

  if (rooms === null) return null;
  if (!rooms.length) return null;

  const setStatus = async (r: ListingRoom, status: 'open' | 'rented') => {
    setBusyId(r.id); setError(null);
    try {
      const updated = await setListingRoomStatus(r.id, status);
      const next = rooms.map((x) => (x.id === r.id ? updated : x));
      setRooms(next);
      onChanged?.(next);
      if (status === 'rented' && openRooms(next).length === 0 && onMarkListingRented) setAskListing(true);
    } catch (e: any) {
      setError(e?.message || 'Could not update the room.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View testID={testIDPrefix} style={[{ gap: 10 }, containerStyle]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <Text style={{ color: p.ink, fontWeight: '800', fontSize: 16 }}>Rooms for rent</Text>
        {onEditRooms ? <Btn p={p} small kind="outline" label="Edit rooms" onPress={onEditRooms} testID={testIDPrefix + '-edit'} /> : null}
      </View>
      <Hint p={p}>{roomsOpenText(rooms)}. Marking a room rented takes it out of matching; the listing stays live for the other rooms.</Hint>
      {rooms.map((r) => {
        const n = counts[r.id] ?? 0;
        const rented = r.status === 'rented';
        return (
          <View key={r.id} testID={testIDPrefix + '-' + r.position} style={{ borderWidth: 1, borderColor: p.line, borderRadius: 12, padding: 12, gap: 6, backgroundColor: p.card }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 }}>
                <Text style={{ color: p.ink, fontWeight: '800', flexShrink: 1 }} numberOfLines={1}>{roomName(r)}</Text>
                {rented ? (
                  <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: p.bg, borderWidth: 1, borderColor: p.line }}>
                    <Text style={{ color: p.muted, fontSize: 11, fontWeight: '700' }}>Rented</Text>
                  </View>
                ) : null}
              </View>
              <Text style={{ color: rented ? p.muted : p.ink, fontWeight: '800', textDecorationLine: rented ? 'line-through' : 'none' }}>{money(r.rent)}/mo</Text>
            </View>
            <Text style={{ color: p.ink2, fontSize: 13 }}>{roomMetaText(r)}</Text>
            <Text testID={testIDPrefix + '-' + r.position + '-interest'} style={{ color: n ? p.ink : p.muted, fontSize: 13, fontWeight: n ? '700' : '400' }}>
              {n ? n + (n === 1 ? ' renter wants this room' : ' renters want this room') : 'No room-specific interest yet'}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn p={p} small kind={rented ? 'outline' : 'primary'} label={rented ? 'Mark open again' : 'Mark rented'} busy={busyId === r.id}
                onPress={() => setStatus(r, rented ? 'open' : 'rented')} testID={testIDPrefix + '-' + r.position + (rented ? '-reopen' : '-rent')} />
            </View>
          </View>
        );
      })}
      {askListing ? (
        <View testID={testIDPrefix + '-all-rented'} style={{ borderWidth: 1, borderColor: p.primary, borderRadius: 12, padding: 12, gap: 8, backgroundColor: p.primaryLight }}>
          <Text style={{ color: p.ink, fontWeight: '700' }}>Every room is rented. Mark the whole listing as rented too?</Text>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Btn p={p} small label="Mark listing rented" onPress={async () => { setAskListing(false); try { await onMarkListingRented?.(); } catch (e: any) { setError(e?.message || 'Could not mark the listing rented.'); } }} testID={testIDPrefix + '-mark-listing'} />
            <Btn p={p} small kind="outline" label="Keep it open" onPress={() => setAskListing(false)} testID={testIDPrefix + '-keep-listing'} />
          </View>
        </View>
      ) : null}
      {error ? <Text style={{ color: p.danger, fontWeight: '600' }} accessibilityLiveRegion="polite">{error}</Text> : null}
    </View>
  );
}
