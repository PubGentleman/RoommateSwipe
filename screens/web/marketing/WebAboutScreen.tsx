import React from 'react';
import { View, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '../../../components/VectorIcons';
import { MarketingShell, M, Section, Eyebrow, H1, H2, H3, Lead, Body, Card, Grid, Row, IconCircle, CTABanner } from './_shell';
import { MarketingPhoto, PhotoBanner } from './_photos';
import { CityAreasLink } from './_cityAreasLink';

const VALUES = [
  { icon: 'shield' as const, title: 'Trust', body: 'We tell you what we checked and what we did not. ID checks confirm identity only, and you decide who you meet.' },
  { icon: 'users' as const, title: 'Community', body: "Rhome isn't just an app—it's a community of people supporting each other to find their home and their people." },
  { icon: 'zap' as const, title: 'Simplicity', body: "We obsess over making complex things simple. If it's not easy, we redesign it." },
];

export default function WebAboutScreen() {
  if (Platform.OS !== 'web') return null;
  const navigation = useNavigation<any>();
  const go = (k: string) => { try { navigation.navigate(k); } catch {} };

  return (
    <MarketingShell active="WebAbout">
      <Section bg={M.bg2} pad={60}>
        <View style={{ alignItems: 'center' }}>
          <Eyebrow center>Our Story</Eyebrow>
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
            <CityAreasLink />
          </View>
          <View style={{ flex: 1 }}>
            <MarketingPhoto photo="neighborhood" aspect={4 / 3} caption testID="about-nyc-photo" />
          </View>
        </Row>
      </Section>

      {/* Founding: founder story and team to be written by Errol (TBD). The previous story, team and impact numbers were placeholders and are removed. */}
      <Section bg={M.bg2}>
        <H2 style={{ textAlign: 'center', marginBottom: 24 }}>Where we are</H2>
        <Card style={{ maxWidth: 800, width: '100%', marginHorizontal: 'auto' as any, padding: 24 }}>
          <Body>Rhome is in early preview. We're building roommate matching and group apartment search, and we'd love your feedback.</Body>
        </Card>
        <PhotoBanner photo="sofa" height={360} mobileHeight={240} style={{ marginTop: 32 }} />
      </Section>

      {/* Values */}
      <Section bg={M.bg2} style={{ paddingTop: 8 }}>
        <View style={{ alignItems: 'center', marginBottom: 32 }}>
          <H2>Our Values</H2>
          <Lead style={{ marginTop: 12 }}>What we stand for</Lead>
        </View>
        <Grid cols={3}>
          {VALUES.map((v) => (
            <Card key={v.title}>
              <View style={{ marginBottom: 16 }}><IconCircle><Feather name={v.icon} size={20} color={M.primaryText} /></IconCircle></View>
              <H3 style={{ marginBottom: 10 }}>{v.title}</H3>
              <Body>{v.body}</Body>
            </Card>
          ))}
        </Grid>
      </Section>

      <CTABanner
        title="Ready to Join Our Community?"
        sub="Rhome is in private beta. Join the waitlist for the apps."
        ctaLabel="Join the Waitlist"
        onPress={() => go('WebDownload')}
      />
    </MarketingShell>
  );
}
