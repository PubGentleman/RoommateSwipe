import React from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable, ActivityIndicator } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { C, R, Card, Badge, Button, H2, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import {
  getUpcomingEvents,
  getMyEvents,
  rsvpToEvent,
  getEventTypeInfo,
  formatEventDate,
  RhomeEvent,
} from '../../services/eventService';

type Tab = 'discover' | 'mine';

const TYPE_EMOJI: Record<string, string> = {
  apartment_viewing: '🏘️',
  roommate_meetup: '☕',
  neighborhood_tour: '🗺️',
  social_hangout: '🎉',
  open_house: '🔑',
  move_in_help: '📦',
  community_event: '🌟',
};

function emojiFor(t: string) {
  return TYPE_EMOJI[t] || '📅';
}

export default function WebEventsScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [tab, setTab] = React.useState<Tab>('discover');
  const [discover, setDiscover] = React.useState<RhomeEvent[]>([]);
  const [hosting, setHosting] = React.useState<RhomeEvent[]>([]);
  const [attending, setAttending] = React.useState<RhomeEvent[]>([]);
  const [loading, setLoading] = React.useState(true);

  const load = React.useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    setLoading(true);
    try {
      const withTimeout = <T,>(p: Promise<T>, ms = 10000): Promise<T> =>
        Promise.race([
          p,
          new Promise<T>((_, reject) => setTimeout(() => reject(new Error('Request timed out')), ms)),
        ]);
      const [up, mine] = await Promise.all([
        withTimeout(getUpcomingEvents(user.id, undefined, undefined, 20, 0)).catch((e) => {
          console.warn('[WebEvents] upcoming', e); return [] as RhomeEvent[];
        }),
        withTimeout(getMyEvents(user.id)).catch((e) => {
          console.warn('[WebEvents] mine', e); return { hosting: [] as RhomeEvent[], attending: [] as RhomeEvent[] };
        }),
      ]);
      setDiscover(up);
      setHosting(mine.hosting);
      setAttending(mine.attending);
    } catch (err) {
      console.warn('[WebEvents] load failed', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useFocusEffect(React.useCallback(() => { load(); }, [load]));

  const onRsvp = async (eventId: string) => {
    if (!user) { notify('Please sign in'); return; }
    try {
      await rsvpToEvent(eventId, user.id, 'going');
      notify('RSVP saved');
      load();
    } catch (e: any) {
      notify(e?.message || 'RSVP failed');
    }
  };

  const go = (k: string, p?: any) => { try { navigation.navigate(k as any, p); } catch { /* no-op */ } };

  const mine = [...hosting, ...attending];

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, maxWidth: 1100, alignSelf: 'center', width: '100%' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 18 }}>
          <View>
            <H2>Community Events</H2>
            <Sub style={{ marginTop: 6 }}>Meet roommates and renters near you</Sub>
          </View>
          <Button label="+  Create event" variant="primary" onPress={() => go('WebCreateEvent')} />
        </View>

        <View style={s.tabs}>
          <Pressable onPress={() => setTab('discover')} style={[s.tab, tab === 'discover' && s.tabActive]}>
            <Text style={[s.tabText, tab === 'discover' && s.tabTextActive]}>Discover{discover.length ? ` · ${discover.length}` : ''}</Text>
          </Pressable>
          <Pressable onPress={() => setTab('mine')} style={[s.tab, tab === 'mine' && s.tabActive]}>
            <Text style={[s.tabText, tab === 'mine' && s.tabTextActive]}>My events{mine.length ? ` · ${mine.length}` : ''}</Text>
          </Pressable>
        </View>

        {loading ? (
          <View style={{ padding: 40, alignItems: 'center' }}>
            <ActivityIndicator color={C.primary} />
          </View>
        ) : tab === 'discover' ? (
          discover.length === 0 ? (
            <Card>
              <View style={{ alignItems: 'center', paddingVertical: 32 }}>
                <Text style={{ fontWeight: '700', color: C.ink }}>No upcoming events</Text>
                <Sub style={{ marginTop: 4 }}>Be the first to create one for your area</Sub>
              </View>
            </Card>
          ) : (
            <View style={s.grid}>
              {discover.map((e) => {
                const info = getEventTypeInfo(e.eventType);
                return (
                  <View key={e.id} style={s.card}>
                    <Pressable onPress={() => go('WebEventDetail', { id: e.id })}>
                      <View style={s.thumb}>
                        <Text style={{ fontSize: 56 }}>{emojiFor(e.eventType)}</Text>
                      </View>
                      <View style={{ padding: 16, paddingBottom: 8 }}>
                        <Badge variant="info">{info.label}</Badge>
                        <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink, marginTop: 8 }}>{e.title}</Text>
                        <Sub style={{ marginTop: 6 }}>{formatEventDate(e.startsAt)}</Sub>
                        <Sub style={{ marginTop: 2 }}>{e.locationName || e.locationAddress || 'TBD'} · Hosted by {e.creatorName}</Sub>
                      </View>
                    </Pressable>
                    <View style={[s.cardFooter, { paddingHorizontal: 16, paddingBottom: 16 }]}>
                      <Text style={{ fontSize: 13, color: C.ink2, fontWeight: '600' }}>
                        {e.attendeeCount}{e.maxAttendees ? `/${e.maxAttendees}` : ''} going
                      </Text>
                      {e.myRsvp === 'going' ? (
                        <Badge variant="success">You're going</Badge>
                      ) : (
                        <Button label="RSVP" size="sm" variant="outline" onPress={() => onRsvp(e.id)} />
                      )}
                    </View>
                  </View>
                );
              })}
            </View>
          )
        ) : mine.length === 0 ? (
          <Card>
            <View style={{ alignItems: 'center', paddingVertical: 32 }}>
              <Text style={{ fontWeight: '700', color: C.ink }}>You haven't joined any events</Text>
              <Sub style={{ marginTop: 4 }}>Discover events above and RSVP to see them here</Sub>
            </View>
          </Card>
        ) : (
          <View style={{ gap: 12 }}>
            {mine.map((e) => (
              <Pressable key={e.id} onPress={() => go('WebEventDetail', { id: e.id })}>
                <Card>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                    <View style={s.miniThumb}><Text style={{ fontSize: 28 }}>{emojiFor(e.eventType)}</Text></View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>{e.title}</Text>
                      <Sub style={{ marginTop: 2 }}>{formatEventDate(e.startsAt)}</Sub>
                    </View>
                    <Badge variant={e.creatorId === user?.id ? 'primary' : 'success'}>
                      {e.creatorId === user?.id ? 'Hosting' : 'Going'}
                    </Badge>
                  </View>
                </Card>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.line, marginBottom: 18, gap: 24 },
  tab: { paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: C.primary },
  tabText: { color: C.ink3, fontWeight: '600' },
  tabTextActive: { color: C.primary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  card: { width: 'calc(33.333% - 11px)' as any, backgroundColor: C.bg, borderRadius: R.lg, borderWidth: 1, borderColor: C.line, overflow: 'hidden' },
  thumb: { height: 140, backgroundColor: C.primaryLight, alignItems: 'center', justifyContent: 'center', position: 'relative' as any },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 },
  miniThumb: { width: 56, height: 56, borderRadius: R.md, backgroundColor: C.primaryLight, alignItems: 'center', justifyContent: 'center' },
});
