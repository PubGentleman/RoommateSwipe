import React from 'react';
import { View, Text, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MarketingShell, M, Section, Eyebrow, H1, H2, H4, Lead, Btn, Card, Grid, StatBox, CTABanner } from './_shell';

export default function WebHomeScreen() {
  if (Platform.OS !== 'web') return null;
  const navigation = useNavigation<any>();
  const go = (k: string) => { try { navigation.navigate(k); } catch {} };

  const steps = [
    { emoji: '👤', title: 'Create Profile', body: "Tell us about yourself and what you're looking for" },
    { emoji: '❤️', title: 'Swipe & Match', body: 'Find people who match your vibe' },
    { emoji: '👥', title: 'Form Groups', body: 'Build your roommate group' },
    { emoji: '🏠', title: 'Find Your Home', body: 'Search apartments together' },
  ];

  const testimonials = [
    { quote: '"I found my perfect roommates and apartment in just 2 weeks. Rhome made the whole process stress-free!"', name: 'Sarah Chen', loc: 'San Francisco, CA' },
    { quote: '"The matching algorithm actually works. I felt like it really understood what I was looking for."', name: 'Marcus Lee', loc: 'New York, NY' },
    { quote: '"So much better than random roommate apps. Everyone on here is serious about finding a good fit."', name: 'Jessica Rodriguez', loc: 'Austin, TX' },
  ];

  return (
    <MarketingShell>
      {/* Hero */}
      <View
        style={{
          paddingVertical: 80,
          alignItems: 'center',
          ...(Platform.OS === 'web'
            ? ({ backgroundImage: `linear-gradient(135deg, rgba(255,107,107,0.08) 0%, rgba(78,205,196,0.08) 100%)` } as any)
            : { backgroundColor: M.primaryLight }),
        }}
      >
        <View style={{ width: '100%', maxWidth: 1200, paddingHorizontal: 24, alignItems: 'center' }}>
          <Eyebrow>Welcome to Rhome</Eyebrow>
          <H1 style={{ marginTop: 24, marginBottom: 16, textAlign: 'center', maxWidth: 800 }}>
            Find Your Perfect Roommate & Home
          </H1>
          <Lead style={{ maxWidth: 600, marginBottom: 32, textAlign: 'center' }}>
            Stop searching alone. Connect with roommates, form groups, and find your ideal apartment together.
          </Lead>
          <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
            <Btn label="Get Started" size="lg" onPress={() => go('WebDownload')} />
            <Btn label="Learn More" size="lg" variant="outline" onPress={() => go('WebHowItWorks')} />
          </View>
        </View>
      </View>

      {/* How It Works Overview */}
      <Section bg={M.bg}>
        <View style={{ alignItems: 'center', marginBottom: 60 }}>
          <Eyebrow>The Process</Eyebrow>
          <H2 style={{ marginTop: 12 }}>How Rhome Works</H2>
        </View>
        <Grid cols={4}>
          {steps.map((st) => (
            <View key={st.title} style={{ alignItems: 'center' }}>
              <Text style={{ fontSize: 48, marginBottom: 16 }}>{st.emoji}</Text>
              <H4 style={{ marginBottom: 8, textAlign: 'center' }}>{st.title}</H4>
              <Text style={{ fontSize: 14, color: M.ink2, textAlign: 'center' }}>{st.body}</Text>
            </View>
          ))}
        </Grid>
      </Section>

      {/* Stats */}
      <Section bg={M.bg2}>
        <Grid cols={3}>
          <StatBox value="50K+" label="Active Users" />
          <StatBox value="10K+" valueColor={M.secondary} label="Matches Made" />
          <StatBox value="4.8★" valueColor={M.success} label="App Rating" />
        </Grid>
      </Section>

      {/* Testimonials */}
      <Section bg={M.bg}>
        <View style={{ alignItems: 'center', marginBottom: 60 }}>
          <Eyebrow>Hear From Users</Eyebrow>
          <H2 style={{ marginTop: 12 }}>Love from Our Community</H2>
        </View>
        <Grid cols={3}>
          {testimonials.map((t) => (
            <Card key={t.name}>
              <Text style={{ fontSize: 20, marginBottom: 16 }}>⭐⭐⭐⭐⭐</Text>
              <Text style={{ marginBottom: 16, fontStyle: 'italic', color: M.ink2, lineHeight: 24 }}>{t.quote}</Text>
              <Text style={{ fontWeight: '600', fontSize: 14, color: M.ink }}>{t.name}</Text>
              <Text style={{ fontSize: 13, color: M.ink3 }}>{t.loc}</Text>
            </Card>
          ))}
        </Grid>
      </Section>

      <CTABanner
        title="Ready to Find Your People?"
        sub="Join thousands who have already found their perfect roommates."
        ctaLabel="Download Rhome Now"
        onPress={() => go('WebDownload')}
      />
    </MarketingShell>
  );
}
