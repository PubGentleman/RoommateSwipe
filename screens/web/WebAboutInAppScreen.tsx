import React from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '../../components/VectorIcons';
import { C, R, Card, Button, H1, H2, H3, Sub, WebPage } from './_shell';
import { openUrl } from './_actions';
import { WebBrandLogo } from '../../components/WebBrandLogo';

import { palette } from '../../constants/tokens';
import { getCityMarket } from '../../constants/cityAreas';
const FEATURES: { icon: string; title: string; desc: string; tint: string }[] = [
  { icon: 'users', title: 'Roommate matching', desc: 'Swipe through compatible roommates with Pi-powered scores.', tint: C.primary },
  { icon: 'home', title: 'Listings', desc: 'Browse apartments shared by hosts and agents on Rhome.', tint: C.secondary },
  { icon: 'message-circle', title: 'Built-in chat', desc: 'Message matches, plan tours, and share listings instantly.', tint: C.info },
  { icon: 'shield', title: 'Optional ID checks', desc: 'Identity only. Rhome does not run background checks. Badges show what was checked, not that a person is safe.', tint: C.success },
  { icon: 'zap', title: 'Pi AI matchmaker', desc: 'Our AI assembles compatible groups so you don\'t have to.', tint: palette.amber },
  { icon: 'heart', title: 'Built for community', desc: 'Find roommates who share your lifestyle and values.', tint: C.warning },
];

const AUDIENCE: { icon: string; label: string; sub: string }[] = [
  { icon: 'user', label: 'Renters', sub: 'Find a place and the right people to share it with' },
  { icon: 'home', label: 'Hosts', sub: 'List your apartment and connect with renter groups' },
  { icon: 'briefcase', label: 'Agents', sub: 'Connect with renter groups and manage your listings' },
  { icon: 'globe', label: 'Companies', sub: 'Manage portfolios and renter pipelines at scale' },
];

// Legal (Nov 30 2026): removed invented stats (50K+ members, 12K matches, 94%, 4.8★).

export default function WebAboutInAppScreen() {
  const navigation = useNavigation<any>();
  const go = (route: string) => { try { navigation.navigate(route as any); } catch { /* no-op */ } };
  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={s.container}>
        <View style={s.header}>
          <Pressable onPress={() => { try { if (navigation.canGoBack()) navigation.goBack(); else navigation.navigate('WebSettings' as any); } catch { try { navigation.navigate('WebSettings' as any); } catch { /* no-op */ } } }} style={s.backBtn} accessibilityRole="button" accessibilityLabel="Go back">
            <Feather name="arrow-left" size={18} color={C.ink} />
          </Pressable>
          <H2>About Rhome</H2>
        </View>

        {/* Hero */}
        <View style={s.hero}>
          <WebBrandLogo height={38} plate />
          <H1 style={{ marginTop: 12, fontSize: 32, textAlign: 'center', color: '#fff' }}>
            Live with people you actually like.
          </H1>
          <Text style={s.heroSub}>
            Rhome is the modern way to find compatible roommates and the right apartment — together.
          </Text>
        </View>

        {/* Mission */}
        <Card style={{ marginTop: 16 }}>
          <H3>Our mission</H3>
          <Text style={s.body}>
            Finding a roommate or a home shouldn't feel like a roll of the dice. Rhome combines
            compatibility scoring, optional ID checks, and an AI matchmaker (we call her Pi) so the
            people you live with — and the place you live in — actually fit your life.
          </Text>
        </Card>

        {/* What you get */}
        <Text style={s.sectionHeader}>WHAT YOU GET</Text>
        <View style={s.featureGrid}>
          {FEATURES.map((f) => (
            <View key={f.title} style={s.featureCard}>
              <View style={[s.featureIcon, { backgroundColor: f.tint + '22' }]}>
                <Feather name={f.icon as any} size={18} color={f.tint} />
              </View>
              <Text style={s.featureTitle}>{f.title}</Text>
              <Text style={s.featureDesc}>{f.desc}</Text>
            </View>
          ))}
        </View>

        {/* Who it's for */}
        <Text style={s.sectionHeader}>WHO IT'S FOR</Text>
        <View style={{ gap: 10 }}>
          {AUDIENCE.map((a) => (
            <View key={a.label} style={s.audRow}>
              <View style={s.audIcon}>
                <Feather name={a.icon as any} size={16} color={C.ink2} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.audLabel}>{a.label}</Text>
                <Text style={s.audSub}>{a.sub}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* Contact / links */}
        <Text style={s.sectionHeader}>GET IN TOUCH</Text>
        <Card>
          <LinkRow icon="mail" label="hello@rhomeapp.io" onPress={() => openUrl('mailto:hello@rhomeapp.io')} />
          <LinkRow icon="globe" label="rhomeapp.io" onPress={() => openUrl('https://rhomeapp.io')} />
          <LinkRow icon="map" label={`${getCityMarket().cityShortName} ${getCityMarket().areaTermPlural} guide`} onPress={() => go('WebCityAreas')} />
          <LinkRow icon="info" label="Help & FAQ" onPress={() => go('WebFAQ')} />
          <LinkRow icon="file-text" label="Terms of service" onPress={() => go('WebTermsOfService')} />
          <LinkRow icon="shield" label="Privacy policy" onPress={() => go('WebPrivacyPolicy')} last />
        </Card>

        <View style={{ flexDirection: 'row', gap: 12, marginTop: 24 }}>
          <Button label="Contact support" full variant="outline" onPress={() => go('WebContact')} />
          <Button label="See pricing" full onPress={() => go('WebPlans')} />
        </View>

        <Text style={s.versionText}>Rhome · v1.0 · Made with care in NYC</Text>
      </ScrollView>
    </WebPage>
  );
}

function LinkRow({ icon, label, onPress, last }: { icon: string; label: string; onPress?: () => void; last?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: C.lineLight }}
    >
      <Feather name={icon as any} size={16} color={C.ink2} />
      <Text style={{ flex: 1, fontSize: 14, color: C.ink, fontWeight: '600' }}>{label}</Text>
      <Feather name="chevron-right" size={16} color={C.ink4} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  container: { padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center', paddingBottom: 64 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 24 },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  hero: {
    borderRadius: R.xl, padding: 36, alignItems: 'center',
    backgroundColor: C.primary,
    ...(Platform.OS === 'web'
      ? ({ backgroundImage: 'linear-gradient(135deg, palette.coral 0%, #4ECDC4 100%)' } as any)
      : null),
  },
  heroLogo: { fontSize: 36, fontWeight: '900', color: '#fff', letterSpacing: -1 },
  heroSub: { fontSize: 15, color: 'rgba(255,255,255,0.92)', textAlign: 'center', marginTop: 12, maxWidth: 480, lineHeight: 22 },
  statsRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
  statBox: { flex: 1, backgroundColor: C.bg, borderRadius: R.md, borderWidth: 1, borderColor: C.line, padding: 16, alignItems: 'center' },
  statValue: { fontSize: 22, fontWeight: '800', color: C.ink, letterSpacing: -0.5 },
  statLabel: { fontSize: 11, color: C.ink3, marginTop: 4, fontWeight: '600', letterSpacing: 0.3, textAlign: 'center' },
  sectionHeader: { fontSize: 11, fontWeight: '700', color: C.ink3, letterSpacing: 1, marginTop: 28, marginBottom: 12 },
  body: { fontSize: 14, color: C.ink2, lineHeight: 22, marginTop: 8 },
  featureGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  featureCard: { width: 'calc(50% - 5px)' as any, backgroundColor: C.bg, borderRadius: R.md, borderWidth: 1, borderColor: C.line, padding: 16 },
  featureIcon: { width: 36, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  featureTitle: { fontSize: 14, fontWeight: '700', color: C.ink },
  featureDesc: { fontSize: 12, color: C.ink3, marginTop: 4, lineHeight: 18 },
  audRow: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, backgroundColor: C.bg, borderRadius: R.md, borderWidth: 1, borderColor: C.line },
  audIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg2 },
  audLabel: { fontSize: 14, fontWeight: '700', color: C.ink },
  audSub: { fontSize: 12, color: C.ink3, marginTop: 2 },
  versionText: { fontSize: 11, color: C.ink4, textAlign: 'center', marginTop: 24 },
});
