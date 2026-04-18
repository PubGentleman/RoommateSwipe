import React from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import { A, R, AgentShell, Card, H1, H3, H4, Sub, Small } from './_shell';

const REQUIREMENTS = [
  { name: 'Account age', details: '4 months (≥2 required) — Met', met: true },
  { name: 'License verified', details: 'Verified — Met', met: true },
  { name: 'Paid plan', details: 'Pro (not pay_per_use) — Met', met: true },
  { name: 'Placements', details: '12 charged placements (≥3 required) — Met', met: true },
  { name: 'Reviews', details: '8 reviews (≥5 required) — Met', met: true },
  { name: 'Average rating', details: '4.5 (≥4.7 required) — Improve by 0.2 stars', met: false },
  { name: 'Response rate', details: '92% (≥85% required, min 10 inquiries) — Met', met: true },
  { name: 'Cancellation rate', details: '8% (<15% required, min 5 placements) — Met', met: true },
];

const BENEFITS = [
  { icon: '🎖️', title: 'Purple badge', desc: 'Displayed on your profile' },
  { icon: '🔝', title: 'Priority placement', desc: 'Higher visibility in renter searches' },
  { icon: '🏷️', title: '"Top Agent" label', desc: 'On all your group invites' },
  { icon: '📈', title: 'Higher acceptance', desc: 'Increased renter response rate' },
  { icon: '⭐', title: 'Featured in directory', desc: "Get discovered in Rhome's agent directory" },
];

const TIPS = [
  { icon: '⏱️', text: 'Respond to all inquiries within 24 hours to boost your rating and response rate' },
  { icon: '🤝', text: 'Follow up with renters after tours to increase placement chances and satisfaction' },
  { icon: '⭐', text: 'Ask placed renters to leave reviews — this directly improves your rating' },
  { icon: '🔍', text: 'Keep your listings accurate and up-to-date to maintain renter trust' },
  { icon: '💬', text: 'Communicate clearly about expectations to reduce cancellations' },
  { icon: '🎯', text: 'Focus on quality matches over quantity to improve satisfaction scores' },
];

export default function WebAgentTopAgentScreen() {
  const met = REQUIREMENTS.filter((r) => r.met).length;
  const total = REQUIREMENTS.length;
  const pct = (met / total) * 100;

  return (
    <AgentShell activeKey="WebAgentTopAgent">
      <View style={s.header}>
        <View style={s.award}>
          <Text style={{ fontSize: 64 }}>🏆</Text>
        </View>
        <View style={{ flex: 1 }}>
          <H1>Top Agent</H1>
          <Sub style={{ marginTop: 8 }}>Earn the Top Agent badge to stand out to renters and hosts</Sub>
        </View>
      </View>

      <Card style={{ marginBottom: 32 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <H3>Certification Progress</H3>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ fontSize: 20, fontWeight: '800', color: A.ink }}>{met} of {total}</Text>
            <Small style={{ marginTop: 4, letterSpacing: 0.5 }}>REQUIREMENTS MET</Small>
          </View>
        </View>

        <View style={{ height: 12, borderRadius: 6, backgroundColor: A.bg2, overflow: 'hidden', marginBottom: 24 }}>
          <View
            style={[
              { height: '100%', width: `${pct}%`, borderRadius: 6, backgroundColor: '#A855F7' },
              Platform.OS === 'web' ? ({ backgroundImage: 'linear-gradient(90deg, #a855f7 0%, #c084fc 100%)' } as any) : null,
            ]}
          />
        </View>

        <View style={{ gap: 12, marginBottom: 24 }}>
          {REQUIREMENTS.map((r) => (
            <View
              key={r.name}
              style={[
                s.reqItem,
                r.met
                  ? { backgroundColor: 'rgba(62,207,142,0.05)', borderColor: 'rgba(62,207,142,0.2)' }
                  : { backgroundColor: 'rgba(255,165,0,0.05)', borderColor: 'rgba(255,165,0,0.2)' },
              ]}
            >
              <Text style={{ fontSize: 20 }}>{r.met ? '✅' : '⚠️'}</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: A.ink, marginBottom: 4 }}>{r.name}</Text>
                <Text style={{ fontSize: 13, color: A.ink2 }}>{r.details}</Text>
              </View>
            </View>
          ))}
        </View>

        <View style={s.statusMsg}>
          <Text style={{ fontSize: 14, color: '#6B21A8', fontWeight: '500' }}>
            💪  Almost there! Improve your rating by 0.2 to earn Top Agent status.
          </Text>
        </View>
      </Card>

      <View style={{ flexDirection: 'row', gap: 32 }}>
        <View style={{ flex: 1 }}>
          <H3 style={{ marginBottom: 16 }}>Benefits of Top Agent</H3>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
            {BENEFITS.map((b) => (
              <View key={b.title} style={[s.benefit, b.title.includes('Featured') ? { width: '100%' as any } : { width: 'calc(50% - 8px)' as any }]}>
                <Text style={{ fontSize: 24 }}>{b.icon}</Text>
                <View style={{ flex: 1 }}>
                  <H4 style={{ marginBottom: 2 }}>{b.title}</H4>
                  <Small>{b.desc}</Small>
                </View>
              </View>
            ))}
          </View>
        </View>

        <View style={{ flex: 1 }}>
          <H3 style={{ marginBottom: 16 }}>Tips to Improve</H3>
          <View style={{ gap: 12 }}>
            {TIPS.map((t) => (
              <View key={t.text} style={s.tipItem}>
                <Text style={{ fontSize: 18 }}>{t.icon}</Text>
                <Text style={{ flex: 1, fontSize: 13, color: A.ink, lineHeight: 19 }}>{t.text}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>
    </AgentShell>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 24, marginBottom: 32, padding: 32, backgroundColor: A.bg, borderRadius: R.lg, borderWidth: 1, borderColor: A.line },
  award: {
    width: 120, height: 120, borderRadius: 60, alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#a855f7',
    ...(Platform.OS === 'web' ? ({
      backgroundImage: 'linear-gradient(135deg, #a855f7 0%, #c084fc 100%)',
      boxShadow: '0 8px 24px rgba(168, 85, 247, 0.3)',
    } as any) : {}),
  },
  reqItem: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16, borderRadius: R.md, borderWidth: 1 },
  statusMsg: { padding: 16, backgroundColor: 'rgba(168,85,247,0.1)', borderRadius: R.md, borderLeftWidth: 4, borderLeftColor: '#A855F7' },
  benefit: { flexDirection: 'row', gap: 12, padding: 16, backgroundColor: A.bg, borderWidth: 1, borderColor: A.line, borderRadius: R.md },
  tipItem: { flexDirection: 'row', gap: 12, padding: 12, backgroundColor: A.bg2, borderRadius: R.sm, borderLeftWidth: 3, borderLeftColor: '#A855F7' },
});
