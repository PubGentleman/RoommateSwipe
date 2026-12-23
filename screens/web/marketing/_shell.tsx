import React from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { WebBrandLogo } from '../../../components/WebBrandLogo';
import { AA } from '../../../constants/a11yColors';
import { PUBLIC_PATHS } from '../../../utils/webSeo';
import { SOCIAL_LINKS, CONTACT_EMAIL } from '../../../constants/siteConfig';
import { useAuth } from '../../../contexts/AuthContext';
import { resolveAppRole, ROLE_HOME_WEB } from '../../../utils/roleAccess';

export const M = {
  bg: '#FFFFFF',
  bg2: '#EEF1F5',
  bg3: '#F2F4F7',
  ink: '#1A1A1A',
  ink2: AA.ink2, // was #6C757D (4.14:1 on the gray section background)
  ink3: AA.ink3, // was #9CA3AF (2.54:1 on white)
  line: '#E1E5EA',
  line2: '#CBD2D9',
  primary: '#FF6B6B',
  primaryDark: '#E8444A',
  primaryLight: 'rgba(255,107,107,0.12)',
  primaryText: AA.primaryText, // coral as text/link color
  secondary: '#4ECDC4',
  secondaryDark: '#2BAA9F',
  secondaryText: AA.secondaryText,
  secondaryLight: 'rgba(78,205,196,0.12)',
  success: '#3ECF8E',
  successLight: 'rgba(62,207,142,0.12)',
  info: '#5B7FFF',
  infoLight: 'rgba(91,127,255,0.12)',
  warning: '#FFA500',
  warningLight: 'rgba(255,165,0,0.12)',
};

const NAV_ITEMS = [
  { key: 'WebHowItWorks', label: 'How It Works' },
  { key: 'WebPricing', label: 'Pricing' },
  { key: 'WebAbout', label: 'About' },
  { key: 'WebDownload', label: 'Join the Waitlist' },
];

/** A real <a href> that still navigates inside the SPA without a page reload. */
function NavLink({ label, routeKey, onGo, textStyle, accessibilityCurrent }: { label: string; routeKey: string; onGo: (k: string) => void; textStyle?: any; accessibilityCurrent?: boolean }) {
  const href = PUBLIC_PATHS[routeKey];
  return (
    <Pressable
      accessibilityRole="link"
      {...({ href } as any)}
      {...(accessibilityCurrent ? ({ 'aria-current': 'page' } as any) : {})}
      onPress={(e: any) => { try { e?.preventDefault?.(); } catch { /* no-op */ } onGo(routeKey); }}
    >
      <Text style={textStyle}>{label}</Text>
    </Pressable>
  );
}

export function MarketingShell({
  children,
  active,
}: {
  children: React.ReactNode;
  active?: string;
}) {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const appHome = user ? (ROLE_HOME_WEB[resolveAppRole(user as any)] || 'WebExplore') : null;
  const go = (key: string) => {
    try { navigation.navigate(key); } catch {}
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: M.bg }} contentContainerStyle={{ flexGrow: 1 }}>
      {/* Navbar */}
      <View style={s.navbar} role="navigation" aria-label="Main">
        <View style={s.wrap}>
          <View style={s.navRow}>
            <WebBrandLogo height={38} />
            <View style={s.navLinks}>
              {NAV_ITEMS.map((it) => (
                <NavLink
                  key={it.key}
                  label={it.label}
                  routeKey={it.key}
                  onGo={go}
                  accessibilityCurrent={active === it.key}
                  textStyle={[s.navLink, active === it.key && { color: M.primaryText, fontWeight: '700' }]}
                />
              ))}
            </View>
            <View style={s.navActions}>
              {appHome ? (
                <Pressable accessibilityRole="button" onPress={() => go(appHome)} style={s.btnPrimarySm}>
                  <Text style={s.btnPrimaryText}>Open App</Text>
                </Pressable>
              ) : (
                <>
                  <NavLink label="Login" routeKey="Login" onGo={go} textStyle={[s.navLink, { paddingHorizontal: 8 }]} />
                  <Pressable accessibilityRole="link" {...({ href: PUBLIC_PATHS.WebSignUp } as any)} onPress={(e: any) => { try { e?.preventDefault?.(); } catch { /* no-op */ } go('WebSignUp'); }} style={s.btnPrimarySm}>
                    <Text style={s.btnPrimaryText}>Sign Up</Text>
                  </Pressable>
                </>
              )}
            </View>
          </View>
        </View>
      </View>

      <View role="main" style={{ flexGrow: 1 }}>{children}</View>

      {/* Footer */}
      <View style={s.footer} role="contentinfo">
        <View style={s.wrap}>
          <View style={s.footerGrid}>
            <View style={s.footerCol}>
              <WebBrandLogo height={38} />
              <Text style={[s.footerSmall, { marginTop: 12 }]}>
                The easiest way to find roommates and apartments together.
              </Text>
            </View>
            <View style={s.footerCol}>
              <Text style={s.footerHead}>Product</Text>
              <FooterLink label="How It Works" onPress={() => go('WebHowItWorks')} />
              <FooterLink label="Join the Waitlist" onPress={() => go('WebDownload')} />
              <FooterLink label="Pricing" onPress={() => go('WebPricing')} />
            </View>
            <View style={s.footerCol}>
              <Text style={s.footerHead}>Company</Text>
              <FooterLink label="About Us" onPress={() => go('WebAbout')} />
              <FooterLink label="FAQ" onPress={() => go('WebFAQ')} />
              <FooterLink label="Contact" onPress={() => go('WebContact')} />
            </View>
            <View style={s.footerCol}>
              <Text style={s.footerHead}>Legal</Text>
              <FooterLink label="Privacy Policy" onPress={() => go('WebPrivacyPolicy')} />
              <FooterLink label="Terms of Service" onPress={() => go('WebTermsOfService')} />
            </View>
          </View>
          <View style={{ height: 1, backgroundColor: M.line, marginVertical: 24 }} />
          <View style={s.footerBottom}>
            <Text style={{ fontSize: 12, color: M.ink3 }}>© 2026 Rhome. All rights reserved.</Text>
            <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
              {CONTACT_EMAIL ? (
                <Text accessibilityRole="link" {...({ href: `mailto:${CONTACT_EMAIL}` } as any)} style={{ fontSize: 12, color: M.ink2 }}>{CONTACT_EMAIL}</Text>
              ) : null}
              {/* Only real links are shown. Unset socials in config/site.json stay hidden instead of being dead text. */}
              {SOCIAL_LINKS.filter((l) => !!l.url).map((l) => (
                <Text
                  key={l.key}
                  accessibilityRole="link"
                  {...({ href: l.url as string, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } } as any)}
                  style={{ fontSize: 12, color: M.ink2 }}
                >
                  {l.label}
                </Text>
              ))}
            </View>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

const FOOTER_ROUTE_BY_LABEL: Record<string, string> = {
  'How It Works': 'WebHowItWorks', 'Join the Waitlist': 'WebDownload', Pricing: 'WebPricing', 'About Us': 'WebAbout',
  FAQ: 'WebFAQ', Contact: 'WebContact', 'Privacy Policy': 'WebPrivacyPolicy', 'Terms of Service': 'WebTermsOfService',
};
function FooterLink({ label, onPress }: { label: string; onPress: () => void }) {
  const href = PUBLIC_PATHS[FOOTER_ROUTE_BY_LABEL[label]];
  return (
    <Pressable
      accessibilityRole="link"
      {...(href ? ({ href } as any) : {})}
      onPress={(e: any) => { try { e?.preventDefault?.(); } catch { /* no-op */ } onPress(); }}
      style={{ marginTop: 8 }}
    >
      <Text style={s.footerSmall}>{label}</Text>
    </Pressable>
  );
}

export function Section({
  bg = M.bg,
  pad = 80,
  children,
  style,
}: {
  bg?: string;
  pad?: number;
  children: React.ReactNode;
  style?: any;
}) {
  return (
    <View style={[{ backgroundColor: bg, paddingVertical: pad }, style]}>
      <View style={s.wrap}>{children}</View>
    </View>
  );
}

export function Eyebrow({ children, color }: { children: React.ReactNode; color?: string }) {
  return (
    <View
      style={{
        alignSelf: 'center',
        backgroundColor: color ? color + '22' : M.primaryLight,
        paddingHorizontal: 14,
        paddingVertical: 6,
        borderRadius: 999,
      }}
    >
      <Text style={{ fontSize: 11, fontWeight: '700', letterSpacing: 1.2, color: color || M.primaryText, textTransform: 'uppercase' }}>
        {children}
      </Text>
    </View>
  );
}

export function H1({ children, style }: any) {
  return <Text role="heading" aria-level={1} style={[{ fontSize: 34, fontWeight: '700', color: M.ink, lineHeight: 41 }, style]}>{children}</Text>;
}
export function H2({ children, style }: any) {
  return <Text role="heading" aria-level={2} style={[{ fontSize: 28, fontWeight: '700', color: M.ink, lineHeight: 35 }, style]}>{children}</Text>;
}
export function H3({ children, style }: any) {
  return <Text role="heading" aria-level={3} style={[{ fontSize: 22, fontWeight: '600', color: M.ink, lineHeight: 29 }, style]}>{children}</Text>;
}
export function H4({ children, style }: any) {
  return <Text role="heading" aria-level={4} style={[{ fontSize: 18, fontWeight: '600', color: M.ink, lineHeight: 24 }, style]}>{children}</Text>;
}
export function Lead({ children, style }: any) {
  return <Text style={[{ fontSize: 18, color: M.ink2, lineHeight: 29 }, style]}>{children}</Text>;
}
export function Body({ children, style }: any) {
  return <Text style={[{ fontSize: 16, color: M.ink2, lineHeight: 27 }, style]}>{children}</Text>;
}

export function Btn({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  style,
  textStyle,
  icon,
}: {
  label: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  style?: any;
  textStyle?: any;
  icon?: string;
}) {
  const sizeStyle =
    size === 'sm'
      ? { paddingHorizontal: 16, paddingVertical: 8 }
      : size === 'lg'
      ? { paddingHorizontal: 32, paddingVertical: 16 }
      : { paddingHorizontal: 24, paddingVertical: 12 };
  const variantStyle =
    variant === 'primary'
      ? { backgroundColor: M.primary, borderColor: M.primary }
      : variant === 'secondary'
      ? { backgroundColor: M.secondary, borderColor: M.secondary }
      : variant === 'outline'
      ? { backgroundColor: 'transparent', borderColor: M.line2, borderWidth: 2 }
      : { backgroundColor: 'transparent', borderColor: 'transparent' };
  const txtColor =
    variant === 'primary' || variant === 'secondary'
      ? AA.onBrand // dark ink on the brand fill (white was 2.78:1 on coral, 1.93:1 on teal)
      : variant === 'outline'
      ? M.ink
      : M.ink2;
  const fontSize = size === 'sm' ? 13 : size === 'lg' ? 17 : 15;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          borderRadius: 8,
          borderWidth: 1,
        },
        sizeStyle,
        variantStyle,
        style,
      ]}
    >
      {icon ? <Text style={{ fontSize: fontSize + 4, color: txtColor }}>{icon}</Text> : null}
      <Text style={[{ color: txtColor, fontWeight: '600', fontSize }, textStyle]}>{label}</Text>
    </Pressable>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: any }) {
  return (
    <View
      style={[
        {
          backgroundColor: M.bg,
          borderRadius: 16,
          padding: 24,
          borderWidth: 1,
          borderColor: M.line,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function StatBox({ value, valueColor, label, sub }: { value: string; valueColor?: string; label: string; sub?: string }) {
  return (
    <View
      style={{
        alignItems: 'center',
        padding: 20,
        backgroundColor: M.bg,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: M.line,
      }}
    >
      <Text style={{ fontSize: 40, fontWeight: '700', color: valueColor || M.primary }}>{value}</Text>
      <Text style={{ fontSize: 12, color: M.ink3, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 4 }}>{label}</Text>
      {sub ? <Text style={{ fontSize: 13, color: M.ink2, marginTop: 8, textAlign: 'center' }}>{sub}</Text> : null}
    </View>
  );
}

const isWide = () => Platform.OS === 'web' && typeof window !== 'undefined' && window.innerWidth >= 900;

export function Grid({ cols = 3, gap = 16, children }: { cols?: number; gap?: number; children: React.ReactNode }) {
  const arr = React.Children.toArray(children);
  const useGrid = isWide();
  return (
    <View
      style={
        useGrid
          ? ({ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap } as any)
          : { gap }
      }
    >
      {arr}
    </View>
  );
}

export function Row({ children, style, reverse }: { children: React.ReactNode; style?: any; reverse?: boolean }) {
  const useRow = isWide();
  return (
    <View
      style={[
        {
          flexDirection: useRow ? (reverse ? ('row-reverse' as any) : 'row') : 'column',
          gap: 32,
          alignItems: 'center',
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function CTABanner({ title, sub, ctaLabel, onPress }: { title: string; sub: string; ctaLabel: string; onPress?: () => void }) {
  return (
    <View
      style={{
        paddingVertical: 60,
        alignItems: 'center',
        ...(Platform.OS === 'web'
          ? ({ backgroundImage: `linear-gradient(135deg, ${M.primary} 0%, ${M.secondary} 100%)` } as any)
          : { backgroundColor: M.primary }),
      }}
    >
      <View style={s.wrap}>
        <Text role="heading" aria-level={2} style={{ fontSize: 28, fontWeight: '700', color: AA.onBrand, textAlign: 'center', marginBottom: 16 }}>{title}</Text>
        <Text style={{ fontSize: 18, color: AA.onBrand, textAlign: 'center', marginBottom: 32 }}>{sub}</Text>
        <View style={{ alignItems: 'center' }}>
          <Btn
            label={ctaLabel}
            size="lg"
            onPress={onPress}
            style={{ backgroundColor: '#fff', borderColor: '#fff' }}
            textStyle={{ color: M.primaryText }}
          />
        </View>
      </View>
    </View>
  );
}

export function GradientTile({ from, to, emoji, aspect = 1, children }: { from: string; to: string; emoji?: string; aspect?: number; children?: React.ReactNode }) {
  return (
    <View
      style={{
        width: '100%',
        aspectRatio: aspect,
        borderRadius: 24,
        alignItems: 'center',
        justifyContent: 'center',
        ...(Platform.OS === 'web'
          ? ({ backgroundImage: `linear-gradient(135deg, ${from}, ${to})` } as any)
          : { backgroundColor: from }),
      }}
    >
      {emoji ? <Text style={{ fontSize: 64 }}>{emoji}</Text> : null}
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { width: '100%', maxWidth: 1200, marginHorizontal: 'auto' as any, paddingHorizontal: 24 },
  navbar: {
    backgroundColor: M.bg,
    borderBottomWidth: 1,
    borderBottomColor: M.line,
    paddingVertical: 16,
    ...(Platform.OS === 'web' ? ({ position: 'sticky', top: 0, zIndex: 100 } as any) : {}),
  },
  navRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 },
  logo: { fontSize: 24, fontWeight: '800', color: M.ink, letterSpacing: -0.5 },
  navLinks: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  navLink: { color: M.ink2, fontSize: 14, fontWeight: '500' },
  navActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  btnPrimarySm: { backgroundColor: M.primary, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8 },
  btnPrimaryText: { color: AA.onBrand, fontSize: 13, fontWeight: '600' },
  footer: { backgroundColor: M.bg, borderTopWidth: 1, borderTopColor: M.line, paddingVertical: 48 },
  footerGrid: {
    ...(Platform.OS === 'web'
      ? ({ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 32 } as any)
      : { gap: 24 }),
    marginBottom: 24,
  },
  footerCol: { gap: 4 },
  footerHead: { fontWeight: '600', fontSize: 13, color: M.ink, marginBottom: 4 },
  footerSmall: { fontSize: 13, color: M.ink2, lineHeight: 21 },
  footerBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 },
});
