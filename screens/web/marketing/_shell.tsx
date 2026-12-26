import React, { useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { WebBrandLogo } from '../../../components/WebBrandLogo';
import { PUBLIC_PATHS } from '../../../utils/webSeo';
import { SOCIAL_LINKS, CONTACT_EMAIL } from '../../../constants/siteConfig';
import { useAuth } from '../../../contexts/AuthContext';
import { resolveAppRole, ROLE_HOME_WEB } from '../../../utils/roleAccess';
import { MenuIcon, XIcon } from '../../../components/ui/LucideIcons';
import { getRhomeColors } from '../../../theme/rhomeTokens';

const LIGHT = getRhomeColors('light');

export const M = {
  bg: LIGHT.surface,
  bg2: LIGHT.bg,
  bg3: LIGHT.surface2,
  ink: LIGHT.ink,
  ink2: LIGHT.muted,
  ink3: LIGHT.muted,
  line: LIGHT.rule,
  line2: LIGHT.borderStrong,
  primary: LIGHT.coral,
  primaryDark: LIGHT.coralPressed,
  primaryLight: LIGHT.coralTint,
  primaryText: LIGHT.coralText,
  onPrimary: LIGHT.onCoral,
  amber: LIGHT.amber,
  amberTint: LIGHT.amberTint,
  amberText: LIGHT.amberText,
  inkBand: LIGHT.inkBand,
  onInk: LIGHT.onInk,
  onInkMuted: LIGHT.onInkMuted,
  secondary: '#4ECDC4',
  secondaryDark: '#0F766E',
  secondaryText: '#0F766E',
  secondaryLight: '#E6FAF8',
  success: LIGHT.success,
  successLight: '#ECFDF3',
  info: LIGHT.info,
  infoLight: '#EFF6FF',
  warning: LIGHT.amber,
  warningLight: LIGHT.amberTint,
};

const FONT_DISPLAY = Platform.OS === 'web' ? ({ fontFamily: "'Archivo', system-ui, sans-serif" } as any) : {};
const FONT_BODY = Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any) : {};
const FONT_MONO = Platform.OS === 'web' ? ({ fontFamily: "'JetBrains Mono', ui-monospace, monospace", fontVariantNumeric: 'tabular-nums' } as any) : {};

const NAV_ITEMS = [
  { key: 'WebHowItWorks', label: 'How it works' },
  { key: 'WebPricing', label: 'Pricing' },
  { key: 'WebAbout', label: 'About' },
  { key: 'WebDownload', label: 'Waitlist' },
];

function NavLink({ label, routeKey, onGo, textStyle, accessibilityCurrent }: { label: string; routeKey: string; onGo: (k: string) => void; textStyle?: any; accessibilityCurrent?: boolean }) {
  const href = PUBLIC_PATHS[routeKey];
  return (
    <Pressable
      accessibilityRole="link"
      {...(href ? ({ href } as any) : {})}
      {...(accessibilityCurrent ? ({ 'aria-current': 'page' } as any) : {})}
      onPress={(e: any) => { try { e?.preventDefault?.(); } catch { /* no-op */ } onGo(routeKey); }}
      style={{ minHeight: 36, justifyContent: 'center' }}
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
  const { width } = useWindowDimensions();
  const isMobile = width < 768;
  const [menuOpen, setMenuOpen] = useState(false);
  const appHome = user ? (ROLE_HOME_WEB[resolveAppRole(user as any)] || 'WebExplore') : null;
  const go = (key: string) => {
    setMenuOpen(false);
    try { navigation.navigate(key); } catch {}
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: M.bg2 }} contentContainerStyle={{ flexGrow: 1 }}>
      {/* Direction A+ Signal Coral header + dispatch */}
      <View style={s.navbar} role="navigation" aria-label="Main">
        <View style={s.wrap}>
          <View style={s.navRow}>
            <WebBrandLogo height={34} />
            {!isMobile ? (
              <View style={s.navLinks}>
                {NAV_ITEMS.map((it) => (
                  <NavLink
                    key={it.key}
                    label={it.label}
                    routeKey={it.key}
                    onGo={go}
                    accessibilityCurrent={active === it.key}
                    textStyle={[
                      s.navLink,
                      active === it.key && { color: M.primaryText, fontWeight: '700', textDecorationLine: 'underline' },
                    ]}
                  />
                ))}
              </View>
            ) : null}
            <View style={s.navActions}>
              {appHome ? (
                <Pressable accessibilityRole="button" onPress={() => go(appHome)} style={s.btnPrimarySm}>
                  <Text style={s.btnPrimaryText}>Open App</Text>
                </Pressable>
              ) : !isMobile ? (
                <>
                  <NavLink label="Log in" routeKey="Login" onGo={go} textStyle={[s.navLink, { paddingHorizontal: 8 }]} />
                  <Pressable
                    accessibilityRole="link"
                    {...(PUBLIC_PATHS.WebSignUp ? ({ href: PUBLIC_PATHS.WebSignUp } as any) : {})}
                    onPress={(e: any) => { try { e?.preventDefault?.(); } catch { /* no-op */ } go('WebSignUp'); }}
                    style={s.btnPrimarySm}
                  >
                    <Text style={s.btnPrimaryText}>Get started</Text>
                  </Pressable>
                </>
              ) : null}
              {isMobile ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={menuOpen ? 'Close menu' : 'Open menu'}
                  onPress={() => setMenuOpen((o) => !o)}
                  style={s.menuToggle}
                >
                  {menuOpen ? <XIcon size={20} color={M.ink} /> : <MenuIcon size={20} color={M.ink} />}
                </Pressable>
              ) : null}
            </View>
          </View>
          {isMobile && menuOpen ? (
            <View style={s.mobileMenu}>
              {NAV_ITEMS.map((it) => (
                <NavLink
                  key={it.key}
                  label={it.label}
                  routeKey={it.key}
                  onGo={go}
                  accessibilityCurrent={active === it.key}
                  textStyle={[s.mobileMenuLink, active === it.key && { color: M.primaryText, fontWeight: '700' }]}
                />
              ))}
              {!appHome ? (
                <View style={s.mobileMenuActions}>
                  <Pressable onPress={() => go('Login')} accessibilityRole="button" style={s.mobileSecBtn}>
                    <Text style={[s.btnPrimaryText, { color: M.ink }]}>Log in</Text>
                  </Pressable>
                  <Pressable onPress={() => go('WebSignUp')} accessibilityRole="button" style={[s.btnPrimarySm, { flex: 1, alignItems: 'center' }]}>
                    <Text style={s.btnPrimaryText}>Get started</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>

      <View style={s.dispatch} accessibilityRole="text">
        <View style={s.dispatchDot} />
        <Text style={s.dispatchText}>NYC ONLY · 18+ · BETA · PAYWALL & BOOSTS OFF · FREE MESSAGING WITH HOSTS</Text>
      </View>

      <View role="main" style={{ flexGrow: 1 }}>{children}</View>

      {/* Direction A Fair Housing & Tech-Platform Footer */}
      <View style={s.footer} role="contentinfo">
        <View style={s.wrap}>
          <View style={s.fairHousingBox}>
            <Text style={s.fairHousingText}>
              <Text style={s.fairHousingBold}>FAIR HOUSING NOTICE · </Text>
              Rhome and its users follow federal, New York State, and NYC fair housing laws. Rhome is a technology platform, not a real estate broker.
            </Text>
          </View>
          <View style={s.footerGrid}>
            <View style={s.footerCol}>
              <WebBrandLogo height={32} tone="onDark" />
              <Text style={[s.footerSmall, { marginTop: 10 }]}>
                NYC roommates, shared rooms, and apartments. Messaging hosts is free.
              </Text>
            </View>
            <View style={s.footerCol}>
              <Text style={s.footerHead}>PRODUCT</Text>
              <FooterLink label="How It Works" onPress={() => go('WebHowItWorks')} />
              <FooterLink label="Join the Waitlist" onPress={() => go('WebDownload')} />
              <FooterLink label="Pricing" onPress={() => go('WebPricing')} />
            </View>
            <View style={s.footerCol}>
              <Text style={s.footerHead}>COMPANY</Text>
              <FooterLink label="About Us" onPress={() => go('WebAbout')} />
              <FooterLink label="FAQ" onPress={() => go('WebFAQ')} />
              <FooterLink label="Contact" onPress={() => go('WebContact')} />
            </View>
            <View style={s.footerCol}>
              <Text style={s.footerHead}>LEGAL</Text>
              <FooterLink label="Privacy Policy" onPress={() => go('WebPrivacyPolicy')} />
              <FooterLink label="Terms of Service" onPress={() => go('WebTermsOfService')} />
            </View>
          </View>
          <View style={s.rule} />
          <View style={s.footerBottom}>
            <Text style={s.footerMeta}>© 2026 RHOME · NYC ONLY · 18+ · BETA</Text>
            <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
              {CONTACT_EMAIL ? (
                <Text accessibilityRole="link" {...({ href: `mailto:${CONTACT_EMAIL}` } as any)} style={s.footerMeta}>{CONTACT_EMAIL}</Text>
              ) : null}
              {SOCIAL_LINKS.filter((l) => !!l.url).map((l) => (
                <Text
                  key={l.key}
                  accessibilityRole="link"
                  {...({ href: l.url as string, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } } as any)}
                  style={s.footerMeta}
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
      style={{ marginTop: 6, minHeight: 28, justifyContent: 'center' }}
    >
      <Text style={s.footerSmall}>{label}</Text>
    </Pressable>
  );
}

export function Section({
  bg = M.bg,
  pad = 56,
  children,
  style,
}: {
  bg?: string;
  pad?: number;
  children: React.ReactNode;
  style?: any;
}) {
  return (
    <View style={[{ backgroundColor: bg, paddingVertical: pad, borderBottomWidth: 1, borderBottomColor: M.line }, style]}>
      <View style={s.wrap}>{children}</View>
    </View>
  );
}

export function Eyebrow({ children, color }: { children: React.ReactNode; color?: string }) {
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        borderWidth: 1,
        borderColor: M.ink,
        backgroundColor: M.bg,
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 2,
      }}
    >
      <Text style={[{ fontSize: 11, fontWeight: '700', letterSpacing: 0.8, color: color || M.ink, textTransform: 'uppercase' }, FONT_MONO]}>
        {children}
      </Text>
    </View>
  );
}

export function H1({ children, style }: any) {
  return <Text role="heading" aria-level={1} style={[{ fontSize: 40, fontWeight: '900', color: M.ink, lineHeight: 42, letterSpacing: -1, textTransform: 'uppercase' }, FONT_DISPLAY, style]}>{children}</Text>;
}
export function H2({ children, style }: any) {
  return <Text role="heading" aria-level={2} style={[{ fontSize: 28, fontWeight: '800', color: M.ink, lineHeight: 32, letterSpacing: -0.5, textTransform: 'uppercase' }, FONT_DISPLAY, style]}>{children}</Text>;
}
export function H3({ children, style }: any) {
  return <Text role="heading" aria-level={3} style={[{ fontSize: 20, fontWeight: '800', color: M.ink, lineHeight: 24 }, FONT_DISPLAY, style]}>{children}</Text>;
}
export function H4({ children, style }: any) {
  return <Text role="heading" aria-level={4} style={[{ fontSize: 16, fontWeight: '800', color: M.ink, lineHeight: 22 }, FONT_DISPLAY, style]}>{children}</Text>;
}
export function Lead({ children, style }: any) {
  return <Text style={[{ fontSize: 16, color: M.ink2, lineHeight: 25 }, FONT_BODY, style]}>{children}</Text>;
}
export function Body({ children, style }: any) {
  return <Text style={[{ fontSize: 15, color: M.ink2, lineHeight: 24 }, FONT_BODY, style]}>{children}</Text>;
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
      ? { paddingHorizontal: 14, paddingVertical: 8, minHeight: 38 }
      : size === 'lg'
      ? { paddingHorizontal: 24, paddingVertical: 14, minHeight: 48 }
      : { paddingHorizontal: 18, paddingVertical: 10, minHeight: 44 };
  const variantStyle =
    variant === 'primary'
      ? { backgroundColor: M.primary, borderColor: M.ink }
      : variant === 'secondary'
      ? { backgroundColor: M.bg, borderColor: M.ink }
      : variant === 'outline'
      ? { backgroundColor: M.bg, borderColor: M.ink }
      : { backgroundColor: 'transparent', borderColor: 'transparent' };
  const txtColor = M.ink;
  const fontSize = size === 'sm' ? 13 : size === 'lg' ? 15 : 14;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          borderRadius: 4,
          borderWidth: variant === 'ghost' ? 0 : 1,
          opacity: pressed ? 0.85 : 1,
          ...(Platform.OS === 'web' ? ({ cursor: 'pointer', boxShadow: 'none' } as any) : {}),
        },
        sizeStyle,
        variantStyle,
        style,
      ]}
    >
      {icon ? <Text style={{ fontSize: fontSize + 2, color: txtColor }}>{icon}</Text> : null}
      <Text style={[{ color: txtColor, fontWeight: '600', fontSize }, FONT_BODY, textStyle]}>{label}</Text>
    </Pressable>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: any }) {
  return (
    <View
      style={[
        {
          backgroundColor: M.bg,
          borderRadius: 0,
          padding: 20,
          borderWidth: 1,
          borderColor: M.line,
          ...(Platform.OS === 'web' ? ({ boxShadow: 'none' } as any) : {}),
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
        borderRadius: 0,
        borderWidth: 1,
        borderColor: M.line,
      }}
    >
      <Text style={[{ fontSize: 32, fontWeight: '900', color: valueColor || M.ink }, FONT_DISPLAY]}>{value}</Text>
      <Text style={[{ fontSize: 11, fontWeight: '700', color: M.ink2, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 4 }, FONT_MONO]}>{label}</Text>
      {sub ? <Text style={[{ fontSize: 13, color: M.ink2, marginTop: 8, textAlign: 'center' }, FONT_BODY]}>{sub}</Text> : null}
    </View>
  );
}

export function Grid({ cols = 3, gap = 16, children }: { cols?: number; gap?: number; children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  const arr = React.Children.toArray(children);
  const useGrid = Platform.OS === 'web' && width >= 900;
  return (
    <View
      style={
        useGrid
          ? ({ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap } as any)
          : { gap }
      }
    >
      {arr}
    </View>
  );
}

export function Row({ children, style, reverse }: { children: React.ReactNode; style?: any; reverse?: boolean }) {
  const { width } = useWindowDimensions();
  const useRow = Platform.OS === 'web' && width >= 900;
  return (
    <View
      style={[
        {
          flexDirection: useRow ? (reverse ? ('row-reverse' as any) : 'row') : 'column',
          gap: 28,
          alignItems: useRow ? 'center' : 'stretch',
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
        paddingVertical: 56,
        backgroundColor: M.primary,
        borderBottomWidth: 1,
        borderBottomColor: M.ink,
      }}
    >
      <View style={[s.wrap, { alignItems: 'center' }]}>
        <Text role="heading" aria-level={2} style={[{ fontSize: 28, fontWeight: '900', color: M.ink, textAlign: 'center', textTransform: 'uppercase', letterSpacing: -0.5, marginBottom: 12 }, FONT_DISPLAY]}>{title}</Text>
        <Text style={[{ fontSize: 16, color: M.ink, textAlign: 'center', marginBottom: 24, maxWidth: 560 }, FONT_BODY]}>{sub}</Text>
        <Btn
          label={ctaLabel}
          size="lg"
          onPress={onPress}
          style={{ backgroundColor: M.bg, borderColor: M.ink }}
          textStyle={{ color: M.ink }}
        />
      </View>
    </View>
  );
}

export function GradientTile({ from, to: _to, emoji, aspect = 1, children }: { from: string; to: string; emoji?: string; aspect?: number; children?: React.ReactNode }) {
  return (
    <View
      style={{
        width: '100%',
        aspectRatio: aspect,
        borderRadius: 0,
        borderWidth: 1,
        borderColor: M.ink,
        backgroundColor: from || M.bg2,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {emoji ? <Text style={{ fontSize: 48 }}>{emoji}</Text> : null}
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { width: '100%', maxWidth: 1200, marginHorizontal: 'auto' as any, paddingHorizontal: 20 },
  navbar: {
    backgroundColor: M.bg,
    borderBottomWidth: 1,
    borderBottomColor: M.line,
    paddingVertical: 12,
    ...(Platform.OS === 'web' ? ({ position: 'sticky', top: 0, zIndex: 100, boxShadow: 'none' } as any) : {}),
  },
  navRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  navLinks: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  navLink: { color: M.ink, fontSize: 14, fontWeight: '500', ...FONT_BODY },
  navActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  btnPrimarySm: {
    backgroundColor: M.primary,
    borderWidth: 1,
    borderColor: M.ink,
    paddingHorizontal: 16,
    paddingVertical: 9,
    minHeight: 40,
    justifyContent: 'center',
    borderRadius: 4,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer', boxShadow: 'none' } as any) : {}),
  },
  btnPrimaryText: { color: M.ink, fontSize: 13.5, fontWeight: '600', ...FONT_BODY },
  menuToggle: {
    width: 44,
    height: 44,
    borderWidth: 1,
    borderColor: M.ink,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: M.bg,
  },
  mobileMenu: {
    borderTopWidth: 1,
    borderTopColor: M.line,
    marginTop: 12,
    paddingTop: 12,
    gap: 6,
  },
  mobileMenuLink: { fontSize: 15, fontWeight: '600', color: M.ink, paddingVertical: 6, ...FONT_BODY },
  mobileMenuActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  mobileSecBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: M.ink,
    borderRadius: 4,
    backgroundColor: M.bg,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dispatch: {
    minHeight: 32,
    backgroundColor: M.inkBand,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 6,
  },
  dispatchDot: { width: 8, height: 8, backgroundColor: M.amber },
  dispatchText: { color: M.onInk, fontSize: 11, fontWeight: '600', letterSpacing: 1.1, textTransform: 'uppercase', ...FONT_MONO, flex: 1 },
  footer: { backgroundColor: M.inkBand, paddingVertical: 36 },
  fairHousingBox: {
    borderWidth: 1,
    borderColor: M.onInk,
    backgroundColor: M.inkBand,
    padding: 12,
    marginBottom: 28,
  },
  fairHousingText: { fontSize: 12.5, lineHeight: 19, color: M.onInk, ...FONT_BODY },
  fairHousingBold: { fontWeight: '700', letterSpacing: 0.4, color: M.onInk, ...FONT_MONO },
  footerGrid: {
    ...(Platform.OS === 'web'
      ? ({ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 24 } as any)
      : { gap: 20 }),
    marginBottom: 20,
  },
  footerCol: { gap: 2 },
  footerHead: { fontWeight: '700', fontSize: 11, letterSpacing: 0.8, color: M.onInk, marginBottom: 4, ...FONT_MONO },
  footerSmall: { fontSize: 13, color: M.onInkMuted, lineHeight: 20, ...FONT_BODY },
  rule: { height: 1, backgroundColor: M.onInk, marginVertical: 20 },
  footerBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 },
  footerMeta: { fontSize: 11.5, color: M.onInkMuted, letterSpacing: 0.4, ...FONT_MONO },
});
