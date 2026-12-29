import React, { useState } from 'react';
import { View, Text, Pressable, TextInput, ScrollView, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { RhomeLogo } from './RhomeLogo';
import { useTheme } from '../hooks/useTheme';

/** Native iOS/Android Discover chrome matching Designer's 390x844 D3 wireframe. Normal flow, never pinned. */

export function NativeDiscoverTopBar({ search, onSearch }: { search: string; onSearch: (t: string) => void }) {
  const insets = useSafeAreaInsets();
  const { isDark, theme } = useTheme();
  return (
    <View
      testID="native-discover-topbar"
      style={[
        ns.top,
        { paddingTop: insets.top, height: 48 + insets.top, backgroundColor: isDark ? theme.headerBackground : '#FFFFFF', borderBottomColor: isDark ? 'rgba(255,255,255,0.08)' : '#E5E7EB' },
      ]}
    >
      <RhomeLogo variant="horizontal" size="sm" darkBackground={isDark} />
      <View style={[ns.search, { backgroundColor: isDark ? '#262626' : '#F2F3F5' }]}>
        <Feather name="search" size={16} color={isDark ? theme.textSecondary : '#596068'} />
        <TextInput
          value={search}
          onChangeText={onSearch}
          placeholder="Search NYC"
          placeholderTextColor={isDark ? theme.textSecondary : '#596068'}
          accessibilityLabel="Search NYC"
          testID="native-discover-search"
          returnKeyType="search"
          style={[ns.searchInput, { color: isDark ? theme.text : '#111111' }]}
        />
      </View>
    </View>
  );
}

export function NativeDiscoverModeSwitcher({
  active,
  visible,
}: {
  active: 'rooms' | 'roommates';
  visible: boolean;
}) {
  const navigation = useNavigation<any>();
  const { isDark, theme } = useTheme();
  if (!visible) return null;
  const go = (next: 'rooms' | 'roommates') => {
    if (next === active) return;
    try { navigation.navigate('Discover' as any, { tab: next }); } catch { /* no-op */ }
    try { navigation.getParent?.()?.navigate('Discover' as any, { tab: next }); } catch { /* no-op */ }
  };
  return (
    <View style={ns.switcherWrap} testID="native-discover-mode-switcher">
      <View style={[ns.track, { backgroundColor: isDark ? '#1A1A1A' : '#FFFFFF' }]} accessibilityRole="tablist">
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
              testID={seg.id === 'rooms' ? 'native-discover-seg-rooms' : 'native-discover-seg-roommates'}
              style={[ns.segment, on && { backgroundColor: '#FF5A4A' }]}
            >
              <Feather name={seg.icon} size={15} color={on ? '#111111' : isDark ? theme.text : '#111111'} />
              <Text style={[ns.segmentText, { color: on ? '#111111' : isDark ? theme.textSecondary : '#4A4F55' }]}>{seg.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function NativeDiscoverFilterStrip({
  count,
  onOpenFilters,
  chips,
  pinned,
}: {
  count: number;
  onOpenFilters: () => void;
  chips: Array<{ key: string; label: string; active?: boolean; onPress: () => void; plain?: boolean; icon?: string }>;
  /** Always-visible control at the right edge of the strip (Map / List). */
  pinned?: { key: string; label: string; active?: boolean; onPress: () => void; icon?: string };
}) {
  const { isDark, theme } = useTheme();
  // Keep Map / List on a separate row. A shared row cut off the chip immediately beside
  // that button: Rooms on 320dp Android and Whole Apts on iOS.
  if (pinned) {
    return (
      <View style={[ns.stripWrap, ns.stripStacked]} testID="native-discover-filter-strip">
        <View style={ns.stripControls} testID="native-discover-filter-controls">
          <Pressable onPress={onOpenFilters} accessibilityRole="button" accessibilityLabel={count ? 'Filters, ' + count + ' active' : 'Filters'} testID="native-discover-filters-button" style={ns.filtersPill}>
            <Feather name="sliders" size={15} color="#FFFFFF" />
            <Text style={ns.filtersText}>{count > 0 ? 'Filters · ' + count : 'Filters'}</Text>
            {count > 0 ? <View style={ns.badge}><Text style={ns.badgeText}>{count}</Text></View> : null}
          </Pressable>
          <Pressable
            onPress={pinned.onPress}
            accessibilityRole="button"
            accessibilityLabel={`Show ${pinned.label.toLowerCase()} view`}
            accessibilityState={{ selected: !!pinned.active }}
            testID={'native-discover-chip-' + pinned.key}
            style={[ns.chip, ns.pinned, ns.pinnedTop, { backgroundColor: pinned.active ? '#FF5A4A' : isDark ? '#1A1A1A' : '#FFFFFF', borderColor: pinned.active ? '#FF5A4A' : isDark ? '#FFFFFF' : '#111111' }]}
          >
            {pinned.icon ? <Feather name={pinned.icon as any} size={16} color={pinned.active || !isDark ? '#111111' : theme.text} /> : null}
            <Text style={[ns.chipText, { fontWeight: '700', color: pinned.active || !isDark ? '#111111' : theme.text }]}>{pinned.label}</Text>
          </Pressable>
        </View>
        {chips.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={ns.stripScrollRow} contentContainerStyle={ns.stripRow}>
            {chips.map((c) => (
              <Pressable
                key={c.key}
                onPress={c.onPress}
                accessibilityRole="button"
                testID={'native-discover-chip-' + c.key}
                style={[ns.chip, { backgroundColor: isDark ? '#1A1A1A' : '#FFFFFF', borderColor: isDark ? '#2E2E2E' : '#E5E7EB' }, c.active && { backgroundColor: '#FFE9E6', borderColor: '#FFE9E6' }]}
              >
                {c.icon ? <Feather name={c.icon as any} size={15} color={c.active ? '#C62F28' : isDark ? theme.text : '#111111'} /> : null}
                <Text style={[ns.chipText, { color: c.active ? '#C62F28' : isDark ? theme.text : '#111111' }]}>{c.label}</Text>
                {c.plain ? null : <Feather name="chevron-down" size={14} color={c.active ? '#C62F28' : '#4A4F55'} />}
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
      </View>
    );
  }
  return (
    <View style={ns.stripWrap} testID="native-discover-filter-strip">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={ns.stripRow}>
        <Pressable onPress={onOpenFilters} accessibilityRole="button" accessibilityLabel={count ? 'Filters, ' + count + ' active' : 'Filters'} testID="native-discover-filters-button" style={ns.filtersPill}>
          <Feather name="sliders" size={15} color="#FFFFFF" />
          <Text style={ns.filtersText}>{count > 0 ? 'Filters · ' + count : 'Filters'}</Text>
          {count > 0 ? <View style={ns.badge}><Text style={ns.badgeText}>{count}</Text></View> : null}
        </Pressable>
        {chips.map((c) => (
          <Pressable
            key={c.key}
            onPress={c.onPress}
            accessibilityRole="button"
            testID={'native-discover-chip-' + c.key}
            style={[ns.chip, { backgroundColor: isDark ? '#1A1A1A' : '#FFFFFF', borderColor: isDark ? '#2E2E2E' : '#E5E7EB' }, c.active && { backgroundColor: '#FFE9E6', borderColor: '#FFE9E6' }]}
          >
            {c.icon ? <Feather name={c.icon as any} size={15} color={c.active ? '#C62F28' : isDark ? theme.text : '#111111'} /> : null}
            <Text style={[ns.chipText, { color: c.active ? '#C62F28' : isDark ? theme.text : '#111111' }]}>{c.label}</Text>
            {c.plain ? null : <Feather name="chevron-down" size={14} color={c.active ? '#C62F28' : '#4A4F55'} />}
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const ns = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, borderBottomWidth: 1 },
  search: { flex: 1, height: 40, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 0 },
  switcherWrap: { paddingHorizontal: 16, paddingTop: 6 },
  track: { flexDirection: 'row', minHeight: 44, borderRadius: 999, padding: 3, gap: 3 },
  segment: { flex: 1, minHeight: 44, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  segmentText: { fontSize: 15, fontWeight: '700' },
  stripWrap: { paddingTop: 6 },
  stripStacked: { flexDirection: 'column', gap: 8 },
  stripControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 16, gap: 8 },
  stripScrollRow: { flexGrow: 0, width: '100%', overflow: 'hidden' },
  pinnedTop: { marginLeft: 8 },
  pinned: { marginRight: 12, marginLeft: 4, gap: 6, borderWidth: 1.5, flexShrink: 0 },
  stripRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingRight: 28 },
  filtersPill: { minHeight: 44, paddingHorizontal: 14, borderRadius: 999, backgroundColor: '#111111', flexDirection: 'row', alignItems: 'center', gap: 6 },
  filtersText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  badge: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  badgeText: { color: '#111111', fontSize: 14, fontWeight: '800' },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 4 },
  chipText: { fontSize: 14, fontWeight: '600' },
});

// Shared native top-bar search (CTO-168): the renter shell top bar owns the input on every tab, so the value lives in a
// module store instead of a React context that DiscoverScreen used to scope to itself.
let nativeSearchValue = '';
const nativeSearchListeners = new Set<(q: string) => void>();
export function setNativeDiscoverSearch(q: string) {
  nativeSearchValue = q;
  nativeSearchListeners.forEach((l) => l(q));
}
export function NativeDiscoverSearchProvider({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
export function useNativeDiscoverSearch() {
  const [q, setQ] = React.useState(nativeSearchValue);
  React.useEffect(() => {
    nativeSearchListeners.add(setQ);
    setQ(nativeSearchValue);
    return () => { nativeSearchListeners.delete(setQ); };
  }, []);
  return { q, setQ: setNativeDiscoverSearch };
}
