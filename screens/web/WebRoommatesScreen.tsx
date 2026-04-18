import React from 'react';
import { View, Text, Pressable, StyleSheet, useWindowDimensions, Platform, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, Card, Avatar, Button, Sub, WebPage } from './_shell';
import { notify } from './_actions';

const TAGS = ['Non-smoker', 'Morning person', 'Has a cat', 'Quiet weekends', 'Very clean'];

const GRADIENT_OVERLAY = 'linear-gradient(180deg, rgba(0,0,0,0) 35%, rgba(0,0,0,0.45) 60%, rgba(0,0,0,0.92) 100%)';
const PHOTO_GRADIENT = 'linear-gradient(160deg, #B8B8D1 0%, #8B8FB5 55%, #4A4E7A 100%)';

export default function WebRoommatesScreen() {
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const showRail = width >= 1180;
  const go = (k: string, p?: any) => { try { navigation.navigate(k as any, p); } catch { /* no-op */ } };

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32 }}>
        <View style={[s.layout, !showRail && { flexDirection: 'column' }]}>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <View style={{ width: '100%' as any, marginBottom: 24 }}>
              <Text style={{ fontSize: 26, fontWeight: '800', color: C.ink, letterSpacing: -0.5 }}>Find roommates</Text>
              <Sub style={{ marginTop: 4 }}>7 new matches today · Looking in Brooklyn</Sub>
            </View>

            <View style={s.swipe}>
              <View style={s.photo}>
                <Text style={{ fontSize: 140, opacity: 0.9 }}>👩</Text>
                {Platform.OS === 'web' ? (
                  <View style={s.photoOverlay} />
                ) : null}
                <Pressable style={s.piBadge} onPress={() => notify('Pi AI insights')}>
                  <Text style={{ color: '#fff', fontSize: 16, fontWeight: '800', fontStyle: 'italic' }}>π</Text>
                </Pressable>

                <View style={s.cardInfo}>
                  <Text style={s.cardName}>Sarah, 26</Text>
                  <Text style={s.cardRole}>Software Designer · Brooklyn, NY</Text>
                  <Text style={s.cardBio} numberOfLines={2}>
                    "Love dinner parties, morning yoga, and new coffee shops. Looking for clean, chill roommates!"
                  </Text>

                  <View style={s.chipRow}>
                    <View style={s.glassChip}>
                      <Text style={s.glassChipText}>$ $1,400-1,800/mo</Text>
                    </View>
                    <View style={s.glassChip}>
                      <Text style={s.glassChipText}>◎ Brooklyn, NY</Text>
                    </View>
                  </View>

                  <View style={s.chipRow}>
                    <View style={s.matchChip}>
                      <Text style={s.matchChipText}>♥ 98% Match</Text>
                    </View>
                    <Pressable style={s.whyChip} onPress={() => notify('Why this match?')}>
                      <Text style={s.whyChipText}>Why? </Text>
                      <Text style={{ color: '#A855F7', fontSize: 11 }}>π</Text>
                    </Pressable>
                    <Pressable style={s.askChip} onPress={() => notify('Ask AI about Sarah')}>
                      <Text style={s.askChipText}>π Ask AI</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 14, marginTop: 24, justifyContent: 'center' }}>
              <Pressable style={[s.action, { borderColor: C.line }]} onPress={() => notify('Undid last action')}>
                <Text style={{ fontSize: 18, color: C.ink2 }}>↶</Text>
              </Pressable>
              <Pressable style={[s.action, s.actionLg, { borderColor: '#FFD4D4', backgroundColor: '#FFF5F5' }]} onPress={() => notify('Passed')}>
                <Text style={{ fontSize: 24, color: '#FF4D4D' }}>✕</Text>
              </Pressable>
              <Pressable style={[s.action, s.actionLg, { backgroundColor: '#3B82F6', borderColor: '#3B82F6' }]} onPress={() => notify('Super liked!')}>
                <Text style={{ fontSize: 22, color: '#fff' }}>★</Text>
              </Pressable>
              <Pressable style={[s.action, { borderColor: '#FFD4D4', backgroundColor: '#FFF5F5' }]} onPress={() => notify('Send a message')}>
                <Text style={{ fontSize: 18, color: '#FF6B6B' }}>💬</Text>
              </Pressable>
              <Pressable style={[s.action, { borderColor: '#C4F5DC', backgroundColor: '#F0FBF5' }]} onPress={() => { notify("It's a match!"); }}>
                <Text style={{ fontSize: 18, color: '#3ECF8E' }}>♥</Text>
              </Pressable>
            </View>

            <View style={s.dealbreaker}>
              <Text style={{ color: '#92400E', fontSize: 13 }}>♥ </Text>
              <Text style={{ color: '#92400E', fontSize: 13, fontWeight: '600' }}>They have pets — you said no pets</Text>
            </View>

            {/* Hidden trait tags retained as compatibility insight strip */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 16, justifyContent: 'center', maxWidth: 460 }}>
              {TAGS.map((t) => (
                <View key={t} style={s.tag}><Text style={s.tagText}>{t}</Text></View>
              ))}
            </View>
          </View>

          {showRail ? (
            <View style={{ width: 280, gap: 16 }}>
              <Card>
                <Text style={s.miniHead}>TODAY'S STACK</Text>
                <Text style={{ fontSize: 28, fontWeight: '800', color: C.primary }}>7</Text>
                <Sub style={{ marginBottom: 14 }}>remaining</Sub>
                <View style={{ flexDirection: 'row' }}>
                  {[
                    ['#FF6B6B', '#FF8787', 'S'],
                    ['#4ECDC4', '#44A08D', 'M'],
                    ['#FFA500', '#FFB84D', 'J'],
                    ['#5B7FFF', '#7FA1FF', 'A'],
                  ].map((g, i) => (
                    <Avatar key={i} initials={g[2]} size={32} gradient={[g[0], g[1]]} style={{ marginLeft: i === 0 ? 0 : -8, borderWidth: 2, borderColor: '#fff' }} />
                  ))}
                  <View style={[s.plus, { marginLeft: -8 }]}><Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>+3</Text></View>
                </View>
              </Card>

              <Card>
                <Text style={s.miniHead}>YOU LIKED</Text>
                {[
                  { i: 'M', name: 'Maya', g: ['#4ECDC4', '#44A08D'] },
                  { i: 'L', name: 'Lily', g: ['#FFA500', '#FFB84D'] },
                ].map((u) => (
                  <View key={u.name} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', marginBottom: 12 }}>
                    <Avatar initials={u.i} size={32} gradient={u.g as [string, string]} />
                    <View>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink }}>{u.name}</Text>
                      <Text style={{ fontSize: 12, color: C.ink3 }}>Waiting to hear</Text>
                    </View>
                  </View>
                ))}
              </Card>

              <View style={s.boostCard}>
                <Text style={{ fontSize: 28, marginBottom: 6 }}>⚡</Text>
                <Text style={{ fontWeight: '800', color: C.primaryDark, marginBottom: 4 }}>Boost Your Profile</Text>
                <Sub style={{ marginBottom: 12 }}>Stand out and get 3x more matches</Sub>
                <Button label="Get Boost" size="sm" full onPress={() => go('Profile', { screen: 'ManageSubscription' })} />
              </View>
            </View>
          ) : null}
        </View>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  layout: { flexDirection: 'row', gap: 32, alignItems: 'flex-start' },
  swipe: {
    width: '100%' as any, maxWidth: 460, borderRadius: 24, overflow: 'hidden',
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 20px 50px rgba(15, 23, 42, 0.18)' } as any)
      : {}),
  },
  photo: {
    aspectRatio: 0.72,
    ...(Platform.OS === 'web' ? ({ backgroundImage: PHOTO_GRADIENT } as any) : { backgroundColor: '#8B8FB5' }),
    alignItems: 'center', justifyContent: 'center', position: 'relative' as any,
  },
  photoOverlay: {
    position: 'absolute' as any, top: 0, left: 0, right: 0, bottom: 0,
    ...(Platform.OS === 'web' ? ({ backgroundImage: GRADIENT_OVERLAY } as any) : {}),
  },
  piBadge: {
    position: 'absolute' as any, top: 16, left: 16,
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: 'rgba(15,23,42,0.55)',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)',
  },
  cardInfo: {
    position: 'absolute' as any, left: 0, right: 0, bottom: 0,
    paddingHorizontal: 22, paddingBottom: 22, paddingTop: 30,
  },
  cardName: { color: '#fff', fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  cardRole: { color: 'rgba(255,255,255,0.85)', fontSize: 14, fontWeight: '600', marginTop: 2 },
  cardBio: { color: 'rgba(255,255,255,0.92)', fontSize: 14, lineHeight: 20, marginTop: 10 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  glassChip: {
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)',
  },
  glassChipText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  matchChip: {
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999,
    backgroundColor: 'rgba(255, 77, 109, 0.22)',
    borderWidth: 1, borderColor: 'rgba(255, 77, 109, 0.55)',
  },
  matchChipText: { color: '#FF6B7E', fontSize: 12, fontWeight: '700' },
  whyChip: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999,
    backgroundColor: 'rgba(139, 92, 246, 0.22)',
    borderWidth: 1, borderColor: 'rgba(139, 92, 246, 0.55)',
  },
  whyChipText: { color: '#C4B5FD', fontSize: 12, fontWeight: '700' },
  askChip: {
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999,
    backgroundColor: 'rgba(255, 77, 109, 0.18)',
    borderWidth: 1, borderColor: 'rgba(255, 77, 109, 0.5)',
  },
  askChipText: { color: '#FF8FA3', fontSize: 12, fontWeight: '700' },
  dealbreaker: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    marginTop: 16, paddingHorizontal: 14, paddingVertical: 10,
    borderRadius: 12, backgroundColor: '#FEF3C7', borderWidth: 1, borderColor: '#FCD34D',
    maxWidth: 460, alignSelf: 'center',
  },
  tag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: C.primaryLight, borderWidth: 1, borderColor: C.primary },
  tagText: { fontSize: 11, fontWeight: '600', color: C.primaryDark },
  action: { width: 52, height: 52, borderRadius: 26, borderWidth: 2, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg },
  actionLg: { width: 60, height: 60, borderRadius: 30 },
  miniHead: { fontSize: 11, fontWeight: '700', color: C.ink3, letterSpacing: 1, marginBottom: 10 },
  plus: { width: 32, height: 32, borderRadius: 16, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' },
  boostCard: { padding: 18, borderRadius: 14, backgroundColor: C.primaryLight, borderWidth: 1, borderColor: C.primary },
});
