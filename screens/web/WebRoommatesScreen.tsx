import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, useWindowDimensions } from 'react-native';
import { useAuth } from '../../contexts/AuthContext';
import { C, R, Card, Avatar, Badge } from './_shell';

export default function WebRoommatesScreen() {
  const { width } = useWindowDimensions();
  const showRail = width >= 1180;
  const { user } = useAuth();
  const initials = (user?.profileData?.first_name?.[0] || 'U').toUpperCase() + (user?.profileData?.last_name?.[0] || '').toUpperCase();

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32 }}>
      <View style={s.headerRow}>
        <View>
          <Text style={s.h1}>Find roommates</Text>
          <Text style={s.sub}>7 new matches today · Looking in Brooklyn</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Pressable style={s.outlineBtn}><Text style={s.outlineBtnText}>Filters</Text></Pressable>
          <Pressable style={s.iconBtn}><Text style={{ fontSize: 18 }}>🔔</Text></Pressable>
          <Avatar initials={initials} size={36} />
        </View>
      </View>

      <View style={[s.layout, !showRail && { flexDirection: 'column' }]}>
        <View style={s.swipeWrap}>
          <View style={s.card}>
            <View style={s.cardCover}>
              <View style={{ position: 'absolute' as any, top: 16, left: 16 }}>
                <Badge variant="success">✓ Verified</Badge>
              </View>
              <View style={s.photoCounter}>
                <Text style={{ color: '#fff', fontSize: 12, fontWeight: '600' }}>📷 1 of 5</Text>
              </View>
              <View style={s.coverBottom}>
                <Text style={s.coverName}>Sarah, 26</Text>
                <Text style={s.coverSub}>Product Designer · Brooklyn</Text>
              </View>
              <View style={s.compatBadge}>
                <Text style={{ color: '#fff', fontSize: 11, opacity: 0.85 }}>COMPATIBILITY</Text>
                <Text style={{ color: '#fff', fontSize: 22, fontWeight: '800' }}>98%</Text>
              </View>
            </View>
            <View style={{ padding: 24 }}>
              <Text style={s.bio}>"Looking for a quiet, clean roommate in Brooklyn. Love plants, cooking, and low-key weekends. Work from home 3 days a week."</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 20 }}>
                {['🚭 Non-smoker', '🌅 Morning person', '🐱 Has a cat', '🧘 Quiet weekends', '🧹 Very clean'].map((t) => (
                  <View key={t} style={s.lifestyleChip}>
                    <Text style={{ fontSize: 12, color: C.ink2, fontWeight: '600' }}>{t}</Text>
                  </View>
                ))}
              </View>
              <View style={s.budgetBlock}>
                <Text style={{ fontSize: 12, color: C.ink3, marginBottom: 6, letterSpacing: 0.6, fontWeight: '600' }}>BUDGET & TIMELINE</Text>
                <Text style={{ fontWeight: '700', color: C.ink, fontSize: 15 }}>$1,400 - $1,800/mo · Move in Feb 1</Text>
              </View>

              <View style={s.aiBlock}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <Text style={{ fontWeight: '700', color: C.ink, fontSize: 13 }}>✨ Why this match?</Text>
                  <Text style={{ fontSize: 12, color: C.primaryDark, fontWeight: '700' }}>Ask Pi →</Text>
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {['Same sleep schedule', 'Both WFH', 'Aligned budget', 'Pet compatible'].map((t) => (
                    <View key={t} style={s.aiChip}>
                      <Text style={{ fontSize: 11, color: C.ink2, fontWeight: '600' }}>{t}</Text>
                    </View>
                  ))}
                </View>
              </View>
            </View>
          </View>

          <View style={s.actionRow}>
            <CircleAction emoji="↺" tint={C.info} />
            <CircleAction emoji="✕" />
            <CircleAction emoji="⭐" tint={C.primary} border />
            <CircleAction emoji="♥" big />
            <CircleAction emoji="⚡" tint={C.warning} />
          </View>
        </View>

        {showRail ? (
          <View style={s.rail}>
            <Card style={{ marginBottom: 16 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <Text style={{ fontWeight: '700', color: C.ink }}>Today's stack</Text>
                <Text style={{ fontSize: 13, color: C.ink3 }}>7 remaining</Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Avatar initials="S" size={36} gradient={['#FF6B6B', '#FFA500']} />
                <Avatar initials="M" size={36} gradient={['#4ECDC4', '#5B7FFF']} style={{ opacity: 0.5 }} />
                <Avatar initials="J" size={36} gradient={['#3ECF8E', '#4ECDC4']} style={{ opacity: 0.5 }} />
                <Avatar initials="L" size={36} gradient={['#A855F7', '#FF6B6B']} style={{ opacity: 0.5 }} />
                <Avatar initials="K" size={36} gradient={['#FFA500', '#FF6B6B']} style={{ opacity: 0.5 }} />
              </View>
            </Card>

            <Card style={{ marginBottom: 16 }}>
              <Text style={{ fontWeight: '700', color: C.ink, marginBottom: 8 }}>💜 You liked</Text>
              <Text style={{ fontSize: 13, color: C.ink3, marginBottom: 12 }}>Waiting for them to swipe back</Text>
              <View style={{ flexDirection: 'row', gap: 16 }}>
                <View style={{ alignItems: 'center' }}>
                  <Avatar initials="M" size={48} gradient={['#4ECDC4', '#5B7FFF']} />
                  <Text style={{ fontSize: 13, marginTop: 6, fontWeight: '500', color: C.ink2 }}>Maya</Text>
                </View>
                <View style={{ alignItems: 'center' }}>
                  <Avatar initials="L" size={48} gradient={['#A855F7', '#FF6B6B']} />
                  <Text style={{ fontSize: 13, marginTop: 6, fontWeight: '500', color: C.ink2 }}>Lily</Text>
                </View>
              </View>
            </Card>

            <View style={[s.boostCard]}>
              <Text style={{ fontWeight: '800', color: C.primaryDark, marginBottom: 4 }}>🎯 Boost your profile</Text>
              <Text style={{ fontSize: 13, color: C.ink2, marginBottom: 12 }}>Get 10x more profile views for 24 hours</Text>
              <Pressable style={s.primaryBtn}><Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>Boost for $4</Text></Pressable>
            </View>
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}

const CircleAction = ({ emoji, tint, border, big }: { emoji: string; tint?: string; border?: boolean; big?: boolean }) => (
  <Pressable style={[
    {
      width: big ? 72 : 56, height: big ? 72 : 56, borderRadius: 999,
      alignItems: 'center', justifyContent: 'center',
      backgroundColor: big ? C.primary : C.bg,
      borderWidth: big ? 0 : (border ? 2 : 1),
      borderColor: border ? C.primary : C.line,
    },
    big && (Platform.OS === 'web' ? ({ boxShadow: '0 8px 20px rgba(255, 107, 107, 0.4)' } as any) : {}),
  ]}>
    <Text style={{ fontSize: big ? 32 : 22, color: big ? '#fff' : (tint || C.ink3) }}>{emoji}</Text>
  </Pressable>
);

import { Platform } from 'react-native';

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  h1: { fontSize: 26, fontWeight: '800', color: C.ink, letterSpacing: -0.5 },
  sub: { fontSize: 14, color: C.ink3, marginTop: 4 },
  outlineBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  outlineBtnText: { fontSize: 13, fontWeight: '600', color: C.ink2 },
  iconBtn: { width: 36, height: 36, borderRadius: 10, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg },
  layout: { flexDirection: 'row', gap: 32, alignItems: 'flex-start' },
  swipeWrap: { flex: 1, alignItems: 'center' },
  card: {
    maxWidth: 480, width: '100%', backgroundColor: C.bg, borderRadius: 24, overflow: 'hidden',
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 10px 30px rgba(15, 23, 42, 0.12)' } as any) : {}),
  },
  cardCover: {
    height: 420, padding: 24, justifyContent: 'flex-end' as any, position: 'relative' as any,
    backgroundColor: C.primary,
    ...(Platform.OS === 'web' ? ({ background: 'linear-gradient(135deg, #FF6B6B, #FFA500)' } as any) : {}),
  },
  photoCounter: {
    position: 'absolute' as any, top: 16, right: 16, paddingHorizontal: 10, paddingVertical: 4,
    borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.4)',
  },
  coverBottom: { },
  coverName: { fontSize: 32, fontWeight: '800', color: '#fff', letterSpacing: -0.5, marginBottom: 4 },
  coverSub: { fontSize: 16, color: 'rgba(255,255,255,0.95)' },
  compatBadge: {
    position: 'absolute' as any, bottom: 16, right: 16, backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999,
  },
  bio: { color: C.ink2, fontSize: 15, marginBottom: 20, lineHeight: 22 },
  lifestyleChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: C.bg2, borderWidth: 1, borderColor: C.line },
  budgetBlock: { backgroundColor: C.bg2, padding: 16, borderRadius: R.md },
  aiBlock: { marginTop: 16, padding: 16, borderRadius: R.md, backgroundColor: C.primaryLight, borderWidth: 1, borderColor: 'rgba(255, 107, 107, 0.25)' },
  aiChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line },
  actionRow: { flexDirection: 'row', justifyContent: 'center', gap: 16, marginTop: 24 },
  rail: { width: 360 },
  boostCard: { padding: 20, backgroundColor: C.primaryLight, borderRadius: R.lg, borderWidth: 1, borderColor: C.primary },
  primaryBtn: { backgroundColor: C.primary, paddingVertical: 9, borderRadius: 8, alignItems: 'center' },
});
