import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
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
  const { width, height } = useWindowDimensions();
  const compact = !isDesktop && !(Platform.OS === 'web' && width >= 1024);
  const short = compact && height <= 667;
  if (isDesktop && Platform.OS === 'web') {
    return (
      <View testID="desktop-deck-toolbar"
        style={[st.selectorRow, { width: 702, flexWrap: 'nowrap', justifyContent: 'space-between', gap: 8 }]}>
        <Pressable onPress={onOpenFilters} accessibilityRole="button"
          accessibilityLabel={activeFilterCount > 0 ? 'Filters, ' + activeFilterCount + ' active' : 'Filters'}
          testID={filterTestID}
          style={[st.shortlistChip, { flexDirection: 'row', gap: 6 }, activeFilterCount > 0 && { borderColor: HOST_D3.coral }]}>
          <Feather name="sliders" size={18} color={HOST_D3.ink} />
          <Text style={st.shortlistChipText} numberOfLines={1}>{activeFilterCount > 0 ? 'Filters (' + activeFilterCount + ')' : 'Filters'}</Text>
        </Pressable>
      <Pressable
        onPress={onPickListing}
        accessibilityRole="button"
        accessibilityLabel={pickerTestID === 'host-roommates-listing-selector' ? 'Select listing' : 'Select listing, ' + title}
        testID={pickerTestID}
        style={[st.listingPill, compact && { minHeight: short ? 40 : 44, paddingVertical: 3, paddingHorizontal: 8, gap: 5 }]}
      >
        {compact ? null : photo ? (
          <Image source={{ uri: photo }} style={st.listingPillThumb} resizeMode="cover" />
        ) : (
          <View style={[st.listingPillThumb, { backgroundColor: HOST_D3.tint, alignItems: 'center', justifyContent: 'center' }]}>
            <Feather name="home" size={14} color={HOST_D3.ink} />
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={st.listingPillTitle} numberOfLines={compact ? 1 : 2}>{title}</Text>
          {subtitle && !(compact && height < 667) ? <Text style={st.listingPillOverline} numberOfLines={compact ? 1 : undefined}>{subtitle}</Text> : null}
        </View>
        <Feather name="chevron-down" size={18} color={HOST_D3.secondary} />
      </Pressable>
        <Pressable onPress={onOpenShortlist} accessibilityRole="button" accessibilityLabel={'Shortlist (' + shortlistCount + ')'}
          testID={shortlistTestID} style={st.shortlistChip}>
          <Text style={st.shortlistChipText} numberOfLines={1}>Shortlist ({shortlistCount})</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <View style={[st.selectorRow, compact && { flexWrap: 'nowrap', gap: width < 360 ? 5 : 8, marginBottom: short ? 4 : 8 }]}>
      <Pressable
        onPress={onPickListing}
        accessibilityRole="button"
        accessibilityLabel={pickerTestID === 'host-roommates-listing-selector' ? 'Select listing' : 'Select listing, ' + title}
        testID={pickerTestID}
        style={[st.listingPill, compact && { minHeight: short ? 40 : 44, paddingVertical: 3, paddingHorizontal: 8, gap: 5 }]}
      >
        {compact ? null : photo ? (
          <Image source={{ uri: photo }} style={st.listingPillThumb} resizeMode="cover" />
        ) : (
          <View style={[st.listingPillThumb, { backgroundColor: HOST_D3.tint, alignItems: 'center', justifyContent: 'center' }]}>
            <Feather name="home" size={14} color={HOST_D3.ink} />
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={st.listingPillTitle} numberOfLines={compact ? 1 : 2}>{title}</Text>
          {subtitle && !(compact && height < 667) ? <Text style={st.listingPillOverline} numberOfLines={compact ? 1 : undefined}>{subtitle}</Text> : null}
        </View>
        <Feather name="chevron-down" size={18} color={HOST_D3.secondary} />
      </Pressable>
      <Pressable
        onPress={onOpenFilters}
        accessibilityRole="button"
        accessibilityLabel={activeFilterCount > 0 ? 'Filters, ' + activeFilterCount + ' active' : 'Filters'}
        testID={filterTestID}
        style={[st.filterBtn, compact && { width: 'auto', paddingHorizontal: width < 360 ? 7 : 10, flexDirection: 'row', gap: 5, flexShrink: 0 }, compact && short && { height: 40 }, activeFilterCount > 0 && st.filterBtnActive]}
      >
        {compact ? null : <Feather name="sliders" size={18} color={HOST_D3.ink} />}
        {compact ? <Text style={[st.shortlistChipText, width < 360 && { fontSize: 12 }]} numberOfLines={1}>Filters</Text> : null}
        {activeFilterCount > 0 ? (
          <View style={st.filterCountDot}>
            <Text style={st.filterCountText}>{activeFilterCount}</Text>
          </View>
        ) : null}
      </Pressable>
      {!isDesktop ? (
        <Pressable
          onPress={onOpenShortlist}
          accessibilityRole="button"
          accessibilityLabel={'Shortlist (' + shortlistCount + ')'}
          testID={shortlistTestID}
          style={[st.shortlistChip, compact && { minHeight: short ? 40 : 44, paddingHorizontal: width < 360 ? 6 : 8 }]}
        >
          <Text style={[st.shortlistChipText, compact && width < 360 && { fontSize: 12 }]} numberOfLines={1}>Shortlist ({shortlistCount})</Text>
        </Pressable>
      ) : null}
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

export function DeckKeyboardHint(_props: { kind?: 'profile' | 'group' } = {}) {
  const { width, height } = useWindowDimensions();
  if (Platform.OS !== 'web' || width < 1024 || height < 800) return null;
  return (
    <Text testID="deck-keyboard-hint" numberOfLines={1} style={[st.keyboard, { whiteSpace: 'nowrap' } as any]}>
      {'← Pass · Z Undo · S Super · → Like'}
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


export function DesktopDeckToolbar({ activeFilterCount, onOpenFilters, onOpenShortlist, shortlistCount, testIDPrefix }: {
  activeFilterCount: number; onOpenFilters: () => void; onOpenShortlist: () => void; shortlistCount: number; testIDPrefix: string;
}) {
  return (
    <View testID="desktop-deck-toolbar"
      style={{ width: 712, maxWidth: '100%', minWidth: 0, alignSelf: 'center', flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
      <Pressable onPress={onOpenFilters} accessibilityRole="button"
        accessibilityLabel={activeFilterCount > 0 ? 'Filters, ' + activeFilterCount + ' active' : 'Filters'}
        testID={testIDPrefix + '-filter-btn'}
        style={[st.shortlistChip, { flexDirection: 'row', gap: 6 }, activeFilterCount > 0 && { borderColor: HOST_D3.coral }]}>
        <Feather name="sliders" size={18} color={HOST_D3.ink} />
        <Text style={st.shortlistChipText} numberOfLines={1}>{activeFilterCount > 0 ? 'Filters (' + activeFilterCount + ')' : 'Filters'}</Text>
      </Pressable>
      <Pressable onPress={onOpenShortlist} accessibilityRole="button" accessibilityLabel={'Shortlist (' + shortlistCount + ')'}
        testID={testIDPrefix + '-shortlist-chip'} style={st.shortlistChip}>
        <Text style={st.shortlistChipText} numberOfLines={1}>Shortlist ({shortlistCount})</Text>
      </Pressable>
    </View>
  );
}

/** Keep the host rail below the full-width desktop toolbar, including when the toolbar wraps or changes. */
export function DesktopHostRail({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
  const ref = React.useRef<any>(null);
  const [offset, setOffset] = React.useState(134);
  React.useEffect(() => {
    if (!enabled || Platform.OS !== 'web') return;
    const el = ref.current as HTMLElement | null;
    if (!el || typeof el.getBoundingClientRect !== 'function') return;
    const update = () => {
      const toolbar = el.parentElement?.querySelector<HTMLElement>('[data-testid="desktop-deck-toolbar"]');
      if (!toolbar) return;
      const next = Math.max(0, Math.ceil(toolbar.getBoundingClientRect().bottom - el.getBoundingClientRect().top + 12));
      setOffset((prev) => prev === next ? prev : next);
    };
    update();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    if (el.parentElement) {
      ro?.observe(el.parentElement);
      Array.from(el.parentElement.children).forEach((child) => ro?.observe(child));
    }
    const toolbar = el.parentElement?.querySelector<HTMLElement>('[data-testid="desktop-deck-toolbar"]');
    if (toolbar) ro?.observe(toolbar);
    window.addEventListener('resize', update);
    return () => { ro?.disconnect(); window.removeEventListener('resize', update); };
  }, [enabled]);
  if (!enabled) return <>{children}</>;
  return <View ref={ref} collapsable={false} style={{ paddingTop: offset, flexShrink: 0 }}>{children}</View>;
}

export function RenterGroupsFilterButton({ activeFilterCount, onPress }: { activeFilterCount: number; onPress: () => void }) {
  const { height } = useWindowDimensions();
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      accessibilityLabel={activeFilterCount > 0 ? 'Filters, ' + activeFilterCount + ' active' : 'Filters'}
      testID="renter-groups-filter-btn"
      style={[st.listingPill, { minHeight: height < 667 ? 40 : 44 }, activeFilterCount > 0 && { borderColor: HOST_D3.coral }]}>
      <Feather name="sliders" size={18} color={HOST_D3.ink} />
      <Text style={[st.listingPillTitle, { flex: 1 }]} numberOfLines={1}>
        {activeFilterCount > 0 ? 'Filters (' + activeFilterCount + ')' : 'Filters'}
      </Text>
    </Pressable>
  );
}

export function RenterGroupsCompactHeader({ activeFilterCount, onOpenFilters, onOpenShortlist, shortlistCount, roommates = false }: {
  activeFilterCount: number; onOpenFilters: () => void; onOpenShortlist: () => void; shortlistCount: number; roommates?: boolean;
}) {
  const { height } = useWindowDimensions();
  return (
    <View style={[st.selectorRow, { marginBottom: height < 667 ? 4 : 8 }]} testID={roommates ? 'renter-roommates-compact-header' : 'renter-groups-compact-header'}>
      {roommates ? (
        <Pressable onPress={onOpenFilters} accessibilityRole="button"
          accessibilityLabel={activeFilterCount > 0 ? 'Filters, ' + activeFilterCount + ' active' : 'Filters'}
          testID="renter-roommates-filter-btn"
          style={[st.listingPill, { minHeight: height < 667 ? 40 : 44 }, activeFilterCount > 0 && { borderColor: HOST_D3.coral }]}>
          <Feather name="sliders" size={18} color={HOST_D3.ink} />
          <Text style={[st.listingPillTitle, { flex: 1 }]} numberOfLines={1}>
            {activeFilterCount > 0 ? 'Filters (' + activeFilterCount + ')' : 'Filters'}
          </Text>
        </Pressable>
      ) : <RenterGroupsFilterButton activeFilterCount={activeFilterCount} onPress={onOpenFilters} />}
      <Pressable onPress={onOpenShortlist} accessibilityRole="button" accessibilityLabel={'Shortlist (' + shortlistCount + ')'}
        testID={roommates ? (Platform.OS === 'web' ? 'renter-roommates-shortlist-chip' : 'native-roommates-shortlist-chip') : 'renter-groups-shortlist-chip'}
        style={[st.shortlistChip, height < 667 && { minHeight: 40 }]}>
        <Text style={st.shortlistChipText} numberOfLines={1}>Shortlist ({shortlistCount})</Text>
      </Pressable>
    </View>
  );
}

export function RenterGroupsFilterSheet({ visible, onClose, onReset, children, roommates = false }: {
  visible: boolean; onClose: () => void; onReset: () => void; children: React.ReactNode; roommates?: boolean;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[st.modalBackdrop, { justifyContent: 'flex-end', padding: 0 }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close filters" />
          <View style={[st.modalSheet, { maxWidth: 560, width: '100%', alignSelf: 'center', maxHeight: '90%', padding: 16 }]}
            accessibilityViewIsModal testID={roommates ? 'renter-roommates-filter-sheet' : 'renter-groups-filter-sheet'}>
            <Text style={st.modalTitle} accessibilityRole="header">{roommates ? 'Filter roommates' : 'Filter groups'}</Text>
            <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 8 }}>
              {children}
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <Pressable accessibilityRole="button" onPress={onReset}
                style={{ flex: 1, minHeight: 48, borderRadius: 999, borderWidth: 1, borderColor: HOST_D3.border, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: '#111111' }}>Reset</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={onClose} testID="renter-groups-filter-apply"
                style={{ flex: 1, minHeight: 48, borderRadius: 999, backgroundColor: HOST_D3.coral, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: '#111111' }}>Apply</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const st = StyleSheet.create({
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
  modalTitle: { fontFamily: heading, fontSize: 19, fontWeight: '800', color: HOST_D3.ink, marginBottom: 8 },
  pickerTitle: { fontSize: 15, fontWeight: '700', color: HOST_D3.ink },
  pickerMeta: { fontSize: 14, color: HOST_D3.secondary },
  pageHeader: { width: '100%', paddingTop: 24, marginBottom: 16 },
  pageTitle: { fontFamily: heading, fontSize: 28, lineHeight: 34, fontWeight: '800', color: '#111111' },
  keyboard: { ...BODY_FONT, fontSize: 14, lineHeight: 20, fontWeight: '400', color: '#5F6368', textAlign: 'center', marginTop: 8 },
});
