import React from 'react';
import { View, Text, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MarketingShell, M, Section, Eyebrow, H1, H2, H3, Lead, Body, Btn, Card, Grid, StatBox, Row, GradientTile, CTABanner } from './_shell';

const VALUES = [
  { emoji: '🤝', title: 'Trust', body: 'We build on a foundation of trust. Verified profiles, transparent communication, and safe connections for everyone.' },
  { emoji: '👥', title: 'Community', body: "Rhome isn't just an app—it's a community of people supporting each other to find their home and their people." },
  { emoji: '✨', title: 'Simplicity', body: "We obsess over making complex things simple. If it's not easy, we redesign it." },
];

const TEAM = [
  { name: 'Sarah Chen', role: 'CEO & Co-founder', color: M.primary, gradient: [M.primary, M.secondary], emoji: '👩‍💼', bio: 'Product visionary with a background in UX design. Former product manager at a major tech company.' },
  { name: 'Marcus Lee', role: 'CTO & Co-founder', color: M.secondary, gradient: [M.secondary, M.success], emoji: '👨‍💻', bio: 'Full-stack engineer obsessed with scalable systems. Previously built infrastructure at a fintech startup.' },
  { name: 'Elena Rodriguez', role: 'Head of Growth & Co-founder', color: M.success, gradient: [M.success, M.info], emoji: '👩‍🔬', bio: 'Growth hacker with 8+ years of community building. Built the community that got us to 50K users.' },
];

export default function WebAboutScreen() {
  if (Platform.OS !== 'web') return null;
  const navigation = useNavigation<any>();
  const go = (k: string) => { try { navigation.navigate(k); } catch {} };

  return (
    <MarketingShell active="WebAbout">
      <Section bg={M.bg2} pad={60}>
        <View style={{ alignItems: 'center' }}>
          <Eyebrow>Our Story</Eyebrow>
          <H1 style={{ marginTop: 12, marginBottom: 16, textAlign: 'center' }}>About Rhome</H1>
          <Lead style={{ maxWidth: 600, textAlign: 'center' }}>We're on a mission to make finding roommates and homes as easy and enjoyable as it should be.</Lead>
        </View>
      </Section>

      {/* Mission */}
      <Section bg={M.bg}>
        <Row>
          <View style={{ flex: 1, gap: 20 }}>
            <H2>Our Mission</H2>
            <Body>Finding a place to live is one of life's biggest decisions, but it doesn't have to be stressful. At Rhome, we believe everyone deserves an easy, fun way to find compatible roommates and the home that's right for them.</Body>
            <Body>We're building a platform that puts control in your hands, connects you with genuine people who share your values, and makes the entire process transparent and collaborative.</Body>
            <Body>Whether you're a recent grad, a young professional, or just looking for your next move, Rhome is here to help you find your people and your home.</Body>
          </View>
          <View style={{ flex: 1 }}>
            <GradientTile from={M.primaryLight} to={M.secondaryLight} emoji="🏠" />
          </View>
        </Row>
      </Section>

      {/* Founding */}
      <Section bg={M.bg2}>
        <H2 style={{ textAlign: 'center', marginBottom: 60 }}>How We Started</H2>
        <View style={{ maxWidth: 800, width: '100%', marginHorizontal: 'auto' as any, gap: 24 }}>
          <Body>Rhome was founded in 2023 by four friends—Sarah, Marcus, Elena, and Dev—who all experienced the nightmare of finding roommates. Between sketchy Facebook posts, expensive real estate agents, and roommate drama, they realized there had to be a better way.</Body>
          <Body>After launching from a small apartment in San Francisco, they built an MVP that matched college friends looking for apartments. Within three months, they had 500 users. Word spread. Today, Rhome has helped over 50,000 people find their perfect roommates and homes.</Body>
          <Body>We remain obsessed with making the roommate-finding process joyful, not miserable. Every feature we build, every decision we make, is guided by this mission.</Body>
        </View>
      </Section>

      {/* Impact */}
      <Section bg={M.bg}>
        <View style={{ alignItems: 'center', marginBottom: 60 }}>
          <H2>Our Impact</H2>
          <Lead style={{ marginTop: 12 }}>The numbers tell our story</Lead>
        </View>
        <Grid cols={3}>
          <StatBox value="50K+" label="Active Users" sub="Finding their people every day" />
          <StatBox value="25K+" valueColor={M.secondary} label="Groups Formed" sub="Successful roommate connections" />
          <StatBox value="15K+" valueColor={M.success} label="Leases Signed" sub="Moved in and living together" />
        </Grid>
        <View style={{ marginTop: 24 }}>
          <Grid cols={2}>
            <StatBox value="4.8★" valueColor={M.info} label="App Rating" sub="Loved by our community" />
            <StatBox value="30+" label="Cities" sub="And counting, expanding nationwide" />
          </Grid>
        </View>
      </Section>

      {/* Values */}
      <Section bg={M.bg2}>
        <View style={{ alignItems: 'center', marginBottom: 60 }}>
          <H2>Our Values</H2>
          <Lead style={{ marginTop: 12 }}>What we stand for</Lead>
        </View>
        <Grid cols={3}>
          {VALUES.map((v) => (
            <Card key={v.title}>
              <Text style={{ fontSize: 48, marginBottom: 20 }}>{v.emoji}</Text>
              <H3 style={{ marginBottom: 12 }}>{v.title}</H3>
              <Text style={{ color: M.ink2, lineHeight: 27 }}>{v.body}</Text>
            </Card>
          ))}
        </Grid>
      </Section>

      {/* Team */}
      <Section bg={M.bg}>
        <View style={{ alignItems: 'center', marginBottom: 60 }}>
          <H2>Meet the Team</H2>
          <Lead style={{ marginTop: 12 }}>The people building Rhome</Lead>
        </View>
        <Grid cols={3}>
          {TEAM.map((m) => (
            <Card key={m.name} style={{ alignItems: 'center' }}>
              <View style={{ width: 120, height: 120, borderRadius: 60, alignItems: 'center', justifyContent: 'center', marginBottom: 20,
                ...(Platform.OS === 'web' ? ({ backgroundImage: `linear-gradient(135deg, ${m.gradient[0]}, ${m.gradient[1]})` } as any) : { backgroundColor: m.gradient[0] }),
              }}>
                <Text style={{ fontSize: 48 }}>{m.emoji}</Text>
              </View>
              <H3 style={{ marginBottom: 4, textAlign: 'center' }}>{m.name}</H3>
              <Text style={{ color: m.color, fontWeight: '600', marginBottom: 12, fontSize: 14 }}>{m.role}</Text>
              <Text style={{ color: M.ink2, fontSize: 14, lineHeight: 22, textAlign: 'center' }}>{m.bio}</Text>
            </Card>
          ))}
        </Grid>
        <View style={{ alignItems: 'center', marginTop: 60 }}>
          <Body style={{ marginBottom: 24, textAlign: 'center' }}>We're hiring! Join our team and help us build the future of roommate matching.</Body>
          <Btn label="View Open Positions" onPress={() => go('WebContact')} />
        </View>
      </Section>

      <CTABanner
        title="Ready to Join Our Community?"
        sub="Download Rhome and find your perfect roommates today."
        ctaLabel="Download Now"
        onPress={() => go('WebDownload')}
      />
    </MarketingShell>
  );
}
