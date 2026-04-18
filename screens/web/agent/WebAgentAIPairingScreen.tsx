import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { A, R, AgentShell, Card, Btn, H3, H4, Sub, Small } from './_shell';

const MEMBERS = [
  { initials: 'SC', name: 'Sarah Chen', age: '26 years old', occ: 'UX Designer', trait: 'Early riser, clean, $2,200 budget', color: '#FF6B6B' },
  { initials: 'AR', name: 'Alex Rivera', age: '28 years old', occ: 'Software Engineer', trait: 'Night owl, tidy, $2,400 budget', color: '#5B7FFF' },
  { initials: 'JL', name: 'Jordan Lee', age: '25 years old', occ: 'Graduate Student', trait: 'Flexible schedule, $1,800 budget', color: '#4ECDC4' },
];

const REASONS = [
  'Combined budget of $6,400/mo comfortably covers $4,200 rent',
  'All three prefer Park Slope / nearby neighborhoods',
  'Compatible cleanliness standards (all rate 4+/5)',
  'Complementary schedules reduce bathroom/kitchen conflicts',
];

const CONFIRMS = [
  'Alex and Jordan have different sleep schedules — discuss noise expectations',
  "Sarah's move-in date is 2 weeks before others — confirm overlap period",
];

const NOT_REC = [
  { name: 'Kevin Park', reason: 'Budget too low for this listing ($1,200/mo max)' },
  { name: 'Priya Sharma', reason: "Preferred neighborhoods don't overlap" },
];

export default function WebAgentAIPairingScreen() {
  const nav = useNavigation<any>();
  const back = () => { try { nav.goBack(); } catch { /* no-op */ } };
  return (
    <AgentShell activeKey="WebAgentBuildGroup">
      <View style={s.headerRow}>
        <Pressable style={s.backBtn} onPress={back}><Text style={{ fontSize: 18 }}>←</Text></Pressable>
        <View style={{ flex: 1 }}>
          <H3>AI Pairing Results</H3>
          <Small style={{ marginTop: 4 }}>Claude AI analyzed your shortlist and found the best match</Small>
        </View>
      </View>

      <Card style={{ marginBottom: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: A.ink, marginBottom: 4 }}>Park Slope Victorian 3BR</Text>
          <Text style={{ fontSize: 13, color: A.ink2, marginBottom: 8 }}>$4,200/mo  •  3BR/1BA  •  Park Slope</Text>
          <View style={s.tagPill}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: A.primaryDark }}>⭐ 5 renters in shortlist</Text>
          </View>
        </View>
      </Card>

      <Card style={{ marginBottom: 24, padding: 28 }}>
        <View style={s.confidence}>
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 14 }}>⚡ 87% confidence</Text>
        </View>
        <Text style={{ fontSize: 24, fontWeight: '800', color: A.ink, lineHeight: 32 }}>
          Sarah, Alex, and Jordan form the strongest group for this listing
        </Text>
      </Card>

      <Text style={s.sectionTitle}>Recommended Group</Text>
      <View style={s.memberGrid}>
        {MEMBERS.map((m) => (
          <View key={m.initials} style={s.memberCard}>
            <View style={[s.memberAvatar, { backgroundColor: m.color }]}>
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 20 }}>{m.initials}</Text>
            </View>
            <H4 style={{ textAlign: 'center', marginBottom: 4 }}>{m.name}</H4>
            <Small style={{ textAlign: 'center' }}>{m.age}</Small>
            <Small style={{ textAlign: 'center', marginBottom: 12 }}>{m.occ}</Small>
            <View style={s.traitBox}>
              <Text style={{ fontSize: 13, color: A.ink2, lineHeight: 18, textAlign: 'center' }}>{m.trait}</Text>
            </View>
          </View>
        ))}
      </View>

      <Card style={{ marginBottom: 24 }}>
        <H4 style={{ marginBottom: 16 }}>Why this group works</H4>
        <View style={{ gap: 12 }}>
          {REASONS.map((r, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: A.primary, marginTop: 6 }} />
              <Text style={{ flex: 1, fontSize: 14, color: A.ink2, lineHeight: 21 }}>{r}</Text>
            </View>
          ))}
        </View>
      </Card>

      <View style={[s.confirmCard]}>
        <H4 style={{ marginBottom: 16 }}>⚠️  Things to confirm</H4>
        <View style={{ gap: 12 }}>
          {CONFIRMS.map((c, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
              <Text style={{ fontSize: 14, color: A.warning, marginTop: 1 }}>⊘</Text>
              <Text style={{ flex: 1, fontSize: 14, color: A.ink2, lineHeight: 21 }}>{c}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={s.altCard}>
        <Text style={{ fontSize: 32 }}>💡</Text>
        <View style={{ flex: 1 }}>
          <Small style={{ marginBottom: 4, fontWeight: '700', letterSpacing: 0.5 }}>ALTERNATIVE OPTION</Small>
          <Text style={{ fontSize: 14, color: A.ink, fontWeight: '500' }}>
            Replace Jordan with Maya (24, Marketing) for higher budget coverage but slightly lower compatibility (84%)
          </Text>
        </View>
      </View>

      <Card style={{ marginBottom: 24 }}>
        <H4 style={{ marginBottom: 16 }}>Not recommended</H4>
        <View style={{ gap: 12 }}>
          {NOT_REC.map((n) => (
            <View key={n.name} style={s.notRecRow}>
              <Text style={{ fontSize: 16 }}>✗</Text>
              <Text style={{ flex: 1, fontSize: 14, color: A.ink2 }}>
                <Text style={{ fontWeight: '700', color: A.ink }}>{n.name}</Text> — {n.reason}
              </Text>
            </View>
          ))}
        </View>
      </Card>

      <View style={{ flexDirection: 'row', gap: 12, marginTop: 16, marginBottom: 16 }}>
        <Btn label="✓  Use This Group" onPress={() => { try { nav.navigate('WebAgentGroupDetail' as any); } catch { /* no-op */ } }} style={{ flex: 1, paddingVertical: 14 }} />
        <Btn label="⟳  Use Alternative" variant="outline" onPress={() => { try { nav.goBack(); } catch { /* no-op */ } }} style={{ flex: 1, paddingVertical: 14 }} />
      </View>
      <Text style={{ fontSize: 12, color: A.ink3, textAlign: 'center', paddingTop: 8 }}>Powered by Claude AI</Text>
    </AgentShell>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 32 },
  backBtn: { width: 40, height: 40, borderRadius: 999, borderWidth: 1, borderColor: A.line, backgroundColor: A.bg, alignItems: 'center', justifyContent: 'center' },
  tagPill: { alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: A.primaryLight },
  confidence: { alignSelf: 'flex-start', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999, backgroundColor: A.primary, marginBottom: 16 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: A.ink, marginBottom: 16, marginTop: 8 },
  memberGrid: { flexDirection: 'row', gap: 16, marginBottom: 32 },
  memberCard: { flex: 1, padding: 20, backgroundColor: A.bg, borderWidth: 1, borderColor: A.line, borderRadius: R.lg, alignItems: 'center' },
  memberAvatar: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  traitBox: { padding: 8, backgroundColor: A.bg2, borderRadius: R.md, width: '100%' },
  confirmCard: { backgroundColor: A.bg, borderWidth: 1, borderColor: A.warningLight, borderLeftWidth: 4, borderLeftColor: A.warning, borderRadius: R.lg, padding: 24, marginBottom: 24 },
  altCard: { backgroundColor: A.bg2, borderWidth: 1, borderColor: A.line, borderRadius: R.lg, padding: 24, marginBottom: 24, flexDirection: 'row', alignItems: 'center', gap: 16 },
  notRecRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, backgroundColor: A.bg2, borderRadius: R.md },
});
