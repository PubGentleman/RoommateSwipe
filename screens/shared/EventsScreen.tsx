import React, { useState, useCallback, useEffect } from 'react';
import { View, Text, StyleSheet, Pressable, FlatList, ActivityIndicator, RefreshControl, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '../../components/VectorIcons';
import { AppHeader } from '../../components/AppHeader';
import { EventCard } from '../../components/EventCard';
import { useAuth } from '../../contexts/AuthContext';
import { useEventsBadge } from '../../contexts/EventsBadgeContext';
import {
  getUpcomingEvents,
  getMyEvents,
  rsvpToEvent,
  EVENT_TYPES,
  type RhomeEvent,
} from '../../services/eventService';
import { useTheme } from '@/hooks/useTheme';

import { palette } from '../../constants/tokens';
const FILTER_TABS = [
  { key: 'all', label: 'All' },
  ...EVENT_TYPES.map(t => ({ key: t.key, label: t.label.split(' ')[0] })),
];

export function EventsScreen() {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const { refreshEventBadge } = useEventsBadge();
  const insets = useSafeAreaInsets();
  const canGoBack = navigation.canGoBack();

  const [activeTab, setActiveTab] = useState<'discover' | 'my'>('discover');
  const [filterType, setFilterType] = useState('all');
  const [events, setEvents] = useState<RhomeEvent[]>([]);
  const [hosting, setHosting] = useState<RhomeEvent[]>([]);
  const [attending, setAttending] = useState<RhomeEvent[]>([]);
  const [past, setPast] = useState<RhomeEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadDiscover = useCallback(async () => {
    if (!user?.id) return;
    try {
      const data = await getUpcomingEvents(
        user.id,
        undefined,
        filterType === 'all' ? undefined : filterType
      );
      setEvents(data);
    } catch (err) {
      console.error('[Events] load error:', err);
    }
  }, [user?.id, filterType]);

  const loadMyEvents = useCallback(async () => {
    if (!user?.id) return;
    try {
      const data = await getMyEvents(user.id);
      setHosting(data.hosting);
      setAttending(data.attending);
      setPast(data.past);
    } catch (err) {
      console.error('[Events] my events error:', err);
    }
  }, [user?.id]);

  useEffect(() => {
    setLoading(true);
    if (activeTab === 'discover') {
      loadDiscover().finally(() => setLoading(false));
    } else {
      loadMyEvents().finally(() => setLoading(false));
    }
  }, [activeTab, loadDiscover, loadMyEvents]);

  const onRefresh = async () => {
    setRefreshing(true);
    if (activeTab === 'discover') {
      await loadDiscover();
    } else {
      await loadMyEvents();
    }
    setRefreshing(false);
  };

  const handleRsvp = async (eventId: string) => {
    if (!user?.id) return;
    try {
      await rsvpToEvent(eventId, user.id, 'going');
      if (activeTab === 'discover') await loadDiscover();
      else await loadMyEvents();
      refreshEventBadge();
    } catch {}
  };

  useEffect(() => {
    refreshEventBadge();
  }, [refreshEventBadge]);

  const renderEvent = ({ item }: { item: RhomeEvent }) => (
    <EventCard
      event={item}
      onPress={() => navigation.navigate('EventDetail', { eventId: item.id })}
      onRsvp={() => handleRsvp(item.id)}
    />
  );

  return (
    <View style={styles.container}>
      <AppHeader
        title="Events"
        mode={canGoBack ? 'back' : 'tab'}
        role="renter"
        rightActions={
          <Pressable
            onPress={() => navigation.navigate('CreateEvent', {})}
            style={styles.createBtn}
            accessibilityLabel="Create event"
            accessibilityRole="button"
          >
            <Feather name="plus" size={18} color={theme.text} />
          </Pressable>
        }
        bottomContent={
          <View style={styles.tabRow}>
            <Pressable
              style={[styles.tab, activeTab === 'discover' && styles.tabActive]}
              onPress={() => setActiveTab('discover')}
            >
              <Text style={[styles.tabText, activeTab === 'discover' && styles.tabTextActive]}>
                Discover
              </Text>
            </Pressable>
            <Pressable
              style={[styles.tab, activeTab === 'my' && styles.tabActive]}
              onPress={() => setActiveTab('my')}
            >
              <Text style={[styles.tabText, activeTab === 'my' && styles.tabTextActive]}>
                My Events
              </Text>
            </Pressable>
          </View>
        }
      />

      {activeTab === 'discover' ? (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
            style={styles.filterScroll}
          >
            {FILTER_TABS.map(f => (
              <Pressable
                key={f.key}
                style={[styles.filterChip, filterType === f.key && styles.filterChipActive]}
                onPress={() => setFilterType(f.key)}
              >
                <Text style={[styles.filterChipText, filterType === f.key && styles.filterChipTextActive]}>
                  {f.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
          {loading ? (
            <View style={styles.center}>
              <ActivityIndicator color={palette.coral} />
            </View>
          ) : events.length === 0 ? (
            <View style={styles.center}>
              <Feather name="calendar" size={40} color={theme.textSecondary} />
              <Text style={styles.emptyText}>No upcoming events in your area</Text>
              <Pressable
                style={styles.emptyBtn}
                onPress={() => navigation.navigate('CreateEvent', {})}
              >
                <Text style={styles.emptyBtnText}>Create an Event</Text>
              </Pressable>
            </View>
          ) : (
            <FlatList
              data={events}
              renderItem={renderEvent}
              keyExtractor={item => item.id}
              contentContainerStyle={styles.list}
              refreshControl={
                <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.coral} />
              }
            />
          )}
        </>
      ) : (
        <ScrollView
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.coral} />
          }
        >
          {loading ? (
            <View style={styles.center}>
              <ActivityIndicator color={palette.coral} />
            </View>
          ) : (
            <>
              {hosting.length > 0 ? (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Hosting</Text>
                  {hosting.map(e => (
                    <EventCard
                      key={e.id}
                      event={e}
                      compact
                      onPress={() => navigation.navigate('EventDetail', { eventId: e.id })}
                    />
                  ))}
                </View>
              ) : null}
              {attending.length > 0 ? (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Attending</Text>
                  {attending.map(e => (
                    <EventCard
                      key={e.id}
                      event={e}
                      compact
                      onPress={() => navigation.navigate('EventDetail', { eventId: e.id })}
                    />
                  ))}
                </View>
              ) : null}
              {hosting.length === 0 && attending.length === 0 ? (
                <View style={styles.center}>
                  <Feather name="calendar" size={40} color={theme.textSecondary} />
                  <Text style={styles.emptyText}>You haven't joined any events yet</Text>
                </View>
              ) : null}
              {past.length > 0 ? (
                <View style={styles.section}>
                  <Text style={[styles.sectionTitle, { color: theme.textFaint }]}>Past Events</Text>
                  {past.map(e => (
                    <EventCard
                      key={e.id}
                      event={e}
                      compact
                      onPress={() => navigation.navigate('EventDetail', { eventId: e.id })}
                    />
                  ))}
                </View>
              ) : null}
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.background,
  },
  createBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: palette.coral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabRow: {
    flexDirection: 'row',
    gap: 4,
    marginTop: 8,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 10,
  },
  tabActive: {
    backgroundColor: 'rgba(255,107,91,0.12)',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textFaint,
  },
  tabTextActive: {
    color: palette.coral,
  },
  filterScroll: {
    flexGrow: 0,
  },
  filterRow: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 8,
    alignItems: 'center',
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: theme.card,
  },
  filterChipActive: {
    backgroundColor: 'rgba(255,107,91,0.15)',
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.textMuted,
  },
  filterChipTextActive: {
    color: palette.coral,
  },
  list: {
    padding: 16,
    paddingBottom: 100,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
    gap: 12,
  },
  emptyText: {
    fontSize: 14,
    color: theme.textFaint,
    textAlign: 'center',
  },
  emptyBtn: {
    borderWidth: 1,
    borderColor: palette.coral,
    borderRadius: 10,
    paddingHorizontal: 20,
    paddingVertical: 10,
    marginTop: 8,
  },
  emptyBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: palette.coral,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 12,
  },
});
