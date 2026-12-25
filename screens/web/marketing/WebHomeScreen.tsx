import React from 'react';
import { View, Text, Platform, StyleSheet, useWindowDimensions } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MarketingShell, M, Section, Eyebrow, H1, H2, Lead, Btn, Grid, CTABanner } from './_shell';
import { PiBadge, PI_POWERED_LABEL } from '../../../components/ui/PiBadge';
import { ListingTypeTag, SubwayBullets, AttributeChips } from '../../../components/ui/DirectionACard';

const FONT_DISPLAY = Platform.OS === 'web' ? ({ fontFamily: "'Archivo', system-ui, sans-serif" } as any) : {};
const FONT_BODY = Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any) : {};
const FONT_MONO = Platform.OS === 'web' ? ({ fontFamily: "'JetBrains Mono', ui-monospace, monospace", fontVariantNumeric: 'tabular-nums' } as any) : {};

export default function WebHomeScreen() {
  if (Platform.OS !== 'web') return null;
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const isWide = width >= 960;
  const go = (k: string) => { try { navigation.navigate(k); } catch {} };

  const steps = [
    { num: '01', title: 'PROFILE', body: 'Set budget, neighborhoods, move-in date, and lifestyle.' },
    { num: '02', title: 'DISCOVER', body: 'Browse roommates and rooms in one hub. Save what fits.' },
    { num: '03', title: 'TALK', body: 'Match, then message. Messaging hosts is free.' },
  ];

  return (
    <MarketingShell>
      {/* Hero — Transit Grid (Board 02) */}
      <View style={s.heroSection}>
        <View style={[s.heroWrap, { flexDirection: isWide ? 'row' : 'column' }]}>
          <View style={{ flex: 1.1, gap: 16 }}>
            <Eyebrow>NYC ONLY · 18+ · BETA</Eyebrow>
            <H1 style={{ fontSize: isWide ? 54 : 38, lineHeight: isWide ? 54 : 40 }}>
              Find your{'\n'}people.{'\n'}Find your{'\n'}block.
            </H1>
            <Lead style={{ maxWidth: 460 }}>
              Roommate matching and shared rooms across New York City. Clear listing facts, subway commute times, and free messaging with hosts.
            </Lead>
            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
              <Btn label="Find roommates" size="lg" onPress={() => go('WebSignUp')} />
              <Btn label="List a room" size="lg" variant="outline" onPress={() => go('WebSignUp')} />
            </View>
          </View>

          {/* Right Preview Panel — Explicitly labeled EXAMPLE */}
          <View style={[s.previewPanel, { flex: 1 }]}>
            <View style={s.previewHeader}>
              <Text style={s.previewLabel}>PREVIEW · EXAMPLE DATA</Text>
              <Text style={s.previewLabel}>NO COUNTS OR RATINGS</Text>
            </View>
            <View style={[s.previewCards, { flexDirection: width >= 540 ? 'row' : 'column' }]}>
              <View style={s.exCard}>
                <View style={s.exTop}>
                  <ListingTypeTag label="ROOMMATE · EXAMPLE" />
                  <Text style={s.exNeigh}>BED-STUY</Text>
                </View>
                <View style={s.exPhoto}>
                  <Text style={s.exPhotoText}>PHOTO</Text>
                </View>
                <View style={s.exBody}>
                  <Text style={s.exTitle}>First name</Text>
                  <Text style={s.exMeta}>BUDGET $1,200–$1,500/MO</Text>
                  <SubwayBullets lines={['A', 'C', 'G']} commuteText="28 MIN MIDTOWN" />
                  <AttributeChips items={['EARLY RISER', 'QUIET']} />
                </View>
              </View>

              <View style={s.exCard}>
                <View style={s.exTop}>
                  <ListingTypeTag label="ROOM IN SHARED APT" />
                </View>
                <View style={s.exPhoto}>
                  <Text style={s.exPhotoText}>ROOM PHOTO</Text>
                </View>
                <View style={s.exBody}>
                  <Text style={s.exRent}>$1,450<Text style={s.exMo}>/mo</Text></Text>
                  <Text style={s.exMeta}>BUSHWICK · MOVE-IN [DATE]</Text>
                  <SubwayBullets lines={['L', 'M']} commuteText="24 MIN MIDTOWN" />
                  <AttributeChips items={['LAUNDRY', 'ELEVATOR']} />
                </View>
              </View>
            </View>
            <View style={s.previewFooter}>
              <SubwayBullets lines={['1', '4', 'A', 'B', 'G', 'L', 'N', 'J']} commuteText="COMMUTE IN MINUTES" />
            </View>
          </View>
        </View>
      </View>

      {/* 3-Step Horizontal Rail */}
      <Section bg={M.bg} pad={40}>
        <Grid cols={3} gap={16}>
          {steps.map((st) => (
            <View key={st.num} style={s.stepBox}>
              <Text style={s.stepNum}>{st.num} · {st.title}</Text>
              <Text style={s.stepBody}>{st.body}</Text>
            </View>
          ))}
        </Grid>
      </Section>

      {/* Pricing Summary — Beta Paywall OFF */}
      <Section bg={M.bg2} pad={48}>
        <View style={s.pricingHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <H2>Pricing</H2>
            <View style={s.betaTag}>
              <Text style={s.betaTagText}>BETA: PAYWALL & BOOSTS OFF</Text>
            </View>
          </View>
          <Text style={s.pricingSub}>Plans are flat monthly fees. Not per match, lease, or placement.</Text>
        </View>
        <Grid cols={3} gap={12}>
          <View style={s.priceCard}>
            <View style={s.priceTop}>
              <Text style={s.priceName}>FREE</Text>
              <Text style={s.priceVal}>$0</Text>
            </View>
            <Text style={s.priceDesc}>Core profile, Discover, match, and free messaging with hosts.</Text>
          </View>
          <View style={s.priceCard}>
            <View style={s.priceTop}>
              <Text style={s.priceName}>PLUS</Text>
              <Text style={s.priceVal}>$14.99<Text style={s.priceMo}>/mo</Text></Text>
            </View>
            <Text style={s.priceDesc}>Optional upgrade. Not for sale during beta.</Text>
          </View>
          <View style={s.priceCard}>
            <View style={s.priceTop}>
              <Text style={s.priceName}>ELITE</Text>
              <Text style={s.priceVal}>$29.99<Text style={s.priceMo}>/mo</Text></Text>
            </View>
            <Text style={s.priceDesc}>Optional upgrade. Not for sale during beta.</Text>
          </View>
        </Grid>
      </Section>

      {/* Flat Amber Pi Section */}
      <Section bg={M.bg} pad={40}>
        <View style={s.piStrip}>
          <PiBadge size={40} mode="light" />
          <View style={{ flex: 1, minWidth: 200 }}>
            <Text style={s.piLabel}>{PI_POWERED_LABEL}</Text>
            <Text style={s.piBody}>
              Ask Pi about a listing or inspect why a roommate ranked higher. Pi chat learning is off by default and strictly opt-in.
            </Text>
          </View>
          <Btn label="See how it works" variant="outline" onPress={() => go('WebHowItWorks')} />
        </View>
      </Section>

      <CTABanner
        title="Ready to search NYC?"
        sub="Create a free account. Browse rooms and roommates with zero placement fees."
        ctaLabel="Get started"
        onPress={() => go('WebSignUp')}
      />
    </MarketingShell>
  );
}

const s = StyleSheet.create({
  heroSection: {
    backgroundColor: M.bg2,
    borderBottomWidth: 1,
    borderBottomColor: M.ink,
    paddingVertical: 48,
  },
  heroWrap: {
    width: '100%',
    maxWidth: 1200,
    marginHorizontal: 'auto' as any,
    paddingHorizontal: 20,
    gap: 32,
    alignItems: 'center',
  },
  previewPanel: {
    width: '100%',
    backgroundColor: M.bg,
    borderWidth: 1,
    borderColor: M.ink,
    padding: 14,
    gap: 12,
  },
  previewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    borderBottomWidth: 1,
    borderBottomColor: M.ink,
    paddingBottom: 8,
  },
  previewLabel: { fontSize: 10.5, fontWeight: '700', letterSpacing: 0.6, color: M.ink2, ...FONT_MONO },
  previewCards: { gap: 10 },
  exCard: { flex: 1, borderWidth: 1, borderColor: M.ink, backgroundColor: M.bg },
  exTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 8,
    borderBottomWidth: 1,
    borderBottomColor: M.ink,
    gap: 4,
  },
  exNeigh: { fontSize: 10, fontWeight: '700', color: M.ink2, ...FONT_MONO },
  exPhoto: {
    height: 86,
    backgroundColor: M.bg3,
    borderBottomWidth: 1,
    borderBottomColor: M.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exPhotoText: { fontSize: 10.5, fontWeight: '700', letterSpacing: 0.8, color: M.ink2, ...FONT_MONO },
  exBody: { padding: 10, gap: 6 },
  exTitle: { fontSize: 16, fontWeight: '800', color: M.ink, ...FONT_DISPLAY },
  exRent: { fontSize: 20, fontWeight: '800', color: M.ink, ...FONT_DISPLAY },
  exMo: { fontSize: 12, fontWeight: '500', color: M.ink2, ...FONT_MONO },
  exMeta: { fontSize: 10.5, fontWeight: '500', color: M.ink2, letterSpacing: 0.4, ...FONT_MONO },
  previewFooter: { borderTopWidth: 1, borderTopColor: M.ink, paddingTop: 10 },
  stepBox: { borderWidth: 1, borderColor: M.ink, padding: 18, backgroundColor: M.bg },
  stepNum: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, color: M.ink, marginBottom: 6, ...FONT_MONO },
  stepBody: { fontSize: 14, color: M.ink2, lineHeight: 21, ...FONT_BODY },
  pricingHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 18,
  },
  betaTag: {
    backgroundColor: M.amber,
    borderWidth: 1,
    borderColor: M.ink,
    borderRadius: 2,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  betaTagText: { fontSize: 10.5, fontWeight: '700', letterSpacing: 0.6, color: M.ink, ...FONT_MONO },
  pricingSub: { fontSize: 13, color: M.ink2, ...FONT_BODY },
  priceCard: { borderWidth: 1, borderColor: M.ink, backgroundColor: M.bg, padding: 16, gap: 8 },
  priceTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  priceName: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, color: M.ink, ...FONT_MONO },
  priceVal: { fontSize: 22, fontWeight: '800', color: M.ink, ...FONT_DISPLAY },
  priceMo: { fontSize: 12, fontWeight: '500', color: M.ink2, ...FONT_MONO },
  priceDesc: { fontSize: 13.5, color: M.ink2, lineHeight: 20, ...FONT_BODY },
  piStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 16,
    borderWidth: 1,
    borderColor: M.ink,
    backgroundColor: M.amberTint,
    padding: 18,
  },
  piLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8, color: M.amberText, marginBottom: 4, ...FONT_MONO },
  piBody: { fontSize: 14, color: M.ink, lineHeight: 21, ...FONT_BODY },
});
