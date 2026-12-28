import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, Pressable, Image, Platform, StyleSheet, useWindowDimensions, Linking } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '../VectorIcons';
import { useAuth } from '../../contexts/AuthContext';
import { goBrandHome } from '../../utils/brandHomeNav';
import { legalRouteName } from '../../utils/legalRoutes';

/**
 * Legal Screens D3 shared template (Designer, Dec 27 2026): Terms of Service, Privacy Policy and
 * Fair Housing on mobile web, desktop web, native iOS and native Android.
 * Presentation only: every legal string is passed in by the screen that owns it, verbatim.
 */

export const LEGAL_D3 = {
  canvas: '#F2F3F5',
  card: '#FFFFFF',
  hairline: 'rgba(17,17,17,0.08)',
  ink: '#111111',
  body: '#1F2937',
  secondary: '#374151',
  muted: '#4B5563',
  coral: '#FF5A4A',
  link: '#C62F28',
  activeRow: '#FFF0EE',
  calloutBg: '#FFFBEB',
  calloutBorder: '#FFB000',
  inset: '#F7F8FA',
} as const;

export type LegalDoc = 'terms' | 'privacy' | 'fairHousing';

export const LEGAL_SUITE: { doc: LegalDoc; label: string }[] = [
  { doc: 'terms', label: 'Terms of Service' },
  { doc: 'privacy', label: 'Privacy Policy' },
  { doc: 'fairHousing', label: 'Fair Housing' },
];

export type LegalTocItem = { id: string; label: string; num?: string };

const LOGO = require('../../assets/web/rhome-logo-coral-pin.png');
const LOGO_ASPECT = 730 / 228;
const DESKTOP_MIN = 960;

const FONT_DISPLAY = Platform.OS === 'web'
  ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any)
  : ({ fontWeight: '800' } as any);
const FONT_BODY = Platform.OS === 'web'
  ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any)
  : {};

const CARD_SHADOW = Platform.select({
  android: { elevation: 2 },
  default: { shadowColor: '#111111', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
}) as any;

/** White D3 card. Outer wrapper carries the shadow (overflow visible, Android elevation), inner wrapper clips to the radius. */
export function LegalCard({ children, style, innerStyle, testID }: { children: React.ReactNode; style?: any; innerStyle?: any; testID?: string }) {
  return (
    <View style={[styles.cardOuter, style]} testID={testID}>
      <View style={[styles.cardInner, innerStyle]}>{children}</View>
    </View>
  );
}

type Ctx = {
  register: (id: string, node: any) => void;
  desktop: boolean;
};
const LegalCtx = createContext<Ctx>({ register: () => {}, desktop: false });

/** Marks a legal section so the contents rail / "Jump to section" list can scroll to it. */
export function LegalAnchor({ id, children, style }: { id: string; children: React.ReactNode; style?: any }) {
  const { register } = useContext(LegalCtx);
  const ref = useRef<any>(null);
  useEffect(() => { register(id, ref.current); }, [id, register]);
  return (
    <View ref={ref} style={style} collapsable={false} nativeID={'legal-section-' + id} testID={'legal-section-' + id}>
      {children}
    </View>
  );
}

export function LegalSuiteSwitcher({ active }: { active: LegalDoc }) {
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const narrow = width < 360;
  const desktop = Platform.OS === 'web' && width >= DESKTOP_MIN;
  const go = (doc: LegalDoc) => {
    if (doc === active) return;
    const name = legalRouteName(doc, Platform.OS);
    try { navigation.navigate(name as never); } catch { /* route not mounted in this stack */ }
  };
  return (
    <View style={[styles.suite, desktop ? null : { alignSelf: 'stretch' }, narrow ? { flexWrap: 'wrap', borderRadius: 24 } : null]} accessibilityRole={'tablist' as any} testID="legal-suite-switcher">
      {LEGAL_SUITE.map(({ doc, label }) => {
        const on = doc === active;
        return (
          <Pressable
            key={doc}
            onPress={() => go(doc)}
            accessibilityRole={'tab' as any}
            accessibilityLabel={label}
            accessibilityState={{ selected: on }}
            {...(on ? ({ 'aria-current': 'page' } as any) : {})}
            testID={'legal-suite-' + doc}
            style={({ pressed }) => [styles.suitePill, desktop ? { flexGrow: 0 } : { paddingHorizontal: 6 }, narrow ? { flexBasis: '30%' } : null, on ? styles.suitePillOn : null, pressed && !on ? { backgroundColor: LEGAL_D3.canvas } : null]}
          >
            <Text style={[styles.suiteText, FONT_BODY, desktop ? null : { fontSize: 14 }, on ? styles.suiteTextOn : null]} numberOfLines={narrow ? 2 : 1}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function DateBadge({ date }: { date: string }) {
  return (
    <View style={styles.dateBadge} testID="legal-date-badge">
      <Feather name="calendar" size={15} color={LEGAL_D3.secondary} />
      <Text style={[styles.dateText, FONT_BODY]}>{date}</Text>
    </View>
  );
}

function DocHeader({ title, date, eyebrow, subtitle, desktop, inCard }: {
  title: string; date: string; eyebrow?: string; subtitle?: string; desktop: boolean; inCard: boolean;
}) {
  return (
    <View style={[styles.docHead, desktop ? styles.docHeadDesktop : styles.docHeadMobile, inCard ? styles.docHeadInCard : null]}>
      <View style={[styles.mark, { height: desktop ? 56 : 48 }]} />
      <View style={{ flex: 1, minWidth: 0 }}>
        {eyebrow ? <Text style={[styles.eyebrow, FONT_BODY]}>{eyebrow}</Text> : null}
        <Text accessibilityRole="header" style={[styles.h1, FONT_DISPLAY, desktop ? styles.h1Desktop : styles.h1Mobile]}>{title}</Text>
        <DateBadge date={date} />
        {subtitle ? <Text style={[styles.subtitle, FONT_BODY]}>{subtitle}</Text> : null}
      </View>
    </View>
  );
}

function WebTopBar({ desktop }: { desktop: boolean }) {
  const auth = useAuth() as any;
  const h = desktop ? 36 : 28;
  return (
    <View style={[styles.topBar, { height: desktop ? 72 : 48 }]} testID="legal-top-bar">
      <View style={[styles.topBarIn, desktop ? styles.column : { paddingHorizontal: 14 }]}>
        <Pressable
          onPress={() => { goBrandHome(auth); }}
          accessibilityRole="link"
          accessibilityLabel="Rhome home"
          testID="legal-logo-home"
          style={styles.logoBtn}
        >
          <Image source={LOGO} style={{ height: h, width: Math.round(h * LOGO_ASPECT) }} resizeMode="contain" accessibilityLabel="Rhome" alt="Rhome" />
        </Pressable>
      </View>
    </View>
  );
}

export function LegalD3Page({
  doc, title, date, eyebrow, subtitle, toc, tocLabel = 'On this page', headerInCard = false, hideHeader = false, children,
}: {
  doc: LegalDoc;
  title: string;
  date: string;
  eyebrow?: string;
  subtitle?: string;
  toc: LegalTocItem[];
  tocLabel?: string;
  /** Mobile/native: render the document header inside the single reading card (default true on mobile). */
  headerInCard?: boolean;
  /** Skip the template document header (native Terms renders its own verbatim LEGAL hero inside the card). */
  hideHeader?: boolean;
  children: React.ReactNode;
}) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isWeb = Platform.OS === 'web';
  const desktop = isWeb && width >= DESKTOP_MIN;
  const scrollRef = useRef<ScrollView>(null);
  const contentRef = useRef<any>(null);
  const nodes = useRef<Record<string, any>>({});
  const offsets = useRef<Record<string, number>>({});
  const [active, setActive] = useState<string | undefined>(toc[0]?.id);
  const [jumpOpen, setJumpOpen] = useState(false);

  const register = useCallback((id: string, node: any) => { if (node) nodes.current[id] = node; }, []);

  const measure = useCallback((id: string): Promise<number | null> => new Promise((resolve) => {
    const node = nodes.current[id];
    const content = contentRef.current;
    if (!node || !content) return resolve(null);
    if (isWeb && typeof node.getBoundingClientRect === 'function' && typeof content.getBoundingClientRect === 'function') {
      const y = node.getBoundingClientRect().top - content.getBoundingClientRect().top;
      offsets.current[id] = y;
      return resolve(y);
    }
    try {
      node.measureLayout(content, (_x: number, y: number) => { offsets.current[id] = y; resolve(y); }, () => resolve(null));
    } catch { resolve(null); }
  }), [isWeb]);

  const jumpTo = useCallback(async (id: string) => {
    const y = await measure(id);
    setActive(id);
    setJumpOpen(false);
    if (y == null) return;
    scrollRef.current?.scrollTo({ y: Math.max(0, y - (desktop ? 24 : 12)), animated: true });
  }, [measure, desktop]);

  const onScroll = useCallback((e: any) => {
    const y = e?.nativeEvent?.contentOffset?.y ?? 0;
    let current = toc[0]?.id;
    for (const item of toc) {
      const top = offsets.current[item.id];
      if (typeof top === 'number' && top - 80 <= y) current = item.id;
    }
    if (current && current !== active) setActive(current);
  }, [toc, active]);

  // Prime section offsets after layout so scroll-spy works before the first jump.
  useEffect(() => {
    const t = setTimeout(() => { toc.forEach((i) => { void measure(i.id); }); }, 400);
    return () => clearTimeout(t);
  }, [toc, measure, width]);

  const ctx = useMemo(() => ({ register, desktop }), [register, desktop]);
  const currentLabel = toc.find((i) => i.id === active)?.label ?? toc[0]?.label ?? '';
  const bottomPad = (isWeb ? 0 : insets.bottom) + 32;

  const jump = (
    <View style={styles.jumpWrap}>
      <Pressable
        onPress={() => setJumpOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityLabel="Jump to section"
        accessibilityState={{ expanded: jumpOpen }}
        testID="legal-jump-toggle"
        style={styles.jump}
      >
        <Text style={[styles.jumpLabel, FONT_BODY]}>Jump to section</Text>
        <Text style={[styles.jumpCurrent, FONT_BODY]} numberOfLines={1}>{currentLabel}</Text>
        <Feather name={jumpOpen ? 'chevron-up' : 'chevron-down'} size={20} color={LEGAL_D3.secondary} />
      </Pressable>
      {jumpOpen ? (
        <LegalCard style={{ marginTop: 8 }} testID="legal-jump-list">
          {toc.map((item, i) => {
            const on = item.id === active;
            return (
              <Pressable
                key={item.id}
                onPress={() => { void jumpTo(item.id); }}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                testID={'legal-jump-' + item.id}
                style={[styles.jumpRow, i > 0 ? styles.rowDivider : null, on ? styles.tocRowOn : null]}
              >
                {item.num ? <Text style={[styles.tocNum, FONT_BODY, on ? { color: LEGAL_D3.link } : null]}>{item.num}</Text> : null}
                <Text style={[styles.tocText, FONT_BODY, on ? styles.tocTextOn : null]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </LegalCard>
      ) : null}
    </View>
  );

  const header = hideHeader ? null : (
    <DocHeader title={title} date={date} eyebrow={eyebrow} subtitle={subtitle} desktop={desktop} inCard={!desktop} />
  );

  return (
    <LegalCtx.Provider value={ctx}>
      <View style={styles.screen} testID={'legal-d3-' + doc}>
        {isWeb ? <WebTopBar desktop={desktop} /> : null}
        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: bottomPad }}
          onScroll={onScroll}
          scrollEventThrottle={32}
          testID="legal-scroll"
        >
          <View ref={contentRef} collapsable={false} style={desktop ? styles.column : styles.mobileColumn}>
            <View style={desktop ? styles.suiteRowDesktop : styles.suiteRowMobile}>
              <LegalSuiteSwitcher active={doc} />
            </View>
            {!desktop ? jump : null}
            {desktop ? (
              <>
                <LegalCard style={{ marginBottom: 24 }} testID="legal-doc-header">{header}</LegalCard>
                <View style={styles.cols}>
                  <View style={styles.rail}>
                    <LegalCard innerStyle={{ paddingVertical: 14, paddingHorizontal: 12 }} testID="legal-toc-rail">
                      <Text style={[styles.railTitle, FONT_DISPLAY]}>{tocLabel}</Text>
                      {toc.map((item) => {
                        const on = item.id === active;
                        return (
                          <Pressable
                            key={item.id}
                            onPress={() => { void jumpTo(item.id); }}
                            accessibilityRole="link"
                            {...(on ? ({ 'aria-current': 'location' } as any) : {})}
                            testID={'legal-toc-' + item.id}
                            style={[styles.tocRow, on ? styles.tocRowOn : null]}
                          >
                            <View style={[styles.tocBar, on ? { backgroundColor: LEGAL_D3.coral } : null]} />
                            {item.num ? <Text style={[styles.tocNum, FONT_BODY, on ? { color: LEGAL_D3.link } : null]}>{item.num}</Text> : null}
                            <Text style={[styles.tocText, FONT_BODY, on ? styles.tocTextOn : null]}>{item.label}</Text>
                          </Pressable>
                        );
                      })}
                    </LegalCard>
                  </View>
                  <View style={styles.read}>
                    <LegalCard innerStyle={styles.readingDesktop} testID="legal-reading-card">{children}</LegalCard>
                  </View>
                </View>
              </>
            ) : (
              <View style={styles.mobileBody}>
                <LegalCard testID="legal-reading-card">
                  {header}
                  <View style={styles.readingMobile}>{children}</View>
                </LegalCard>
              </View>
            )}
          </View>
        </ScrollView>
      </View>
    </LegalCtx.Provider>
  );
}

/** Section heading (h2). Optional coral number badge with ink text (native numbered sections). */
export function LegalH2({ children, num }: { children: React.ReactNode; num?: string }) {
  const { desktop } = useContext(LegalCtx);
  return (
    <View style={styles.h2Row}>
      {num ? (
        <View style={styles.numBadge}><Text style={[styles.numText, FONT_BODY]}>{num}</Text></View>
      ) : null}
      <Text accessibilityRole="header" style={[styles.h2, FONT_DISPLAY, desktop ? null : { fontSize: 20, lineHeight: 28 }]}>{children}</Text>
    </View>
  );
}

export function LegalH3({ children }: { children: React.ReactNode }) {
  return <Text accessibilityRole="header" style={[styles.h3, FONT_DISPLAY]}>{children}</Text>;
}

export function LegalP({ children, bold, style }: { children: React.ReactNode; bold?: boolean; style?: any }) {
  return <Text style={[styles.p, FONT_BODY, bold ? styles.pBold : null, style]}>{children}</Text>;
}

export function LegalBullet({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.bullet}>
      <View style={styles.bulletDot} />
      <Text style={[styles.bulletText, FONT_BODY]}>{children}</Text>
    </View>
  );
}

export function LegalCallout({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.callout}>
      <Text style={[styles.calloutText, FONT_BODY]}>{children}</Text>
    </View>
  );
}

export function LegalSubLabel({ children }: { children: React.ReactNode }) {
  return <Text style={[styles.subLabel, FONT_BODY]}>{children}</Text>;
}

/** Deep-coral underlined mailto for an email address inside legal text (visible text unchanged). */
export function LegalMail({ email }: { email: string }) {
  return (
    <Text
      accessibilityRole="link"
      onPress={() => { Linking.openURL('mailto:' + email).catch(() => {}); }}
      style={styles.mail}
    >
      {email}
    </Text>
  );
}

const EMAIL_RE = /([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,})/g;

/** Renders a verbatim legal paragraph, turning email addresses into deep-coral mailto links with the same visible text. */
export function LegalRichText({ text, bold, style }: { text: string; bold?: boolean; style?: any }) {
  const parts = text.split(EMAIL_RE);
  return (
    <Text style={[styles.p, FONT_BODY, bold ? styles.pBold : null, style]}>
      {parts.map((part, i) => (i % 2 === 1 ? <LegalMail key={i} email={part} /> : part))}
    </Text>
  );
}

export function LegalDocLinks({ children }: { children: React.ReactNode }) {
  return <View style={styles.docLinks}>{children}</View>;
}

export function LegalDocLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" style={styles.docLink} testID="legal-doc-link">
      <Text style={[styles.docLinkText, FONT_BODY]}>{label}</Text>
    </Pressable>
  );
}

export function LegalContactCard({ label, name, email, testID }: { label?: string; name?: string; email: string; testID?: string }) {
  return (
    <Pressable
      onPress={() => { Linking.openURL('mailto:' + email).catch(() => {}); }}
      accessibilityRole="link"
      accessibilityLabel={(label ?? name ?? '') + ' ' + email}
      style={styles.contact}
      testID={testID ?? 'legal-contact-card'}
    >
      <View style={styles.contactIcon}><Feather name="mail" size={22} color={LEGAL_D3.ink} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        {label ? <Text style={[styles.contactLabel, FONT_BODY]}>{label}</Text> : null}
        {name ? <Text style={[styles.contactName, FONT_BODY]}>{name}</Text> : null}
        <Text style={[styles.contactEmail, FONT_BODY]}>{email}</Text>
      </View>
    </Pressable>
  );
}

export function LegalFooter({ children }: { children: React.ReactNode }) {
  return <Text style={[styles.footer, FONT_BODY]}>{children}</Text>;
}

export const legalD3Styles = StyleSheet.create({
  section: { paddingVertical: 26, borderBottomWidth: 1, borderBottomColor: LEGAL_D3.hairline },
  sectionLast: { borderBottomWidth: 0 },
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: LEGAL_D3.canvas },
  cardOuter: { borderRadius: 16, overflow: 'visible', backgroundColor: 'transparent', ...CARD_SHADOW },
  cardInner: { borderRadius: 16, overflow: 'hidden', backgroundColor: LEGAL_D3.card, borderWidth: 1, borderColor: LEGAL_D3.hairline },
  topBar: { backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: LEGAL_D3.hairline, justifyContent: 'center' },
  topBarIn: { width: '100%', flexDirection: 'row', alignItems: 'center' },
  logoBtn: { minHeight: 44, justifyContent: 'center', ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}) },
  column: { width: '100%', maxWidth: 1120, alignSelf: 'center', marginHorizontal: 'auto' } as any,
  mobileColumn: { width: '100%' },
  suite: { flexDirection: 'row', gap: 4, padding: 4, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LEGAL_D3.hairline, borderRadius: 999, alignSelf: 'flex-start' },
  suitePill: { minHeight: 44, paddingHorizontal: 20, borderRadius: 999, alignItems: 'center', justifyContent: 'center', flexGrow: 1, flexShrink: 1, ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}) },
  suitePillOn: { backgroundColor: LEGAL_D3.coral },
  suiteText: { fontSize: 15, fontWeight: '700', color: LEGAL_D3.secondary, textAlign: 'center' },
  suiteTextOn: { color: LEGAL_D3.ink },
  suiteRowDesktop: { paddingTop: 28, paddingBottom: 16 },
  suiteRowMobile: { paddingTop: 12, paddingHorizontal: 12 },
  jumpWrap: { paddingTop: 10, paddingHorizontal: 12 },
  jump: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 14, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LEGAL_D3.hairline },
  jumpLabel: { fontSize: 15, fontWeight: '600', color: LEGAL_D3.muted },
  jumpCurrent: { flex: 1, fontSize: 15, fontWeight: '700', color: LEGAL_D3.ink },
  jumpRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingVertical: 8, paddingHorizontal: 14 },
  rowDivider: { borderTopWidth: 1, borderTopColor: LEGAL_D3.hairline },
  docHead: { flexDirection: 'row', alignItems: 'center' },
  docHeadDesktop: { paddingVertical: 28, paddingHorizontal: 32, gap: 20 },
  docHeadMobile: { paddingVertical: 18, paddingHorizontal: 18, gap: 14 },
  docHeadInCard: { borderBottomWidth: 1, borderBottomColor: LEGAL_D3.hairline },
  mark: { width: 6, borderRadius: 3, backgroundColor: LEGAL_D3.coral },
  eyebrow: { fontSize: 14, fontWeight: '700', letterSpacing: 1.2, color: LEGAL_D3.link, marginBottom: 6 },
  h1: { color: LEGAL_D3.ink, fontWeight: '800', letterSpacing: -0.6 },
  h1Desktop: { fontSize: 36, lineHeight: 42 },
  h1Mobile: { fontSize: 26, lineHeight: 32 },
  subtitle: { marginTop: 10, fontSize: 16, lineHeight: 26, color: LEGAL_D3.body },
  dateBadge: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', minHeight: 36, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, backgroundColor: LEGAL_D3.canvas, borderWidth: 1, borderColor: LEGAL_D3.hairline, marginTop: 10 },
  dateText: { fontSize: 14, fontWeight: '600', color: LEGAL_D3.secondary, flexShrink: 1 },
  cols: { flexDirection: 'row', gap: 24, alignItems: 'flex-start', paddingBottom: 48 },
  rail: { width: 272, ...(Platform.OS === 'web' ? ({ position: 'sticky', top: 24 } as any) : {}) },
  railTitle: { fontSize: 14, fontWeight: '800', letterSpacing: 0.8, color: LEGAL_D3.muted, paddingHorizontal: 12, paddingBottom: 8, textTransform: 'uppercase' },
  tocRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, gap: 8, ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}) },
  tocRowOn: { backgroundColor: LEGAL_D3.activeRow },
  tocBar: { width: 3, alignSelf: 'stretch', borderRadius: 2, backgroundColor: 'transparent' },
  tocNum: { fontSize: 14, fontWeight: '700', color: LEGAL_D3.muted, minWidth: 20 },
  tocText: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: '600', color: LEGAL_D3.secondary },
  tocTextOn: { color: LEGAL_D3.ink },
  read: { flex: 1, minWidth: 0, maxWidth: 824 },
  readingDesktop: { paddingTop: 12, paddingBottom: 36, paddingHorizontal: 40 },
  mobileBody: { paddingTop: 12, paddingHorizontal: 12 },
  readingMobile: { paddingTop: 2, paddingBottom: 22, paddingHorizontal: 18 },
  h2Row: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 },
  h2: { flex: 1, fontSize: 22, lineHeight: 30, fontWeight: '800', letterSpacing: -0.3, color: LEGAL_D3.ink },
  numBadge: { minWidth: 36, height: 32, paddingHorizontal: 8, borderRadius: 8, backgroundColor: LEGAL_D3.coral, alignItems: 'center', justifyContent: 'center' },
  numText: { fontSize: 15, fontWeight: '800', color: LEGAL_D3.ink },
  h3: { fontSize: 17, lineHeight: 24, fontWeight: '700', color: LEGAL_D3.ink, marginTop: 18, marginBottom: 4 },
  p: { fontSize: 16, lineHeight: 27, color: LEGAL_D3.body, marginTop: 10, maxWidth: 720 },
  pBold: { fontWeight: '600', color: LEGAL_D3.ink },
  bullet: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 4, maxWidth: 720 },
  bulletDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: LEGAL_D3.coral, marginTop: 10, marginLeft: 4, marginRight: 11 },
  bulletText: { flex: 1, fontSize: 16, lineHeight: 27, color: LEGAL_D3.body },
  callout: { marginTop: 14, backgroundColor: LEGAL_D3.calloutBg, borderWidth: 1, borderColor: 'rgba(255,176,0,0.55)', borderLeftWidth: 4, borderLeftColor: LEGAL_D3.calloutBorder, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 18, maxWidth: 720 },
  calloutText: { fontSize: 16, lineHeight: 27, color: LEGAL_D3.ink },
  subLabel: { fontSize: 16, lineHeight: 24, fontWeight: '700', color: LEGAL_D3.ink, marginTop: 16 },
  mail: { color: LEGAL_D3.link, textDecorationLine: 'underline' },
  docLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: 20, paddingTop: 14, marginTop: 8, borderTopWidth: 1, borderTopColor: LEGAL_D3.hairline },
  docLink: { minHeight: 44, justifyContent: 'center' },
  docLinkText: { fontSize: 16, fontWeight: '700', color: LEGAL_D3.link, textDecorationLine: 'underline' },
  contact: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 16, paddingVertical: 14, paddingHorizontal: 18, borderRadius: 12, backgroundColor: LEGAL_D3.inset, borderWidth: 1, borderColor: LEGAL_D3.hairline, minHeight: 64, maxWidth: 720 },
  contactIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: LEGAL_D3.coral, alignItems: 'center', justifyContent: 'center' },
  contactLabel: { fontSize: 14, color: LEGAL_D3.muted, fontWeight: '600' },
  contactName: { fontSize: 16, color: LEGAL_D3.ink, fontWeight: '700' },
  contactEmail: { fontSize: 16, color: LEGAL_D3.link, fontWeight: '700', marginTop: 2 },
  footer: { paddingTop: 18, fontSize: 14, color: LEGAL_D3.muted },
});
