import AnnouncementBanner from '../../components/announcements/AnnouncementBanner';
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRoute, useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../hooks/useTheme';
import { DiscoverEmbedProvider } from '../../contexts/DiscoverEmbedContext';
import { ExploreStackNavigator } from '../../navigation/ExploreStackNavigator';
import { RoommatesStackNavigator } from '../../navigation/RoommatesStackNavigator';
import { isWholeOrGroupRenterProfile } from '../../utils/wholeApartment';
import { canAccessRoute, resolveAppRole } from '../../utils/roleAccess';
import {
  canShowRoommatesSegment,
  resolveDiscoverTab,
  type DiscoverTab,
} from '../../utils/discoverTab';
import { palette } from '../../constants/tokens';
import { NativeDiscoverTopBar, NativeDiscoverSearchProvider, useNativeDiscoverSearch } from '../../components/NativeDiscoverChrome';
import { useMobileDiscoverModeListener } from '../../components/web/MobileDiscoverChrome';
import { useNativeRenterShell } from '../../components/NativeRenterChrome';

/**
 * Merged Discover hub for iOS/Android and mobile web inside RenterTabNavigator.
 * Combines Explore (listings) and Roommates (peer matching) under one Discover bottom tab
 * with a clean top segmented toggle, while keeping strict per-segment Fair Housing and
 * privacy isolation (ExploreStackNavigator never receives peer roommate fields;
 * RoommatesStackNavigator never receives listing fields).
 */
export function DiscoverScreen(props: { initialTab?: DiscoverTab }) {
  return (
    <NativeDiscoverSearchProvider>
      <DiscoverScreenInner {...props} />
    </NativeDiscoverSearchProvider>
  );
}

function DiscoverScreenInner({ initialTab = 'rooms' }: { initialTab?: DiscoverTab }) {
  const insets = useSafeAreaInsets();
  const windowWidth = useWindowDimensions().width;
  const hideSegmentOnMobileWeb = Platform.OS === 'web' && windowWidth < 768;
  const { theme, isDark } = useTheme();
  const { user } = useAuth();
  const route = useRoute<any>();
  const navigation = useNavigation<any>();

  const wholeOnly = isWholeOrGroupRenterProfile(user as any);
  const allowRoommates = canAccessRoute(resolveAppRole(user as any), 'WebRoommates');
  const showRoommatesToggle = canShowRoommatesSegment({ wholeOnly, allowRoommates });
  const paramTab: string | undefined = route?.params?.tab;
  const userId: string | undefined = (user as any)?.id;

  const [activeTab, setActiveTab] = useState<DiscoverTab>(() =>
    resolveDiscoverTab({ paramTab, initialTab, wholeOnly, allowRoommates })
  );

  const prevParamTabRef = useRef<string | undefined>(paramTab);
  const prevInitialTabRef = useRef<DiscoverTab>(initialTab);
  const prevWholeOnlyRef = useRef<boolean>(wholeOnly);
  const prevAllowRef = useRef<boolean>(allowRoommates);
  const prevUserIdRef = useRef<string | undefined>(userId);

  useEffect(() => {
    const paramChanged = paramTab !== prevParamTabRef.current;
    const initialChanged = initialTab !== prevInitialTabRef.current;
    const wholeChanged = wholeOnly !== prevWholeOnlyRef.current;
    const allowChanged = allowRoommates !== prevAllowRef.current;
    const userChanged = userId !== prevUserIdRef.current;

    prevParamTabRef.current = paramTab;
    prevInitialTabRef.current = initialTab;
    prevWholeOnlyRef.current = wholeOnly;
    prevAllowRef.current = allowRoommates;
    prevUserIdRef.current = userId;

    if (paramChanged || wholeChanged || allowChanged || userChanged) {
      setActiveTab(resolveDiscoverTab({ paramTab, initialTab, wholeOnly, allowRoommates }));
    } else if (initialChanged && !paramTab) {
      setActiveTab(resolveDiscoverTab({ paramTab, initialTab, wholeOnly, allowRoommates }));
    } else if (!showRoommatesToggle) {
      setActiveTab((curr) => (curr === 'roommates' ? 'rooms' : curr));
    }
  }, [paramTab, initialTab, wholeOnly, allowRoommates, userId, showRoommatesToggle]);

  useMobileDiscoverModeListener((next) => {
    if (!showRoommatesToggle && next === 'roommates') return;
    setActiveTab(next);
  });

  const switchSegment = (next: DiscoverTab) => {
    if (!showRoommatesToggle && next === 'roommates') return;
    setActiveTab(next);
    try {
      navigation.setParams?.({ tab: next });
    } catch {
      /* no-op */
    }
  };

  const inRenterShell = useNativeRenterShell();
  // CTO-168 (Errol): Roommates is its own bottom tab, so the Rooms tab always shows listings; old ?tab=roommates links go to Roommates.
  useEffect(() => {
    const raw = typeof paramTab === 'string' ? paramTab.toLowerCase() : undefined;
    if (raw !== 'roommates' || !showRoommatesToggle) return;
    try { navigation.navigate('Roommates' as any); } catch { /* no-op */ }
    try { navigation.setParams?.({ tab: 'rooms' }); } catch { /* no-op */ }
  }, [paramTab, showRoommatesToggle, navigation]);
  const effectiveTab: DiscoverTab = 'rooms';

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]} testID="discover-screen">
      {Platform.OS !== 'web' && !inRenterShell ? <NativeTopBarSlot /> : null}
      {false && showRoommatesToggle && !hideSegmentOnMobileWeb ? (
        <View
          style={[
            styles.segmentBar,
            {
              paddingTop: Math.max(insets.top, 8) + 6,
              backgroundColor: isDark ? (theme.headerBackground || theme.background) : '#FFFFFF',
              borderBottomColor: isDark ? 'rgba(255,255,255,0.08)' : '#E4E6EB',
            },
          ]}
          accessibilityRole="tablist"
          accessibilityLabel="Discover sections"
          testID="discover-segment-bar"
        >
          <View
            style={[
              styles.segmentTrack,
              {
                backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#F2F3F5',
              },
            ]}
          >
            <Pressable
              style={[
                styles.segmentBtn,
                effectiveTab === 'rooms' && [
                  styles.segmentBtnActive,
                  { backgroundColor: palette.coral },
                ],
              ]}
              onPress={() => switchSegment('rooms')}
              accessibilityRole="tab"
              accessibilityState={{ selected: effectiveTab === 'rooms' }}
              accessibilityLabel="Explore listings"
              testID="discover-segment-explore"
            >
              <Text
                style={[
                  styles.segmentText,
                  { color: effectiveTab === 'rooms' ? palette.ink : theme.textSecondary },
                ]}
              >
                Explore
              </Text>
            </Pressable>
            <Pressable
              style={[
                styles.segmentBtn,
                effectiveTab === 'roommates' && [
                  styles.segmentBtnActive,
                  { backgroundColor: palette.coral },
                ],
              ]}
              onPress={() => switchSegment('roommates')}
              accessibilityRole="tab"
              accessibilityState={{ selected: effectiveTab === 'roommates' }}
              accessibilityLabel="Roommates matching"
              testID="discover-segment-roommates"
            >
              <Text
                style={[
                  styles.segmentText,
                  { color: effectiveTab === 'roommates' ? palette.ink : theme.textSecondary },
                ]}
              >
                Roommates
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <AnnouncementBanner />
      <View style={styles.body}>
        <DiscoverEmbedProvider value>
          {effectiveTab === 'rooms' ? <ExploreStackNavigator /> : <RoommatesStackNavigator />}
        </DiscoverEmbedProvider>
      </View>
    </View>
  );
}

function NativeTopBarSlot() {
  const { q, setQ } = useNativeDiscoverSearch();
  return <NativeDiscoverTopBar search={q} onSearch={setQ} />;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  segmentBar: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  segmentTrack: {
    flexDirection: 'row',
    borderRadius: 999,
    padding: 3,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  segmentBtnActive: {
    shadowColor: palette.coral,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  segmentText: {
    fontSize: 15,
    fontWeight: '700',
  },
  body: {
    flex: 1,
  },
});

export default DiscoverScreen;
