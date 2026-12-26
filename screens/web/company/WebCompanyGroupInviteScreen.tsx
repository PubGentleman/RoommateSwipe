import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '../../../components/VectorIcons';
import { C, R, CompanyShell, Card, Btn, Badge, H1, H2, H3, H4, Sub, Small, Avatar, ProgressBar } from './_shell';

import { palette } from '../../../constants/tokens';
const PI_AMBER = palette.amber;

const MEMBERS = [
  { i: 'AK', n: 'Alex K.', age: 27, job: 'Designer · $85k/yr', match: 94, c: palette.coral, tags: ['Quiet', 'Pets ok', 'Verified'], note: 'Strong credit, has prior NYC tenant references.' },
  { i: 'JT', n: 'Jordan T.', age: 29, job: 'Engineer · $120k/yr', match: 91, c: '#4ECDC4', tags: ['Clean', 'Cooks', 'Verified'], note: 'Long-term renter, works hybrid (3 days/week WFH).' },
  { i: 'MR', n: 'Maya R.', age: 26, job: 'Marketing · $72k/yr', match: 88, c: '#FFA500', tags: ['Plants', 'Quiet', 'Verified'], note: 'Stable employment, vouched by current landlord.' },
];

const MATCHED_LISTING = {
  title: '3BR · Park Slope Brownstone',
  rent: '$5,400/mo',
  bedrooms: '3 BR',
  baths: '2 BA',
  vacant: 'Vacant since Mar 14',
  daysVacant: 36,
  fitScore: 92,
};

const PI_REASONS = [
  'All three members exceed your rent-to-income threshold by 28%+.',
  'Lifestyle scores match Park Slope Brownstone tenant profile (quiet, weekday workers).',
  'Move-in window aligns with your vacancy date — net-zero downtime.',
  'Two of three are Verified and have positive landlord references.',
];

export default function WebCompanyGroupInviteScreen() {
  const navigation = useNavigation<any>();
  const [decision, setDecision] = useState<'pending' | 'accepted' | 'declined'>('pending');

  const onAccept = () => {
    setDecision('accepted');
  };
  const onDecline = () => {
    setDecision('declined');
  };
  const onMessage = () => {
    try { navigation.navigate('WebCompanyMessages' as any); } catch { /* no-op */ }
  };

  return (
    <CompanyShell activeKey="WebCompanyGroups">
      <View style={s.headerRow}>
        <Pressable onPress={() => { try { navigation.goBack(); } catch { /* no-op */ } }} style={s.backBtn}>
          <Feather name="arrow-left" size={18} color={C.ink} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <H1>Group invitation</H1>
          <Sub style={{ marginTop: 4 }}>
            Pi assembled this group for one of your vacancies. Review and respond before {' '}
            <Text style={{ fontWeight: '700', color: C.ink }}>Friday at 6:00 PM</Text>.
          </Sub>
        </View>
        <Badge variant="info" style={{ paddingHorizontal: 12, paddingVertical: 6 }}>
          {decision === 'accepted' ? 'Accepted' : decision === 'declined' ? 'Declined' : 'Awaiting decision'}
        </Badge>
      </View>

      {/* Hero */}
      <View
        style={[
          s.hero,
          Platform.OS === 'web'
            ? ({ backgroundImage: 'linear-gradient(135deg, #1A1A2E 0%, #16213E 100%)' } as any)
            : null,
        ]}
      >
        <View style={s.piIconCircle}>
          <Text style={{ fontSize: 24, color: C.primary, fontWeight: '900' }}>π</Text>
        </View>
        <Text style={s.heroTitle}>Pi matched a 3-person group to your listing</Text>
        <Text style={s.heroSub}>
          Group compatibility {' '}
          <Text style={{ color: C.success, fontWeight: '800' }}>91%</Text>
          {' · '}
          Listing fit {' '}
          <Text style={{ color: C.success, fontWeight: '800' }}>{MATCHED_LISTING.fitScore}%</Text>
        </Text>
      </View>

      {/* Two-column layout */}
      <View style={s.twoCol}>
        <View style={s.colMain}>
          {/* Members */}
          <Card>
            <H3>Group members ({MEMBERS.length})</H3>
            <View style={{ marginTop: 12, gap: 12 }}>
              {MEMBERS.map((m, idx) => (
                <View key={m.i} style={[s.memberRow, idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.lineLight, paddingTop: 12 }]}>
                  <Avatar initials={m.i} size={48} color={m.c} />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <H4>{m.n}, {m.age}</H4>
                      <Badge variant="success">{m.match}% match</Badge>
                    </View>
                    <Small style={{ marginTop: 2 }}>{m.job}</Small>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                      {m.tags.map((t) => (
                        <View key={t} style={s.chip}>
                          <Text style={{ fontSize: 11, color: C.ink2, fontWeight: '600' }}>{t}</Text>
                        </View>
                      ))}
                    </View>
                    <View style={s.insightBox}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: PI_AMBER }}>π Insight</Text>
                      <Text style={{ fontSize: 12, color: C.ink2, marginTop: 2, lineHeight: 18 }}>{m.note}</Text>
                    </View>
                  </View>
                </View>
              ))}
            </View>
          </Card>

          {/* Why Pi suggested */}
          <View style={s.piCard}>
            <Text style={s.piHeader}>π Why Pi recommended this group</Text>
            {PI_REASONS.map((r, i) => (
              <View key={i} style={s.reasonRow}>
                <Feather name="check-circle" size={14} color={PI_AMBER} />
                <Text style={s.reasonText}>{r}</Text>
              </View>
            ))}
          </View>

          {/* Risk / notes */}
          <View style={s.warnBox}>
            <Feather name="alert-triangle" size={16} color={C.warningDark} />
            <Text style={s.warnText}>
              One member is currently subletting. Lease overlap window is {' '}
              <Text style={{ fontWeight: '700' }}>14 days</Text> — confirm move-in date before approving.
            </Text>
          </View>
        </View>

        {/* Side: matched listing + actions */}
        <View style={s.colSide}>
          <Card>
            <Text style={s.smallLabel}>MATCHED LISTING</Text>
            <View style={[s.listingThumb, Platform.OS === 'web' ? ({ backgroundImage: 'linear-gradient(135deg, #4ECDC4, #5B7FFF)' } as any) : null]}>
              <Feather name="home" size={32} color="#fff" />
            </View>
            <H4 style={{ marginTop: 12 }}>{MATCHED_LISTING.title}</H4>
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
              <Badge variant="neutral">{MATCHED_LISTING.bedrooms}</Badge>
              <Badge variant="neutral">{MATCHED_LISTING.baths}</Badge>
            </View>
            <Text style={{ fontSize: 18, fontWeight: '800', color: C.ink, marginTop: 12 }}>{MATCHED_LISTING.rent}</Text>
            <View style={{ marginTop: 12 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                <Small>Listing fit score</Small>
                <Text style={{ fontSize: 12, fontWeight: '700', color: C.success }}>{MATCHED_LISTING.fitScore}%</Text>
              </View>
              <ProgressBar pct={MATCHED_LISTING.fitScore} color={C.success} />
            </View>
            <View style={s.vacancyRow}>
              <Feather name="clock" size={14} color={C.warningDark} />
              <Text style={{ fontSize: 12, color: C.warningDark, fontWeight: '600' }}>
                {MATCHED_LISTING.vacant} ({MATCHED_LISTING.daysVacant}d)
              </Text>
            </View>
          </Card>

          <Card>
            <H4>Actions</H4>
            <View style={{ marginTop: 12, gap: 8 }}>
              <Btn label="Accept group" variant="success" full onPress={onAccept} feather="check" />
              <Btn label="Message group" variant="outline" full onPress={onMessage} feather="mail" />
              <Btn label="Decline" variant="ghost" full onPress={onDecline} />
            </View>
            <Text style={s.terms}>
              Accepting opens a chat with all three members and reserves the listing for 48h pending lease signing.
            </Text>
          </Card>

          <Card>
            <H4>Need more time?</H4>
            <Sub style={{ marginTop: 6 }}>Pi can hold this group for an extra 24 hours while you check references.</Sub>
            <Btn label="Request +24h hold" variant="outline" size="sm" style={{ marginTop: 12 }} />
          </Card>
        </View>
      </View>
    </CompanyShell>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 24 },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  hero: {
    borderRadius: R.xl, padding: 28, marginBottom: 24, alignItems: 'center',
    backgroundColor: '#1A1A2E',
  },
  piIconCircle: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,107,107,0.18)', marginBottom: 12 },
  heroTitle: { fontSize: 22, fontWeight: '800', color: '#fff', textAlign: 'center', marginBottom: 8 },
  heroSub: { fontSize: 14, color: 'rgba(255,255,255,0.7)' },

  twoCol: { flexDirection: 'row', gap: 20, alignItems: 'flex-start' },
  colMain: { flex: 1, gap: 16 },
  colSide: { width: 320, gap: 16 },

  memberRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  chip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: C.bg2, borderWidth: 1, borderColor: C.line },
  insightBox: { marginTop: 8, padding: 10, borderRadius: 8, backgroundColor: C.amberTint + '60' },

  piCard: { padding: 18, borderRadius: R.lg, backgroundColor: 'rgba(255,176,0,0.06)', borderWidth: 1, borderColor: 'rgba(255,176,0,0.15)' },
  piHeader: { fontSize: 13, fontWeight: '700', color: PI_AMBER, marginBottom: 10 },
  reasonRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 6 },
  reasonText: { flex: 1, fontSize: 13, color: C.ink2, lineHeight: 19 },

  warnBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 14, borderRadius: R.md, backgroundColor: C.warningLight, borderWidth: 1, borderColor: 'rgba(255,165,0,0.25)' },
  warnText: { flex: 1, fontSize: 13, color: C.warningDark, lineHeight: 19 },

  smallLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 1, color: C.ink3 },
  listingThumb: {
    height: 120, borderRadius: R.md, marginTop: 10,
    alignItems: 'center', justifyContent: 'center', backgroundColor: C.secondary,
  },
  vacancyRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.lineLight },
  terms: { fontSize: 11, color: C.ink3, marginTop: 12, lineHeight: 17 },
});
