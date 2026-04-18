import React from 'react';
import { View, Text, Pressable, StyleSheet, useWindowDimensions, Platform, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, Card, Avatar, Button, Sub, WebPage } from './_shell';
import { notify } from './_actions';

const TAGS = ['Non-smoker', 'Morning person', 'Has a cat', 'Quiet weekends', 'Very clean'];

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
                <Text style={{ fontSize: 110, opacity: 0.85 }}>👩</Text>
                <View style={{ position: 'absolute' as any, top: 16, left: 16 }}>
                  <View style={s.verifiedBadge}><Text style={{ color: '#1B7B4F', fontSize: 11, fontWeight: '700' }}>✓ Verified</Text></View>
                </View>
                <View style={s.counter}><Text style={{ color: C.ink, fontSize: 12, fontWeight: '700' }}>1 of 5</Text></View>
              </View>

              <View style={{ padding: 24 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                  <View>
                    <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink }}>Sarah, 26</Text>
                    <Text style={{ fontSize: 13, color: C.ink3, marginTop: 2 }}>Software Designer · Brooklyn, NY</Text>
                  </View>
                  <View style={s.matchOrb}>
                    <Text style={{ fontSize: 22, fontWeight: '800', color: C.primary }}>98%</Text>
                    <Text style={{ fontSize: 9, fontWeight: '700', color: C.ink3 }}>Match</Text>
                  </View>
                </View>

                <Text style={s.bio}>
                  "I love hosting dinner parties, morning yoga, and exploring new coffee shops. Looking for clean, chill roommates!"
                </Text>

                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
                  {TAGS.map((t) => (
                    <View key={t} style={s.tag}><Text style={s.tagText}>{t}</Text></View>
                  ))}
                </View>

                <View style={s.detailsBox}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 12, color: C.ink4 }}>Budget</Text>
                    <Text style={{ fontWeight: '700', color: C.ink, marginTop: 2 }}>$1,400-1,800/mo</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 12, color: C.ink4 }}>Move-in</Text>
                    <Text style={{ fontWeight: '700', color: C.ink, marginTop: 2 }}>March 15</Text>
                  </View>
                </View>
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 14, marginTop: 24, justifyContent: 'center' }}>
              <Pressable style={[s.action, { borderColor: C.line }]} onPress={() => notify('Undid last action')}><Text style={{ fontSize: 18, color: C.ink2 }}>↶</Text></Pressable>
              <Pressable style={[s.action, s.actionLg, { borderColor: C.error }]} onPress={() => notify('Passed')}><Text style={{ fontSize: 24, color: C.error }}>✕</Text></Pressable>
              <Pressable style={[s.action, { borderColor: C.warning }]} onPress={() => notify('Super liked!')}><Text style={{ fontSize: 18, color: C.warning }}>⭐</Text></Pressable>
              <Pressable style={[s.action, s.actionLg, { backgroundColor: C.primary, borderColor: C.primary }]} onPress={() => { notify("It's a match!"); }}>
                <Text style={{ fontSize: 24, color: '#fff' }}>❤️</Text>
              </Pressable>
              <Pressable style={[s.action, { borderColor: C.info }]} onPress={() => go('Profile', { screen: 'ManageSubscription' })}><Text style={{ fontSize: 18, color: C.info }}>⚡</Text></Pressable>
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
  swipe: { width: '100%' as any, maxWidth: 460, backgroundColor: C.bg, borderRadius: 20, borderWidth: 1, borderColor: C.line, overflow: 'hidden' },
  photo: { aspectRatio: 1, ...(Platform.OS === 'web' ? ({ background: 'linear-gradient(135deg, #FF6B6B 0%, #FF8787 100%)' } as any) : { backgroundColor: '#FF6B6B' }), alignItems: 'center', justifyContent: 'center', position: 'relative' as any },
  verifiedBadge: { backgroundColor: '#E6F9F0', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  counter: { position: 'absolute' as any, top: 16, right: 16, backgroundColor: 'rgba(255,255,255,0.9)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  matchOrb: { width: 60, height: 60, borderRadius: 30, backgroundColor: C.primaryLight, borderWidth: 3, borderColor: C.primary, alignItems: 'center', justifyContent: 'center' },
  bio: { fontSize: 14, fontStyle: 'italic', color: C.ink2, marginBottom: 14, lineHeight: 22 },
  tag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: C.primaryLight, borderWidth: 1, borderColor: C.primary },
  tagText: { fontSize: 11, fontWeight: '600', color: C.primaryDark },
  detailsBox: { flexDirection: 'row', gap: 12, padding: 14, backgroundColor: C.bg2, borderRadius: 12 },
  action: { width: 52, height: 52, borderRadius: 26, borderWidth: 2, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg },
  actionLg: { width: 64, height: 64, borderRadius: 32 },
  miniHead: { fontSize: 11, fontWeight: '700', color: C.ink3, letterSpacing: 1, marginBottom: 10 },
  plus: { width: 32, height: 32, borderRadius: 16, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' },
  boostCard: { padding: 18, borderRadius: 14, backgroundColor: C.primaryLight, borderWidth: 1, borderColor: C.primary },
});
