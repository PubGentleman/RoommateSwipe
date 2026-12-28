import { WAVE2_D3 } from '../../theme/wave2D3';
import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C } from './_shell';
import { useAuth } from '../../contexts/AuthContext';
import { resolveAppRole, ROLE_HOME_WEB } from '../../utils/roleAccess';

import { palette } from '../../constants/tokens';
const SUCCESS = '#166534';

type SlideKey = 'welcome' | 'matching' | 'together' | 'verified' | 'ready';

const SLIDES: { key: SlideKey; headline: string; subtext: string }[] = [
  {
    key: 'welcome',
    headline: 'Find your people,\nthen your place',
    subtext: 'Rhome matches you with compatible roommates and helps you find the perfect apartment together.',
  },
  {
    key: 'matching',
    headline: "Example: 87% compatible?\nHere's why",
    subtext: 'Our algorithm checks sleep schedules, cleanliness, budget, lifestyle, and more — so you know before you match.',
  },
  {
    key: 'together',
    headline: 'Apartment hunt\nas a team',
    subtext: 'Form groups, shortlist apartments together, vote on favorites, and schedule tours — all in one place.',
  },
  {
    key: 'verified',
    headline: 'Real people,\nreal listings',
    subtext: 'Optional ID checks confirm identity only. Badges show what was checked, not that a person is safe.',
  },
  {
    key: 'ready',
    headline: 'Ready to\nfind home?',
    subtext: 'Create your profile and start matching with renters near you.',
  },
];

export default function WebOnboardingScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [idx, setIdx] = React.useState(0);
  const slide = SLIDES[idx];
  const isLast = idx === SLIDES.length - 1;

  const finish = () => {
    const dest = user ? (ROLE_HOME_WEB[resolveAppRole(user as any)] || 'WebExplore') : 'WebSignUp';
    try { navigation.navigate(dest as any); } catch { /* no-op */ }
  };
  const next = () => (isLast ? finish() : setIdx((n) => n + 1));

  return (
    <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ minHeight: '100%' }}>
      <View style={s.layout}>
        <Pressable onPress={finish} style={s.skipBtn}>
          <Text style={s.skipText}>Skip</Text>
        </Pressable>

        <View style={s.slide}>
          <View style={s.visual}>{renderVisual(slide.key)}</View>
          <Text style={s.headline}>{slide.headline}</Text>
          <Text style={s.subtext}>{slide.subtext}</Text>
        </View>

        <View style={s.bottom}>
          <View style={s.dots}>
            {SLIDES.map((_, i) => {
              const active = i === idx;
              return (
                <View
                  key={i}
                  style={[
                    s.dot,
                    active
                      ? { width: 24, backgroundColor: C.primary, opacity: 1 }
                      : { backgroundColor: C.ink3, opacity: 0.3 },
                  ]}
                />
              );
            })}
          </View>
          <Pressable
            onPress={next}
            style={[
              s.ctaBtn,
              { backgroundColor: '#FF5A4A' },
            ]}
          >
            <Text style={s.ctaText}>{isLast ? 'Get Started' : 'Next'}</Text>
            <Text style={s.ctaArrow}>→</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

function renderVisual(key: SlideKey) {
  switch (key) {
    case 'welcome':
      return (
        <View style={{ position: 'relative', width: 148, height: 148, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={[
              s.logoBig,
              { backgroundColor: '#FF5A4A' },
            ]}
          >
            <Text style={{ fontSize: 44, color: '#111111' }}>🏠</Text>
          </View>
          {/* Orbit dots */}
          <View style={[s.orbitDot, { backgroundColor: '#FF5A4A', top: 0, left: '50%', marginLeft: -7 }]} />
          <View style={[s.orbitDot, { backgroundColor: '#111111', right: 0, top: '50%', marginTop: -7 }]} />
          <View style={[s.orbitDot, { backgroundColor: '#FF5A4A', bottom: 0, left: '50%', marginLeft: -7 }]} />
          <View style={[s.orbitDot, { backgroundColor: '#111111', left: 0, top: '50%', marginTop: -7 }]} />
        </View>
      );
    case 'matching':
      return (
        <View style={[s.matchCard, { backgroundColor: C.bg, borderColor: C.line }]} accessibilityLabel="Example match breakdown, not a real person">
          {/* Errol 7:02 PM ET: illustrative numbers must be labeled "Example". */}
          <Text style={{ alignSelf: 'flex-start', fontSize: 14, fontWeight: '700', color: C.ink, marginBottom: 8 }}>Example</Text>
          <Bar label="Sleep" pct={92} color={palette.coral} />
          <Bar label="Clean" pct={88} color={palette.coral} />
          <Bar label="Budget" pct={85} color={palette.coral} />
          <Bar label="Social" pct={78} color={palette.coral} />
          <Text style={[s.matchScore, { color: '#C62F28' }]}>87%</Text>
          <Text style={s.matchScoreLabel}>compatible</Text>
        </View>
      );
    case 'together':
      return (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[
            { e: '🔍', t: 'Browse' },
            { e: '👥', t: 'Vote' },
            { e: '📅', t: 'Tour' },
          ].map((g) => (
            <View key={g.t} style={[s.miniGroup, { backgroundColor: C.bg, borderColor: C.line }]}>
              <Text style={{ fontSize: 24 }}>{g.e}</Text>
              <Text style={[s.miniGroupText, { color: C.ink2 }]}>{g.t}</Text>
            </View>
          ))}
        </View>
      );
    case 'verified':
      return (
        <View style={[s.verified, { backgroundColor: 'rgba(62,207,142,0.12)' }]}>
          <Text style={{ fontSize: 48 }}>✅</Text>
        </View>
      );
    case 'ready':
      return (
        <View
          style={[
            s.ready,
            { backgroundColor: '#FF5A4A' },
          ]}
        >
          <Text style={{ fontSize: 52, color: '#111111' }}>🏠</Text>
        </View>
      );
  }
}

function Bar({ label, pct, color }: { label: string; pct: number; color: string }) {
  return (
    <View style={s.barRow}>
      <Text style={[s.barLabel, { color: C.ink3 }]}>{label}</Text>
      <View style={[s.barTrack, { backgroundColor: '#E4E6EB' }]}>
        <View style={{ width: `${pct}%`, height: '100%', borderRadius: 4, backgroundColor: color }} />
      </View>
      <Text style={[s.barPct, { color: C.ink2 }]}>{pct}%</Text>
    </View>
  );
}

const s = StyleSheet.create({
  layout: {
    maxWidth: 440, width: '100%', alignSelf: 'center',
    paddingHorizontal: 24, paddingTop: 40, paddingBottom: 32,
    flex: 1, minHeight: 700,
  },
  skipBtn: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-end', paddingVertical: 6, paddingHorizontal: 12, marginBottom: 12 },
  skipText: { fontSize: 14, color: C.ink3 },

  slide: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  visual: { marginBottom: 32 },

  logoBig: {
    width: 100, height: 100, borderRadius: 50,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: palette.coral,
  },
  orbitDot: { width: 14, height: 14, borderRadius: 7, position: 'absolute' },

  matchCard: { width: 220, padding: 16, borderRadius: 16, borderWidth: 1 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  barLabel: { fontSize: 14, width: 70 },
  barTrack: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden' },
  barPct: { fontSize: 14, fontWeight: '700', width: 32, textAlign: 'right' },
  matchScore: { textAlign: 'center', fontSize: 24, fontWeight: '800', marginTop: 8 },
  matchScoreLabel: { textAlign: 'center', fontSize: 14, color: C.ink3 },

  miniGroup: { width: 90, paddingVertical: 12, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, alignItems: 'center' },
  miniGroupText: { fontSize: 14, marginTop: 4 },

  verified: {
    width: 100, height: 100, borderRadius: 50,
    alignItems: 'center', justifyContent: 'center',
  },
  ready: {
    width: 120, height: 120, borderRadius: 60,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: palette.coral,
  },

  headline: {
    fontSize: 28, fontWeight: '800', color: C.ink,
    textAlign: 'center', lineHeight: 34, marginBottom: 10,
  },
  subtext: {
    fontSize: 15, color: C.ink2, textAlign: 'center',
    lineHeight: 22, maxWidth: 320,
  },

  bottom: { marginTop: 'auto', paddingTop: 24 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginBottom: 20 },
  dot: { width: 8, height: 8, borderRadius: 4 },

  ctaBtn: { minHeight: 44,
    width: '100%', borderRadius: 28,
    paddingVertical: 16, paddingHorizontal: 16,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: C.primary,
  },
  ctaText: { fontSize: 17, fontWeight: '800', color: '#111111' },
  ctaArrow: { fontSize: 18, color: '#111111' },
});
