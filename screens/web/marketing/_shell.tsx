import React, { useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { WebBrandLogo } from '../../../components/WebBrandLogo';
import { PUBLIC_PATHS } from '../../../utils/webSeo';
import { cityAreaPath, getCityMarket } from '../../../constants/cityAreas';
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
  coralText: LIGHT.coralText,
  inputBorder: '#C9CDD3',
  outline: '#D0D3D8',
  hairline: 'rgba(17,17,17,0.07)',
  success: LIGHT.success,
  successLight: '#E7F6EE',
  error: LIGHT.error,
  errorLight: '#FDECEC',
  info: LIGHT.info,
  infoLight: '#EFF6FF',
  warning: LIGHT.amber,
  warningLight: LIGHT.amberTint,
};

export const FONT_DISPLAY = Platform.OS === 'web' ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any) : {};
export const FONT_BODY = Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any) : {};
const FONT_MONO = Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif", fontVariantNumeric: 'tabular-nums' } as any) : {};

export const CARD_SHADOW = Platform.OS === 'web' ? ({ boxShadow: '0 1px 2px rgba(17,17,17,0.04), 0 6px 18px rgba(17,17,17,0.05)' } as any) : {};

/** D3 web form field: 16px text (no iOS Safari zoom), 48px tall, radius 12. */
export const FIELD_STYLE: any = {
  width: '100%',
  minWidth: 0,
  minHeight: 48,
  paddingVertical: 12,
  paddingHorizontal: 14,
  borderRadius: 12,
  borderWidth: 1.5,
  borderColor: '#C9CDD3',
  backgroundColor: '#FFFFFF',
  fontSize: 16,
  color: '#111111',
  ...FONT_BODY,
};

const CITY = getCityMarket();

const NAV_ITEMS = [
  { key: 'WebHowItWorks', label: 'How it works' },
  { key: 'WebCityAreas', label: CITY.areaTermPlural },
  { key: 'WebPricing', label: 'Pricing' },
  { key: 'WebAbout', label: 'About' },
  { key: 'WebDownload', label: 'Waitlist' },
];

function NavLink({ label, routeKey, onGo, textStyle, accessibilityCurrent, style }: { label: string; routeKey: string; onGo: (k: string) => void; textStyle?: any; accessibilityCurrent?: boolean; style?: any }) {
  const href = PUBLIC_PATHS[routeKey];
  return (
    <Pressable
      accessibilityRole="link"
      {...(href ? ({ href } as any) : {})}
      {...(accessibilityCurrent ? ({ 'aria-current': 'page' } as any) : {})}
      onPress={(e: any) => { try { e?.preventDefault?.(); } catch { /* no-op */ } onGo(routeKey); }}
      style={[{ minHeight: 44, minWidth: 44, justifyContent: 'center' }, style]}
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
  const go = (key: string, params?: Record<string, unknown>) => {
    setMenuOpen(false);
    try { navigation.navigate(key, params); } catch {}
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: M.bg2 }} contentContainerStyle={{ flexGrow: 1 }}>
      {/* Direction 3 Marketplace header */}
      <View style={s.navbar} role="navigation" aria-label="Main">
        <View style={s.wrap}>
          <View style={s.navRow}>
            <View style={{ minHeight: 44, justifyContent: 'center', flexShrink: 1 }}><WebBrandLogo height={isMobile ? 30 : 34} /></View>
            {!isMobile ? (
              <View style={[s.navLinks, width < 900 ? { gap: 12 } : null]}>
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
                  <NavLink label="Log in" routeKey="Login" onGo={go} style={{ alignItems: 'center' }} textStyle={[s.navLink, { fontWeight: '600', paddingHorizontal: 8 }]} />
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
              {isMobile && !appHome ? (
                <NavLink label="Log in" routeKey="Login" onGo={go} style={{ alignItems: 'center' }} textStyle={[s.navLink, { fontWeight: '600', paddingHorizontal: 6 }]} />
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
                  style={{ minHeight: 48 }}
                  textStyle={[s.mobileMenuLink, active === it.key && { color: M.primaryText, fontWeight: '700' }]}
                />
              ))}
              {!appHome ? (
                <View style={s.mobileMenuActions}>
                  <Pressable onPress={() => go('Login')} accessibilityRole="button" style={s.mobileSecBtn}>
                    <Text style={[s.btnPrimaryText, { color: M.ink }]}>Log in</Text>
                  </Pressable>
                  <Pressable onPress={() => go('WebSignUp')} accessibilityRole="button" style={[s.btnPrimarySm, { flex: 1, alignItems: 'center', minHeight: 48 }]}>
                    <Text style={s.btnPrimaryText}>Get started</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>

      <View role="main" style={{ flexGrow: 1 }}>{children}</View>

      {/* Fair Housing & Tech-Platform Footer */}
      <View style={s.footer} role="contentinfo">
        <View style={s.wrap}>
          <View style={s.fairHousingLine} testID="marketing-footer-fair-housing">
            <Text style={s.fairHousingText}>
              <Text
                accessibilityRole="link"
                {...({ href: '/fair-housing' } as any)}
                onPress={(e: any) => { try { e?.preventDefault?.(); } catch { /* no-op */ } go('WebFairHousing'); }}
                style={s.fairHousingBold}
              >Fair Housing notice · </Text>
              Rhome and its users follow federal, New York State, and NYC fair housing laws. Rhome is a technology platform, not a real estate broker.
            </Text>
          </View>
          <View style={[s.footerGrid, Platform.OS === 'web' ? ({ gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(5, minmax(0, 1fr))' } as any) : null]}>
            <View style={s.footerCol}>
              <WebBrandLogo height={32} />
              <Text style={[s.footerSmall, { marginTop: 10 }]}>
                NYC rooms, roommates, and apartments — direct.
              </Text>
            </View>
            <View style={s.footerCol}>
              <Text style={s.footerHead}>Product</Text>
              <FooterLink label="How It Works" onPress={() => go('WebHowItWorks')} />
              <FooterLink label="Join the Waitlist" onPress={() => go('WebDownload')} />
              <FooterLink label="Pricing" onPress={() => go('WebPricing')} />
            </View>
            <View style={s.footerCol} testID="marketing-footer-city-areas">
              <Text style={s.footerHead}>{CITY.areaTermPlural}</Text>
              <FooterLink label={`All ${CITY.areaTermPlural.toLowerCase()}`} href={cityAreaPath()} onPress={() => go('WebCityAreas')} />
              {CITY.areas.map((a) => (
                <FooterLink key={a.slug} label={a.name} href={cityAreaPath(a.slug)} onPress={() => go('WebCityArea', { slug: a.slug })} />
              ))}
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
          <View style={s.rule} />
          <View style={s.footerBottom}>
            <Text style={s.footerMeta}>© 2026 Rhome · NYC 18+</Text>
            <View style={{ flexDirection: 'row', columnGap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
              {CONTACT_EMAIL ? (
                <Text accessibilityRole="link" {...({ href: `mailto:${CONTACT_EMAIL}` } as any)} style={[s.footerMeta, s.footerMetaLink]}>{CONTACT_EMAIL}</Text>
              ) : null}
              {SOCIAL_LINKS.filter((l) => !!l.url).map((l) => (
                <Text
                  key={l.key}
                  accessibilityRole="link"
                  {...({ href: l.url as string, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } } as any)}
                  style={[s.footerMeta, s.footerMetaLink]}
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

function FooterLink({ label, onPress, href: hrefOverride }: { label: string; onPress: () => void; href?: string }) {
  const href = hrefOverride || PUBLIC_PATHS[FOOTER_ROUTE_BY_LABEL[label]];
  return (
    <Pressable
      accessibilityRole="link"
      {...(href ? ({ href } as any) : {})}
      onPress={(e: any) => { try { e?.preventDefault?.(); } catch { /* no-op */ } onPress(); }}
      style={{ minHeight: 44, minWidth: 44, alignSelf: 'flex-start', justifyContent: 'center' }}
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
  const { width } = useWindowDimensions();
  const v = width < 768 ? Math.min(pad, Math.max(28, Math.round(pad * 0.65))) : pad;
  return (
    <View style={[{ backgroundColor: bg, paddingVertical: v }, style]}>
      <View style={s.wrap}>{children}</View>
    </View>
  );
}

export function Eyebrow({ children, color, center }: { children: React.ReactNode; color?: string; center?: boolean }) {
  return (
    <View
      style={{
        alignSelf: center ? 'center' : 'flex-start',
        backgroundColor: M.primaryLight,
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 999,
      }}
    >
      <Text style={[{ fontSize: 14, fontWeight: '600', color: color || M.primaryText, textTransform: 'none' }, FONT_BODY]}>
        {children}
      </Text>
    </View>
  );
}

export function H1({ children, style }: any) {
  const { width } = useWindowDimensions();
  const m = width < 768;
  return <Text role="heading" aria-level={1} style={[{ fontSize: m ? 30 : 40, fontWeight: '800', color: M.ink, lineHeight: m ? 36 : 46, letterSpacing: -0.8 }, FONT_DISPLAY, style]}>{children}</Text>;
}
export function H2({ children, style }: any) {
  const { width } = useWindowDimensions();
  const m = width < 768;
  return <Text role="heading" aria-level={2} style={[{ fontSize: m ? 24 : 28, fontWeight: '800', color: M.ink, lineHeight: m ? 30 : 34, letterSpacing: -0.4 }, FONT_DISPLAY, style]}>{children}</Text>;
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
      ? { paddingHorizontal: 16, paddingVertical: 8, minHeight: 44 }
      : size === 'lg'
      ? { paddingHorizontal: 24, paddingVertical: 14, minHeight: 52 }
      : { paddingHorizontal: 20, paddingVertical: 10, minHeight: 48 };
  const variantStyle =
    variant === 'primary'
      ? { backgroundColor: M.primary, borderColor: 'transparent' }
      : variant === 'secondary'
      ? { backgroundColor: M.bg, borderColor: 'transparent' }
      : variant === 'outline'
      ? { backgroundColor: M.bg, borderColor: M.outline }
      : { backgroundColor: 'transparent', borderColor: 'transparent' };
  const txtColor = M.ink;
  const fontSize = size === 'sm' ? 14 : size === 'lg' ? 16 : 15;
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
          borderRadius: 999,
          borderWidth: variant === 'ghost' || variant === 'primary' ? 0 : 1.5,
          maxWidth: '100%',
          opacity: pressed ? 0.85 : 1,
          ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
        },
        sizeStyle,
        variantStyle,
        style,
      ]}
    >
      {icon ? <Text style={{ fontSize: fontSize + 2, color: txtColor }}>{icon}</Text> : null}
      <Text style={[{ color: txtColor, fontWeight: '700', fontSize, textAlign: 'center' }, FONT_BODY, textStyle]}>{label}</Text>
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
          padding: 20,
          borderWidth: 1,
          borderColor: M.hairline,
          ...CARD_SHADOW,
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
        borderRadius: 16,
        ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 4px rgba(17,17,17,0.04), 0 6px 18px rgba(17,17,17,0.05)' } as any) : {}),
      }}
    >
      <Text style={[{ fontSize: 32, fontWeight: '800', color: valueColor || M.ink }, FONT_DISPLAY]}>{value}</Text>
      <Text style={[{ fontSize: 14, fontWeight: '600', color: M.ink2, marginTop: 4 }, FONT_BODY]}>{label}</Text>
      {sub ? <Text style={[{ fontSize: 14, color: M.ink2, marginTop: 8, textAlign: 'center' }, FONT_BODY]}>{sub}</Text> : null}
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
      }}
    >
      <View style={[s.wrap, { alignItems: 'center' }]}>
        <Text role="heading" aria-level={2} style={[{ fontSize: 28, fontWeight: '800', color: M.ink, textAlign: 'center', letterSpacing: -0.4, marginBottom: 12 }, FONT_DISPLAY]}>{title}</Text>
        <Text style={[{ fontSize: 16, color: M.ink, textAlign: 'center', marginBottom: 24, maxWidth: 560 }, FONT_BODY]}>{sub}</Text>
        <Btn
          label={ctaLabel}
          size="lg"
          onPress={onPress}
          style={{ backgroundColor: M.bg, borderColor: 'transparent' }}
          textStyle={{ color: M.ink }}
        />
      </View>
    </View>
  );
}

export function IconCircle({ children, size = 44, bg = M.primaryLight }: { children: React.ReactNode; size?: number; bg?: string }) {
  return (
    <View style={{ width: size, height: size, borderRadius: 999, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      {children}
    </View>
  );
}

export function StatusAlert({ kind, text, style, center }: { kind: 'success' | 'error'; text: string; style?: any; center?: boolean }) {
  const ok = kind === 'success';
  return (
    <View
      accessibilityRole="alert"
      style={[{ padding: 12, paddingHorizontal: 16, borderRadius: 12, backgroundColor: ok ? M.successLight : M.errorLight }, style]}
    >
      <Text style={[{ color: ok ? M.success : M.error, fontSize: 14, lineHeight: 20, textAlign: center ? 'center' : 'left' }, FONT_BODY]}>{text}</Text>
    </View>
  );
}

export function GradientTile({ from, to: _to, emoji, aspect = 1, children }: { from: string; to?: string; emoji?: string; aspect?: number; children?: React.ReactNode }) {
  return (
    <View
      style={{
        width: '100%',
        aspectRatio: aspect,
        borderRadius: 16,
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
    paddingVertical: 8,
    ...(Platform.OS === 'web' ? ({ position: 'sticky', top: 0, zIndex: 100, boxShadow: '0 1px 0 rgba(17,17,17,0.06)' } as any) : {}),
  },
  navRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  navLinks: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  navLink: { color: M.ink, fontSize: 15, fontWeight: '500', ...FONT_BODY },
  navActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  btnPrimarySm: {
    backgroundColor: M.primary,
    paddingHorizontal: 16,
    paddingVertical: 9,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: 999,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  btnPrimaryText: { color: M.ink, fontSize: 15, fontWeight: '700', ...FONT_BODY },
  menuToggle: {
    width: 44,
    height: 44,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: M.bg2,
  },
  mobileMenu: {
    borderTopWidth: 1,
    borderTopColor: M.line,
    marginTop: 12,
    paddingTop: 12,
    gap: 2,
  },
  mobileMenuLink: { fontSize: 15, fontWeight: '600', color: M.ink, paddingVertical: 6, ...FONT_BODY },
  mobileMenuActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  mobileSecBtn: {
    flex: 1,
    borderRadius: 999,
    backgroundColor: M.bg3,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: { backgroundColor: M.bg, paddingVertical: 36, ...(Platform.OS === 'web' ? ({ boxShadow: '0 -1px 0 rgba(17,17,17,0.06)' } as any) : {}) },
  fairHousingLine: {
    paddingBottom: 20,
    marginBottom: 24,
    borderBottomWidth: 1,
    borderBottomColor: M.line,
  },
  fairHousingText: { fontSize: 14, lineHeight: 20, color: M.ink, ...FONT_BODY },
  fairHousingBold: { fontWeight: '700', color: M.ink, textDecorationLine: 'underline', ...FONT_BODY },
  footerGrid: {
    ...(Platform.OS === 'web'
      ? ({ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', columnGap: 24, rowGap: 20 } as any)
      : { gap: 20 }),
    marginBottom: 20,
  },
  footerCol: { gap: 0, minWidth: 0 },
  footerHead: { fontWeight: '700', fontSize: 14, color: M.ink, marginBottom: 4, ...FONT_BODY },
  footerSmall: { fontSize: 14, color: M.ink2, lineHeight: 20, ...FONT_BODY },
  rule: { height: 1, backgroundColor: M.line, marginVertical: 20 },
  footerBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 },
  footerMeta: { fontSize: 14, color: M.ink2, ...FONT_BODY },
  footerMetaLink: { minHeight: 44, minWidth: 44, lineHeight: 44, textAlign: 'center', ...(Platform.OS === 'web' ? ({ display: 'inline-block' } as any) : {}) },
});
