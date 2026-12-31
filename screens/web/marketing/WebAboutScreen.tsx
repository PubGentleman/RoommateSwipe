import React from 'react';
import { View, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { PublicBatch3Shell } from './_publicBatch3Shell';
import { B3, B3_PHOTOS, B3Container, B3Display, B3Lead, B3Sub, B3H1, B3H3, B3Pill, B3Button, B3Card, B3Grid, B3Hero, B3CoralBand } from './_batch3';

/** /about — Redesign Batch 3 (P04). The old sign-up band at the bottom is removed. */
const VALUES = [
  { n: '01', title: 'Transparency', body: 'We show what was checked and what was not. Optional ID checks confirm identity only, and you always choose who you message and meet.' },
  { n: '02', title: 'Community', body: 'Match on budget, move-in timing, NYC neighborhoods, and daily habits — or team up into a group before messaging hosts.' },
  { n: '03', title: 'Simplicity', body: 'Clear monthly rent, MTA commute context, and direct host messaging in one calm workspace.' },
];

export default function WebAboutScreen() {
  if (Platform.OS !== 'web') return null;
  const navigation = useNavigation<any>();
  const go = (k: string) => { try { navigation.navigate(k); } catch { /* no-op */ } };

  return (
    <PublicBatch3Shell active="WebAbout">
      <B3Container>
        <B3Hero photo={B3_PHOTOS.livingRoom} testID="about-hero">
          <B3Pill label="NYC only · 18+" tone="coral" />
          <B3Display color="#FFFFFF">Finding a home in New York shouldn't feel like a second job.</B3Display>
          <B3Lead color="rgba(255,255,255,0.92)" style={{ maxWidth: 620 }}>Rhome is a NYC roommate and housing tech platform — built so renters and hosts connect directly, with no broker fees.</B3Lead>
        </B3Hero>

        <B3Grid cols={3}>
          {VALUES.map((v) => (
            <B3Card key={v.n} style={{ flexGrow: 1 }}>
              <B3Pill label={v.n} tone="tint" />
              <B3H3>{v.title}</B3H3>
              <B3Sub>{v.body}</B3Sub>
            </B3Card>
          ))}
        </B3Grid>

        <B3CoralBand testID="about-cta-band">
          <B3H1 level={2}>Ready to explore NYC rooms and roommates?</B3H1>
          <B3Lead color={B3.ink} style={{ maxWidth: 560 }}>Free to start for hosts and renters. Browse open listings across all five boroughs right now.</B3Lead>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 4 }}>
            <B3Button label="Browse NYC places" variant="dark" href="/discover" onPress={() => go('WebDiscover')} />
            <B3Button label="Create account" variant="inkOutline" href="/signup" onPress={() => go('WebSignUp')} />
          </View>
        </B3CoralBand>
      </B3Container>
    </PublicBatch3Shell>
  );
}
