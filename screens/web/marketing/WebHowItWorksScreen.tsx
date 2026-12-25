import React from 'react';
import { View, Text, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MarketingShell, M, Section, Eyebrow, H1, H2, H4, Lead, Btn, Row, GradientTile, CTABanner } from './_shell';

const STEPS = [
  {
    n: 1,
    emoji: '👤',
    title: 'Create Your Profile',
    body: "Tell us about yourself. Share your lifestyle, budget preferences, move-in timeline, and must-haves in a roommate. The more detailed, the better your matches.",
    pillBg: M.primaryLight,
    pillTxt: M.primaryDark,
    sideBorder: M.primary,
    sideBg: M.bg2,
    asideHead: 'What we ask:',
    asideBody: 'Location preferences • Budget range • Move-in date • Lifestyle habits • Roommate traits you value',
    tile: { from: M.primaryLight, to: M.secondaryLight, emoji: '🖼️' },
  },
  {
    n: 2,
    emoji: '❤️',
    title: 'Swipe & Match',
    body: "Our algorithm learns your preferences and shows you compatible roommates. Like the ones you vibe with, and if they like you back—it's a match!",
    pillBg: M.secondaryLight,
    pillTxt: M.secondaryText,
    sideBorder: M.secondary,
    sideBg: M.bg,
    asideHead: 'Smart Matching:',
    asideBody: 'AI-powered recommendations • Real compatibility scores • Filter by lifestyle • See how many traits you share',
    tile: { from: M.secondaryLight, to: M.successLight, emoji: '🎯' },
    reverse: true,
  },
  {
    n: 3,
    emoji: '👥',
    title: 'Form Groups',
    body: "Connect with your matches and build your group. Chat, get to know each other, and finalize who's moving in together. Groups can be 2-6 people.",
    pillBg: M.successLight,
    pillTxt: '#1E9B5F',
    sideBorder: M.success,
    sideBg: M.bg2,
    asideHead: 'Group Tools:',
    asideBody: 'Built-in messaging • Shared budget tracker • Move-in checklist • Split rent calculator',
    tile: { from: M.successLight, to: M.infoLight, emoji: '💬' },
  },
  {
    n: 4,
    emoji: '🏠',
    title: 'Find Your Home',
    body: 'Search apartments together with your group. Filter by budget, location, and amenities. Schedule tours together and close on your dream place.',
    pillBg: M.infoLight,
    pillTxt: M.info,
    sideBorder: M.info,
    sideBg: M.bg,
    asideHead: 'Apartment Search:',
    asideBody: 'Curated listings • Joint tours • Lease templates • Move-in coordination tools',
    tile: { from: M.infoLight, to: M.warningLight, emoji: '🔑' },
    reverse: true,
  },
];

const TIMELINE = [
  { week: 'Week 1-2', bg: M.primaryLight, txt: M.primaryDark, title: 'Profile & Swiping', body: 'Create your profile and start matching with potential roommates' },
  { week: 'Week 2-3', bg: M.secondaryLight, txt: M.secondaryText, title: 'Conversations & Matches', body: 'Chat with matches and solidify your group of roommates' },
  { week: 'Week 3-4', bg: M.successLight, txt: '#1E9B5F', title: 'Apartment Hunting', body: 'Search listings together and schedule apartment tours' },
  { week: 'Week 4-6', bg: M.infoLight, txt: M.info, title: 'Lease & Move In', body: 'Sign your lease and coordinate your move-in date' },
];

export default function WebHowItWorksScreen() {
  if (Platform.OS !== 'web') return null;
  const navigation = useNavigation<any>();
  const go = (k: string) => { try { navigation.navigate(k); } catch {} };

  return (
    <MarketingShell active="WebHowItWorks">
      <Section bg={M.bg2} pad={60}>
        <View style={{ alignItems: 'center' }}>
          <Eyebrow>Step by Step</Eyebrow>
          <H1 style={{ marginTop: 12, marginBottom: 16, textAlign: 'center' }}>How Rhome Works</H1>
          <Lead style={{ maxWidth: 600, textAlign: 'center' }}>From profile creation to signing your lease, we make every step seamless.</Lead>
        </View>
      </Section>

      {STEPS.map((st, idx) => (
        <Section key={st.n} bg={idx % 2 === 0 ? M.bg : M.bg2}>
          <Row reverse={st.reverse}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 64, marginBottom: 24 }}>{st.emoji}</Text>
              <View
                style={{
                  alignSelf: 'flex-start',
                  backgroundColor: st.pillBg,
                  paddingHorizontal: 12,
                  paddingVertical: 4,
                  borderRadius: 999,
                  marginBottom: 16,
                }}
              >
                <Text style={{ color: st.pillTxt, fontSize: 12, fontWeight: '700' }}>Step {st.n} of 4</Text>
              </View>
              <H2 style={{ marginBottom: 16 }}>{st.title}</H2>
              <Text style={{ fontSize: 16, color: M.ink2, lineHeight: 27, marginBottom: 24 }}>{st.body}</Text>
              <View
                style={{
                  padding: 20,
                  backgroundColor: st.sideBg,
                  borderRadius: 16,
                  borderLeftWidth: 4,
                  borderLeftColor: st.sideBorder,
                }}
              >
                <Text style={{ fontSize: 14, color: M.ink, fontWeight: '700', marginBottom: 8 }}>{st.asideHead}</Text>
                <Text style={{ fontSize: 14, color: M.ink2, lineHeight: 25 }}>{st.asideBody}</Text>
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <GradientTile from={st.tile.from} to={st.tile.to} emoji={st.tile.emoji} />
            </View>
          </Row>
        </Section>
      ))}

      <Section bg={M.bg}>
        <View style={{ alignItems: 'center', marginBottom: 60 }}>
          <H2>Typical Timeline</H2>
          <Lead style={{ marginTop: 12, maxWidth: 600, textAlign: 'center' }}>Most users find their group and apartment in 3-6 weeks</Lead>
        </View>
        <View style={{ maxWidth: 800, width: '100%', marginHorizontal: 'auto' as any, gap: 32 }}>
          {TIMELINE.map((tl) => (
            <View key={tl.week} style={{ flexDirection: 'row', gap: 16, alignItems: 'flex-start' }}>
              <View style={{ width: 120 }}>
                <View style={{ alignSelf: 'flex-start', backgroundColor: tl.bg, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999 }}>
                  <Text style={{ color: tl.txt, fontSize: 12, fontWeight: '700' }}>{tl.week}</Text>
                </View>
              </View>
              <View style={{ flex: 1 }}>
                <H4 style={{ marginBottom: 8 }}>{tl.title}</H4>
                <Text style={{ color: M.ink2, fontSize: 14 }}>{tl.body}</Text>
              </View>
            </View>
          ))}
        </View>
      </Section>

      <CTABanner
        title="Ready to Get Started?"
        sub="Find roommates and rooms in New York City."
        ctaLabel="Join the Waitlist"
        onPress={() => go('WebDownload')}
      />
    </MarketingShell>
  );
}
