/**
 * In-place Roommate Picker for Create Group (Dec 28 2026). Opens as a modal/sheet ON TOP of Create Group on web and
 * native, so the renter never navigates away and never loses what they typed.
 * Lists matches & chats first (instant in-app invite), then other discoverable Rhome renters (share the invite link).
 * Fair Housing: no protected traits shown (occupation hidden) and no protected-class filters.
 */
import React, { useMemo, useState } from 'react';
import { View, Text, Modal, Pressable, TextInput, ScrollView, Image, ActivityIndicator, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { safeInitials } from '../utils/displayName';
import {
  candidateBudget, candidateNeighborhoods, filterCandidates, mergePickerRenters, type RenterCandidate,
} from '../utils/streamlinedCreateGroup';

const D = {
  card: '#FFFFFF', border: '#D8DCE3', hairline: '#E5E7EB', ink: '#111827', muted: '#4B5563', faint: '#6B7280',
  coral: '#FF5A4A', coralTint: '#FFE9E6', coralText: '#C62F28', inputBg: '#F8F9FA', inputBorder: '#CBD5E1',
};
const noOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null;

export interface GroupRenterPickerModalProps {
  visible: boolean;
  connected: RenterCandidate[];
  discoverable: RenterCandidate[];
  loading?: boolean;
  selected: string[];
  onToggle: (id: string) => void;
  onDone: () => void;
}

export function GroupRenterPickerModal({ visible, connected, discoverable, loading, selected, onToggle, onDone }: GroupRenterPickerModalProps) {
  const [query, setQuery] = useState('');
  const { width } = useWindowDimensions();
  const wide = width >= 768;
  const all = useMemo(() => mergePickerRenters(connected, discoverable), [connected, discoverable]);
  const shownConnected = useMemo(() => filterCandidates(all.filter((c) => c.source !== 'discover'), query), [all, query]);
  const shownOthers = useMemo(() => filterCandidates(all.filter((c) => c.source === 'discover'), query), [all, query]);

  const row = (c: RenterCandidate) => {
    const on = selected.includes(c.id);
    const meta = [candidateBudget(c), candidateNeighborhoods(c)].filter((x) => x && x !== 'Budget not set').join(' · ');
    return (
      <Pressable
        key={c.id}
        onPress={() => onToggle(c.id)}
        style={[s.row, on && s.rowOn]}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: on }}
        accessibilityLabel={(on ? 'Remove ' : 'Add ') + c.name}
        testID={'renter-picker-row-' + c.id}
      >
        {c.photo ? <Image source={{ uri: c.photo }} style={s.avatar} /> : (
          <View style={[s.avatar, s.avatarFallback]}><Text style={s.avatarText}>{safeInitials(c.name)}</Text></View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={s.name} numberOfLines={1}>{c.name}</Text>
            <Text style={s.tag}>{c.source === 'match' ? 'Match' : c.source === 'chat' ? 'Chat' : 'Rhome renter'}</Text>
          </View>
          {meta ? <Text style={s.meta} numberOfLines={1}>{meta}</Text> : null}
        </View>
        <View style={[s.chip, on && s.chipOn]} testID={'renter-picker-chip-' + c.id}>
          <Text style={[s.chipText, on && s.chipTextOn]}>{on ? 'Selected ✓' : 'Add'}</Text>
        </View>
      </Pressable>
    );
  };

  return (
    <Modal visible={visible} transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={onDone}>
      <View style={[s.backdrop, wide ? s.backdropWide : s.backdropNarrow]} testID="renter-picker-modal">
        <Pressable style={StyleSheet.absoluteFill} onPress={onDone} accessibilityLabel="Close renter picker" />
        <View style={[s.sheet, wide ? s.sheetWide : s.sheetNarrow]}>
          <View style={s.head}>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>Add renters from Rhome</Text>
              <Text style={s.sub}>Pick people for your group. You stay on Create a group.</Text>
            </View>
            <Pressable onPress={onDone} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close" testID="renter-picker-close">
              <Feather name="x" size={22} color={D.muted} />
            </Pressable>
          </View>

          <View style={s.searchRow}>
            <Feather name="search" size={15} color={D.faint} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search by name or neighborhood"
              placeholderTextColor={D.faint}
              style={[s.searchInput, noOutline]}
              autoCapitalize="none"
              testID="renter-picker-search"
            />
          </View>

          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingBottom: 8 }} keyboardShouldPersistTaps="handled">
            {loading ? <View style={{ paddingVertical: 24, alignItems: 'center' }}><ActivityIndicator color={D.coral} /></View> : null}

            <Text style={s.section} testID="renter-picker-connected-head">Matches & chats · instant invite</Text>
            {shownConnected.length ? shownConnected.map(row) : (
              <Text style={s.empty} testID="renter-picker-no-connected">
                {query ? 'No matches or chats match your search.' : 'No roommate matches or chats yet. Pick from other Rhome renters below, or create your group and share your invite link.'}
              </Text>
            )}

            <Text style={s.section} testID="renter-picker-others-head">Other Rhome renters · share your invite link</Text>
            <Text style={s.sectionHint}>In-app invites only go to people you've matched or chatted with. Pick anyone here and share your group's invite link with them after you create it.</Text>
            {shownOthers.length ? shownOthers.map(row) : (
              !loading ? <Text style={s.empty}>{query ? 'No other renters match your search.' : 'No other renters to show right now.'}</Text> : null
            )}
          </ScrollView>

          <Pressable onPress={onDone} style={s.done} accessibilityRole="button" testID="renter-picker-done">
            <Text style={s.doneText}>{selected.length ? 'Done · ' + selected.length + ' selected' : 'Done'}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(17,24,39,0.45)' },
  backdropWide: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  backdropNarrow: { justifyContent: 'flex-end' },
  sheet: { backgroundColor: D.card, padding: 18, maxHeight: '88%' },
  sheetWide: { width: '100%', maxWidth: 560, borderRadius: 18 },
  sheetNarrow: { width: '100%', borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingBottom: 24 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  title: { fontSize: 18, fontWeight: '800', color: D.ink },
  sub: { fontSize: 13, color: D.muted, marginTop: 2 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, paddingHorizontal: 12, minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: D.inputBorder, backgroundColor: D.inputBg },
  searchInput: { flex: 1, fontSize: 14, color: D.ink, paddingVertical: 8 },
  section: { fontSize: 12, fontWeight: '800', color: D.muted, textTransform: 'uppercase', letterSpacing: 0.4, marginTop: 16, marginBottom: 6 },
  sectionHint: { fontSize: 12, color: D.faint, marginBottom: 6 },
  empty: { fontSize: 13, color: D.muted, paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: D.hairline, marginBottom: 8, backgroundColor: D.card },
  rowOn: { borderColor: D.coral, backgroundColor: D.coralTint },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  avatarFallback: { backgroundColor: '#E5E7EB', alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 13, fontWeight: '800', color: D.muted },
  name: { fontSize: 14, fontWeight: '700', color: D.ink, flexShrink: 1 },
  tag: { fontSize: 11, fontWeight: '700', color: D.coralText },
  meta: { fontSize: 12, color: D.muted, marginTop: 2 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: D.ink },
  chipOn: { backgroundColor: D.coral, borderColor: D.coral },
  chipText: { fontSize: 12, fontWeight: '700', color: D.ink },
  chipTextOn: { color: '#111111' },
  done: { marginTop: 10, paddingVertical: 14, borderRadius: 999, backgroundColor: D.coral, alignItems: 'center' },
  doneText: { fontSize: 15, fontWeight: '800', color: '#111111' },
});
