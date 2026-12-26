/**
 * "I'm Interested" with rooms (web + phone). A renter picks one room or the whole listing; a renter in a group can pick
 * several rooms for the group. Sends the usual interest card to the host (one card per renter -> host) and records the
 * room picks in listing_room_interests (draft 195). Free: Rhome never charges renters to contact hosts.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, Modal, Platform } from 'react-native';
import { Btn, Chip, Hint, Label, type Palette } from '../wholeApartment/ui';
import { type ListingRoom, openRooms, roomName, roomMetaText } from '../../utils/roomsForRent';
import { sendListingInterest } from '../../services/listingInterestService';
import { setMyRoomInterests, fetchMyRoomInterests } from '../../services/listingRoomsService';
import { getUserPreformedGroup } from '../../services/preformedGroupService';
import { likeListingForGroup } from '../../services/groupService';

const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');

export interface RoomInterestSheetProps {
  p: Palette;
  visible: boolean;
  onClose: () => void;
  onSent: (r: { roomIds: string[]; forGroup: boolean; alreadySent: boolean }) => void;
  userId: string;
  listing: { id: string; hostId: string; title?: string | null };
  rooms: ListingRoom[];
  initialRoomId?: string | null;
  /** For tests/screenshots: skip the group lookup. */
  groupOverride?: { id: string; name?: string } | null;
  inline?: boolean;
}

export default function RoomInterestSheet({ p, visible, onClose, onSent, userId, listing, rooms, initialRoomId, groupOverride, inline = false }: RoomInterestSheetProps) {
  const open = openRooms(rooms);
  const [group, setGroup] = useState<{ id: string; name?: string } | null>(groupOverride ?? null);
  const [forGroup, setForGroup] = useState(false);
  const [picked, setPicked] = useState<string[]>(initialRoomId ? [initialRoomId] : []);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    setError(null);
    (async () => {
      let g = groupOverride ?? null;
      if (groupOverride === undefined) {
        try { const pg = await getUserPreformedGroup(userId); if (pg?.id) g = { id: pg.id, name: pg.name }; } catch { /* solo */ }
      }
      if (cancelled) return;
      setGroup(g);
      const mine = await fetchMyRoomInterests(listing.id, userId, null);
      if (!cancelled && mine.length && !initialRoomId) setPicked(mine.slice(0, 1));
    })();
    return () => { cancelled = true; };
  }, [visible, userId, listing.id]);

  if (!visible) return null;

  const toggle = (id: string) => {
    if (forGroup) setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
    else setPicked((cur) => (cur.length === 1 && cur[0] === id ? [] : [id]));
  };
  const switchMode = (g: boolean) => { setForGroup(g); if (!g) setPicked((cur) => cur.slice(0, 1)); };

  const send = async () => {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const choice = picked.filter((id) => open.some((r) => r.id === id));
      const roomText = choice.length ? open.filter((r) => choice.includes(r.id)).map(roomName).join(', ') : null;
      const noteText = [roomText ? (forGroup ? 'For my group: ' : 'Interested in: ') + roomText : forGroup ? 'For my group' : null, note.trim() || null].filter(Boolean).join('. ');
      const card = await sendListingInterest({ renterId: userId, hostId: listing.hostId, listingId: listing.id, listingTitle: listing.title ?? null, note: noteText || null });
      if (!card.ok) { setError(card.message); return; }
      if (forGroup && group) {
        try { await likeListingForGroup(userId, group.id, listing.id); } catch { /* the room picks below still record it */ }
      }
      await setMyRoomInterests({ listingId: listing.id, userId, roomIds: choice, groupId: forGroup && group ? group.id : null });
      onSent({ roomIds: choice, forGroup: forGroup && !!group, alreadySent: !!card.alreadySent });
    } catch (e: any) {
      setError(e?.message || 'Could not send. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const content = (
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: Platform.OS === 'web' ? 'center' : 'flex-end', alignItems: 'center', ...(inline ? { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 110 } : {}) }}>
        <View testID="room-interest-sheet" style={{ width: '100%', maxWidth: 560, maxHeight: '92%', backgroundColor: p.card, borderTopLeftRadius: 20, borderTopRightRadius: 20,
          borderBottomLeftRadius: Platform.OS === 'web' ? 20 : 0, borderBottomRightRadius: Platform.OS === 'web' ? 20 : 0 }}>
          <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ color: p.ink, fontSize: 20, fontWeight: '800', flex: 1 }} numberOfLines={2}>I'm Interested{listing.title ? ' · ' + listing.title : ''}</Text>
              <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={{ padding: 8 }}><Text style={{ color: p.muted, fontSize: 22 }}>×</Text></Pressable>
            </View>
            {group ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Chip p={p} label="Just me" on={!forGroup} onPress={() => switchMode(false)} testID="ri-for-me" />
                <Chip p={p} label={'For my group' + (group.name ? ' (' + group.name + ')' : '')} on={forGroup} onPress={() => switchMode(true)} testID="ri-for-group" />
              </View>
            ) : null}
            <Label p={p}>{forGroup ? 'Which rooms does your group want? Pick one or more.' : 'Which room do you want?'}</Label>
            <Pressable testID="ri-whole" accessibilityRole="radio" accessibilityState={{ checked: picked.length === 0 }} onPress={() => setPicked([])}
              style={{ borderWidth: 1, borderColor: picked.length === 0 ? p.primary : p.line, backgroundColor: picked.length === 0 ? p.primaryLight : p.card, borderRadius: 12, padding: 12 }}>
              <Text style={{ color: p.ink, fontWeight: '700' }}>{forGroup ? 'Any rooms that fit us' : 'Any room / the whole listing'}</Text>
              <Hint p={p}>The host sees you're interested in the listing.</Hint>
            </Pressable>
            {open.map((r) => {
              const on = picked.includes(r.id);
              return (
                <Pressable key={r.id} testID={'ri-room-' + r.position} accessibilityRole={forGroup ? 'checkbox' : 'radio'} accessibilityState={{ checked: on }} onPress={() => toggle(r.id)}
                  style={{ borderWidth: 1, borderColor: on ? p.primary : p.line, backgroundColor: on ? p.primaryLight : p.card, borderRadius: 12, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Text style={{ color: on ? p.primary : p.muted, fontSize: 18, width: 20 }}>{forGroup ? (on ? '☑' : '☐') : (on ? '◉' : '○')}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: p.ink, fontWeight: '700' }}>{roomName(r)} · {money(r.rent)}/mo</Text>
                    <Hint p={p}>{roomMetaText(r)}</Hint>
                  </View>
                </Pressable>
              );
            })}
            {forGroup && picked.length > 1 ? <Hint p={p}>Together: {money(open.filter((r) => picked.includes(r.id)).reduce((s, r) => s + r.rent, 0))}/mo for {picked.length} rooms.</Hint> : null}
            <View style={{ gap: 6 }}>
              <Label p={p}>Note to the host (optional)</Label>
              <TextInput value={note} onChangeText={(v) => setNote(v.slice(0, 400))} multiline placeholder="When you'd like to move in, a bit about you…" placeholderTextColor={p.muted}
                testID="ri-note" accessibilityLabel="Note to the host"
                style={{ minHeight: 70, borderWidth: 1, borderColor: p.line, borderRadius: 10, padding: 10, color: p.ink, textAlignVertical: 'top' } as any} />
            </View>
            {error ? <Text style={{ color: p.danger, fontWeight: '600' }} accessibilityLiveRegion="polite">{error}</Text> : null}
            <Btn p={p} label={busy ? 'Sending…' : picked.length ? (forGroup ? 'Send for ' + picked.length + (picked.length === 1 ? ' room' : ' rooms') : 'Send interest in this room') : "Send I'm Interested"} onPress={send} busy={busy} testID="ri-send" />
            <Hint p={p} style={{ textAlign: 'center' }}>Free. Rhome never charges renters to contact hosts.</Hint>
          </ScrollView>
        </View>
      </View>
  );

  if (inline) {
    return visible ? content : null;
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      {content}
    </Modal>
  );
}
