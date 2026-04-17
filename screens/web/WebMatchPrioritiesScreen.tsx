import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform } from 'react-native';
import { C, R, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';

const FACTORS = [
  { key: 'location', label: 'Location match', icon: '📍', desc: 'Same neighborhood, commute compatibility' },
  { key: 'budget', label: 'Budget alignment', icon: '💰', desc: 'How close your budgets are to each other' },
  { key: 'sleep', label: 'Sleep schedule', icon: '🌙', desc: 'Night owl vs early bird compatibility' },
  { key: 'cleanliness', label: 'Cleanliness', icon: '🧹', desc: 'Tolerance and standards for shared spaces' },
  { key: 'smoking', label: 'Smoking preferences', icon: '🚭', desc: 'Smoker / non-smoker / 420-friendly' },
  { key: 'pets', label: 'Pet compatibility', icon: '🐾', desc: 'Has pets, allergic, pet-friendly' },
  { key: 'lifestyle', label: 'Lifestyle match', icon: '🎯', desc: 'Hobbies, interests, daily routine' },
  { key: 'social', label: 'Social style', icon: '🎉', desc: 'Guests, noise tolerance, social energy' },
];

const LABELS = ['Skip it', 'Low', 'Some', 'Important', 'Very', 'Critical'];

export default function WebMatchPrioritiesScreen() {
  const [weights, setWeights] = useState<Record<string, number>>({
    location: 4, budget: 5, sleep: 3, cleanliness: 4, smoking: 5, pets: 2, lifestyle: 3, social: 3,
  });

  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  const setW = (k: string, v: number) => setWeights({ ...weights, [k]: v });

  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32 }}>
      <View style={s.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={s.kicker}>SMART MATCH</Text>
          <H2 style={{ fontSize: 30, marginTop: 6 }}>What matters most in a roommate?</H2>
          <Sub style={{ marginTop: 8, lineHeight: 22, maxWidth: 620 }}>
            Pi uses these weights to score matches. Move the sliders to tell us what counts. There are no wrong answers — just what's right for you.
          </Sub>
        </View>
        <View style={s.summary}>
          <Text style={{ fontSize: 11, color: C.ink3, fontWeight: '700', letterSpacing: 0.6 }}>SCORE TOTAL</Text>
          <Text style={{ fontSize: 32, fontWeight: '800', color: C.primary, marginTop: 4 }}>{total}/40</Text>
          <Text style={{ fontSize: 12, color: C.ink3, marginTop: 4 }}>Higher = stricter matching</Text>
        </View>
      </View>

      <View style={s.layout}>
        <View style={{ flex: 1, gap: 16 }}>
          {FACTORS.map((f) => {
            const v = weights[f.key];
            return (
              <Card key={f.key} style={{ padding: 20 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 14 }}>
                  <View style={s.iconWrap}><Text style={{ fontSize: 22 }}>{f.icon}</Text></View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.factorLabel}>{f.label}</Text>
                    <Text style={s.factorDesc}>{f.desc}</Text>
                  </View>
                  <Badge variant={v >= 4 ? 'success' : v >= 2 ? 'info' : 'neutral'}>{LABELS[v]}</Badge>
                </View>

                <View style={s.scaleRow}>
                  {[0, 1, 2, 3, 4, 5].map((n) => (
                    <Pressable key={n} onPress={() => setW(f.key, n)} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
                      <View style={[s.scaleDot, n <= v && { backgroundColor: C.primary, borderColor: C.primary }]} />
                      <Text style={[s.scaleLabel, n === v && { color: C.primaryDark, fontWeight: '700' }]}>{LABELS[n]}</Text>
                    </Pressable>
                  ))}
                </View>

                <View style={s.scaleTrack}>
                  <View style={[s.scaleFill, { width: `${(v / 5) * 100}%` as any }]} />
                </View>
              </Card>
            );
          })}
        </View>

        <View style={{ width: 320, gap: 16 }}>
          <Card>
            <H3 style={{ marginBottom: 12 }}>✨ Pi's recommendation</H3>
            <Text style={{ fontSize: 13, color: C.ink2, lineHeight: 19, marginBottom: 14 }}>
              Based on your profile, we suggest weighting <Text style={{ fontWeight: '700' }}>cleanliness</Text> and <Text style={{ fontWeight: '700' }}>sleep schedule</Text> highly — these are the top two reasons roommates report friction.
            </Text>
            <Button label="Use Pi's suggested weights" variant="outline" size="sm" full />
          </Card>

          <Card>
            <H3 style={{ marginBottom: 12 }}>Dealbreakers</H3>
            <Sub style={{ marginBottom: 14 }}>Items here will hide profiles entirely — not just lower their score.</Sub>
            {[
              { l: 'Smokes inside the home', on: true },
              { l: 'Has dogs (severe allergy)', on: false },
              { l: 'Overnight guests 3+ nights/week', on: false },
              { l: 'Budget less than $1,200', on: true },
            ].map((d) => (
              <View key={d.l} style={s.dealRow}>
                <Text style={{ fontSize: 14, color: C.ink2, flex: 1 }}>{d.l}</Text>
                <View style={[s.toggle, d.on && { backgroundColor: C.error }]}>
                  <View style={[s.toggleDot, d.on && { transform: [{ translateX: 20 }] }]} />
                </View>
              </View>
            ))}
            <Pressable style={{ marginTop: 12 }}>
              <Text style={{ fontSize: 13, color: C.primaryDark, fontWeight: '700' }}>+ Add a dealbreaker</Text>
            </Pressable>
          </Card>

          <View style={s.saveBar}>
            <Button label="Save priorities" full size="lg" />
          </View>
        </View>
      </View>
    </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 24, marginBottom: 28 },
  kicker: { fontSize: 12, color: C.primaryDark, fontWeight: '800', letterSpacing: 1.4 },
  summary: { padding: 20, backgroundColor: C.bg, borderRadius: R.md, borderWidth: 1, borderColor: C.line, alignItems: 'center', minWidth: 200 },
  layout: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  iconWrap: { width: 44, height: 44, borderRadius: 12, backgroundColor: C.primaryLight, alignItems: 'center', justifyContent: 'center' },
  factorLabel: { fontSize: 16, fontWeight: '800', color: C.ink },
  factorDesc: { fontSize: 13, color: C.ink3, marginTop: 2 },
  scaleRow: { flexDirection: 'row', gap: 4, marginBottom: 10 },
  scaleDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: C.line, backgroundColor: C.bg },
  scaleLabel: { fontSize: 10, color: C.ink3, fontWeight: '600' },
  scaleTrack: { height: 4, borderRadius: 2, backgroundColor: C.bg3, overflow: 'hidden' },
  scaleFill: { height: '100%' as any, backgroundColor: C.primary, borderRadius: 2 },
  dealRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.lineLight },
  toggle: { width: 44, height: 24, borderRadius: 12, backgroundColor: C.bg3, padding: 2, justifyContent: 'center' },
  toggleDot: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#fff', ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 3px rgba(0,0,0,0.2)' } as any) : {}) },
  saveBar: { padding: 16, backgroundColor: C.bg, borderRadius: R.md, borderWidth: 1, borderColor: C.line },
});
