import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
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

const FONT_DISPLAY = Platform.OS === 'web' ? ({ fontFamily: "'Archivo', system-ui, sans-serif" } as any) : {};
const FONT_MONO = Platform.OS === 'web' ? ({ fontFamily: "'JetBrains Mono', ui-monospace, monospace" } as any) : {};


export function DiscoverHubView({ initialTab = 'rooms' }: { initialTab?: DiscoverTab }) {
  const c = getRhomeColors('light');
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const wholeOnly = isWholeOrGroupRenterProfile(user as any);
  // Same gate as the /roommates route (roleScreen('WebRoommates')): hosts, agents and companies never see Roommates.
  const allowRoommates = canAccessRoute(resolveAppRole(user as any), 'WebRoommates');
  const roomsOnly = wholeOnly || !allowRoommates;
  const userId: string | undefined = (user as any)?.id;
  const paramTab: string | undefined = route?.params?.tab;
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
      <View style={[s.hubHeader, { backgroundColor: c.surface, borderBottomColor: c.rule }]} testID="discover-hub-header">
        <View style={s.hubInner}>
          <View style={s.titleGroup}>
            <Text style={[s.kicker, { color: c.muted }]}>NYC ONLY · 18+ · BETA</Text>
            <Text role="heading" aria-level={1} style={[s.title, { color: c.ink }]}>DISCOVER</Text>
          </View>
          <Text style={[s.exampleKicker, { color: c.muted }]}>EXAMPLE LISTINGS</Text>
          <View style={[s.tabBar, { borderColor: c.rule, backgroundColor: c.bg }]} role="tablist" aria-label="Discover sections">
            <Pressable
              role="tab"
              aria-selected={activeTab === 'rooms'}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === 'rooms' }}
              testID="discover-tab-rooms"
              onPress={() => switchTab('rooms')}
              style={[
                s.tabBtn,
                activeTab === 'rooms'
                  ? { backgroundColor: c.coral, borderRightColor: c.rule }
                  : { backgroundColor: c.surface, borderRightColor: c.rule },
                !roomsOnly ? { borderRightWidth: 1 } : null,
              ]}
            >
              <Text style={[s.tabText, { color: activeTab === 'rooms' ? c.onCoral : c.ink }]}>{wholeOnly ? 'Apartments' : 'Rooms'}</Text>
            </Pressable>
            {!roomsOnly ? (
              <Pressable
                role="tab"
                aria-selected={activeTab === 'roommates'}
                accessibilityRole="tab"
                accessibilityState={{ selected: activeTab === 'roommates' }}
                testID="discover-tab-roommates"
                onPress={() => switchTab('roommates')}
                style={[
                  s.tabBtn,
                  activeTab === 'roommates'
                    ? { backgroundColor: c.coral }
                    : { backgroundColor: c.surface },
                ]}
              >
                <Text style={[s.tabText, { color: activeTab === 'roommates' ? c.onCoral : c.ink }]}>Roommates</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>

      <View style={s.content}>
        {activeTab === 'rooms' || roomsOnly ? (
          <WebExploreScreen embedded />
        ) : (
          <WebRoommatesScreen embedded />
        )}
      </View>
      <Pressable
        onPress={() => { try { navigation.navigate('WebAIAssistant'); } catch { /* no-op */ } }}
        accessibilityRole="button"
        accessibilityLabel="Ask Pi"
        testID="discover-pi-bar"
        style={[s.piBar, { backgroundColor: c.inkBand, borderTopColor: c.rule }]}
      >
        <PiBadge size={22} mode="dark" />
        <Text style={[s.piBarText, { color: c.onInk }]}>Not sure where your commute lands?</Text>
        <Text style={[s.piBarMeta, { color: c.amber }]}>{PI_POWERED_LABEL}</Text>
        <View style={[s.piAsk, { borderColor: c.onInk }]}>
          <Text style={[s.piAskText, { color: c.onInk }]}>ASK PI</Text>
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
    borderBottomWidth: 1,
    paddingHorizontal: 20,
    paddingVertical: 12,
    ...(Platform.OS === 'web' ? ({ boxShadow: 'none' } as any) : {}),
  },
  hubInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
  },
  titleGroup: { gap: 1 },
  kicker: { fontSize: 10, fontWeight: '700', letterSpacing: 0.7, ...FONT_MONO },
  title: { fontSize: 32, fontWeight: '900', letterSpacing: -0.8, textTransform: 'uppercase', ...FONT_DISPLAY },
  exampleKicker: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', ...FONT_MONO },
  tabBar: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 4,
    overflow: 'hidden',
  },
  tabBtn: {
    minHeight: 40,
    minWidth: 108,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  tabText: {
    fontSize: 13.5,
    fontWeight: '700',
    letterSpacing: 0.3,
    ...FONT_MONO,
    textTransform: 'uppercase',
  },
  content: { flex: 1 },
  piBar: {
    minHeight: 48,
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexWrap: 'wrap',
  },
  piBarText: { fontSize: 13, fontWeight: '700', flex: 1, ...FONT_DISPLAY },
  piBarMeta: { fontSize: 10, fontWeight: '700', letterSpacing: 0.6, ...FONT_MONO },
  piAsk: { borderWidth: 1, borderRadius: 4, paddingHorizontal: 10, paddingVertical: 6 },
  piAskText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.6, ...FONT_MONO },
});
