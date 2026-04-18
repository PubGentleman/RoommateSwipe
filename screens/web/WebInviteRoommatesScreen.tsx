import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, WebPage, Card } from './_shell';
import { notify } from './_actions';

const SUCCESS = '#4CAF50';

type Roommate = {
  id: string;
  name: string;
  status: 'complete' | 'pending';
  prefs?: string[];
};

const ROOMMATES: Roommate[] = [
  { id: 'r1', name: 'Sarah', status: 'complete', prefs: ['Early Bird', 'Clean: 4/5', 'Pet OK', 'Quiet'] },
  { id: 'r2', name: 'Roommate 2', status: 'pending' },
  { id: 'r3', name: 'Roommate 3', status: 'pending' },
];

export default function WebInviteRoommatesScreen() {
  const navigation = useNavigation<any>();
  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  const completed = ROOMMATES.filter((r) => r.status === 'complete').length;
  const total = ROOMMATES.length;
  const pct = Math.round((completed / total) * 100);

  return (
    <WebPage>
      <View style={s.layout}>
        <Pressable onPress={back}><Text style={s.back}>← Back</Text></Pressable>
        <Text style={s.pageTitle}>Roommate Profiles</Text>

        {/* Intro */}
        <Card style={s.introCard}>
          <Text style={[s.introIcon, { color: C.primary }]}>🔗</Text>
          <Text style={s.introTitle}>Invite your existing roommates</Text>
          <Text style={s.introText}>
            Share these links with the people already living in your unit. They'll fill out a quick
            preferences form so Rhome can find someone compatible with everyone.
          </Text>
        </Card>

        {/* Listing badge */}
        <View style={s.listingBadge}>
          <Text style={{ fontSize: 13, color: C.ink2 }}>🏠 456 5th Ave, Park Slope</Text>
        </View>

        {/* Progress */}
        <View style={s.progressRow}>
          <View style={[s.progressBg, { backgroundColor: C.bg2 }]}>
            <View style={{ width: `${pct}%`, height: '100%', borderRadius: 4, backgroundColor: C.primary }} />
          </View>
          <Text style={s.progressText}>{completed}/{total} completed</Text>
        </View>

        {ROOMMATES.map((r) => <RoommateCard key={r.id} r={r} />)}
      </View>
    </WebPage>
  );
}

function RoommateCard({ r }: { r: Roommate }) {
  const complete = r.status === 'complete';
  return (
    <Card style={{ padding: 16, marginBottom: 10 }}>
      <View style={s.headerRow}>
        <View
          style={[
            s.avatar,
            complete && { backgroundColor: 'rgba(76,175,80,0.10)' },
          ]}
        >
          <Text
            style={[
              { fontSize: 18, color: C.ink3 },
              complete && { color: SUCCESS, fontWeight: '800' },
            ]}
          >
            {complete ? '✓' : '👤'}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.name}>{r.name}</Text>
          <Text style={[s.status, { color: complete ? SUCCESS : C.ink3 }]}>
            {complete ? 'Profile completed' : 'Waiting for response'}
          </Text>
        </View>
      </View>

      {complete && r.prefs ? (
        <View style={s.prefsGrid}>
          {r.prefs.map((p) => (
            <View key={p} style={[s.prefChip, { backgroundColor: C.bg2 }]}>
              <Text style={s.prefText}>{p}</Text>
            </View>
          ))}
        </View>
      ) : (
        <View style={s.actionRow}>
          <Pressable
            onPress={() => notify('Share invite link')}
            style={[s.shareBtn, { backgroundColor: C.primary }]}
          >
            <Text style={s.shareText}>🔗 Share Link</Text>
          </Pressable>
          <Pressable
            onPress={() => notify('Link copied')}
            style={[s.copyBtn, { borderColor: C.line, backgroundColor: C.bg }]}
          >
            <Text style={s.copyText}>Copy</Text>
          </Pressable>
        </View>
      )}
    </Card>
  );
}

const s = StyleSheet.create({
  layout: { maxWidth: 560, width: '100%', alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 32 },
  back: { color: C.ink2, fontSize: 14, marginBottom: 16 },
  pageTitle: { fontSize: 20, fontWeight: '800', color: C.ink, marginBottom: 20 },

  introCard: {
    alignItems: 'center', padding: 24, marginBottom: 16,
  },
  introIcon: { fontSize: 28, marginBottom: 10 },
  introTitle: { fontSize: 17, fontWeight: '800', color: C.ink, marginBottom: 6, textAlign: 'center' },
  introText: { fontSize: 13, color: C.ink2, lineHeight: 19, textAlign: 'center' },

  listingBadge: {
    alignSelf: 'flex-start',
    paddingVertical: 6, paddingHorizontal: 12, borderRadius: 8,
    backgroundColor: C.bg, borderWidth: 1, borderColor: C.line,
    marginBottom: 16,
  },

  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 20 },
  progressBg: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden' },
  progressText: { fontSize: 13, fontWeight: '700', color: C.ink2 },

  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 },
  avatar: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: C.bg2,
    alignItems: 'center', justifyContent: 'center',
  },
  name: { fontSize: 15, fontWeight: '800', color: C.ink },
  status: { fontSize: 12, marginTop: 2 },

  prefsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  prefChip: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 8 },
  prefText: { fontSize: 12, color: C.ink2 },

  actionRow: { flexDirection: 'row', gap: 8 },
  shareBtn: {
    flex: 1, paddingVertical: 10, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
  },
  shareText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  copyBtn: {
    paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10,
    borderWidth: 1, alignItems: 'center', justifyContent: 'center',
  },
  copyText: { fontSize: 13, color: C.ink2, fontWeight: '700' },
});
