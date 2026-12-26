import React from 'react';
import { View, Text, Platform, StyleSheet, useWindowDimensions } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MarketingShell, M, Btn } from './_shell';
import { ListingTypeTag, SubwayBullets, AttributeChips, SaveBookmarkButton } from '../../../components/ui/DirectionACard';
import { getRhomeColors, rhomeTokens } from '../../../theme/rhomeTokens';

const FONT_DISPLAY = Platform.OS === 'web' ? ({ fontFamily: "'Archivo', system-ui, sans-serif" } as any) : {};
const FONT_BODY = Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any) : {};
const FONT_MONO = Platform.OS === 'web' ? ({ fontFamily: "'JetBrains Mono', ui-monospace, monospace", fontVariantNumeric: 'tabular-nums' } as any) : {};
const LIGHT = getRhomeColors('light');

export default function WebHomeScreen() {
  if (Platform.OS !== 'web') return null;
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const isWide = width >= 960;
  const isMid = width >= 720;
  const go = (k: string) => { try { navigation.navigate(k); } catch {} };
  const posterSize = isWide ? rhomeTokens.layout.displayPoster : width >= 480 ? 56 : 44;
  const posterLh = isWide ? Math.round(rhomeTokens.layout.displayPoster * rhomeTokens.layout.displayPosterLineHeight) : Math.round(posterSize * 0.92);

  const steps = [
    { num: '01', title: 'PROFILE', body: 'Set your budget, neighborhoods, move-in date, and lifestyle.' },
    { num: '02', title: 'DISCOVER', body: 'Browse roommates and rooms in one hub. Save what fits.' },
    { num: '03', title: 'TALK', body: 'Match, then message. Messaging hosts is free.' },
  ];

  return (
    <MarketingShell>
      <View style={s.heroSection}>
        <View style={[s.heroWrap, { flexDirection: isWide ? 'row' : 'column' }]}>
          <View style={{ flex: 1.05, gap: 14, minWidth: 0 }}>
            <Text style={[s.poster, { fontSize: posterSize, lineHeight: posterLh, letterSpacing: isWide ? -2.4 : -1.2 }]}>
              FIND YOUR{'\n'}PEOPLE.{'\n'}FIND YOUR{'\n'}
              <Text style={{ color: LIGHT.coralText }}>BLOCK.</Text>
            </Text>
            <Text style={s.lead}>
              Roommate matching and shared rooms across New York City. Clear listing facts, subway commute times, and free messaging with hosts.
            </Text>
            <View style={{ flexDirection: isMid ? 'row' : 'column', gap: 10, marginTop: 4 }}>
              <Btn label="Find roommates" size="lg" onPress={() => go('WebSignUp')} />
              <Btn label="List a room" size="lg" variant="outline" onPress={() => go('WebSignUp')} />
            </View>
          </View>

          <View style={[s.previewGrid, { flexDirection: isMid ? 'row' : 'column', flex: isMid ? 1.15 : undefined, width: '100%' }]}>
            <View style={[s.exCard, !isMid && s.exCardStack]}>
              <View style={s.exTop}>
                <ListingTypeTag label="ROOMMATE · EXAMPLE" />
                <Text style={s.exNeigh}>BED-STUY</Text>
              </View>
              <View style={s.exPhoto}>
                <SaveBookmarkButton saved={false} onPress={() => go('WebSignUp')} label="Save example roommate" />
                <Text style={s.exPhotoText}>EXAMPLE PHOTO</Text>
              </View>
              <View style={s.exBody}>
                <Text style={s.exTitle}>First name</Text>
                <Text style={s.exMeta}>$1,200–$1,500/MO · BED-STUY · BUSHWICK</Text>
                <SubwayBullets lines={['A', 'C', 'G']} commuteText="28 MIN TO MIDTOWN" />
                <AttributeChips items={['EARLY RISER', 'NO PETS', 'QUIET']} />
              </View>
            </View>

            <View style={[s.exCard, !isMid && s.exCardStack, isMid ? null : { borderRightWidth: 0 }]}>
              <View style={s.exTop}>
                <ListingTypeTag label="ROOM IN SHARED APT" />
                <Text style={s.exHost}>HOST LIVES HERE</Text>
              </View>
              <View style={s.exPhoto}>
                <SaveBookmarkButton saved onPress={() => go('WebSignUp')} label="Saved example room" />
                <Text style={s.exPhotoText}>EXAMPLE PHOTO</Text>
              </View>
              <View style={s.exBody}>
                <View style={s.priceRow}>
                  <Text style={s.exRent}>$1,450<Text style={s.exMo}>/MO</Text></Text>
                  <Text style={s.exNeigh}>BUSHWICK</Text>
                </View>
                <Text style={s.exMeta}>PRIVATE ROOM · SHARED BATH · MOVE-IN JAN 15</Text>
                <SubwayBullets lines={['L', 'M']} commuteText="31 MIN TO MIDTOWN" />
                <AttributeChips items={['LAUNDRY', 'ELEVATOR', 'FURNISHED']} />
              </View>
            </View>
          </View>
        </View>

        <View style={s.subwayRail}>
          <SubwayBullets lines={['1', '4', 'A', 'C', 'G', 'L', 'N']} commuteText="COMMUTE IN MINUTES" />
        </View>
      </View>

      <View style={s.howBand}>
        <View style={s.bandHead}>
          <Text style={s.howTitle}>HOW IT WORKS</Text>
          <Text style={s.howKicker}>STEP BY STEP · NYC</Text>
        </View>
        <View style={[s.howGrid, { flexDirection: isWide ? 'row' : 'column' }]}>
          {steps.map((st, i) => (
            <View key={st.num} style={[s.howCell, isWide && i < steps.length - 1 ? s.howCellRule : null]}>
              <Text style={s.howNum}>{st.num}</Text>
              <Text style={s.howStep}>{st.title}</Text>
              <Text style={s.howBody}>{st.body}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={s.priceBand}>
        <View style={s.bandHead}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Text style={s.priceTitle}>PRICING</Text>
            <View style={s.betaTag}>
              <Text style={s.betaTagText}>BETA: PAYWALL & BOOSTS OFF</Text>
            </View>
          </View>
          <Text style={s.priceNote}>Plans are flat monthly fees. Not per match, lease, or placement.</Text>
        </View>
        <View style={[s.priceGrid, { flexDirection: isWide ? 'row' : 'column' }]}>
          {[
            { name: 'FREE', price: '$0' },
            { name: 'PLUS', price: '$14.99' },
            { name: 'ELITE', price: '$29.99' },
          ].map((plan, i) => (
            <View key={plan.name} style={[s.priceCell, isWide && i > 0 ? s.priceCellRule : null]}>
              <Text style={s.priceName}>{plan.name}</Text>
              <Text style={s.priceVal}>{plan.price}{plan.price !== '$0' ? <Text style={s.priceMo}>/MO</Text> : null}</Text>
              <Text style={s.priceFee}>Flat monthly fee.</Text>
            </View>
          ))}
        </View>
      </View>
    </MarketingShell>
  );
}

const s = StyleSheet.create({
  heroSection: {
    backgroundColor: M.bg2,
    borderBottomWidth: 1,
    borderBottomColor: M.ink,
    paddingTop: rhomeTokens.layout.heroPadY,
    paddingBottom: 12,
  },
  heroWrap: {
    width: '100%',
    maxWidth: 1200,
    marginHorizontal: 'auto' as any,
    paddingHorizontal: 20,
    gap: 20,
    alignItems: 'stretch',
  },
  poster: {
    fontWeight: '900',
    letterSpacing: -2.4,
    textTransform: 'uppercase',
    color: M.ink,
    ...FONT_DISPLAY,
  },
  lead: { fontSize: 16, lineHeight: 24, color: M.ink, maxWidth: 460, ...FONT_BODY },
  previewGrid: { gap: 0, borderWidth: 1, borderColor: M.ink, backgroundColor: M.bg },
  exCard: { flex: 1, backgroundColor: M.bg, borderRightWidth: 1, borderRightColor: M.ink },
  exCardStack: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', width: '100%', borderRightWidth: 0, borderBottomWidth: 1, borderBottomColor: M.ink },
  exTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: M.ink,
    gap: 6,
  },
  exNeigh: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5, color: M.ink, ...FONT_MONO },
  exHost: { fontSize: 10, fontWeight: '700', letterSpacing: 0.5, color: M.ink2, ...FONT_MONO },
  exPhoto: {
    height: 168,
    backgroundColor: M.bg3,
    borderBottomWidth: 1,
    borderBottomColor: M.ink,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative' as any,
  },
  exPhotoText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8, color: M.ink2, ...FONT_MONO },
  exBody: { padding: 12, gap: 8 },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  exTitle: { fontSize: 22, fontWeight: '800', color: M.ink, ...FONT_DISPLAY },
  exRent: { fontSize: 28, fontWeight: '800', color: M.ink, ...FONT_DISPLAY },
  exMo: { fontSize: 12, fontWeight: '500', color: M.ink2, ...FONT_MONO },
  exMeta: { fontSize: 11, fontWeight: '500', color: M.ink2, letterSpacing: 0.4, ...FONT_MONO },
  subwayRail: {
    width: '100%',
    maxWidth: 1200,
    marginHorizontal: 'auto' as any,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 12,
  },
  howBand: { backgroundColor: M.primary, borderBottomWidth: 1, borderBottomColor: M.ink },
  bandHead: {
    width: '100%',
    maxWidth: 1200,
    marginHorizontal: 'auto' as any,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  howTitle: { fontSize: 28, fontWeight: '900', color: M.onPrimary, letterSpacing: -0.6, ...FONT_DISPLAY },
  howKicker: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, color: M.onPrimary, ...FONT_MONO },
  howGrid: { borderTopWidth: 1, borderTopColor: M.ink },
  howCell: { flex: 1, paddingHorizontal: 20, paddingVertical: 22, gap: 6 },
  howCellRule: { borderRightWidth: 1, borderRightColor: M.ink },
  howNum: { fontSize: 64, fontWeight: '900', lineHeight: 64, color: M.onPrimary, ...FONT_DISPLAY },
  howStep: { fontSize: 20, fontWeight: '800', color: M.onPrimary, letterSpacing: 0.4, ...FONT_DISPLAY },
  howBody: { fontSize: 14, lineHeight: 21, color: M.onPrimary, ...FONT_BODY },
  priceBand: { backgroundColor: M.inkBand, borderBottomWidth: 1, borderBottomColor: M.ink },
  priceTitle: { fontSize: 28, fontWeight: '900', color: M.onInk, letterSpacing: -0.6, ...FONT_DISPLAY },
  priceNote: { fontSize: 12, color: M.onInkMuted, ...FONT_MONO },
  betaTag: {
    backgroundColor: M.amber,
    borderWidth: 1,
    borderColor: M.amber,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  betaTagText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.6, color: M.ink, ...FONT_MONO },
  priceGrid: { borderTopWidth: 1, borderTopColor: M.onInk, marginHorizontal: 20, marginBottom: 24, borderWidth: 1, borderColor: M.onInk },
  priceCell: { flex: 1, padding: 20, gap: 6, backgroundColor: LIGHT.inkBand2 },
  priceCellRule: { borderLeftWidth: 1, borderLeftColor: M.onInk },
  priceName: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, color: M.onInk, ...FONT_MONO },
  priceVal: { fontSize: 36, fontWeight: '800', color: M.onInk, ...FONT_DISPLAY },
  priceMo: { fontSize: 13, fontWeight: '500', color: M.onInkMuted, ...FONT_MONO },
  priceFee: { fontSize: 13, color: M.onInkMuted, ...FONT_BODY },
});
