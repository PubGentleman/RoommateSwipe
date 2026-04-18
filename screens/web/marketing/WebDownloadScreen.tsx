import React, { useState } from 'react';
import { View, Text, TextInput, Pressable, Platform, Alert } from 'react-native';
import { MarketingShell, M, Section, Eyebrow, H1, H2, H3, H4, Lead, Btn, Card, Grid, Row, GradientTile, CTABanner } from './_shell';

const FEATURES = [
  { emoji: '❤️', title: 'Smart Matching', body: 'Our AI algorithm learns your preferences and suggests compatible roommates based on lifestyle, budget, and values.' },
  { emoji: '💬', title: 'Instant Messaging', body: 'Message matches in real-time. Get to know potential roommates before committing to anything.' },
  { emoji: '👥', title: 'Group Formation', body: 'Easily form groups with your matches. Build your roommate squad and stay organized together.' },
  { emoji: '🏠', title: 'Apartment Search', body: 'Browse curated listings, schedule tours together, and coordinate your move-in with your group.' },
  { emoji: '🔒', title: 'Verified Profiles', body: 'All profiles are verified for safety. Meet with confidence knowing everyone is who they say they are.' },
  { emoji: '📊', title: 'Budget Tools', body: 'Built-in budget tracker, rent splitter, and lease template tools to keep your group aligned.' },
];

const REVIEWS = [
  { quote: '"This app saved me! I found amazing roommates and we moved into our dream apartment in just 4 weeks. Highly recommend!"', name: 'Jessica T.', loc: 'Los Angeles, CA' },
  { quote: '"Way better than Craigslist or Facebook. The matching algorithm actually works. Found people I genuinely enjoy living with."', name: 'David K.', loc: 'Boston, MA' },
  { quote: '"Super easy to use, and the safety features give me peace of mind. Definitely worth downloading."', name: 'Amanda R.', loc: 'Austin, TX' },
];

export default function WebDownloadScreen() {
  if (Platform.OS !== 'web') return null;
  const [phone, setPhone] = useState('');

  const sendLink = () => {
    if (!phone) return;
    Alert.alert('Link Sent', `Download link will be sent to ${phone} shortly!`);
    setPhone('');
  };

  return (
    <MarketingShell active="WebDownload">
      <Section bg={M.bg2} pad={60}>
        <View style={{ alignItems: 'center' }}>
          <Eyebrow>Get the App</Eyebrow>
          <H1 style={{ marginTop: 12, marginBottom: 16, textAlign: 'center' }}>Rhome is Here</H1>
          <Lead style={{ maxWidth: 600, textAlign: 'center' }}>Download on iOS or Android and start finding your perfect roommates today.</Lead>
        </View>
      </Section>

      {/* Hero with Phone */}
      <Section bg={M.bg}>
        <Row>
          <View style={{ flex: 1, gap: 0 }}>
            <H2 style={{ marginBottom: 24 }}>Available on All Devices</H2>
            <Text style={{ fontSize: 16, color: M.ink2, lineHeight: 29, marginBottom: 32 }}>
              Download Rhome from the App Store or Google Play. Create your profile, start swiping, and find your people in minutes.
            </Text>
            <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
              <Btn label="App Store" icon="🍎" size="lg" style={{ backgroundColor: '#000', borderColor: '#000', borderRadius: 12 }} textStyle={{ color: '#fff' }} />
              <Btn label="Google Play" icon="▶" size="lg" style={{ backgroundColor: '#3DDC84', borderColor: '#3DDC84', borderRadius: 12 }} textStyle={{ color: '#fff' }} />
            </View>
            <Text style={{ fontSize: 12, color: M.ink3, marginTop: 16 }}>Available on iOS 13+ and Android 10+</Text>
          </View>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <View style={{ width: '70%', maxWidth: 320 }}>
              <GradientTile from={M.primaryLight} to={M.secondaryLight} emoji="📱" aspect={9 / 16} />
            </View>
          </View>
        </Row>
      </Section>

      {/* SMS */}
      <Section bg={M.bg2} pad={60}>
        <View style={{ maxWidth: 500, width: '100%', marginHorizontal: 'auto' as any }}>
          <H3 style={{ textAlign: 'center', marginBottom: 12 }}>Download Link via SMS</H3>
          <Text style={{ textAlign: 'center', color: M.ink2, marginBottom: 24, fontSize: 14 }}>Send yourself a download link</Text>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <TextInput
              value={phone}
              onChangeText={setPhone}
              placeholder="Your phone number"
              placeholderTextColor={M.ink3}
              keyboardType="phone-pad"
              style={{ flex: 1, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: M.line2, backgroundColor: M.bg, fontSize: 15, color: M.ink, ...(Platform.OS === 'web' ? ({ outlineWidth: 0 } as any) : {}) }}
            />
            <Btn label="Send Link" onPress={sendLink} />
          </View>
          <Text style={{ textAlign: 'center', color: M.ink3, fontSize: 12, marginTop: 12 }}>Standard SMS rates may apply</Text>
        </View>
      </Section>

      {/* Features */}
      <Section bg={M.bg}>
        <View style={{ alignItems: 'center', marginBottom: 60 }}>
          <H2>What's Inside</H2>
          <Lead style={{ marginTop: 12 }}>All the features you need to find your people</Lead>
        </View>
        <Grid cols={2}>
          {FEATURES.map((f) => (
            <Card key={f.title}>
              <Text style={{ fontSize: 40, marginBottom: 16 }}>{f.emoji}</Text>
              <H4 style={{ marginBottom: 8 }}>{f.title}</H4>
              <Text style={{ color: M.ink2, lineHeight: 27 }}>{f.body}</Text>
            </Card>
          ))}
        </Grid>
      </Section>

      {/* Reviews */}
      <Section bg={M.bg2}>
        <View style={{ alignItems: 'center', marginBottom: 60 }}>
          <H2>Loved by Users</H2>
          <Text style={{ fontSize: 20, marginTop: 12, color: M.primary }}>★★★★★ <Text style={{ color: M.ink2, fontSize: 16 }}>4.8 rating on app stores</Text></Text>
        </View>
        <Grid cols={3}>
          {REVIEWS.map((r) => (
            <Card key={r.name}>
              <Text style={{ fontSize: 18, marginBottom: 12 }}>⭐⭐⭐⭐⭐</Text>
              <Text style={{ marginBottom: 16, fontStyle: 'italic', color: M.ink2, lineHeight: 27 }}>{r.quote}</Text>
              <Text style={{ fontWeight: '600', fontSize: 14, color: M.ink }}>{r.name}</Text>
              <Text style={{ fontSize: 13, color: M.ink3 }}>{r.loc}</Text>
            </Card>
          ))}
        </Grid>
      </Section>

      {/* System Requirements */}
      <Section bg={M.bg2} pad={60}>
        <View style={{ maxWidth: 700, width: '100%', marginHorizontal: 'auto' as any }}>
          <H3 style={{ textAlign: 'center', marginBottom: 40 }}>System Requirements</H3>
          <Grid cols={2} gap={32}>
            <View>
              <H4 style={{ marginBottom: 16, color: M.primary }}>iOS</H4>
              {['iOS 13.0 or later', 'iPhone 6s or newer', '50 MB free storage', 'Wi-Fi or cellular data'].map((r) => (
                <Text key={r} style={{ fontSize: 14, lineHeight: 28, color: M.ink2 }}>{r}</Text>
              ))}
            </View>
            <View>
              <H4 style={{ marginBottom: 16, color: M.secondary }}>Android</H4>
              {['Android 10 or later', '2GB RAM minimum', '60 MB free storage', 'Google Play Services'].map((r) => (
                <Text key={r} style={{ fontSize: 14, lineHeight: 28, color: M.ink2 }}>{r}</Text>
              ))}
            </View>
          </Grid>
        </View>
      </Section>

      <CTABanner
        title="Ready to Download?"
        sub="Your perfect roommates are waiting."
        ctaLabel="Get the App"
      />
    </MarketingShell>
  );
}
