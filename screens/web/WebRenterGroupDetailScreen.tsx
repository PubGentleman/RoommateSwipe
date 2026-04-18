import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { H, R, HostShell, Card } from './host/_shell';
import { notify } from './_actions';

const GREEN = '#4ADE80';
const BLUE = '#3B82F6';
const PINK = '#EC4899';
const VERIFIED = '#3ECF8E';

type Member = {
  initial: string;
  ringColors: [string, string];
  name: string;
  detail: string;
  bio: string;
  verified?: boolean;
  couple?: boolean;
  cleanliness: number;
  social: number;
  chips: string[];
  reportable?: boolean;
};

const MEMBERS: Member[] = [
  {
    initial: 'A',
    ringColors: ['#667EEA', '#764BA2'],
    name: 'Alex Rivera',
    detail: '26 · Software Engineer',
    bio: 'Love exploring new restaurants and weekend hikes. Early riser who keeps things tidy.',
    verified: true,
    cleanliness: 90, social: 60,
    chips: ['9-5 schedule', 'No pets', 'Non-smoker', 'Cooking', 'Hiking'],
    reportable: true,
  },
  {
    initial: 'J',
    ringColors: ['#F59E0B', '#EF4444'],
    name: 'Jordan Kim',
    detail: '24 · Graphic Designer',
    bio: 'Creative soul who enjoys cooking and movie nights. Flexible schedule.',
    cleanliness: 80, social: 80,
    chips: ['Flexible', 'Non-smoker', 'Music', 'Travel'],
  },
  {
    initial: 'T',
    ringColors: ['#4ADE80', '#3B82F6'],
    name: 'Taylor Morgan',
    detail: '28 · Marketing Manager',
    bio: 'Fitness enthusiast and early morning runner. Loves a clean space.',
    couple: true,
    cleanliness: 100, social: 40,
    chips: ['9-5 schedule', 'Pet OK', 'Cooking', 'Hiking', 'Music'],
  },
];

export default function WebRenterGroupDetailScreen() {
  const navigation = useNavigation<any>();
  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };
  const compose = () => { try { navigation.navigate('WebGroupOutreach' as any, { id: 'detail' }); } catch { /* no-op */ } };

  return (
    <HostShell activeKey="WebBrowseRenterGroups" noPadding>
      <View style={s.layout}>
        <Pressable onPress={back}><Text style={s.back}>← Back to Matches</Text></Pressable>

        {/* Group Header */}
        <Card style={{ padding: 20, marginBottom: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 }}>
            <View
              style={[
                s.scoreBadge,
                { backgroundImage: 'linear-gradient(135deg, #4ADE80, #22C55E)' } as any,
              ]}
            >
              <Text style={s.scoreText}>92</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.groupTitle}>3 Roommates · East Village</Text>
              <Text style={s.groupSubtitle}>Pi Matched · 3 Bedrooms</Text>
            </View>
          </View>
          <View style={s.metaRow}>
            <Text style={s.metaItem}>💰 $1,200–$1,800/mo</Text>
            <Text style={s.metaItem}>📅 Move-in: Jun 1</Text>
            <Text style={s.metaItem}>👥 Mixed (2M/1F)</Text>
          </View>
        </Card>

        {/* Members */}
        <Section title={`MEMBERS (${MEMBERS.length})`}>
          {MEMBERS.map((m) => <MemberCard key={m.initial + m.name} m={m} />)}
        </Section>

        {/* Outreach */}
        <Section title="SEND A MESSAGE">
          <Card style={{ padding: 16 }}>
            <View style={s.outreachStatus}>
              <Text style={{ fontSize: 14 }}>✉</Text>
              <Text style={s.outreachStatusText}>1 outreach credit remaining this month</Text>
            </View>
            <Text style={s.quotaText}>Free plan: 2 messages/month · Upgrade for unlimited</Text>
            <Pressable
              onPress={compose}
              style={[
                s.composeBtn,
                { backgroundImage: `linear-gradient(90deg, ${H.primary}, #FF8A7A)` } as any,
              ]}
            >
              <Text style={s.composeText}>✉ Compose Message</Text>
            </Pressable>
          </Card>
        </Section>
      </View>
    </HostShell>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 20 }}>
      <Text style={s.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function MemberCard({ m }: { m: Member }) {
  return (
    <Card style={{ padding: 16, marginBottom: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 }}>
        <View
          style={[
            s.avatar,
            { backgroundImage: `linear-gradient(135deg, ${m.ringColors[0]}, ${m.ringColors[1]})` } as any,
          ]}
        >
          <Text style={s.avatarText}>{m.initial}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <Text style={s.memberName}>{m.name}</Text>
            {m.verified ? (
              <View style={[s.tinyBadge, { backgroundColor: 'rgba(62,207,142,0.10)' }]}>
                <Text style={{ fontSize: 11, fontWeight: '800', color: VERIFIED }}>✓ Verified</Text>
              </View>
            ) : null}
            {m.couple ? (
              <View style={[s.tinyBadge, { backgroundColor: 'rgba(236,72,153,0.10)' }]}>
                <Text style={{ fontSize: 11, fontWeight: '800', color: PINK }}>💕 Couple</Text>
              </View>
            ) : null}
          </View>
          <Text style={s.memberDetail}>{m.detail}</Text>
        </View>
      </View>

      <Text style={s.memberBio}>{m.bio}</Text>

      <Bar label="Cleanliness" value={m.cleanliness} color={GREEN} />
      <Bar label="Social"      value={m.social}      color={BLUE} />

      <View style={s.chipRow}>
        {m.chips.map((c) => (
          <View key={c} style={s.lifestyleChip}>
            <Text style={s.lifestyleText}>{c}</Text>
          </View>
        ))}
      </View>

      {m.reportable ? (
        <Pressable onPress={() => notify('Report member')} style={s.reportRow}>
          <Text style={s.reportText}>⚑ Report this member</Text>
        </Pressable>
      ) : null}
    </Card>
  );
}

function Bar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={s.barRow}>
      <Text style={s.barLabel}>{label}</Text>
      <View style={[s.barTrack, { backgroundColor: H.bg2 }]}>
        <View style={{ width: `${value}%`, height: '100%', borderRadius: 3, backgroundColor: color }} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  layout: { maxWidth: 600, width: '100%', alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 32 },
  back: { color: H.ink2, fontSize: 14, marginBottom: 16 },

  scoreBadge: {
    width: 52, height: 52, borderRadius: 26,
    alignItems: 'center', justifyContent: 'center',
  },
  scoreText: { fontSize: 18, fontWeight: '800', color: '#fff' },
  groupTitle: { fontSize: 18, fontWeight: '800', color: H.ink },
  groupSubtitle: { fontSize: 13, color: H.ink2, marginTop: 2 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metaItem: { fontSize: 13, color: H.ink2 },

  sectionTitle: { fontSize: 14, fontWeight: '800', color: H.ink, marginBottom: 10, letterSpacing: 0.5 },

  avatar: {
    width: 48, height: 48, borderRadius: 24,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#667EEA',
  },
  avatarText: { color: '#fff', fontSize: 18, fontWeight: '800' },
  memberName: { fontSize: 15, fontWeight: '800', color: H.ink },
  memberDetail: { fontSize: 13, color: H.ink2, marginTop: 1 },
  memberBio: { fontSize: 13, color: H.ink2, lineHeight: 19, marginBottom: 10 },

  tinyBadge: { paddingVertical: 2, paddingHorizontal: 8, borderRadius: 6 },

  barRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  barLabel: { fontSize: 12, color: H.ink3, width: 80 },
  barTrack: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },

  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  lifestyleChip: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 8, backgroundColor: H.bg2 },
  lifestyleText: { fontSize: 12, color: H.ink2 },

  reportRow: { paddingVertical: 10, paddingHorizontal: 0, marginTop: 8, alignSelf: 'flex-start' },
  reportText: { fontSize: 13, color: H.ink3 },

  outreachStatus: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 10, paddingHorizontal: 10, borderRadius: 10,
    backgroundColor: H.bg2, marginBottom: 12,
  },
  outreachStatusText: { fontSize: 13, color: H.ink2 },
  quotaText: { fontSize: 12, color: H.ink3, marginBottom: 10 },

  composeBtn: {
    width: '100%', paddingVertical: 14, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: H.primary,
  },
  composeText: { color: '#fff', fontSize: 15, fontWeight: '800' },
});
