import React from 'react';
import { View, Text, ScrollView, StyleSheet, TextInput, Platform, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { C, R, Card, Badge, Button, Avatar, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import {
  getEventById,
  getEventAttendees,
  getEventComments,
  postEventComment,
  rsvpToEvent,
  getEventTypeInfo,
  formatEventDate,
  RhomeEvent,
} from '../../services/eventService';
import { displayNameOf, safeInitials } from '../../utils/displayName';

const TYPE_EMOJI: Record<string, string> = {
  apartment_viewing: '🏘️',
  roommate_meetup: '☕',
  neighborhood_tour: '🗺️',
  social_hangout: '🎉',
  open_house: '🔑',
  move_in_help: '📦',
  community_event: '🌟',
};

function initialsOf(name: string): string {
  return safeInitials(name);
}

function timeAgo(iso?: string): string {
  if (!iso) return '';
  const ms = Date.now() - new Date(iso).getTime();
  const m = Math.round(ms / 60000);
  if (m < 60) return `${Math.max(1, m)}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'Yesterday' : `${d}d ago`;
}

type Rsvp = 'going' | 'maybe' | 'not_going' | null;

export default function WebEventDetailScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const id: string | undefined = route.params?.id;

  const [event, setEvent] = React.useState<RhomeEvent | null>(null);
  const [attendees, setAttendees] = React.useState<any[]>([]);
  const [comments, setComments] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [rsvp, setRsvp] = React.useState<Rsvp>(null);
  const [comment, setComment] = React.useState('');
  const [posting, setPosting] = React.useState(false);

  const load = React.useCallback(async () => {
    if (!user || !id) { setLoading(false); return; }
    setLoading(true);
    try {
      const [ev, atts, cmts] = await Promise.all([
        getEventById(id, user.id),
        getEventAttendees(id),
        getEventComments(id),
      ]);
      setEvent(ev);
      setAttendees(atts || []);
      setComments(cmts || []);
      setRsvp((ev?.myRsvp as Rsvp) || null);
    } catch (err) {
      console.warn('[WebEventDetail] load failed', err);
    } finally {
      setLoading(false);
    }
  }, [id, user]);

  useFocusEffect(React.useCallback(() => { load(); }, [load]));

  const isEventHost = !!user?.id && !!event?.creatorId && String(event.creatorId) === String(user.id);
  const onRsvp = async (status: Exclude<Rsvp, null>) => {
    if (!user || !id) return;
    if (isEventHost && status === 'not_going') {
      notify('Hosts cannot RSVP "Can\'t go" to their own event.');
      return;
    }
    try {
      await rsvpToEvent(id, user.id, status);
      setRsvp(status);
      notify(status === 'going' ? "You're going!" : status === 'maybe' ? 'Marked as maybe' : 'Declined');
      load();
    } catch (e: any) {
      notify(e?.message || 'RSVP failed');
    }
  };

  const onPost = async () => {
    if (!user || !id || !comment.trim()) return;
    setPosting(true);
    try {
      await postEventComment(id, user.id, comment.trim());
      setComment('');
      const cmts = await getEventComments(id);
      setComments(cmts || []);
      notify('Comment posted');
    } catch (e: any) {
      notify(e?.message || 'Failed to post');
    } finally {
      setPosting(false);
    }
  };

  if (loading || !event) {
    return (
      <WebPage>
        <View style={{ padding: 60, alignItems: 'center' }}>
          {loading ? <ActivityIndicator color={C.primary} /> : (
            <>
              <Text style={{ fontWeight: '700', color: C.ink, marginBottom: 8 }}>Event not found</Text>
              <Button label="Back to events" onPress={() => { try { navigation.goBack(); } catch { /* no-op */ } }} />
            </>
          )}
        </View>
      </WebPage>
    );
  }

  const info = getEventTypeInfo(event.eventType);
  const emoji = TYPE_EMOJI[event.eventType] || '📅';
  const goingAttendees = attendees.filter((a: any) => a.status === 'going');
  const goingCount = event.attendeeCount;
  const previewAttendees = goingAttendees.slice(0, 6);
  const moreCount = Math.max(0, goingAttendees.length - previewAttendees.length);
  const hostInitials = initialsOf(event.creatorName);
  const spotsLeft = event.maxAttendees ? Math.max(0, event.maxAttendees - goingCount) : null;

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, maxWidth: 980, alignSelf: 'center', width: '100%' }}>
        <Button label="←  Back" variant="ghost" size="sm" onPress={() => { try { navigation.goBack(); } catch { /* no-op */ } }} style={{ alignSelf: 'flex-start', marginBottom: 14 }} />

        <View style={s.hero}>
          <Text style={{ fontSize: 84 }}>{emoji}</Text>
        </View>

        <Card style={{ marginTop: -24 }}>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
            <Badge variant="info">{info.label}</Badge>
            {event.creatorId === user?.id ? <Badge variant="primary">You're the host</Badge> : null}
          </View>
          <H2>{event.title}</H2>
          <Sub style={{ marginTop: 8 }}>{formatEventDate(event.startsAt)}</Sub>
          {event.locationName || event.locationAddress ? (
            <Sub>📍 {event.locationName || event.locationAddress}</Sub>
          ) : null}

          <View style={s.hostRow}>
            <Avatar initials={hostInitials} gradient={[C.primary, C.secondary]} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', color: C.ink, fontSize: 14 }}>Hosted by {event.creatorName}</Text>
              {event.creatorVerified ? <Sub style={{ fontSize: 12 }}>Verified host</Sub> : null}
            </View>
          </View>

          {event.description ? (
            <Sub style={{ marginTop: 14, lineHeight: 22 }}>{event.description}</Sub>
          ) : null}
        </Card>

        <Card style={{ marginTop: 18 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <H3>Attendees · {goingCount} going</H3>
            {spotsLeft !== null ? <Sub style={{ fontSize: 12 }}>{spotsLeft} spots left</Sub> : null}
          </View>
          {previewAttendees.length === 0 ? (
            <Sub>Be the first to RSVP.</Sub>
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
              {previewAttendees.map((a: any) => {
                const name = displayNameOf(a.user, 'Member');
                return (
                  <View key={a.user?.id || name} style={{ alignItems: 'center', width: 72 }}>
                    <Avatar initials={initialsOf(name)} size={48} />
                    <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink, marginTop: 6 }} numberOfLines={1}>
                      {name}
                    </Text>
                  </View>
                );
              })}
              {moreCount > 0 ? (
                <View style={{ alignItems: 'center', width: 72 }}>
                  <View style={s.moreCircle}>
                    <Text style={{ fontWeight: '700', color: C.ink2 }}>+{moreCount}</Text>
                  </View>
                  <Sub style={{ fontSize: 11, marginTop: 6 }}>more</Sub>
                </View>
              ) : null}
            </View>
          )}
        </Card>

        <Card style={{ marginTop: 18 }}>
          <H3 style={{ marginBottom: 14 }}>Discussion</H3>
          {comments.length === 0 ? (
            <Sub style={{ marginBottom: 14 }}>No comments yet — start the conversation.</Sub>
          ) : (
            <View style={{ gap: 14, marginBottom: 14 }}>
              {comments.map((c: any) => {
                const name = displayNameOf(c.user, 'Someone');
                return (
                  <View key={c.id} style={{ flexDirection: 'row', gap: 10 }}>
                    <Avatar initials={initialsOf(name)} size={36} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: '700', color: C.ink, fontSize: 13 }}>
                        {name}
                        {c.user_id === event.creatorId ? ' (Host)' : ''}{' '}
                        <Text style={{ color: C.ink4, fontWeight: '500', fontSize: 12 }}>· {timeAgo(c.created_at)}</Text>
                      </Text>
                      <Sub style={{ marginTop: 2 }}>{c.content}</Sub>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput value={comment} onChangeText={setComment} placeholder="Add a comment…" placeholderTextColor={C.ink4} style={s.input} editable={!posting} />
            <Button label={posting ? 'Posting…' : 'Post'} onPress={onPost} />
          </View>
        </Card>

        <View style={s.rsvpBar}>
          {isEventHost ? (
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }} testID="event-host-rsvp-guard">
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: C.ink, fontSize: 15 }}>You're hosting this event</Text>
                <Sub style={{ fontSize: 12 }}>Hosts are automatically listed as organizing this event.</Sub>
              </View>
              <Badge variant="primary">Hosting</Badge>
            </View>
          ) : (
            <>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: C.ink, fontSize: 15 }}>Will you join?</Text>
                <Sub style={{ fontSize: 12 }}>Free event · No card required</Sub>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button label="Maybe" variant={rsvp === 'maybe' ? 'primary' : 'outline'} onPress={() => onRsvp('maybe')} />
                <Button label="Can't go" variant={rsvp === 'not_going' ? 'primary' : 'outline'} onPress={() => onRsvp('not_going')} />
                <Button label={rsvp === 'going' ? "You're going" : 'Going'} variant="primary" onPress={() => onRsvp('going')} />
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  hero: { height: 220, borderRadius: R.lg, alignItems: 'center', justifyContent: 'center', backgroundColor: C.primaryLight,
    ...(Platform.OS === 'web' ? ({ backgroundImage: `linear-gradient(135deg, ${C.primaryLight}, ${C.secondaryLight})` } as any) : null),
  },
  hostRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: C.lineLight },
  moreCircle: { width: 48, height: 48, borderRadius: 24, backgroundColor: C.bg3, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff', fontSize: 14, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
  rsvpBar: { marginTop: 18, padding: 18, backgroundColor: C.bg, borderRadius: R.lg, borderWidth: 1, borderColor: C.line, flexDirection: 'row', alignItems: 'center', gap: 16 },
});
