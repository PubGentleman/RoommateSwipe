import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';

/**
 * Mobile web (<768px) Discover chrome matching Designer's 390x844 D3 Marketplace wireframe
 * (discover-mobile-redesign-1227). Everything here sits in normal scroll flow: no position sticky.
 */

const DISPLAY = Platform.OS === 'web' ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any) : {};
const BODY = Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any) : {};

export const MD = {
  canvas: '#F2F3F5',
  surface: '#FFFFFF',
  ink: '#111111',
  ink2: '#4A4F55',
  muted: '#596068',
  border: '#E5E7EB',
  hairline: 'rgba(17,17,17,0.06)',
  coral: '#FF5A4A',
  coralText: '#C62F28',
  coralTint: '#FFE9E6',
  amber: '#FFB000',
  amberTint: '#FFF1D6',
  amberText: '#7A4B00',
};

// ---- Top-bar search bridge (the shell top bar owns the input; Discover screens own the query) ----
let searchValue = '';
const listeners = new Set<(q: string) => void>();
export function setMobileDiscoverSearch(q: string) {
  searchValue = q;
  listeners.forEach((l) => l(q));
}
export function getMobileDiscoverSearch() {
  return searchValue;
}
export function useMobileDiscoverSearch(): string {
  const [q, setQ] = useState(searchValue);
  useEffect(() => {
    listeners.add(setQ);
    setQ(searchValue);
    return () => { listeners.delete(setQ); };
  }, []);
  return q;
}

export type MobileDiscoverMode = 'rooms' | 'roommates';

export const MOBILE_DISCOVER_MODE_EVENT = 'rhome:mobile-discover-mode';
export function requestMobileDiscoverMode(next: MobileDiscoverMode) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MOBILE_DISCOVER_MODE_EVENT, { detail: next }));
  }
}
export function useMobileDiscoverModeListener(handler: (next: MobileDiscoverMode) => void) {
  const ref = React.useRef(handler);
  ref.current = handler;
  React.useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const on = (e: Event) => {
      const next = (e as CustomEvent).detail;
      if (next === 'rooms' || next === 'roommates') ref.current(next);
    };
    window.addEventListener(MOBILE_DISCOVER_MODE_EVENT, on);
    return () => window.removeEventListener(MOBILE_DISCOVER_MODE_EVENT, on);
  }, []);
}

export function MobileDiscoverModeSwitcher({ active, visible }: { active: MobileDiscoverMode; visible: boolean }) {
  const navigation = useNavigation<any>();
  if (!visible) return null;
  const go = (next: MobileDiscoverMode) => {
    if (next === active) return;
    requestMobileDiscoverMode(next);
    try { navigation.setParams?.({ tab: next }); } catch { /* no-op */ }
  };
  return (
    <View style={st.switcherWrap} testID="mobile-discover-mode-switcher">
      <View style={st.switcherTrack} accessibilityRole="tablist" accessibilityLabel="Discover mode">
        {([
          { id: 'rooms' as const, label: 'Rooms & Apts', icon: 'grid' as const },
          { id: 'roommates' as const, label: 'Swipe Roommates', icon: 'users' as const },
        ]).map((seg) => {
          const on = active === seg.id;
          return (
            <Pressable
              key={seg.id}
              onPress={() => go(seg.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              aria-selected={on}
              testID={seg.id === 'rooms' ? 'mobile-discover-seg-rooms' : 'mobile-discover-seg-roommates'}
              style={[st.segment, on && st.segmentOn]}
            >
              <Feather name={seg.icon} size={15} color={MD.ink} />
              <Text style={[st.segmentText, { color: on ? MD.ink : MD.ink2 }]}>{seg.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function MobileDiscoverFilterStrip({
  count,
  chips,
  onOpenFilters,
  pinned,
  sort,
}: {
  pinned?: React.ReactNode;
  /** DES-66: Sort dropdown placed between Filters and the pinned Map button. */
  sort?: React.ReactNode;
  count: number;
  chips: Array<{ key: string; label: string; active?: boolean; onPress: () => void; plain?: boolean }>;
  onOpenFilters: () => void;
}) {
  return (
    <View style={[st.stripWrap, pinned ? st.stripPinned : null]} testID="mobile-discover-filter-strip">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={pinned ? { flex: 1, minWidth: 0 } : undefined} contentContainerStyle={[st.stripRow, pinned ? { paddingRight: 8 } : null]}>
        <Pressable
          onPress={onOpenFilters}
          accessibilityRole="button"
          accessibilityLabel={count > 0 ? `Filters, ${count} active` : 'Filters'}
          testID="mobile-discover-filters-button"
          style={st.filtersPill}
        >
          <Feather name="sliders" size={15} color="#FFFFFF" />
          <Text style={st.filtersPillText}>{count > 0 ? `Filters · ${count}` : 'Filters'}</Text>
          {/* 08-filters: the duplicate count badge next to 'Filters · N' is removed. */}
        </Pressable>
        {sort ?? null}
        {chips.map((chip) => (
          <Pressable
            key={chip.key}
            onPress={chip.onPress}
            accessibilityRole="button"
            accessibilityState={{ selected: !!chip.active }}
            testID={'mobile-discover-chip-' + chip.key}
            style={[st.quickChip, chip.active && st.quickChipOn]}
          >
            <Text style={[st.quickChipText, chip.active && { color: MD.coralText }]} numberOfLines={1}>{chip.label}</Text>
            {chip.plain ? null : <Feather name="chevron-down" size={14} color={chip.active ? MD.coralText : MD.ink2} />}
          </Pressable>
        ))}
      </ScrollView>
      {pinned ? <View style={{ marginLeft: 4, marginRight: 12, flexShrink: 0 }}>{pinned}</View> : Platform.OS === 'web' ? (
        <View pointerEvents="none" style={st.fade as any} />
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  switcherWrap: { paddingHorizontal: 16, paddingTop: 6 },
  switcherTrack: {
    flexDirection: 'row',
    height: 44,
    backgroundColor: MD.surface,
    borderRadius: 999,
    padding: 3,
    gap: 3,
    borderWidth: 1,
    borderColor: MD.hairline,
  },
  segment: {
    flex: 1,
    minHeight: 36,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  segmentOn: { backgroundColor: MD.coral },
  segmentText: { fontSize: 15, fontWeight: '700', ...DISPLAY },
  stripWrap: { paddingTop: 6, position: 'relative' },
  stripPinned: { flexDirection: 'row', alignItems: 'center', maxWidth: '100%' },
  stripRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingRight: 36 },
  filtersPill: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: MD.ink,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  filtersPillText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', ...DISPLAY },
  countBadge: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: MD.coral, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  countBadgeText: { color: MD.ink, fontSize: 14, fontWeight: '800', ...DISPLAY },
  quickChip: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: MD.surface,
    borderWidth: 1,
    borderColor: MD.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  quickChipOn: { backgroundColor: MD.coralTint, borderColor: MD.coralTint },
  quickChipText: { color: MD.ink, fontSize: 14, fontWeight: '600', ...BODY },
  fade: {
    position: 'absolute',
    right: 0,
    top: 6,
    bottom: 0,
    width: 28,
    backgroundImage: 'linear-gradient(to right, rgba(242,243,245,0), #F2F3F5)',
  } as any,
});
