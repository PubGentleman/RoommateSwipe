/**
 * Renter "Rooms for rent" list on a listing (web + phone): each room's price, available date, status, size, bath, notes and
 * photos. Read-only; the interest picker is RoomInterestSheet.
 */
import React from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import { PrivateRNImage as Image } from '../PrivateImage';
import { Hint, type Palette } from '../wholeApartment/ui';
import { type ListingRoom, roomName, roomMetaText, roomsOpenText, sortRooms } from '../../utils/roomsForRent';

const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');

export default function RoomsList({ p, rooms, bestRoomId, myRoomIds, onPickRoom, testIDPrefix = 'renter-rooms' }: {
  p: Palette; rooms: ListingRoom[]; bestRoomId?: string | null; myRoomIds?: string[]; testIDPrefix?: string;
  /** Opens the interest picker with this room pre-selected. */
  onPickRoom?: (roomId: string) => void;
}) {
  if (!rooms.length) return null;
  const sorted = sortRooms(rooms);
  return (
    <View testID={testIDPrefix} style={{ gap: 10 }}>
      <Hint p={p}>{roomsOpenText(rooms)}. Each room has its own price.</Hint>
      {sorted.map((r) => {
        const rented = r.status === 'rented';
        const mine = myRoomIds?.includes(r.id);
        return (
          <Pressable key={r.id} testID={testIDPrefix + '-' + r.position} disabled={!onPickRoom || rented} accessibilityRole={onPickRoom && !rented ? 'button' : undefined} accessibilityLabel={onPickRoom && !rented ? `I'm interested in ${roomName(r)}` : undefined} onPress={() => onPickRoom?.(r.id)} style={{ borderWidth: 1, borderColor: r.id === bestRoomId && !rented ? p.primary : p.line, borderRadius: 12, padding: 12, gap: 6, opacity: rented ? 0.6 : 1, backgroundColor: p.card }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
              <Text style={{ color: p.ink, fontWeight: '800', fontSize: 15, flex: 1 }} numberOfLines={1}>{roomName(r)}</Text>
              <Text style={{ color: rented ? p.muted : p.ink, fontWeight: '800', fontSize: 16, textDecorationLine: rented ? 'line-through' : 'none' }}>{money(r.rent)}<Text style={{ fontSize: 12, fontWeight: '600', color: p.muted }}>/mo</Text></Text>
            </View>
            <Text style={{ color: p.ink2, fontSize: 13 }}>{roomMetaText(r)}</Text>
            {r.notes ? <Text style={{ color: p.ink2, fontSize: 13, lineHeight: 18 }}>{r.notes}</Text> : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {rented ? <Tag p={p} text={`${roomName(r)} · Rented`} /> : null}
              {r.id === bestRoomId && !rented ? <Tag p={p} text="Best fit for you" strong /> : null}
              {mine ? <Tag p={p} text="You're interested" strong /> : null}
            </View>
            {r.photo_urls.length ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {r.photo_urls.map((u, i) => (
                  <View key={u + i} style={{ width: 88, height: 64, borderRadius: 8, overflow: 'hidden', backgroundColor: p.bg }}>
                    <Image source={{ uri: u }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                  </View>
                ))}
              </ScrollView>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

function Tag({ p, text, strong }: { p: Palette; text: string; strong?: boolean }) {
  return (
    <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: strong ? p.primaryLight : p.bg, borderWidth: 1, borderColor: strong ? p.primary : p.line }}>
      <Text style={{ color: p.ink, fontSize: 11, fontWeight: '700' }}>{text}</Text>
    </View>
  );
}
