import React from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { PrivateRNImage as Image } from '../PrivateImage';
import { HOST_D3 } from '../../utils/hostTabsD3';

const BODY_FONT = Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any) : {};
const heading = Platform.OS === 'web' ? "'Plus Jakarta Sans', Inter, system-ui, sans-serif" : undefined;

export function HostDeckControls({
  title, subtitle, photo, onPickListing, isDesktop, shortlistCount, onOpenShortlist,
  activeFilterCount, onOpenFilters, pickerTestID, shortlistTestID, filterTestID,
}: {
  title: string;
  subtitle?: string | null;
  photo?: string | null;
  onPickListing: () => void;
  isDesktop: boolean;
  shortlistCount: number;
  onOpenShortlist: () => void;
  activeFilterCount: number;
  onOpenFilters: () => void;
  pickerTestID: string;
  shortlistTestID: string;
  filterTestID: string;
}) {
  const { width } = useWindowDimensions();
  // Batch 6 shared host header: full-width listing picker card, then a row with the Shortlist chip and the Filters chip.
  return (
    <View style={st.b6Wrap}>
      <Pressable
        onPress={onPickListing}
        accessibilityRole="button"
        accessibilityLabel={pickerTestID === 'host-roommates-listing-selector' ? 'Select listing' : 'Select listing, ' + title}
        testID={pickerTestID}
        style={st.b6Picker}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={st.b6PickerTitle} numberOfLines={2}>{title}</Text>
          {subtitle ? <Text style={st.b6PickerSub} numberOfLines={1}>{subtitle}</Text> : null}
        </View>
        <Feather name="chevron-down" size={20} color={HOST_D3.ink} />
      </Pressable>
      <View style={st.b6ChipRow}>
        <Pressable
          onPress={onOpenShortlist}
          accessibilityRole="button"
          accessibilityLabel={'Shortlist (' + shortlistCount + ')'}
          testID={shortlistTestID}
          style={st.b6Chip}
        >
          <Text style={st.b6ChipText} numberOfLines={1}>Shortlist ({shortlistCount})</Text>
        </Pressable>
        <Pressable
          onPress={onOpenFilters}
          accessibilityRole="button"
          accessibilityLabel={activeFilterCount > 0 ? 'Filters, ' + activeFilterCount + ' active' : 'Filters'}
          testID={filterTestID}
          style={[st.b6Chip, activeFilterCount > 0 && st.filterBtnActive]}
        >
          <Text style={st.b6ChipText}>Filters{activeFilterCount > 0 ? ' (' + activeFilterCount + ')' : ''}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function DeckPageHeader({ title }: { title: string }) {
  const { width } = useWindowDimensions();
  if (Platform.OS !== 'web' || width < 1024) return null;
  return (
    <View style={st.pageHeader} testID="deck-page-header">
      <Text style={st.pageTitle} accessibilityRole="header" aria-level={1}>{title}</Text>
    </View>
  );
}

export function DeckKeyboardHint({ kind = 'profile' }: { kind?: 'profile' | 'group' }) {
  const { width } = useWindowDimensions();
  if (Platform.OS !== 'web' || width < 1024) return null;
  return (
    <Text testID="deck-keyboard-hint" style={st.keyboard}>
      {'← Pass · Z Undo · S Super · → Like · B Save · Enter ' + (kind === 'group' ? 'Group' : 'Profile')}
    </Text>
  );
}

export function HostDeckSelectListing({
  visible, listings, selectedId, onSelect, onClose,
}: {
  visible: boolean;
  listings: { id: string; title: string; neighborhood: string; rent: number; openRooms: number }[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onClose: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={st.modalBackdrop} onPress={onClose}>
        <Pressable style={st.modalSheet} onPress={() => undefined} testID="host-groups-picker-modal">
          <Text style={st.modalTitle}>Choose listing</Text>
          <ScrollView style={{ width: '100%' }}>
            {listings.length > 0 ? (
              <Pressable accessibilityRole="button" testID="host-groups-listing-all" onPress={() => onSelect(null)}
                style={[st.pickerOption, selectedId === null && st.pickerOptionActive]}>
                <View style={{ flex: 1 }}>
                  <Text style={st.pickerTitle}>All my listings</Text>
                  <Text style={st.pickerMeta}>{listings.length} active · {listings.reduce((n, l) => n + (l.openRooms || 1), 0)} open rooms</Text>
                </View>
                {selectedId === null ? <Feather name="check" size={18} color={HOST_D3.deepCoral} /> : null}
              </Pressable>
            ) : <Text style={st.pickerMeta}>No active listings yet.</Text>}
            {listings.map((l) => (
              <Pressable key={l.id} accessibilityRole="button" onPress={() => onSelect(l.id)}
                style={[st.pickerOption, selectedId === l.id && st.pickerOptionActive]}>
                <View style={{ flex: 1 }}>
                  <Text style={st.pickerTitle}>{l.title}</Text>
                  <Text style={st.pickerMeta}>{l.neighborhood} · {l.rent > 0 ? '$' + l.rent.toLocaleString() + '/mo' : 'Price not set'}</Text>
                </View>
                {selectedId === l.id ? <Feather name="check" size={18} color={HOST_D3.deepCoral} /> : null}
              </Pressable>
            ))}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const st = StyleSheet.create({
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#111111', marginBottom: 8 },
  b6Wrap: { gap: 10, marginBottom: 12 },
  b6Picker: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)' },
  b6PickerTitle: { ...BODY_FONT, fontSize: 16, fontWeight: '700', color: '#111111' },
  b6PickerSub: { ...BODY_FONT, fontSize: 14, color: '#5F6368', marginTop: 2 },
  b6ChipRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  b6Chip: { minHeight: 44, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(17,17,17,0.16)', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  b6ChipText: { ...BODY_FONT, fontSize: 14, fontWeight: '600', color: '#111111' },
  selectorRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  listingPill: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    backgroundColor: HOST_D3.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  listingPillThumb: { width: 32, height: 32, borderRadius: 8 },
  listingPillOverline: { fontSize: 12, fontWeight: '600', color: HOST_D3.secondary },
  listingPillTitle: { fontSize: 14, fontWeight: '700', color: HOST_D3.ink },
  filterBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: HOST_D3.card,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBtnActive: { backgroundColor: HOST_D3.tint, borderColor: HOST_D3.coral },
  filterCountDot: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: HOST_D3.coral,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  filterCountText: { fontSize: 12, fontWeight: '700', color: HOST_D3.inkOnCoral },
  shortlistChip: { minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: HOST_D3.border, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', flexShrink: 0 },
  shortlistChipText: { ...BODY_FONT, fontSize: 14, fontWeight: '500', color: '#111111' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  modalSheet: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: HOST_D3.card,
    borderRadius: 18,
    padding: 20,
    borderWidth: 1,
    borderColor: HOST_D3.border,
  },
  pickerOption: {
    minHeight: 52,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  pickerOptionActive: { backgroundColor: HOST_D3.tint, borderColor: HOST_D3.coral },
  pickerTitle: { fontSize: 15, fontWeight: '700', color: HOST_D3.ink },
  pickerMeta: { fontSize: 14, color: HOST_D3.secondary },
  pageHeader: { width: '100%', paddingTop: 24, marginBottom: 16 },
  pageTitle: { fontFamily: heading, fontSize: 28, lineHeight: 34, fontWeight: '800', color: '#111111' },
  keyboard: { ...BODY_FONT, fontSize: 14, lineHeight: 20, fontWeight: '400', color: '#5F6368', textAlign: 'center', marginTop: 8 },
});
