import React from 'react';
import { View, Text, ScrollView, StyleSheet, TextInput, Platform } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { C, R, Card, Badge, Button, Avatar, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';

const EVENTS_BY_ID: Record<string, { title: string; type: string; tag: string; date: string; loc: string; host: string; emoji: string; desc: string; going: number; cap: number }> = {
  e1: { title: 'Williamsburg Rooftop Sunset Mixer', type: 'Social', tag: 'Trending', date: 'Sat, Apr 27 · 6:30 PM – 10:00 PM', loc: '132 N 8th St, Williamsburg, BK', host: 'Jess M.', emoji: '🌇', desc: "Join us for sunset drinks, light bites, and great conversation on one of Williamsburg's best rooftops. Perfect chance to meet potential roommates in a relaxed setting. First round on the house!", going: 24, cap: 40 },
  e2: { title: 'Apartment Hunt Buddy-Up', type: 'Networking', tag: 'Free', date: 'Sun, Apr 28 · 11:00 AM – 1:00 PM', loc: '5th Ave & 9th St, Park Slope', host: 'Rhome Team', emoji: '🏘️', desc: 'Tour open houses with other renters and compare notes. Great way to find a roommate while you find a place. Coffee provided.', going: 18, cap: 30 },
  e3: { title: 'Roommate Speed-Match Night', type: 'Match', tag: 'Hot', date: 'Wed, May 1 · 7:00 PM – 9:30 PM', loc: 'House of Yes, Bushwick', host: 'Alex R.', emoji: '💘', desc: 'Speed-match style mixer. Five-minute rounds, walk away with a shortlist of potential roommates that match your vibe.', going: 36, cap: 50 },
  e4: { title: 'Coffee + Co-working Pop-Up', type: 'Co-work', tag: '', date: 'Fri, May 3 · 10:00 AM – 2:00 PM', loc: 'Court Square, LIC', host: 'Marina S.', emoji: '☕', desc: 'Bring your laptop and meet remote-working renters. Wifi, outlets, and conversation included.', going: 9, cap: 20 },
  m1: { title: 'Williamsburg Rooftop Sunset Mixer', type: 'Social', tag: 'Going', date: 'Sat, Apr 27 · 6:30 PM – 10:00 PM', loc: '132 N 8th St, Williamsburg, BK', host: 'Jess M.', emoji: '🌇', desc: "Join us for sunset drinks, light bites, and great conversation on one of Williamsburg's best rooftops.", going: 24, cap: 40 },
  m2: { title: 'Brunch with Future Roommates', type: 'Social', tag: 'Maybe', date: 'Sun, May 12 · 11:30 AM – 1:30 PM', loc: 'Sunday in Brooklyn, Williamsburg', host: 'Rhome Team', emoji: '🥞', desc: 'Casual brunch with renters in your area. Great way to meet potential roommates over pancakes.', going: 14, cap: 25 },
};

const ATTENDEES = [
  { id: 'a1', name: 'Sarah C.', initials: 'SC', age: 26 },
  { id: 'a2', name: 'Alex R.', initials: 'AR', age: 28 },
  { id: 'a3', name: 'Jordan L.', initials: 'JL', age: 25 },
  { id: 'a4', name: 'Marina S.', initials: 'MS', age: 30 },
  { id: 'a5', name: 'Tom W.', initials: 'TW', age: 27 },
  { id: 'a6', name: 'Priya K.', initials: 'PK', age: 24 },
];

const COMMENTS = [
  { id: 'c1', name: 'Marina S.', initials: 'MS', text: 'So excited! Is the rooftop covered?', time: '2h ago' },
  { id: 'c2', name: 'Jess M. (Host)', initials: 'JM', text: 'Yes! We have a covered area if it rains.', time: '1h ago' },
  { id: 'c3', name: 'Tom W.', initials: 'TW', text: 'Bringing a +1 — that ok?', time: '40m ago' },
];

type Rsvp = 'going' | 'maybe' | 'no' | null;

export default function WebEventDetailScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const id: string = route.params?.id ?? 'e1';
  const event = EVENTS_BY_ID[id] ?? EVENTS_BY_ID.e1;
  const hostInitials = event.host.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
  const [rsvp, setRsvp] = React.useState<Rsvp>(null);
  const [comment, setComment] = React.useState('');

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, maxWidth: 980, alignSelf: 'center', width: '100%' }}>
        <Button label="←  Back" variant="ghost" size="sm" onPress={() => { try { navigation.goBack(); } catch { /* no-op */ } }} style={{ alignSelf: 'flex-start', marginBottom: 14 }} />

        {/* Hero */}
        <View style={s.hero}>
          <Text style={{ fontSize: 84 }}>{event.emoji}</Text>
        </View>

        <Card style={{ marginTop: -24 }}>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
            <Badge variant="info">{event.type}</Badge>
            {event.tag ? <Badge variant="primary">{event.tag}</Badge> : null}
          </View>
          <H2>{event.title}</H2>
          <Sub style={{ marginTop: 8 }}>{event.date}</Sub>
          <Sub>📍 {event.loc}</Sub>

          <View style={s.hostRow}>
            <Avatar initials={hostInitials} gradient={[C.primary, C.secondary]} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', color: C.ink, fontSize: 14 }}>Hosted by {event.host}</Text>
              <Sub style={{ fontSize: 12 }}>Verified host · 4 events</Sub>
            </View>
            <Button label="Message" variant="outline" size="sm" onPress={() => notify('Message host')} />
          </View>

          <Sub style={{ marginTop: 14, lineHeight: 22 }}>{event.desc}</Sub>
        </Card>

        {/* Attendees */}
        <Card style={{ marginTop: 18 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <H3>Attendees · 24 going</H3>
            <Sub style={{ fontSize: 12 }}>16 spots left</Sub>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
            {ATTENDEES.map((a) => (
              <View key={a.id} style={{ alignItems: 'center', width: 72 }}>
                <Avatar initials={a.initials} size={48} />
                <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink, marginTop: 6 }}>{a.name}</Text>
                <Sub style={{ fontSize: 11 }}>{a.age}</Sub>
              </View>
            ))}
            <View style={{ alignItems: 'center', width: 72 }}>
              <View style={[s.moreCircle]}>
                <Text style={{ fontWeight: '700', color: C.ink2 }}>+18</Text>
              </View>
              <Sub style={{ fontSize: 11, marginTop: 6 }}>more</Sub>
            </View>
          </View>
        </Card>

        {/* Comments */}
        <Card style={{ marginTop: 18 }}>
          <H3 style={{ marginBottom: 14 }}>Discussion</H3>
          <View style={{ gap: 14, marginBottom: 14 }}>
            {COMMENTS.map((c) => (
              <View key={c.id} style={{ flexDirection: 'row', gap: 10 }}>
                <Avatar initials={c.initials} size={36} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '700', color: C.ink, fontSize: 13 }}>{c.name} <Text style={{ color: C.ink4, fontWeight: '500', fontSize: 12 }}>· {c.time}</Text></Text>
                  <Sub style={{ marginTop: 2 }}>{c.text}</Sub>
                </View>
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput value={comment} onChangeText={setComment} placeholder="Add a comment…" placeholderTextColor={C.ink4} style={s.input} />
            <Button label="Post" onPress={() => { if (comment.trim()) { setComment(''); notify('Comment posted'); } }} />
          </View>
        </Card>

        {/* RSVP bar */}
        <View style={s.rsvpBar}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '800', color: C.ink, fontSize: 15 }}>Will you join?</Text>
            <Sub style={{ fontSize: 12 }}>Free event · No card required</Sub>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button label="Maybe" variant={rsvp === 'maybe' ? 'primary' : 'outline'} onPress={() => { setRsvp('maybe'); notify('Marked as maybe'); }} />
            <Button label="Can't go" variant={rsvp === 'no' ? 'primary' : 'outline'} onPress={() => { setRsvp('no'); notify('Declined'); }} />
            <Button label="Going" variant="primary" onPress={() => { setRsvp('going'); notify("You're going!"); }} />
          </View>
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
