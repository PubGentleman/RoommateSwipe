import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  B3, B3_PHOTOS, B3Container, B3Display, B3Lead, B3Sub, B3H1, B3H3, B3Pill, B3Button, B3Card, B3Hero, B3CoralBand,
} from '../web/marketing/_batch3';
import { FONT_BODY } from '../web/marketing/_shell';

/** Native About Rhome (Profile > About). Redesign Batch 3 (P04): hero, 3 values, coral CTA band. No waitlist band. */
const VALUES = [
  { n: '01', title: 'Transparency', body: 'We show what was checked and what was not. Optional ID checks confirm identity only, and you always choose who you message and meet.' },
  { n: '02', title: 'Community', body: 'Match on budget, move-in timing, NYC neighborhoods, and daily habits — or team up into a group before messaging hosts.' },
  { n: '03', title: 'Simplicity', body: 'Clear monthly rent, MTA commute context, and direct host messaging in one calm workspace.' },
];

export default function AboutScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const go = (k: string, params?: Record<string, unknown>) => { try { navigation.navigate(k, params); } catch { /* no-op */ } };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: B3.canvas }} contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
      <B3Container>
        <B3Hero photo={B3_PHOTOS.livingRoom} testID="about-hero">
          <B3Pill label="NYC only · 18+" tone="coral" />
          <B3Display color="#FFFFFF">Finding a home in New York shouldn't feel like a second job.</B3Display>
          <B3Lead color="rgba(255,255,255,0.92)">Rhome is a NYC roommate and housing tech platform — built so renters and hosts connect directly, with no broker fees.</B3Lead>
        </B3Hero>

        <View style={{ gap: 18 }}>
          {VALUES.map((v) => (
            <B3Card key={v.n}>
              <B3Pill label={v.n} tone="tint" />
              <B3H3>{v.title}</B3H3>
              <B3Sub>{v.body}</B3Sub>
            </B3Card>
          ))}
        </View>

        <B3CoralBand testID="about-cta-band">
          <B3H1 level={2}>Ready to explore NYC rooms and roommates?</B3H1>
          <Text style={[{ fontSize: 17, lineHeight: 26, color: B3.ink }, FONT_BODY]}>Free to start for hosts and renters. Browse open listings across all five boroughs right now.</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 4 }}>
            <B3Button label="Browse NYC places" variant="dark" onPress={() => go('Main', { screen: 'Discover' })} />
          </View>
        </B3CoralBand>
        <B3Sub style={{ textAlign: 'center' }}>© 2026 Rhome. All rights reserved.</B3Sub>
      </B3Container>
    </ScrollView>
  );
}
