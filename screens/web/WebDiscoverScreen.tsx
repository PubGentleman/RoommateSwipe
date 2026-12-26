import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, ScrollView, useWindowDimensions } from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import { WebPage } from './_shell';
import WebExploreScreen from './WebExploreScreen';
import WebRoommatesScreen from './WebRoommatesScreen';
import { useAuth } from '../../contexts/AuthContext';
import { isWholeOrGroupRenterProfile } from '../../utils/wholeApartment';
import { getRhomeColors } from '../../theme/rhomeTokens';
import { canAccessRoute, resolveAppRole } from '../../utils/roleAccess';
import { resolveDiscoverTab, type DiscoverTab } from '../../utils/discoverTab';
import { PiBadge, PI_POWERED_LABEL } from '../../components/ui/PiBadge';

export type { DiscoverTab };
export { resolveDiscoverTab };

const FONT_DISPLAY = Platform.OS === 'web' ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any) : {};
const FONT_MONO = Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any) : {};


export function DiscoverHubView({ initialTab = 'rooms' }: { initialTab?: DiscoverTab }) {
  const c = getRhomeColors('light');
  // Pass 22: on phones the Discover header + filters + listings scroll together, so the list is never squeezed into a sliver.
  const mobileFlow = useWindowDimensions().width < 768;
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const wholeOnly = isWholeOrGroupRenterProfile(user as any);
  // Same gate as the /roommates route (roleScreen('WebRoommates')): hosts, agents and companies never see Roommates.
  const allowRoommates = canAccessRoute(resolveAppRole(user as any), 'WebRoommates');
  const roomsOnly = wholeOnly || !allowRoommates;
  const userId: string | undefined = (user as any)?.id;
  const paramTab: string | undefined = route?.params?.tab;
  // D3 review fix: sidebar "NYC neighborhoods" links pass { q } and the hub pills scope the listing grid.
  const paramQ: unknown = route?.params?.q;
  const hubSearch = typeof paramQ === 'string' ? paramQ : undefined;
  const paramScope: unknown = route?.params?.scope;
  const [hubScope, setHubScope] = useState<'all' | 'rooms' | 'whole'>(paramScope === 'whole' || paramScope === 'rooms' ? paramScope : 'all');
  useEffect(() => {
    if (paramScope === 'whole' || paramScope === 'rooms' || paramScope === 'all') setHubScope(paramScope);
  }, [paramScope]);
  const allowGroups = canAccessRoute(resolveAppRole(user as any), 'WebGroups');
  const resolvedInitial = resolveDiscoverTab({ paramTab, initialTab, wholeOnly, allowRoommates });

  const [activeTab, setActiveTab] = useState<DiscoverTab>(resolvedInitial);
  const prevParamTabRef = useRef<string | undefined>(paramTab);
  const prevInitialTabRef = useRef<DiscoverTab>(initialTab);
  const prevWholeOnlyRef = useRef<boolean>(wholeOnly);
  const prevAllowRoommatesRef = useRef<boolean>(allowRoommates);
  const prevUserIdRef = useRef<string | undefined>(userId);

  // Sync only when external route params, route alias (initialTab), renter mode, role access, or account change,
  // never when activeTab changes from a local click (prevents snap-back if setParams is async/no-op).
  useEffect(() => {
    const paramChanged = paramTab !== prevParamTabRef.current;
    const initialChanged = initialTab !== prevInitialTabRef.current;
    const wholeChanged = wholeOnly !== prevWholeOnlyRef.current;
    const allowChanged = allowRoommates !== prevAllowRoommatesRef.current;
    const userChanged = userId !== prevUserIdRef.current;
    prevParamTabRef.current = paramTab;
    prevInitialTabRef.current = initialTab;
    prevWholeOnlyRef.current = wholeOnly;
    prevAllowRoommatesRef.current = allowRoommates;
    prevUserIdRef.current = userId;

    // Any external param change re-resolves route intent, including Back/Forward clearing ?tab=
    // to undefined and invalid/uppercase values (which fall back to the route alias).
    if (paramChanged || wholeChanged || allowChanged || userChanged) {
      setActiveTab(resolveDiscoverTab({ paramTab, initialTab, wholeOnly, allowRoommates }));
    } else if (initialChanged && !paramTab) {
      setActiveTab(resolveDiscoverTab({ paramTab, initialTab, wholeOnly, allowRoommates }));
    } else if (roomsOnly) {
      setActiveTab((curr) => (curr === 'roommates' ? 'rooms' : curr));
    }
  }, [paramTab, initialTab, wholeOnly, allowRoommates, userId, roomsOnly]);

  // Strip ?tab=roommates from params and browser URL when in whole-apartment or group mode.
  useEffect(() => {
    if (!roomsOnly) return;
    const rawTab = typeof paramTab === 'string' ? paramTab.toLowerCase() : undefined;
    if (rawTab === 'roommates') {
      try { navigation.setParams?.({ tab: undefined }); } catch { /* no-op */ }
    }
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.get('tab')?.toLowerCase() === 'roommates') {
          url.searchParams.delete('tab');
          window.history.replaceState(null, '', url.pathname + url.search + url.hash);
        }
      } catch { /* no-op */ }
    }
  }, [roomsOnly, paramTab, navigation]);

  const switchTab = (next: DiscoverTab) => {
    if (roomsOnly && next === 'roommates') return;
    setActiveTab(next);
    try {
      navigation.setParams?.({ tab: next });
    } catch { /* no-op */ }
  };

  return (
    <WebPage>
      {mobileFlow ? (
        <ScrollView style={s.mobileScroll} contentContainerStyle={s.mobileScrollContent} testID="discover-mobile-scroll">
      <View style={[s.hubHeader, { backgroundColor: c.bg }]} testID="discover-hub-header">
        <View style={s.hubInner}>
          <View style={s.titleGroup}>
            <Text style={[s.kicker, { color: c.coralText }]}>Now in New York City</Text>
            <Text role="heading" aria-level={1} style={[s.title, { color: c.ink }]}>Discover</Text>
          </View>
          <View style={s.tabBar} role="tablist" aria-label="Discover sections">
            {([
              { id: 'all', label: 'All', tab: 'rooms' as const },
              { id: 'rooms', label: wholeOnly ? 'Apartments' : 'Rooms', tab: 'rooms' as const },
              { id: 'whole', label: 'Whole Apts', tab: 'rooms' as const },
              { id: 'groups', label: 'Groups', tab: 'rooms' as const },
            ]).filter((pill) => (pill.id !== 'groups' || allowGroups) && (pill.id !== 'rooms' || !wholeOnly)).map((pill) => {
              const on = pill.id !== 'groups' && activeTab === 'rooms' && hubScope === pill.id;
              return (
                <Pressable
                  key={pill.id}
                  role="tab"
                  aria-selected={on}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  testID={pill.id === 'rooms' ? 'discover-tab-rooms' : `discover-filter-${pill.id}`}
                  onPress={() => {
                    if (pill.id === 'groups') { try { navigation.navigate('WebGroups'); } catch { /* no-op */ } return; }
                    setHubScope(pill.id as 'all' | 'rooms' | 'whole');
                    switchTab('rooms');
                  }}
                  style={[s.tabBtn, on ? { backgroundColor: c.coralTint } : { backgroundColor: c.surface }]}
                >
                  <Text style={[s.tabText, { color: on ? c.coralText : c.ink }]}>{pill.id === 'rooms' ? <>{wholeOnly ? 'Apartments' : 'Rooms'}</> : pill.label}</Text>
                </Pressable>
              );
            })}
            {!roomsOnly ? (
              <Pressable
                role="tab"
                aria-selected={activeTab === 'roommates'}
                accessibilityRole="tab"
                accessibilityState={{ selected: activeTab === 'roommates' }}
                testID="discover-tab-roommates"
                onPress={() => switchTab('roommates')}
                style={[s.tabBtn, activeTab === 'roommates' ? { backgroundColor: c.coralTint } : { backgroundColor: c.surface }]}
              >
                <Text style={[s.tabText, { color: activeTab === 'roommates' ? c.coralText : c.ink }]}>Roommates</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>

          <View style={s.contentFlow}>
        {activeTab === 'rooms' || roomsOnly ? (
          <WebExploreScreen embedded hubScope={hubScope} initialSearch={hubSearch} />
        ) : (
          <WebRoommatesScreen embedded />
        )}
                </View>
        </ScrollView>
      ) : (
      <>
      <View style={[s.hubHeader, { backgroundColor: c.bg }]} testID="discover-hub-header">
        <View style={s.hubInner}>
          <View style={s.titleGroup}>
            <Text style={[s.kicker, { color: c.coralText }]}>Now in New York City</Text>
            <Text role="heading" aria-level={1} style={[s.title, { color: c.ink }]}>Discover</Text>
          </View>
          <View style={s.tabBar} role="tablist" aria-label="Discover sections">
            {([
              { id: 'all', label: 'All', tab: 'rooms' as const },
              { id: 'rooms', label: wholeOnly ? 'Apartments' : 'Rooms', tab: 'rooms' as const },
              { id: 'whole', label: 'Whole Apts', tab: 'rooms' as const },
              { id: 'groups', label: 'Groups', tab: 'rooms' as const },
            ]).filter((pill) => (pill.id !== 'groups' || allowGroups) && (pill.id !== 'rooms' || !wholeOnly)).map((pill) => {
              const on = pill.id !== 'groups' && activeTab === 'rooms' && hubScope === pill.id;
              return (
                <Pressable
                  key={pill.id}
                  role="tab"
                  aria-selected={on}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  testID={pill.id === 'rooms' ? 'discover-tab-rooms' : `discover-filter-${pill.id}`}
                  onPress={() => {
                    if (pill.id === 'groups') { try { navigation.navigate('WebGroups'); } catch { /* no-op */ } return; }
                    setHubScope(pill.id as 'all' | 'rooms' | 'whole');
                    switchTab('rooms');
                  }}
                  style={[s.tabBtn, on ? { backgroundColor: c.coralTint } : { backgroundColor: c.surface }]}
                >
                  <Text style={[s.tabText, { color: on ? c.coralText : c.ink }]}>{pill.id === 'rooms' ? <>{wholeOnly ? 'Apartments' : 'Rooms'}</> : pill.label}</Text>
                </Pressable>
              );
            })}
            {!roomsOnly ? (
              <Pressable
                role="tab"
                aria-selected={activeTab === 'roommates'}
                accessibilityRole="tab"
                accessibilityState={{ selected: activeTab === 'roommates' }}
                testID="discover-tab-roommates"
                onPress={() => switchTab('roommates')}
                style={[s.tabBtn, activeTab === 'roommates' ? { backgroundColor: c.coralTint } : { backgroundColor: c.surface }]}
              >
                <Text style={[s.tabText, { color: activeTab === 'roommates' ? c.coralText : c.ink }]}>Roommates</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>

      <View style={s.content}>
        {activeTab === 'rooms' || roomsOnly ? (
          <WebExploreScreen embedded hubScope={hubScope} initialSearch={hubSearch} />
        ) : (
          <WebRoommatesScreen embedded />
        )}
      </View>
      </>
      )}

      <Pressable
        onPress={() => { try { navigation.navigate('WebAIAssistant'); } catch { /* no-op */ } }}
        accessibilityRole="button"
        accessibilityLabel="Ask Pi"
        testID="discover-pi-bar"
        style={[s.piBar, { backgroundColor: c.amberTint }]}
      >
        <PiBadge size={22} />
        <Text style={[s.piBarText, { color: c.ink }]}>Not sure where your commute lands?</Text>
        <Text style={[s.piBarMeta, { color: c.amberText }]}>{PI_POWERED_LABEL}</Text>
        <View style={[s.piAsk, { backgroundColor: c.amber }]}>
          <Text style={[s.piAskText, { color: c.onAmber }]}>Ask Pi</Text>
        </View>
      </Pressable>
    </WebPage>
  );
}

export default function WebDiscoverScreen() {
  return <DiscoverHubView initialTab="rooms" />;
}

/** Route alias for /explore — opens Discover hub on the Rooms tab. */
export function WebExploreAliasScreen() {
  return <DiscoverHubView initialTab="rooms" />;
}

/** Route alias for /roommates — opens Discover hub on the Roommates tab. */
export function WebRoommatesAliasScreen() {
  return <DiscoverHubView initialTab="roommates" />;
}

const s = StyleSheet.create({
  hubHeader: {
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  hubInner: {
    width: '100%',
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
  },
  titleGroup: { gap: 1 },
  kicker: { fontSize: 14, fontWeight: '600', ...FONT_MONO },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.4, ...FONT_DISPLAY },
  exampleKicker: { fontSize: 14, fontWeight: '600', ...FONT_MONO },
  tabBar: {
    maxWidth: '100%',
    flexShrink: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tabBtn: {
    minHeight: 40,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer', boxShadow: '0 1px 4px rgba(17,17,17,0.04), 0 6px 18px rgba(17,17,17,0.05)' } as any) : {}),
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    ...FONT_MONO,
  },
  content: { flex: 1, minHeight: 0 },
  mobileScroll: { flex: 1, minHeight: 0 },
  mobileScrollContent: { flexGrow: 1, paddingBottom: 24 },
  contentFlow: { flexGrow: 0, flexShrink: 0 },
  piBar: {
    flexShrink: 0,
    minHeight: 48,
    margin: 12,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexWrap: 'wrap',
  },
  piBarText: { fontSize: 14, fontWeight: '700', flex: 1, ...FONT_DISPLAY },
  piBarMeta: { fontSize: 14, fontWeight: '600', ...FONT_MONO },
  piAsk: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  piAskText: { fontSize: 14, fontWeight: '700', ...FONT_MONO },
});
