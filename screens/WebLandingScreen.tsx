import React from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, Platform, useWindowDimensions, Linking } from 'react-native';
import { Feather } from '../components/VectorIcons';
import { useTheme } from '../hooks/useTheme';

interface WebLandingScreenProps {
  onLogin: () => void;
}

const FEATURES = [
  {
    icon: 'users' as const,
    title: 'Smart Matching',
    desc: 'Our AI scores potential roommates on 16 lifestyle criteria including sleep schedule, cleanliness, work habits, and more.',
  },
  {
    icon: 'home' as const,
    title: 'Browse Listings',
    desc: 'Explore apartments with advanced filters, map views, commute-aware matching, and neighborhood insights.',
  },
  {
    icon: 'message-circle' as const,
    title: 'Secure Messaging',
    desc: 'Chat with matched roommates in real-time. Share media, react to messages, and schedule meetups.',
  },
  {
    icon: 'shield' as const,
    title: 'Verified Profiles',
    desc: 'Identity verification, background checks, and references give you peace of mind before committing.',
  },
  {
    icon: 'cpu' as const,
    title: 'Pi AI Matchmaker',
    desc: 'Our AI builds compatible roommate groups automatically and matches them to available apartments.',
  },
  {
    icon: 'bar-chart-2' as const,
    title: 'Host Tools',
    desc: 'Property managers get dashboards, analytics, AI vacancy filling, and tools to find the best tenants.',
  },
];

const STEPS = [
  { num: '1', title: 'Create Your Profile', desc: 'Tell us about your lifestyle, budget, and preferences.' },
  { num: '2', title: 'Get Matched', desc: 'Our AI finds compatible roommates and apartments for you.' },
  { num: '3', title: 'Connect & Move In', desc: 'Chat, meet up, and find your perfect home together.' },
];

export function WebLandingScreen({ onLogin }: WebLandingScreenProps) {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const { width } = useWindowDimensions();
  const isMobile = width < 768;
  const isNarrow = width < 600;

  return (
    <ScrollView style={[styles.root, { backgroundColor: theme.background }]} contentContainerStyle={styles.content}>
      <View style={[styles.nav, isMobile && styles.navMobile]} accessibilityRole="navigation">
        <Text style={styles.logo} accessibilityRole="header">Rhome</Text>
        <View style={styles.navRight}>
          <Pressable onPress={() => Linking.openURL('mailto:hello@rhomeapp.io')} accessibilityRole="link">
            <Text style={styles.navLink}>Contact</Text>
          </Pressable>
          <Pressable style={styles.loginBtn} onPress={onLogin} accessibilityRole="button" accessibilityLabel="Sign In">
            <Text style={styles.loginBtnText}>Sign In</Text>
          </Pressable>
        </View>
      </View>

      <View style={[styles.hero, isMobile && styles.heroMobile]}>
        <Text style={[styles.heroTitle, isNarrow && styles.heroTitleMobile]}>
          Find Your{'\n'}
          <Text style={styles.heroAccent}>Perfect </Text>
          Roommate
        </Text>
        <Text style={[styles.heroSub, isNarrow && styles.heroSubMobile]}>
          Rhome uses AI-powered matching to connect renters with compatible roommates and great apartments. Swipe, match, and move in with confidence.
        </Text>
        <View style={[styles.ctaRow, isNarrow && styles.ctaRowMobile]}>
          <Pressable style={styles.ctaPrimary} onPress={onLogin}>
            <Feather name="log-in" size={18} color="#fff" />
            <Text style={styles.ctaPrimaryText}>Get Started</Text>
          </Pressable>
          <Pressable style={styles.ctaSecondary} onPress={() => Linking.openURL('https://apps.apple.com')}>
            <Feather name="smartphone" size={18} color="#fff" />
            <Text style={styles.ctaSecondaryText}>Download iOS App</Text>
          </Pressable>
        </View>
      </View>

      <View style={[styles.stepsSection, isMobile && styles.stepsSectionMobile]}>
        <Text style={styles.sectionTitle}>How It Works</Text>
        <View style={[styles.stepsRow, isNarrow && styles.stepsColumn]}>
          {STEPS.map((step, i) => (
            <View key={i} style={[styles.stepCard, isNarrow && styles.stepCardMobile]}>
              <View style={styles.stepNum}>
                <Text style={styles.stepNumText}>{step.num}</Text>
              </View>
              <Text style={styles.stepTitle}>{step.title}</Text>
              <Text style={styles.stepDesc}>{step.desc}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.featuresBg}>
        <View style={styles.featuresSection}>
          <Text style={styles.sectionTitle}>Why Rhome</Text>
          <View style={[styles.featuresGrid, isNarrow && styles.featuresGridMobile]}>
          {FEATURES.map((f, i) => (
            <View key={i} style={[styles.featureCard, isNarrow && styles.featureCardMobile]}>
              <View style={styles.featureIcon}>
                <Feather name={f.icon} size={22} color="#ff6b5b" />
              </View>
              <Text style={styles.featureTitle}>{f.title}</Text>
              <Text style={styles.featureDesc}>{f.desc}</Text>
            </View>
          ))}
          </View>
        </View>
      </View>

      <View style={styles.ctaSection}>
        <Text style={styles.ctaSectionTitle}>Ready to find your roommate?</Text>
        <Text style={styles.ctaSectionSub}>Join thousands of renters finding compatible roommates on Rhome.</Text>
        <Pressable style={styles.ctaPrimary} onPress={onLogin}>
          <Text style={styles.ctaPrimaryText}>Sign Up Free</Text>
        </Pressable>
      </View>

      <View style={styles.footer}>
        <View style={styles.footerLinks}>
          <Pressable onPress={() => Linking.openURL('mailto:hello@rhomeapp.io')}>
            <Text style={styles.footerLink}>Contact</Text>
          </Pressable>
          <Pressable onPress={() => Linking.openURL('mailto:support@rhomeapp.io')}>
            <Text style={styles.footerLink}>Support</Text>
          </Pressable>
        </View>
        <Text style={styles.footerCopy}>2026 Always Rhome Inc. All rights reserved.</Text>
      </View>
    </ScrollView>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    minHeight: '100%' as any,
  },
  nav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 40,
    paddingVertical: 20,
    maxWidth: 1200,
    width: '100%' as any,
    alignSelf: 'center',
  },
  navMobile: {
    paddingHorizontal: 20,
  },
  logo: {
    fontSize: 28,
    fontWeight: '800',
    color: '#ff6b5b',
    letterSpacing: -1,
  },
  navRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
  },
  navLink: {
    color: '#999',
    fontSize: 14,
    fontWeight: '500',
  },
  loginBtn: {
    backgroundColor: '#ff6b5b',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  loginBtnText: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '600',
  },
  hero: {
    alignItems: 'center',
    paddingVertical: 100,
    paddingHorizontal: 20,
    maxWidth: 800,
    alignSelf: 'center',
    width: '100%' as any,
  },
  heroMobile: {
    paddingVertical: 60,
  },
  heroTitle: {
    fontSize: 56,
    fontWeight: '800',
    color: theme.text,
    textAlign: 'center',
    letterSpacing: -2,
    lineHeight: 64,
    marginBottom: 24,
  },
  heroTitleMobile: {
    fontSize: 36,
    lineHeight: 42,
  },
  heroAccent: {
    color: '#ff6b5b',
  },
  heroSub: {
    fontSize: 20,
    color: '#999',
    textAlign: 'center',
    lineHeight: 32,
    maxWidth: 600,
    marginBottom: 40,
  },
  heroSubMobile: {
    fontSize: 16,
    lineHeight: 26,
  },
  ctaRow: {
    flexDirection: 'row',
    gap: 16,
  },
  ctaRowMobile: {
    flexDirection: 'column',
    width: '100%' as any,
    alignItems: 'center',
  },
  ctaPrimary: {
    backgroundColor: '#ff6b5b',
    paddingHorizontal: 32,
    paddingVertical: 16,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ctaPrimaryText: {
    color: theme.text,
    fontSize: 16,
    fontWeight: '600',
  },
  ctaSecondary: {
    backgroundColor: '#222',
    paddingHorizontal: 32,
    paddingVertical: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#333',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ctaSecondaryText: {
    color: theme.text,
    fontSize: 16,
    fontWeight: '600',
  },
  sectionTitle: {
    fontSize: 32,
    fontWeight: '700',
    color: theme.text,
    textAlign: 'center',
    marginBottom: 40,
    letterSpacing: -1,
  },
  stepsSection: {
    paddingVertical: 80,
    paddingHorizontal: 20,
    maxWidth: 1000,
    alignSelf: 'center',
    width: '100%' as any,
  },
  stepsSectionMobile: {
    paddingVertical: 50,
  },
  stepsRow: {
    flexDirection: 'row',
    gap: 24,
  },
  stepsColumn: {
    flexDirection: 'column',
  },
  stepCard: {
    flex: 1,
    alignItems: 'center',
    padding: 24,
  },
  stepCardMobile: {
    marginBottom: 16,
  },
  stepNum: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#ff6b5b',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  stepNumText: {
    color: theme.text,
    fontSize: 20,
    fontWeight: '700',
  },
  stepTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: theme.text,
    marginBottom: 8,
    textAlign: 'center',
  },
  stepDesc: {
    fontSize: 14,
    color: '#999',
    textAlign: 'center',
    lineHeight: 22,
  },
  featuresBg: {
    backgroundColor: theme.background,
    width: '100%' as any,
  },
  featuresSection: {
    paddingVertical: 80,
    paddingHorizontal: 20,
    maxWidth: 1100,
    alignSelf: 'center',
    width: '100%' as any,
  },
  featuresGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 24,
    justifyContent: 'center',
  },
  featuresGridMobile: {
    flexDirection: 'column',
  },
  featureCard: {
    backgroundColor: theme.card,
    borderRadius: 16,
    padding: 28,
    borderWidth: 1,
    borderColor: '#222',
    width: 320,
  },
  featureCardMobile: {
    width: '100%' as any,
  },
  featureIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 107, 91, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  featureTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.text,
    marginBottom: 8,
  },
  featureDesc: {
    fontSize: 14,
    color: '#999',
    lineHeight: 22,
  },
  ctaSection: {
    alignItems: 'center',
    paddingVertical: 80,
    paddingHorizontal: 20,
  },
  ctaSectionTitle: {
    fontSize: 28,
    fontWeight: '700',
    color: theme.text,
    textAlign: 'center',
    marginBottom: 12,
  },
  ctaSectionSub: {
    fontSize: 16,
    color: '#999',
    textAlign: 'center',
    marginBottom: 32,
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: '#222',
    paddingVertical: 40,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  footerLinks: {
    flexDirection: 'row',
    gap: 24,
    marginBottom: 16,
  },
  footerLink: {
    color: '#666',
    fontSize: 13,
  },
  footerCopy: {
    color: '#444',
    fontSize: 13,
  },
});
