/**
 * Host "Rooms for rent" editor (web wizard + phone wizard). One card per open room: name, rent, size, notes, private bath,
 * available date and photos picked from the listing's own photos. Behind ROOMS_FOR_RENT_ENABLED (callers check).
 * mode="photos" shows only the per-room photo picker (used on the Photos step, after photos are uploaded).
 */
import React from 'react';
import { View, Text, TextInput, Pressable } from 'react-native';
import { PrivateRNImage as Image } from '../PrivateImage';
import { MoneyField } from '../MoneyField';
import { Chip, Hint, Label, type Palette } from '../wholeApartment/ui';
import {
  type RoomDraft, formatRoomDateInput, listingRentFromDrafts, cheapestDraftRent, ROOM_LABEL_MAX, ROOM_NOTES_MAX, ROOM_PHOTOS_MAX,
} from '../../utils/roomsForRent';

const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');

export interface RoomsEditorProps {
  p: Palette;
  drafts: RoomDraft[];
  onChange: (next: RoomDraft[]) => void;
  openRooms: number;
  listingPhotos: string[];
  /** Per-room error lines (validateRoomDrafts().errors), shown when showErrors. */
  errors?: Record<string, string[]>;
  showErrors?: boolean;
  mode?: 'full' | 'photos';
  depositAmount?: number | null;
  testIDPrefix?: string;
  compact?: boolean;
}

export default function RoomsEditor({ p, drafts, onChange, openRooms, listingPhotos, errors, showErrors, mode = 'full', depositAmount, testIDPrefix = 'rooms', compact }: RoomsEditorProps) {
  const update = (key: string, patch: Partial<RoomDraft>) => onChange(drafts.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  const input = { borderWidth: 1, borderColor: p.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: p.ink, backgroundColor: p.card, fontSize: 15 } as const;
  const total = listingRentFromDrafts(drafts);
  const cheapest = cheapestDraftRent(drafts);
  const rentedCount = drafts.filter((d) => d.status === 'rented').length;

  return (
    <View testID={testIDPrefix + '-editor'} style={{ gap: 12 }}>
      {mode === 'full' ? (
        <View testID={testIDPrefix + '-summary'} style={{ padding: 12, borderRadius: 10, backgroundColor: p.bg, gap: 2 }}>
          <Text style={{ color: p.ink, fontWeight: '700', fontSize: 14 }}>
            {openRooms} open rooms{rentedCount ? ' · ' + rentedCount + ' rented' : ''}
            {cheapest ? ' · Rooms from ' + money(cheapest) : ''}
          </Text>
          <Hint p={p}>{total ? 'Total for the open rooms: ' + money(total) + '/mo. Renters see each room\'s own price.' : 'Give each room its own monthly rent. Renters see each room\'s own price.'}</Hint>
          {depositAmount && cheapest && depositAmount > cheapest ? (
            <Text style={{ color: p.danger, fontSize: 12, fontWeight: '600' }}>The deposit ({money(depositAmount)}) is more than one month's rent for the cheapest room ({money(cheapest)}). In New York it can't be.</Text>
          ) : null}
        </View>
      ) : (
        <Hint p={p}>Pick which of your photos show each room. Renters see them on that room.</Hint>
      )}
      {drafts.map((d, i) => {
        const errs = showErrors ? errors?.[d.key] ?? [] : [];
        const name = d.label.trim() || 'Room ' + (i + 1);
        const tid = testIDPrefix + '-' + (i + 1);
        return (
          <View key={d.key} testID={tid} style={{ borderWidth: 1, borderColor: errs.length ? p.danger : p.line, borderRadius: 12, padding: compact ? 12 : 14, gap: 10, backgroundColor: p.card }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Text style={{ color: p.ink, fontWeight: '800', fontSize: 15, flex: 1 }} numberOfLines={1}>Room {i + 1}{d.label.trim() ? ' · ' + d.label.trim() : ''}</Text>
              {d.status === 'rented' ? (
                <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1, borderColor: p.muted }}><Text style={{ color: p.muted, fontSize: 11, fontWeight: '700' }}>Rented</Text></View>
              ) : null}
            </View>
            {mode === 'full' ? (
              <>
                <View style={{ flexDirection: compact ? 'column' : 'row', gap: 10 }}>
                  <View style={{ flex: compact ? undefined : 1.3, gap: 4 }}>
                    <Label p={p}>Name (optional)</Label>
                    <TextInput testID={tid + '-label'} value={d.label} maxLength={ROOM_LABEL_MAX} onChangeText={(v) => update(d.key, { label: v })}
                      placeholder={'e.g. Back bedroom'} placeholderTextColor={p.muted} style={input as any} accessibilityLabel={'Room ' + (i + 1) + ' name'} />
                  </View>
                  <View style={{ flex: compact ? undefined : 1, gap: 4 }}>
                    <Label p={p}>Rent *</Label>
                    <MoneyField testID={tid + '-rent'} value={d.rent} onChange={(n) => update(d.key, { rent: n })} placeholder="1,200" suffix="/mo" accessibilityLabel={name + ' rent'} />
                  </View>
                </View>
                <View style={{ flexDirection: compact ? 'column' : 'row', gap: 10 }}>
                  <View style={{ flex: compact ? undefined : 1, gap: 4 }}>
                    <Label p={p}>Available from</Label>
                    <TextInput testID={tid + '-date'} value={d.availableDate} onChangeText={(v) => update(d.key, { availableDate: formatRoomDateInput(v) })}
                      placeholder="MM-DD-YYYY" placeholderTextColor={p.muted} keyboardType="number-pad" maxLength={10} style={input as any} accessibilityLabel={name + ' available date'} />
                  </View>
                  <View style={{ flex: compact ? undefined : 1, gap: 4 }}>
                    <Label p={p}>Size (sq ft)</Label>
                    <TextInput testID={tid + '-size'} value={d.sizeSqft} onChangeText={(v) => update(d.key, { sizeSqft: v.replace(/[^0-9]/g, '').slice(0, 5) })}
                      placeholder="120" placeholderTextColor={p.muted} keyboardType="number-pad" style={input as any} accessibilityLabel={name + ' size in square feet'} />
                  </View>
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  <Chip p={p} label={d.privateBath ? '✓ Private bathroom' : 'Private bathroom'} on={d.privateBath} onPress={() => update(d.key, { privateBath: !d.privateBath })} testID={tid + '-bath'} />
                </View>
                <View style={{ gap: 4 }}>
                  <Label p={p}>Notes (optional)</Label>
                  <TextInput testID={tid + '-notes'} value={d.notes} maxLength={ROOM_NOTES_MAX} onChangeText={(v) => update(d.key, { notes: v })} multiline
                    placeholder="Closet, window, furnished…" placeholderTextColor={p.muted} style={[input as any, { minHeight: 56, textAlignVertical: 'top' }]} accessibilityLabel={name + ' notes'} />
                </View>
              </>
            ) : null}
            <View style={{ gap: 6 }}>
              {mode === 'full' ? <Label p={p}>Photos (optional)</Label> : null}
              {listingPhotos.length ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {listingPhotos.map((url, j) => {
                    const on = d.photoUrls.includes(url);
                    const full = !on && d.photoUrls.length >= ROOM_PHOTOS_MAX;
                    return (
                      <Pressable key={url + j} testID={tid + '-photo-' + (j + 1)} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: full }}
                        accessibilityLabel={'Use photo ' + (j + 1) + ' for ' + name} disabled={full}
                        onPress={() => update(d.key, { photoUrls: on ? d.photoUrls.filter((u) => u !== url) : [...d.photoUrls, url] })}
                        style={{ width: 64, height: 48, borderRadius: 8, overflow: 'hidden', borderWidth: 2, borderColor: on ? p.primary : 'transparent', opacity: full ? 0.4 : 1 }}>
                        <Image source={{ uri: url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                        {on ? <View style={{ position: 'absolute', right: 2, top: 2, backgroundColor: p.primary, borderRadius: 999, paddingHorizontal: 5 }}><Text style={{ color: p.onPrimary, fontSize: 10, fontWeight: '800' }}>✓</Text></View> : null}
                      </Pressable>
                    );
                  })}
                </View>
              ) : (
                <Hint p={p}>Add listing photos in the Photos step, then pick the ones that show this room.</Hint>
              )}
            </View>
            {errs.length ? (
              <View testID={tid + '-errors'} style={{ gap: 2 }}>
                {errs.map((e) => <Text key={e} style={{ color: p.danger, fontSize: 12, fontWeight: '600' }}>{e}</Text>)}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
