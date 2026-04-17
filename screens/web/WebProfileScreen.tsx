import React from 'react';
import { View, Text, StyleSheet, ScrollView, Platform, useWindowDimensions } from 'react-native';
import { useAuth } from '../../contexts/AuthContext';
import { C, R, Card, Avatar, Badge, Button, H2, H3, WebPage } from './_shell';

export default function WebProfileScreen() {
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const showRail = width >= 1180;
  const first = user?.profileData?.first_name || 'Errol';
  const last = user?.profileData?.last_name || 'Brown';
  const initials = (first[0] || 'U').toUpperCase() + (last[0] || '').toUpperCase();

  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32 }}>
      <View style={s.cover}>
        <View style={s.editCover}><Text style={{ fontSize: 13, color: C.ink2, fontWeight: '600' }}>📷 Edit cover</Text></View>
      </View>

      <View style={[s.layout, !showRail && { flexDirection: 'column' }]}>
        <View style={{ flex: 1, gap: 24 }}>
          <View style={s.identity}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 24, marginBottom: 24 }}>
              <View style={s.avatarWrap}>
                <Avatar initials={initials} size={96} gradient={['#FF6B6B', '#E8444A']} />
              </View>
              <View style={{ flex: 1, paddingBottom: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8, flexWrap: 'wrap' }}>
                  <H2>{first} {last}</H2>
                  <Badge variant="success">✓ Verified</Badge>
                  <Badge variant="default">⭐ Premium</Badge>
                </View>
                <Text style={{ color: C.ink3, fontSize: 15 }}>28 · Brooklyn, NY · Software Engineer</Text>
              </View>
              <Button label="Edit profile" variant="outline" />
            </View>

            <View style={s.statsRow}>
              {[
                { l: 'MATCHES', v: '48' },
                { l: 'PROFILE VIEWS', v: '312' },
                { l: 'RATING', v: '⭐ 4.9' },
                { l: 'ON RHOME', v: '6 mo' },
              ].map((st) => (
                <View key={st.l} style={{ flex: 1 }}>
                  <Text style={s.statLabel}>{st.l}</Text>
                  <Text style={s.statValue}>{st.v}</Text>
                </View>
              ))}
            </View>
          </View>

          <Card>
            <H3 style={{ marginBottom: 12 }}>About me</H3>
            <Text style={{ color: C.ink2, lineHeight: 22, fontSize: 15 }}>
              Software engineer working on Rhome. Looking for a 2BR in Brooklyn for Feb 1. Love plants, cooking, and the occasional gaming night. Clean, quiet, and respectful of shared space.
            </Text>
          </Card>

          <Card>
            <H3 style={{ marginBottom: 16 }}>Lifestyle</H3>
            <View style={s.lifestyleGrid}>
              <View style={{ flex: 1 }}>
                <Text style={s.metaLabel}>CLEANLINESS</Text>
                <Bars filled={4} color={C.primary} />
                <Text style={s.metaSub}>Very clean</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.metaLabel}>SOCIAL VIBE</Text>
                <Bars filled={3} color={C.secondary} />
                <Text style={s.metaSub}>Balanced</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.metaLabel}>SLEEP SCHEDULE</Text>
                <Text style={{ fontSize: 15, fontWeight: '600', color: C.ink, marginTop: 6 }}>🌙 Night owl (sleeps 1-9)</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.metaLabel}>WORK STYLE</Text>
                <Text style={{ fontSize: 15, fontWeight: '600', color: C.ink, marginTop: 6 }}>💻 WFH 3 days / week</Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 24, paddingTop: 24, borderTopWidth: 1, borderTopColor: C.lineLight }}>
              {['🚭 Non-smoker', '🌱 Vegetarian', '🐾 Pet-friendly', '🎧 Music lover', '🏃 Fitness', '🍳 Home cook'].map((t) => (
                <Badge key={t} variant="neutral">{t}</Badge>
              ))}
            </View>
          </Card>

          <Card>
            <H3 style={{ marginBottom: 12 }}>Photos</H3>
            <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
              {[
                { e: '📸', g: ['#FF6B6B', '#E8444A'] },
                { e: '🏙️', g: ['#4ECDC4', '#5B7FFF'] },
                { e: '🌳', g: ['#5B7FFF', '#A855F7'] },
              ].map((p, i) => (
                <View key={i} style={[
                  { width: 'calc(25% - 9px)' as any, aspectRatio: 1, borderRadius: R.md, alignItems: 'center', justifyContent: 'center' },
                  Platform.OS === 'web' ? ({ background: `linear-gradient(135deg, ${p.g[0]}, ${p.g[1]})` } as any) : { backgroundColor: p.g[0] },
                ]}>
                  <Text style={{ fontSize: 36 }}>{p.e}</Text>
                </View>
              ))}
              <View style={{ width: 'calc(25% - 9px)' as any, aspectRatio: 1, backgroundColor: C.bg2, borderWidth: 2, borderColor: C.line, borderStyle: 'dashed' as any, borderRadius: R.md, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 28, color: C.ink3 }}>+</Text>
              </View>
            </View>
          </Card>
        </View>

        {showRail ? (
          <View style={{ width: 360, gap: 16 }}>
            <Card>
              <Text style={{ fontWeight: '700', color: C.ink, marginBottom: 12 }}>💰 What I'm looking for</Text>
              <View style={{ marginBottom: 16, gap: 6 }}>
                <Text style={{ fontSize: 14, color: C.ink2 }}><Text style={{ fontWeight: '700' }}>Budget:</Text> $1,400 - $1,800/mo</Text>
                <Text style={{ fontSize: 14, color: C.ink2 }}><Text style={{ fontWeight: '700' }}>Bedrooms:</Text> 2BR</Text>
                <Text style={{ fontSize: 14, color: C.ink2 }}><Text style={{ fontWeight: '700' }}>Move-in:</Text> Feb 1, 2026</Text>
                <Text style={{ fontSize: 14, color: C.ink2 }}><Text style={{ fontWeight: '700' }}>Areas:</Text> Crown Heights, Bed-Stuy, Prospect</Text>
              </View>
              <Button label="Update preferences" variant="outline" size="sm" full />
            </Card>

            <Card>
              <Text style={{ fontWeight: '700', color: C.ink, marginBottom: 12 }}>⭐ Reviews (4)</Text>
              <View style={{ marginBottom: 12, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: C.lineLight }}>
                <Text style={{ color: '#F5A623' }}>★★★★★</Text>
                <Text style={{ fontSize: 14, color: C.ink2, marginVertical: 6 }}>"Errol was an amazing roommate. Super clean and respectful."</Text>
                <Text style={{ fontSize: 12, color: C.ink3 }}>— Jamie · Nov 2025</Text>
              </View>
              <Button label="See all reviews" variant="ghost" size="sm" full />
            </Card>

            <View style={s.boostCard}>
              <Text style={{ fontWeight: '700', color: C.primaryDark }}>🎯 Boost your profile</Text>
              <Text style={{ fontSize: 13, color: C.ink2, marginVertical: 8 }}>2 free boosts available this month</Text>
              <Button label="Boost now" size="sm" full />
            </View>
          </View>
        ) : null}
      </View>
    </ScrollView>
    </WebPage>
  );
}

const Bars = ({ filled, color }: { filled: number; color: string }) => (
  <View style={{ flexDirection: 'row', gap: 4, marginBottom: 6 }}>
    {[1, 2, 3, 4, 5].map((i) => (
      <View key={i} style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: i <= filled ? color : C.bg3 }} />
    ))}
  </View>
);

const s = StyleSheet.create({
  cover: {
    height: 200, borderRadius: R.lg, marginBottom: 0, position: 'relative' as any,
    backgroundColor: C.primary,
    ...(Platform.OS === 'web' ? ({ background: 'linear-gradient(135deg, #FF6B6B, #4ECDC4)' } as any) : {}),
  },
  editCover: {
    position: 'absolute' as any, top: 16, right: 16,
    backgroundColor: 'rgba(255,255,255,0.95)', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10,
  },
  layout: { flexDirection: 'row', gap: 32, marginTop: -60 },
  identity: { backgroundColor: C.bg, borderRadius: R.lg, padding: 32, ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 3px rgba(15,23,42,0.06)' } as any) : {}) },
  avatarWrap: { borderWidth: 4, borderColor: '#fff', borderRadius: 60 },
  statsRow: { flexDirection: 'row', gap: 16, padding: 20, backgroundColor: C.bg2, borderRadius: R.md },
  statLabel: { fontSize: 11, color: C.ink3, letterSpacing: 0.6, fontWeight: '700' },
  statValue: { fontSize: 24, fontWeight: '800', color: C.ink, marginTop: 4 },
  lifestyleGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 24 },
  metaLabel: { fontSize: 12, color: C.ink3, fontWeight: '700', letterSpacing: 0.6, marginBottom: 8 },
  metaSub: { fontSize: 13, color: C.ink2 },
  boostCard: { padding: 20, backgroundColor: C.primaryLight, borderRadius: R.lg, borderWidth: 1, borderColor: C.primary },
});
