import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import { WebPage } from './_shell';
import WebExploreScreen from './WebExploreScreen';
import WebRoommatesScreen from './WebRoommatesScreen';
import { useAuth } from '../../contexts/AuthContext';
import { isWholeRenterProfile } from '../../utils/wholeApartment';
import { getRhomeColors } from '../../theme/rhomeTokens';

export type DiscoverTab = 'rooms' | 'roommates';

const FONT_DISPLAY = Platform.OS === 'web' ? ({ fontFamily: "'Archivo', system-ui, sans-serif" } as any) : {};
const FONT_MONO = Platform.OS === 'web' ? ({ fontFamily: "'JetBrains Mono', ui-monospace, monospace" } as any) : {};

export function DiscoverHubView({ initialTab = 'rooms' }: { initialTab?: DiscoverTab }) {
  const c = getRhomeColors('light');
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const wholeOnly = isWholeRenterProfile(user as any);
  const paramTab: string | undefined = route?.params?.tab;
  const resolvedInitial: DiscoverTab = wholeOnly
    ? 'rooms'
    : paramTab === 'roommates' || initialTab === 'roommates'
      ? 'roommates'
      : 'rooms';

  const [activeTab, setActiveTab] = useState<DiscoverTab>(resolvedInitial);

  useEffect(() => {
    if (wholeOnly && activeTab !== 'rooms') {
      setActiveTab('rooms');
    } else if (paramTab === 'roommates' && !wholeOnly) {
      setActiveTab('roommates');
    } else if (paramTab === 'rooms') {
      setActiveTab('rooms');
    }
  }, [paramTab, wholeOnly, activeTab]);

  const switchTab = (next: DiscoverTab) => {
    if (wholeOnly && next === 'roommates') return;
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
                !wholeOnly ? { borderRightWidth: 1 } : null,
              ]}
            >
              <Text style={[s.tabText, { color: activeTab === 'rooms' ? c.onCoral : c.ink }]}>Rooms</Text>
            </Pressable>
            {!wholeOnly ? (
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
        {activeTab === 'rooms' ? (
          <WebExploreScreen embedded />
        ) : (
          <WebRoommatesScreen embedded />
        )}
      </View>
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
  title: { fontSize: 22, fontWeight: '900', letterSpacing: -0.5, textTransform: 'uppercase', ...FONT_DISPLAY },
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
});
