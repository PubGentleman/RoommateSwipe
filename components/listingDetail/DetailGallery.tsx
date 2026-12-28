import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { ListingPhoto } from '../ListingPhoto';
import { BatchIcon } from './BatchIcons';
import { BODY, DISPLAY, TAP } from './BatchPrimitives';

export function ShowAllPhotosBadge({ count, onPress }: { count: number; onPress: () => void }) {
  if (count < 2) return null;
  return (
    <Pressable onPress={onPress} style={st.badge} accessibilityRole="button" accessibilityLabel={count + ' photos, show all'} testID="view-all-photos">
      <BatchIcon name="grid" size={16} color="#FFFFFF" />
      <Text style={st.badgeText} numberOfLines={1}>{count} Photos · Show all</Text>
    </Pressable>
  );
}

export function DetailThumbnails({ photos, active, onSelect, onShowAll }: { photos: string[]; active: number; onSelect: (i: number) => void; onShowAll: () => void }) {
  if (photos.length < 2) return null;
  const four = photos.slice(0, 4);
  return (
    <View style={st.strip} testID="thumbnails">
      {four.map((u, i) => {
        const all = i === 3;
        return (
          <Pressable key={i} onPress={() => (all ? onShowAll() : onSelect(i))} style={[st.thumb, !all && i === active && st.thumbOn]}
            accessibilityRole="button" accessibilityLabel={all ? 'Show all ' + photos.length + ' photos' : 'Photo ' + (i + 1)}
            accessibilityState={all ? undefined : { selected: i === active }} testID={all ? 'thumb-show-all' : 'thumb-' + i}>
            <ListingPhoto uri={u} style={st.img} />
            {all ? <View style={st.overlay}><Text style={st.overlayText}>Show all</Text></View> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function AllPhotosModal({ photos, visible, onClose, onPick, title, inline }: { photos: string[]; visible: boolean; onClose: () => void; onPick?: (i: number) => void; title?: string; inline?: boolean }) {
  const { width } = useWindowDimensions();
  const [focus, setFocus] = useState<number | null>(null);
  const cols = width >= 900 ? 2 : 1;
  const close = () => { setFocus(null); onClose(); };
  if (inline && !visible) return null;
  const content = (
      <View style={inline ? [st.modal, StyleSheet.absoluteFill, { zIndex: 200 }] : st.modal} testID="all-photos-modal">
        <View style={st.modalHead}>
          <Text style={st.modalTitle} numberOfLines={1}>{focus != null ? focus + 1 + ' / ' + photos.length : photos.length + ' Photos'}</Text>
          <Pressable onPress={focus != null ? () => setFocus(null) : close} style={st.close} accessibilityRole="button" accessibilityLabel={focus != null ? 'Back to all photos' : 'Close gallery'} testID="all-photos-close">
            <BatchIcon name="close" size={22} color="#FFFFFF" />
          </Pressable>
        </View>
        {focus != null ? (
          <View style={{ flex: 1, padding: 12, gap: 12 }}>
            <ListingPhoto uri={photos[focus]} style={{ flex: 1, width: '100%' }} resizeMode="contain" accessibilityLabel={'Photo ' + (focus + 1) + ' of ' + (title || 'listing')} />
            {onPick ? (
              <Pressable onPress={() => { onPick(focus); close(); }} style={st.pick} accessibilityRole="button" accessibilityLabel="View on listing">
                <Text style={st.pickText}>View on listing</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <ScrollView contentContainerStyle={st.grid}>
            {photos.map((u, i) => (
              <Pressable key={i} onPress={() => setFocus(i)} style={{ width: cols === 2 ? '49%' : '100%', aspectRatio: 4 / 3, borderRadius: 12, overflow: 'hidden' }} accessibilityRole="button" accessibilityLabel={'Open photo ' + (i + 1) + ' of ' + photos.length}>
                <ListingPhoto uri={u} style={st.img} />
              </Pressable>
            ))}
          </ScrollView>
        )}
      </View>
  );
  if (inline) return content;
  return <Modal visible={visible} animationType="fade" onRequestClose={close} transparent={false}>{content}</Modal>;
}

const st = StyleSheet.create({
  badge: { position: 'absolute', left: 12, bottom: 12, minHeight: TAP, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 999, backgroundColor: 'rgba(17,17,17,0.78)', zIndex: 3 },
  badgeText: { ...BODY, fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  strip: { flexDirection: 'row', gap: 8, marginTop: 10 },
  thumb: { flex: 1, minWidth: 0, minHeight: TAP, aspectRatio: 4 / 3, borderRadius: 10, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent', backgroundColor: '#E4E6EB' },
  thumbOn: { borderColor: '#FF5A4A' },
  img: { width: '100%', height: '100%' },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(17,17,17,0.62)', alignItems: 'center', justifyContent: 'center', padding: 2 },
  overlayText: { ...BODY, fontSize: 14, lineHeight: 17, fontWeight: '800', color: '#FFFFFF', textAlign: 'center' },
  modal: { flex: 1, backgroundColor: '#111111' },
  modalHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 48, paddingBottom: 8 },
  modalTitle: { ...DISPLAY, fontSize: 18, fontWeight: '800', color: '#FFFFFF' },
  close: { width: TAP, height: TAP, borderRadius: TAP / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)' },
  grid: { padding: 12, gap: 12, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', maxWidth: 1120, width: '100%', alignSelf: 'center' },
  pick: { alignSelf: 'center', minHeight: 48, paddingHorizontal: 20, borderRadius: 12, backgroundColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  pickText: { ...BODY, fontSize: 15, fontWeight: '800', color: '#111111' },
});
