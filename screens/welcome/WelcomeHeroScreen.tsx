import React, { useMemo } from 'react';
import {
  View, Text, Image, Pressable, ScrollView, FlatList, StyleSheet, Platform, StatusBar, useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { heroCardWidth } from '../../utils/heroH1';

// Option H1 card-first marketplace hero (Designer lock, Dec 27 2026) — native iOS + Android pre-auth welcome.
// Shown ahead of Login in the signed-out native stack. Native has no guest Discover yet, so "Start browsing" and the
// neighborhood chips open Login (spec §7.5); "List a room" opens Login straight into the sign-up flow.
const logoOnLight = require('../../assets/web/rhome-logo-onlight.png');
const listingPhoto = require('../../assets/web/home/listing2_1.jpg');
const roommatePhoto = require('../../assets/web/home/renter2_1.jpg');
const roomPhoto = require('../../assets/web/home/williamsburg-living.jpg');

export { heroCardWidth };
export const HERO_H1_HEADLINE = 'Find your NYC room or roommate — direct.';
export const HERO_H1_SUBHEAD = 'Browse rooms, whole apartments, and roommates with no broker fees. Free to start for hosts and renters.';
export const HERO_H1_NEIGHBORHOODS = ['Williamsburg', 'Astoria', 'Crown Heights', 'East Village', 'Bed-Stuy'];

const IS_ANDROID = Platform.OS === 'android';
const MIN_TAP = IS_ANDROID ? 48 : 44;
const GAP = 12;
const INSET = 20;
const PEEK = 96;

type Card =
  | { kind: 'listing'; key: string; photo: any; unit: string; count: string; price: string; hood: string; title: string; meta: string; perPerson?: string; lines: { label: string; color: string }[]; transit: string; pi: string }
  | { kind: 'roommate'; key: string; photo: any };

const CARDS: Card[] = [
  { kind: 'listing', key: 'a1', photo: listingPhoto, unit: 'Whole unit', count: '1/4', price: '$3,100', hood: 'Williamsburg', title: 'Sunny 2BR Loft Near Bedford L', meta: '2BR · 2BA · ', perPerson: '~$1,550/person', lines: [{ label: 'G', color: '#6CBE45' }, { label: 'L', color: '#A7A9AC' }], transit: 'Bedford Ave · 4 min walk', pi: 'Pi fit · Budget & commute' },
  { kind: 'roommate', key: 'r1', photo: roommatePhoto },
  { kind: 'listing', key: 'a2', photo: roomPhoto, unit: 'Private room', count: '1/4', price: '$1,650', hood: 'Williamsburg', title: 'Sunlit Room in a Shared Loft', meta: 'Private room · Move-in Jan 15', lines: [{ label: 'L', color: '#A7A9AC' }], transit: 'Bedford Ave · 3 min walk', pi: 'Fits your budget & commute' },
];

function CardShell({ width, children }: { width: number; children: React.ReactNode }) {
  // Android: outer wrapper keeps elevation visible; inner view clips the photo to the rounded corners.
  return (
    <View style={[s.cardOuter, { width }]}>
      <View style={s.cardInner}>{children}</View>
    </View>
  );
}

function PiStrip({ text }: { text: string }) {
  return (
    <View style={s.pi}>
      <View style={s.pim}><Text style={s.pimText}>π</Text></View>
      <Text style={s.piText} numberOfLines={1}>{text}</Text>
    </View>
  );
}

function HeroCard({ card, width }: { card: Card; width: number }) {
  if (card.kind === 'roommate') {
    return (
      <CardShell width={width}>
        <View style={s.ph}>
          <Image source={card.photo} style={s.phImg} resizeMode="cover" accessibilityLabel="Sample roommate profile photo" />
          <View style={[s.unit, s.unitRm]}><Text style={s.unitRmText}>ROOMMATE</Text></View>
          <View style={s.pibadge}>
            <View style={s.pibadgeIcon}><Text style={s.pibadgeIconText}>π</Text></View>
            <Text style={s.pibadgeText}>94% Pi Match</Text>
          </View>
        </View>
        <View style={s.cb}>
          <View style={s.pr}>
            <Text style={s.name}>Maya R.</Text>
            <Text style={s.budget}>$1,400–$1,750<Text style={s.small}>/mo</Text></Text>
          </View>
          <Text style={s.meta}>Bushwick · Move-in Jan 31</Text>
          <View style={s.chips}>
            {['Early riser', 'Very tidy', 'Quiet'].map((c) => (
              <View key={c} style={s.chip}><Text style={s.chipText}>{c}</Text></View>
            ))}
          </View>
          <View style={s.tr}>
            <View style={[s.bullet, { backgroundColor: '#FF6319' }]}><Text style={s.bulletText}>M</Text></View>
            <Text style={s.trText}>Knickerbocker Ave · 5 min</Text>
          </View>
          <PiStrip text="Similar sleep & cleanliness" />
        </View>
      </CardShell>
    );
  }
  return (
    <CardShell width={width}>
      <View style={s.ph}>
        <Image source={card.photo} style={s.phImg} resizeMode="cover" accessibilityLabel={card.hood + ' listing photo'} />
        <View style={s.unit}><Text style={s.unitText}>{card.unit}</Text></View>
        <View style={s.cnt}><Text style={s.cntText}>{card.count}</Text></View>
      </View>
      <View style={s.cb}>
        <View style={s.pr}>
          <Text style={s.price}>{card.price}<Text style={s.small}>/mo</Text></Text>
          <Text style={s.sep}>·</Text>
          <Text style={s.hood} numberOfLines={1}>{card.hood}</Text>
        </View>
        <Text style={s.ttl} numberOfLines={1}>{card.title}</Text>
        <Text style={s.meta} numberOfLines={1}>{card.meta}{card.perPerson ? <Text style={s.perPerson}>{card.perPerson}</Text> : null}</Text>
        <View style={s.tr}>
          <View style={s.bullets}>
            {card.lines.map((l) => (
              <View key={l.label} style={[s.bullet, { backgroundColor: l.color }]}><Text style={s.bulletText}>{l.label}</Text></View>
            ))}
          </View>
          <Text style={s.trText} numberOfLines={1}>{card.transit}</Text>
        </View>
        <PiStrip text={card.pi} />
      </View>
    </CardShell>
  );
}

export default function WelcomeHeroScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const cardWidth = useMemo(() => heroCardWidth(width || 390), [width]);

  const goLogin = (params?: Record<string, unknown>) => {
    try { navigation.navigate('Login', params); } catch { /* no-op */ }
  };

  return (
    <View style={[s.root, { paddingTop: insets.top }]} testID="welcome-hero-h1">
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <View style={s.top}>
        <Image source={logoOnLight} style={s.logo} resizeMode="contain" accessibilityLabel="Rhome" />
        <Pressable
          onPress={() => goLogin()}
          accessibilityRole="link"
          accessibilityLabel="Log in"
          hitSlop={8}
          android_ripple={{ color: 'rgba(17,17,17,0.08)', borderless: false }}
          style={s.login}
          testID="welcome-login"
        >
          <Text style={s.loginText}>Log in</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }} showsVerticalScrollIndicator={false}>
        <View style={s.copy}>
          <Text style={s.h1} accessibilityRole="header">{HERO_H1_HEADLINE}</Text>
          <Text style={s.sub}>{HERO_H1_SUBHEAD}</Text>
          <Pressable
            onPress={() => goLogin()}
            accessibilityRole="button"
            accessibilityLabel="Start browsing"
            android_ripple={{ color: 'rgba(17,17,17,0.12)' }}
            style={s.cta}
            testID="welcome-start-browsing"
          >
            <Text style={s.ctaText}>Start browsing →</Text>
          </Pressable>
          <Pressable
            onPress={() => goLogin({ mode: 'signup' })}
            accessibilityRole="link"
            accessibilityLabel="Have a room or apartment? List a room"
            style={s.listLink}
            testID="welcome-list-room"
          >
            <Text style={s.listLead}>Have a room or apartment? <Text style={s.listBold}>List a room →</Text></Text>
          </Pressable>
        </View>

        <FlatList
          horizontal
          data={CARDS}
          keyExtractor={(c) => c.key}
          renderItem={({ item }) => <HeroCard card={item} width={cardWidth} />}
          ItemSeparatorComponent={() => <View style={{ width: GAP }} />}
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          snapToInterval={cardWidth + GAP}
          snapToAlignment="start"
          disableIntervalMomentum
          overScrollMode="never"
          contentContainerStyle={{ paddingHorizontal: INSET, paddingTop: 4, paddingBottom: 12 }}
          style={{ marginTop: 4 }}
          testID="welcome-card-strip"
        />
        <View style={s.capRow}>
          <Text style={s.cap}>Sample NYC listings & profiles</Text>
          <Text style={s.cap}>Swipe →</Text>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.hoods} style={{ marginTop: 10 }}>
          <Text style={s.hoodLabel}>Popular</Text>
          {HERO_H1_NEIGHBORHOODS.map((h) => (
            <Pressable
              key={h}
              onPress={() => goLogin()}
              accessibilityRole="button"
              accessibilityLabel={'Browse ' + h}
              android_ripple={{ color: 'rgba(17,17,17,0.08)' }}
              style={s.nchip}
            >
              <Text style={s.nchipText}>{h}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <View style={s.trust}>
          <Text style={s.trustCheck}>✓</Text>
          <Text style={s.trustText}>Direct host messaging</Text>
          <Text style={s.trustDot}>·</Text>
          <Text style={s.trustText}>No broker fees</Text>
          <Text style={s.trustDot}>·</Text>
          <Text style={s.trustText}>Free to start</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F2F3F5' },
  top: {
    height: 60, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: 'rgba(17,17,17,0.08)',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 16, paddingRight: 8,
  },
  logo: { height: 34, width: 34 * 3.2 },
  login: { minHeight: MIN_TAP, minWidth: MIN_TAP, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  loginText: { fontSize: 15, fontWeight: '600', color: '#111111' },
  copy: { paddingHorizontal: 20, paddingTop: 16 },
  h1: { fontSize: 32, lineHeight: 37, fontWeight: '800', color: '#111111', letterSpacing: -1 },
  sub: { fontSize: 16, lineHeight: 23, color: '#3A3F45', marginTop: 8 },
  cta: {
    marginTop: 14, height: 52, minHeight: MIN_TAP, borderRadius: 14, backgroundColor: '#FF5A4A',
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  ctaText: { fontSize: 17, fontWeight: '800', color: '#111111' },
  listLink: { minHeight: MIN_TAP, alignItems: 'center', justifyContent: 'center' },
  listLead: { fontSize: 15, color: '#3A3F45' },
  listBold: { color: '#C62F28', fontWeight: '700', textDecorationLine: 'underline' },
  cardOuter: {
    borderRadius: 16, backgroundColor: '#FFFFFF',
    ...(IS_ANDROID
      ? { elevation: 3, overflow: 'visible' as const }
      : { shadowColor: '#111111', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }),
  },
  cardInner: { borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', backgroundColor: '#FFFFFF' },
  ph: { height: 150, backgroundColor: '#E4E6EB', position: 'relative' },
  phImg: { width: '100%', height: '100%' },
  unit: {
    position: 'absolute', top: 10, left: 10, height: 28, paddingHorizontal: 11, borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.94)', alignItems: 'center', justifyContent: 'center',
  },
  unitText: { fontSize: 14, fontWeight: '700', color: '#111111' },
  unitRm: { backgroundColor: '#111111' },
  unitRmText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF', letterSpacing: 0.6 },
  cnt: { position: 'absolute', right: 10, bottom: 10, backgroundColor: 'rgba(17,17,17,0.78)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  cntText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  pibadge: {
    position: 'absolute', left: 10, bottom: 10, height: 32, paddingLeft: 4, paddingRight: 11, borderRadius: 999,
    backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A', flexDirection: 'row', alignItems: 'center', gap: 6,
  },
  pibadgeIcon: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#FFE9E6', alignItems: 'center', justifyContent: 'center' },
  pibadgeIconText: { color: '#C62F28', fontWeight: '900', fontSize: 14 },
  pibadgeText: { color: '#C62F28', fontSize: 14, fontWeight: '800' },
  cb: { paddingHorizontal: 12, paddingTop: 10, paddingBottom: 12, gap: 6 },
  pr: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  price: { fontSize: 22, fontWeight: '800', color: '#111111', letterSpacing: -0.3 },
  small: { fontSize: 14, fontWeight: '600', color: '#4A4F55' },
  sep: { color: '#4A4F55', fontWeight: '700' },
  hood: { fontSize: 16, fontWeight: '600', color: '#374151', flexShrink: 1 },
  ttl: { fontSize: 15, fontWeight: '700', lineHeight: 20, color: '#111111' },
  meta: { fontSize: 14, color: '#4A4F55', fontWeight: '500' },
  perPerson: { color: '#C62F28', fontWeight: '700' },
  tr: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  trText: { fontSize: 14, color: '#374151', fontWeight: '500', flexShrink: 1 },
  bullets: { flexDirection: 'row', gap: 3 },
  bullet: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  bulletText: { fontSize: 14, fontWeight: '800', color: '#111111' },
  pi: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A',
    borderRadius: 12, paddingVertical: 5, paddingLeft: 6, paddingRight: 10, minHeight: 40,
  },
  pim: { width: 28, height: 28, borderRadius: 9, backgroundColor: '#FFE9E6', alignItems: 'center', justifyContent: 'center' },
  pimText: { fontSize: 17, fontWeight: '900', color: '#C62F28' },
  piText: { fontSize: 14, fontWeight: '700', color: '#C62F28', flexShrink: 1 },
  name: { fontSize: 19, fontWeight: '800', color: '#111111' },
  budget: { marginLeft: 'auto', fontSize: 14, fontWeight: '800', color: '#111111' },
  chips: { flexDirection: 'row', gap: 6 },
  chip: {
    height: 28, paddingHorizontal: 10, borderRadius: 999, backgroundColor: '#F2F3F5', borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.06)', alignItems: 'center', justifyContent: 'center',
  },
  chipText: { fontSize: 14, fontWeight: '600', color: '#1F2937' },
  capRow: { paddingHorizontal: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cap: { fontSize: 14, color: '#4A4F55', fontWeight: '500' },
  hoods: { paddingLeft: 20, paddingRight: 20, alignItems: 'center', gap: 8 },
  hoodLabel: { fontSize: 14, fontWeight: '700', color: '#3A3F45' },
  nchip: {
    height: MIN_TAP, minHeight: MIN_TAP, paddingHorizontal: 14, borderRadius: 999, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: 'rgba(17,17,17,0.10)', alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  nchipText: { fontSize: 14, fontWeight: '600', color: '#111111' },
  trust: { marginTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8 },
  trustCheck: { fontSize: 14, fontWeight: '800', color: '#1B7A3A' },
  trustText: { fontSize: 14, fontWeight: '600', color: '#1F2937' },
  trustDot: { fontSize: 14, color: '#4A4F55' },
});
