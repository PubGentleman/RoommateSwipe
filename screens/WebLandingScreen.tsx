import React from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, useWindowDimensions, Linking, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '../components/VectorIcons';

interface WebLandingScreenProps {
  onLogin: () => void;
}

const C = {
  coral: '#FF6B6B',
  coralDark: '#E85555',
  coralSoft: '#FFE5E5',
  teal: '#4ECDC4',
  tealDark: '#3BB5AC',
  tealSoft: '#E0F7F5',
  ink: '#1A1A1A',
  body: '#3A3A3A',
  muted: '#6C757D',
  faint: '#A0A0A0',
  bg: '#FFFFFF',
  bgWarm: '#FAFAF8',
  bgAlt: '#F5F5F5',
  border: '#EAEAEA',
  yellow: '#FFD93D',
};

const FEATURES = [
  { icon: 'cpu', title: 'Pi AI Matchmaker', desc: 'Our AI scores compatibility on 16 lifestyle criteria — sleep, cleanliness, work habits, and more — then suggests roommates and apartments tailored to you.', color: C.coral },
  { icon: 'home', title: 'Smart Listings', desc: 'Browse verified apartments with map views, commute-aware filters, neighborhood insights, and walk-score data baked in.', color: C.teal },
  { icon: 'shield', title: 'Verified Profiles', desc: 'Identity verification, background checks, and trust scores give you peace of mind before you commit.', color: C.coral },
  { icon: 'message-circle', title: 'Real-Time Chat', desc: 'Match, message, share photos, schedule meetups, and lock in your move-in date — all in one secure thread.', color: C.teal },
  { icon: 'users', title: 'Group Matching', desc: 'Find your future household together. Vote on apartments, compare options, and apply as a group.', color: C.coral },
  { icon: 'bar-chart-2', title: 'Tools for Hosts', desc: 'Property managers and landlords get analytics, AI vacancy filling, boost tools, and qualified leads.', color: C.teal },
];

const STEPS = [
  { num: '1', title: 'Build Your Profile', desc: 'Tell us about your lifestyle, budget, move-in date, and what matters most in a home.' },
  { num: '2', title: 'Get Matched by Pi', desc: 'Our AI introduces you to compatible roommates and apartments that fit your life.' },
  { num: '3', title: 'Chat & Move In', desc: 'Message, meet up, tour the place, and start your next chapter together.' },
];

const TESTIMONIALS = [
  { quote: 'I was dreading the roommate search. Pi matched me with someone who had the exact same sleep schedule and we just signed a lease together.', name: 'Maya R.', role: 'Brooklyn, NY', initials: 'MR', tint: C.coral },
  { quote: 'As a landlord, the quality of leads is night and day. Verified profiles, real intent — I filled two units in under a week.', name: 'Daniel K.', role: 'Property Manager', initials: 'DK', tint: C.teal },
  { quote: 'Found a group of three on Rhome and we got an apartment we never would have qualified for solo. Honestly life-changing.', name: 'Priya S.', role: 'Jersey City, NJ', initials: 'PS', tint: C.coral },
];

const STATS = [
  { value: '50K+', label: 'Active renters' },
  { value: '12K+', label: 'Verified listings' },
  { value: '94%', label: 'Match satisfaction' },
  { value: '4.8', label: 'App Store rating' },
];

export function WebLandingScreen({ onLogin }: WebLandingScreenProps) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 1024;
  const isTablet = width >= 700 && width < 1024;
  const isMobile = width < 700;

  const open = (url: string) => Linking.openURL(url);

  return (
    <ScrollView style={styles.root} contentContainerStyle={{ backgroundColor: C.bg }}>
      {/* NAV */}
      <View style={[styles.navWrap, Platform.OS === 'web' ? ({ position: 'sticky' } as any) : null, { top: 0 }]}>
        <View style={[styles.nav, isMobile && styles.navMobile]}>
          <Pressable onPress={onLogin} style={styles.navLogo}>
            <Text style={styles.logoText}>Rhome</Text>
            <Text style={styles.logoDot}>.</Text>
          </Pressable>
          {!isMobile && (
            <View style={styles.navLinks}>
              <Pressable onPress={onLogin}><Text style={styles.navLink}>How it works</Text></Pressable>
              <Pressable onPress={onLogin}><Text style={styles.navLink}>Pricing</Text></Pressable>
              <Pressable onPress={onLogin}><Text style={styles.navLink}>About</Text></Pressable>
              <Pressable onPress={onLogin}><Text style={styles.navLink}>FAQ</Text></Pressable>
            </View>
          )}
          <View style={styles.navCtas}>
            <Pressable onPress={onLogin} style={styles.navGhost}>
              <Text style={styles.navGhostText}>Log in</Text>
            </Pressable>
            <Pressable onPress={onLogin} style={styles.navPrimary}>
              <Text style={styles.navPrimaryText}>Get the app</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {/* HERO */}
      <View style={styles.heroWrap}>
        <View style={[styles.hero, isMobile && styles.heroMobile, isTablet && styles.heroTablet]}>
          <View style={[styles.heroLeft, !isDesktop && { alignItems: 'center' }]}>
            <View style={styles.eyebrow}>
              <Text style={styles.eyebrowText}>NOW LIVE IN NEW YORK</Text>
            </View>
            <Text style={[styles.heroTitle, isMobile && styles.heroTitleMobile, !isDesktop && { textAlign: 'center' }]}>
              Find your <Text style={styles.heroAccent}>perfect</Text>{'\n'}
              <Text style={styles.heroAccent2}>match</Text>
              <Text>. Move in</Text>{'\n'}
              <Text>faster.</Text>
            </Text>
            <Text style={[styles.heroSub, !isDesktop && { textAlign: 'center', maxWidth: 540 }]}>
              Rhome matches you with compatible roommates and verified apartments using AI. No brokers. No scams. Just swipe, match, move in.
            </Text>
            <View style={[styles.heroCtas, isMobile && { width: '100%' as any, flexDirection: 'column' }]}>
              <Pressable onPress={onLogin} style={isMobile ? { width: '100%' as any } : null}>
                <View style={[styles.btnPrimary, isMobile && { width: '100%' as any }]}>
                  <Text style={styles.btnPrimaryText}>Download the app</Text>
                </View>
              </Pressable>
              <Pressable onPress={onLogin} style={[styles.btnGhost, isMobile && { width: '100%' as any }]}>
                <Text style={styles.btnGhostText}>See how it works</Text>
              </Pressable>
            </View>
            <View style={[styles.trustRow, !isDesktop && { justifyContent: 'center' }]}>
              {['Free to download', 'Verified listings', 'AI matching'].map((label) => (
                <View key={label} style={styles.trustItem}>
                  <Feather name="check" size={14} color={C.teal} />
                  <Text style={styles.trustText}>{label}</Text>
                </View>
              ))}
            </View>
          </View>

          {isDesktop && (
            <View style={styles.heroRight}>
              <View style={styles.phoneFrame}>
                <View style={styles.phoneScreen}>
                  <View style={styles.phoneHeader}>
                    <Text style={styles.phoneLogo}>Rhome<Text style={{ color: C.coral }}>.</Text></Text>
                    <Feather name="bell" size={18} color={C.yellow} />
                  </View>
                  <View style={styles.notifCard}>
                    <Text style={styles.notifKicker}>CROWN HEIGHTS</Text>
                    <Text style={styles.notifTitle}>3 matches today</Text>
                    <Text style={styles.notifSub}>Tap to see profiles</Text>
                  </View>
                  {[
                    { initials: 'SR', name: 'Sarah, 26', role: 'Designer · Brooklyn', match: '96% match', tint: C.coral },
                    { initials: 'MR', name: 'Maya, 28', role: 'Engineer · Brooklyn', match: '94% match', tint: C.teal },
                  ].map((p) => (
                    <View key={p.name} style={styles.profileRow}>
                      <View style={[styles.profileAvatar, { backgroundColor: p.tint }]}>
                        <Text style={styles.profileAvatarText}>{p.initials}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.profileName}>{p.name}</Text>
                        <Text style={styles.profileRole}>{p.role}</Text>
                      </View>
                      <View style={styles.matchPill}>
                        <Text style={styles.matchPillText}>{p.match}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            </View>
          )}
        </View>
      </View>

      {/* STATS */}
      <View style={[styles.statsWrap, isMobile && { paddingHorizontal: 20 }]}>
        <View style={[styles.stats, isMobile && { flexWrap: 'wrap' }]}>
          {STATS.map((s, i) => (
            <View key={i} style={[styles.statItem, isMobile && { width: '50%' as any, marginBottom: 24 }]}>
              <Text style={styles.statValue}>{s.value}</Text>
              <Text style={styles.statLabel}>{s.label}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* FEATURES */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.kicker}>Why Rhome</Text>
          <Text style={[styles.sectionTitle, isMobile && styles.sectionTitleMobile]}>
            Everything you need to find{'\n'}your next home and household.
          </Text>
          <Text style={styles.sectionSub}>Built for renters who want better than Craigslist roulette, and hosts who want serious applicants.</Text>
        </View>
        <View style={[styles.featuresGrid, isMobile && { gridTemplateColumns: '1fr' as any }, isTablet && { gridTemplateColumns: '1fr 1fr' as any }]}>
          {FEATURES.map((f, i) => (
            <View key={i} style={styles.featureCard}>
              <View style={[styles.featureIcon, { backgroundColor: f.color === C.coral ? C.coralSoft : C.tealSoft }]}>
                <Feather name={f.icon as any} size={22} color={f.color} />
              </View>
              <Text style={styles.featureTitle}>{f.title}</Text>
              <Text style={styles.featureDesc}>{f.desc}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* HOW IT WORKS */}
      <View style={[styles.section, { backgroundColor: C.bgWarm }]}>
        <View style={styles.sectionHeader}>
          <Text style={styles.kicker}>How it works</Text>
          <Text style={[styles.sectionTitle, isMobile && styles.sectionTitleMobile]}>From sign-up to move-in{'\n'}in three simple steps.</Text>
        </View>
        <View style={[styles.stepsRow, isMobile && { flexDirection: 'column' }]}>
          {STEPS.map((s, i) => (
            <React.Fragment key={i}>
              <View style={[styles.stepCard, isMobile && { width: '100%' as any }]}>
                <View style={styles.stepNum}>
                  <LinearGradient colors={[C.coral, C.coralDark]} style={StyleSheet.absoluteFill as any} />
                  <Text style={styles.stepNumText}>{s.num}</Text>
                </View>
                <Text style={styles.stepTitle}>{s.title}</Text>
                <Text style={styles.stepDesc}>{s.desc}</Text>
              </View>
              {i < STEPS.length - 1 && !isMobile && (
                <View style={styles.stepConnector}>
                  <Feather name="arrow-right" size={20} color={C.faint} />
                </View>
              )}
            </React.Fragment>
          ))}
        </View>
      </View>

      {/* TESTIMONIALS */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.kicker}>Loved by renters & hosts</Text>
          <Text style={[styles.sectionTitle, isMobile && styles.sectionTitleMobile]}>Real moves. Real homes.{'\n'}Real people.</Text>
        </View>
        <View style={[styles.testimonialsGrid, isMobile && { gridTemplateColumns: '1fr' as any }]}>
          {TESTIMONIALS.map((t, i) => (
            <View key={i} style={styles.testimonialCard}>
              <View style={{ flexDirection: 'row', gap: 2, marginBottom: 14 }}>
                {[0, 1, 2, 3, 4].map((j) => <Feather key={j} name="star" size={14} color={C.yellow} />)}
              </View>
              <Text style={styles.testimonialQuote}>"{t.quote}"</Text>
              <View style={styles.testimonialAuthor}>
                <View style={[styles.testimonialAvatar, { backgroundColor: t.tint }]}>
                  <Text style={styles.testimonialAvatarText}>{t.initials}</Text>
                </View>
                <View>
                  <Text style={styles.testimonialName}>{t.name}</Text>
                  <Text style={styles.testimonialRole}>{t.role}</Text>
                </View>
              </View>
            </View>
          ))}
        </View>
      </View>

      {/* CTA BANNER */}
      <View style={[styles.ctaWrap, isMobile && { paddingHorizontal: 20 }]}>
        <LinearGradient colors={[C.coral, C.coralDark]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.ctaBanner, isMobile && styles.ctaBannerMobile]}>
          <View style={styles.ctaBlob1} />
          <View style={styles.ctaBlob2} />
          <View style={{ alignItems: 'center', zIndex: 1 }}>
            <Text style={[styles.ctaTitle, isMobile && { fontSize: 28, lineHeight: 34 }]}>Ready to find your{'\n'}perfect roommate?</Text>
            <Text style={styles.ctaSub}>Join 50,000+ renters who've found compatible roommates and homes they love.</Text>
            <View style={[styles.ctaButtons, isMobile && { flexDirection: 'column', width: '100%' as any }]}>
              <Pressable onPress={onLogin} style={[styles.ctaBtnPrimary, isMobile && { width: '100%' as any }]}>
                <Feather name="smartphone" size={18} color={C.coral} />
                <Text style={styles.ctaBtnPrimaryText}>Get the app</Text>
              </Pressable>
              <Pressable onPress={onLogin} style={[styles.ctaBtnGhost, isMobile && { width: '100%' as any }]}>
                <Text style={styles.ctaBtnGhostText}>Sign up free</Text>
              </Pressable>
            </View>
          </View>
        </LinearGradient>
      </View>

      {/* FOOTER */}
      <View style={styles.footer}>
        <View style={[styles.footerInner, isMobile && { flexDirection: 'column', gap: 32 }]}>
          <View style={[styles.footerCol, isMobile && { width: '100%' as any }]}>
            <View style={styles.navLogo}>
              <View style={styles.logoMark}><Text style={styles.logoMarkText}>R</Text></View>
              <Text style={styles.logoText}>Rhome</Text>
            </View>
            <Text style={styles.footerTagline}>Better roommates. Better homes.{'\n'}Powered by Pi AI.</Text>
          </View>
          <View style={styles.footerCol}>
            <Text style={styles.footerHeading}>Product</Text>
            <Pressable onPress={onLogin}><Text style={styles.footerLink}>How it works</Text></Pressable>
            <Pressable onPress={onLogin}><Text style={styles.footerLink}>Features</Text></Pressable>
            <Pressable onPress={onLogin}><Text style={styles.footerLink}>Pricing</Text></Pressable>
            <Pressable onPress={onLogin}><Text style={styles.footerLink}>For hosts</Text></Pressable>
          </View>
          <View style={styles.footerCol}>
            <Text style={styles.footerHeading}>Company</Text>
            <Pressable onPress={() => open('mailto:hello@rhomeapp.io')}><Text style={styles.footerLink}>About</Text></Pressable>
            <Pressable onPress={() => open('mailto:hello@rhomeapp.io')}><Text style={styles.footerLink}>Contact</Text></Pressable>
            <Pressable onPress={() => open('mailto:press@rhomeapp.io')}><Text style={styles.footerLink}>Press</Text></Pressable>
          </View>
          <View style={styles.footerCol}>
            <Text style={styles.footerHeading}>Support</Text>
            <Pressable onPress={() => open('mailto:support@rhomeapp.io')}><Text style={styles.footerLink}>Help center</Text></Pressable>
            <Pressable onPress={() => open('mailto:support@rhomeapp.io')}><Text style={styles.footerLink}>Safety</Text></Pressable>
            <Pressable onPress={onLogin}><Text style={styles.footerLink}>Terms</Text></Pressable>
            <Pressable onPress={onLogin}><Text style={styles.footerLink}>Privacy</Text></Pressable>
          </View>
        </View>
        <View style={[styles.footerBottom, isMobile && { flexDirection: 'column', gap: 16, alignItems: 'center' }]}>
          <Text style={styles.footerCopy}>© 2026 Always Rhome Inc. All rights reserved.</Text>
          <View style={{ flexDirection: 'row', gap: 16 }}>
            <Pressable onPress={() => open('https://twitter.com')} accessibilityRole="link" accessibilityLabel="Rhome on Twitter"><Feather name="twitter" size={16} color={C.muted} /></Pressable>
            <Pressable onPress={() => open('https://instagram.com')} accessibilityRole="link" accessibilityLabel="Rhome on Instagram"><Feather name="instagram" size={16} color={C.muted} /></Pressable>
            <Pressable onPress={() => open('mailto:hello@rhomeapp.io')} accessibilityRole="link" accessibilityLabel="Email Rhome"><Feather name="mail" size={16} color={C.muted} /></Pressable>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },

  navWrap: { backgroundColor: 'rgba(255,255,255,0.92)', borderBottomWidth: 1, borderBottomColor: C.border, zIndex: 100, ...(Platform.OS === 'web' ? ({ backdropFilter: 'saturate(180%) blur(12px)' } as any) : {}) },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 32, paddingVertical: 16, maxWidth: 1240, width: '100%' as any, alignSelf: 'center' },
  navMobile: { paddingHorizontal: 16, paddingVertical: 12 },
  navLogo: { flexDirection: 'row', alignItems: 'baseline', gap: 0 },
  logoText: { fontSize: 24, fontWeight: '800', color: C.ink, letterSpacing: -0.6 },
  logoDot: { fontSize: 24, fontWeight: '800', color: C.coral, letterSpacing: -0.6 },
  navLinks: { flexDirection: 'row', gap: 28 },
  navLink: { color: C.body, fontSize: 14, fontWeight: '500' },
  navCtas: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  navGhost: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 999, backgroundColor: '#F2F2F2' },
  navGhostText: { color: C.ink, fontSize: 14, fontWeight: '600' },
  navPrimary: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999, backgroundColor: C.coral },
  navPrimaryText: { color: '#fff', fontSize: 14, fontWeight: '700' },

  heroWrap: { backgroundColor: '#FFF5F2', overflow: 'hidden', ...(Platform.OS === 'web' ? ({ backgroundImage: 'linear-gradient(135deg, #FFE8E1 0%, #FAFAFC 50%, #E0F7F5 100%)' } as any) : {}) },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 60, maxWidth: 1240, width: '100%' as any, alignSelf: 'center', paddingHorizontal: 32, paddingVertical: 96 },
  heroTablet: { paddingVertical: 72, gap: 40 },
  heroMobile: { flexDirection: 'column', paddingHorizontal: 20, paddingVertical: 56, gap: 32 },
  heroLeft: { flex: 1, maxWidth: 600 },
  heroRight: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { alignSelf: 'flex-start', backgroundColor: C.coralSoft, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, marginBottom: 28 },
  eyebrowText: { color: C.coral, fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  heroTitle: { fontSize: 64, fontWeight: '800', color: C.ink, letterSpacing: -2.5, lineHeight: 70, marginBottom: 24 },
  heroTitleMobile: { fontSize: 40, lineHeight: 46, letterSpacing: -1.5 },
  heroAccent: { color: C.coral },
  heroAccent2: { color: C.teal },
  heroSub: { fontSize: 18, color: C.muted, lineHeight: 28, marginBottom: 32, maxWidth: 520 },
  heroCtas: { flexDirection: 'row', gap: 12, marginBottom: 24 },
  btnPrimary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 28, paddingVertical: 16, borderRadius: 999, backgroundColor: C.coral },
  btnPrimaryText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  btnGhost: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 28, paddingVertical: 16, borderRadius: 999, backgroundColor: '#fff', borderWidth: 1, borderColor: C.border },
  btnGhostText: { color: C.ink, fontSize: 15, fontWeight: '700' },
  trustRow: { flexDirection: 'row', alignItems: 'center', gap: 24, marginTop: 8, flexWrap: 'wrap' },
  trustItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  trustText: { color: C.muted, fontSize: 13, fontWeight: '500' },

  phoneFrame: { width: 300, height: 580, borderRadius: 44, backgroundColor: C.ink, padding: 8, ...(Platform.OS === 'web' ? ({ boxShadow: '0 30px 60px -12px rgba(26,26,26,0.25)' } as any) : {}) },
  phoneScreen: { flex: 1, borderRadius: 36, backgroundColor: '#fff', overflow: 'hidden', padding: 16, gap: 12 },
  phoneHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12, paddingBottom: 4 },
  phoneLogo: { fontSize: 20, fontWeight: '800', color: C.ink, letterSpacing: -0.5 },
  notifCard: { backgroundColor: C.coralSoft, borderRadius: 16, padding: 16, gap: 4 },
  notifKicker: { color: C.coralDark, fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  notifTitle: { color: C.ink, fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  notifSub: { color: C.coralDark, fontSize: 12, marginTop: 2 },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FAFAFC', borderRadius: 14, padding: 12 },
  profileAvatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  profileAvatarText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  profileName: { color: C.ink, fontSize: 14, fontWeight: '700' },
  profileRole: { color: C.muted, fontSize: 12, marginTop: 1 },
  matchPill: { backgroundColor: C.coralSoft, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  matchPillText: { color: C.coralDark, fontSize: 11, fontWeight: '700' },
  matchCard: { backgroundColor: '#fff', borderRadius: 20, overflow: 'hidden', ...(Platform.OS === 'web' ? ({ boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1)' } as any) : {}) },
  matchPhoto: { height: 200, position: 'relative', overflow: 'hidden' },
  matchBadge: { position: 'absolute', top: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.95)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  matchBadgeText: { color: C.ink, fontSize: 11, fontWeight: '700' },
  matchBody: { padding: 16 },
  matchName: { fontSize: 18, fontWeight: '700', color: C.ink, marginBottom: 2 },
  matchMeta: { fontSize: 12, color: C.muted, marginBottom: 12 },
  matchTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 16 },
  tag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  tagText: { fontSize: 11, fontWeight: '600' },
  matchActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 },
  matchAction: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  matchActionPrimary: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  floatChip: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 14, ...(Platform.OS === 'web' ? ({ boxShadow: '0 10px 25px -5px rgba(0,0,0,0.15)' } as any) : {}) },
  chipIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  chipTitle: { fontSize: 12, fontWeight: '700', color: C.ink },
  chipSub: { fontSize: 11, color: C.muted, marginTop: 1 },

  statsWrap: { backgroundColor: C.bgWarm, borderTopWidth: 1, borderBottomWidth: 1, borderColor: C.border, paddingVertical: 40 },
  stats: { flexDirection: 'row', justifyContent: 'space-around', maxWidth: 1100, width: '100%' as any, alignSelf: 'center', paddingHorizontal: 32 },
  statItem: { alignItems: 'center' },
  statValue: { fontSize: 36, fontWeight: '800', color: C.ink, letterSpacing: -1, marginBottom: 4 },
  statLabel: { fontSize: 13, color: C.muted, fontWeight: '500' },

  section: { paddingVertical: 96, paddingHorizontal: 32, maxWidth: 1240, width: '100%' as any, alignSelf: 'center' },
  sectionHeader: { alignItems: 'center', marginBottom: 56, maxWidth: 720, alignSelf: 'center' },
  kicker: { color: C.coral, fontSize: 13, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 14 },
  sectionTitle: { fontSize: 42, fontWeight: '800', color: C.ink, letterSpacing: -1.5, lineHeight: 50, textAlign: 'center', marginBottom: 16 },
  sectionTitleMobile: { fontSize: 30, lineHeight: 36, letterSpacing: -1 },
  sectionSub: { fontSize: 17, color: C.muted, lineHeight: 28, textAlign: 'center' },

  featuresGrid: { ...(Platform.OS === 'web' ? ({ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 24 } as any) : { flexDirection: 'row', flexWrap: 'wrap', gap: 24 }) },
  featureCard: { backgroundColor: '#fff', borderRadius: 20, padding: 28, borderWidth: 1, borderColor: C.border, ...(Platform.OS === 'web' ? ({ transition: 'transform 0.2s, box-shadow 0.2s' } as any) : {}) },
  featureIcon: { width: 52, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  featureTitle: { fontSize: 19, fontWeight: '700', color: C.ink, marginBottom: 8, letterSpacing: -0.3 },
  featureDesc: { fontSize: 14, color: C.muted, lineHeight: 22 },

  stepsRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', gap: 16, maxWidth: 1100, alignSelf: 'center', width: '100%' as any },
  stepCard: { flex: 1, alignItems: 'center', padding: 24, maxWidth: 320 },
  stepNum: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: 20, overflow: 'hidden' },
  stepNumText: { color: '#fff', fontSize: 22, fontWeight: '800', zIndex: 1 },
  stepTitle: { fontSize: 20, fontWeight: '700', color: C.ink, marginBottom: 10, textAlign: 'center', letterSpacing: -0.3 },
  stepDesc: { fontSize: 15, color: C.muted, lineHeight: 24, textAlign: 'center' },
  stepConnector: { paddingTop: 38 },

  testimonialsGrid: { ...(Platform.OS === 'web' ? ({ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 24 } as any) : { flexDirection: 'column', gap: 24 }) },
  testimonialCard: { backgroundColor: C.bgWarm, borderRadius: 20, padding: 28, borderWidth: 1, borderColor: C.border },
  testimonialQuote: { fontSize: 16, color: C.body, lineHeight: 26, marginBottom: 22, fontStyle: 'italic' },
  testimonialAuthor: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  testimonialAvatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  testimonialAvatarText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  testimonialName: { fontSize: 15, fontWeight: '700', color: C.ink },
  testimonialRole: { fontSize: 13, color: C.muted, marginTop: 1 },

  ctaWrap: { paddingHorizontal: 32, paddingVertical: 60, maxWidth: 1240, width: '100%' as any, alignSelf: 'center' },
  ctaBanner: { borderRadius: 32, padding: 64, alignItems: 'center', overflow: 'hidden', position: 'relative' },
  ctaBannerMobile: { padding: 36, borderRadius: 24 },
  ctaBlob1: { position: 'absolute', top: -60, right: -60, width: 240, height: 240, borderRadius: 120, backgroundColor: 'rgba(255,255,255,0.1)' },
  ctaBlob2: { position: 'absolute', bottom: -80, left: -40, width: 200, height: 200, borderRadius: 100, backgroundColor: 'rgba(255,255,255,0.08)' },
  ctaTitle: { fontSize: 40, fontWeight: '800', color: '#fff', letterSpacing: -1.5, lineHeight: 48, textAlign: 'center', marginBottom: 16 },
  ctaSub: { fontSize: 17, color: 'rgba(255,255,255,0.92)', textAlign: 'center', lineHeight: 26, marginBottom: 32, maxWidth: 520 },
  ctaButtons: { flexDirection: 'row', gap: 12 },
  ctaBtnPrimary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 28, paddingVertical: 15, borderRadius: 12, backgroundColor: '#fff' },
  ctaBtnPrimaryText: { color: C.coral, fontSize: 15, fontWeight: '700' },
  ctaBtnGhost: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, paddingVertical: 15, borderRadius: 12, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.4)' },
  ctaBtnGhostText: { color: '#fff', fontSize: 15, fontWeight: '600' },

  footer: { backgroundColor: C.bgWarm, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 64, paddingBottom: 32, paddingHorizontal: 32 },
  footerInner: { flexDirection: 'row', justifyContent: 'space-between', maxWidth: 1240, width: '100%' as any, alignSelf: 'center', gap: 48, marginBottom: 48 },
  footerCol: { gap: 12, flex: 1 },
  footerTagline: { color: C.muted, fontSize: 14, lineHeight: 22, marginTop: 4 },
  footerHeading: { color: C.ink, fontSize: 14, fontWeight: '700', marginBottom: 4 },
  footerLink: { color: C.muted, fontSize: 14, paddingVertical: 4 },
  footerBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', maxWidth: 1240, width: '100%' as any, alignSelf: 'center', borderTopWidth: 1, borderTopColor: C.border, paddingTop: 24 },
  footerCopy: { color: C.muted, fontSize: 13 },
});
