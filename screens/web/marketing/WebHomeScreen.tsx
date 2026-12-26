import React from 'react';
import { View, Text, Platform, StyleSheet, useWindowDimensions } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MarketingShell, M, Btn, Eyebrow } from './_shell';
import { ListingTypeTag, SaveBookmarkButton } from '../../../components/ui/DirectionACard';
import { getRhomeColors } from '../../../theme/rhomeTokens';

const FONT_DISPLAY = Platform.OS === 'web' ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any) : {};
const FONT_BODY = Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any) : {};
const LIGHT = getRhomeColors('light');
const CARD_SHADOW = Platform.OS === 'web' ? ({ boxShadow: '0 1px 4px rgba(17,17,17,0.04), 0 6px 18px rgba(17,17,17,0.05)' } as any) : {};

export default function WebHomeScreen() {
  if (Platform.OS !== 'web') return null;
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const isWide = width >= 960;
  const isMid = width >= 720;
  const go = (k: string) => { try { navigation.navigate(k); } catch {} };

  const steps = [
    { num: '1', title: 'Set your profile', body: 'Add your budget, neighborhoods, move-in date, and lifestyle.' },
    { num: '2', title: 'Browse and match', body: 'Look through rooms, whole apartments, and compatible roommates.' },
    { num: '3', title: 'Shortlist together', body: 'Save places with your group, then message hosts when you are ready.' },
  ];

  return (
    <MarketingShell>
      <View style={s.heroSection}>
        <View style={[s.heroWrap, { flexDirection: isWide ? 'row' : 'column' }]}>
          <View style={{ flex: 1.05, gap: 16, minWidth: 0 }}>
            <Eyebrow>Now in New York City</Eyebrow>
            <Text style={[s.headline, { fontSize: isWide ? 48 : width >= 480 ? 36 : 30, lineHeight: isWide ? 54 : width >= 480 ? 42 : 36 }]}>
              Find your NYC room or roommate — without the noise.
            </Text>
            <Text style={s.lead}>
              Browse real listings, match with compatible roommates, or shortlist places together with your group. Free to start for hosts and renters.
            </Text>
            <View style={{ flexDirection: isMid ? 'row' : 'column', gap: 10, marginTop: 4 }}>
              <Btn label="Start browsing" size="lg" onPress={() => go('WebSignUp')} />
              <Btn label="List a room" size="lg" variant="outline" onPress={() => go('WebSignUp')} />
            </View>
          </View>

          <View style={[s.previewGrid, { flexDirection: isMid ? 'row' : 'column', flex: isMid ? 1.15 : undefined, width: '100%' }]}>
            <View style={[s.exCard, !isMid && s.exCardStack]}>
              <View style={s.exPhoto}>
                <SaveBookmarkButton saved={false} onPress={() => go('WebSignUp')} label="Save example roommate" />
                <Text style={s.exPhotoText}>Example photo</Text>
              </View>
              <View style={s.exBody}>
                <ListingTypeTag label="Roommate · Example" />
                <Text style={s.exTitle}>First name</Text>
                <Text style={s.exMeta}>$1,200–$1,500/mo · Bed-Stuy</Text>
                <Text style={s.exMeta}>Early riser · No pets · Quiet</Text>
              </View>
            </View>

            <View style={[s.exCard, !isMid && s.exCardStack]}>
              <View style={s.exPhoto}>
                <SaveBookmarkButton saved onPress={() => go('WebSignUp')} label="Saved example room" />
                <Text style={s.exPhotoText}>Example photo</Text>
              </View>
              <View style={s.exBody}>
                <ListingTypeTag label="Room in shared apt" />
                <Text style={s.exRent}>$1,450<Text style={s.exMo}>/mo</Text></Text>
                <Text style={s.exMeta}>Bushwick · Move-in Jan 15</Text>
                <Text style={s.exMeta}>Private room · Shared bath</Text>
              </View>
            </View>
          </View>
        </View>
      </View>

      <View style={s.howBand}>
        <View style={s.bandHead}>
          <Text style={s.howTitle}>How it works</Text>
          <Text style={s.howKicker}>New York City</Text>
        </View>
        <View style={[s.howGrid, { flexDirection: isWide ? 'row' : 'column' }]}>
          {steps.map((st) => (
            <View key={st.num} style={s.howCell}>
              <View style={s.howNumWrap}><Text style={s.howNum}>{st.num}</Text></View>
              <Text style={s.howStep}>{st.title}</Text>
              <Text style={s.howBody}>{st.body}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={s.priceBand}>
        <View style={s.bandHead}>
          <Text style={s.priceTitle}>Pricing</Text>
          <Text style={s.priceNote}>Plans are flat monthly fees. Not per match, lease, or placement.</Text>
        </View>
        <View style={[s.priceGrid, { flexDirection: isWide ? 'row' : 'column' }]}>
          {[
            { name: 'Free', price: '$0' },
            { name: 'Plus', price: '$14.99' },
            { name: 'Elite', price: '$29.99' },
          ].map((plan) => (
            <View key={plan.name} style={s.priceCell}>
              <Text style={s.priceName}>{plan.name}</Text>
              <Text style={s.priceVal}>{plan.price}{plan.price !== '$0' ? <Text style={s.priceMo}>/mo</Text> : null}</Text>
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
    paddingTop: 36,
    paddingBottom: 28,
  },
  heroWrap: {
    width: '100%',
    maxWidth: 1200,
    marginHorizontal: 'auto' as any,
    paddingHorizontal: 20,
    gap: 24,
    alignItems: 'stretch',
  },
  headline: {
    fontWeight: '800',
    letterSpacing: -1.1,
    color: M.ink,
    ...FONT_DISPLAY,
  },
  lead: { fontSize: 16, lineHeight: 24, color: M.ink2, maxWidth: 520, ...FONT_BODY },
  previewGrid: { gap: 16 },
  exCard: {
    flex: 1,
    backgroundColor: M.bg,
    borderRadius: 16,
    overflow: 'hidden',
    ...CARD_SHADOW,
  },
  exCardStack: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', width: '100%' },
  exPhoto: {
    height: 168,
    backgroundColor: M.bg3,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative' as any,
    margin: 10,
    borderRadius: 16,
    overflow: 'hidden',
  },
  exPhotoText: { fontSize: 14, fontWeight: '600', color: M.ink2, ...FONT_BODY },
  exBody: { padding: 14, gap: 8 },
  exTitle: { fontSize: 20, fontWeight: '700', color: M.ink, ...FONT_DISPLAY },
  exRent: { fontSize: 24, fontWeight: '700', color: M.ink, fontVariantNumeric: 'tabular-nums', ...FONT_DISPLAY },
  exMo: { fontSize: 14, fontWeight: '500', color: M.ink2, ...FONT_BODY },
  exMeta: { fontSize: 14, fontWeight: '500', color: M.ink2, ...FONT_BODY },
  howBand: { backgroundColor: M.bg, paddingBottom: 28 },
  bandHead: {
    width: '100%',
    maxWidth: 1200,
    marginHorizontal: 'auto' as any,
    paddingHorizontal: 20,
    paddingTop: 28,
    paddingBottom: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  howTitle: { fontSize: 28, fontWeight: '800', color: M.ink, letterSpacing: -0.4, ...FONT_DISPLAY },
  howKicker: { fontSize: 14, fontWeight: '600', color: LIGHT.coralText, ...FONT_BODY },
  howGrid: {
    width: '100%',
    maxWidth: 1200,
    marginHorizontal: 'auto' as any,
    paddingHorizontal: 20,
    gap: 16,
  },
  howCell: {
    flex: 1,
    padding: 20,
    gap: 8,
    backgroundColor: M.bg2,
    borderRadius: 16,
  },
  howNumWrap: {
    width: 36,
    height: 36,
    borderRadius: 999,
    backgroundColor: M.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  howNum: { fontSize: 16, fontWeight: '800', color: M.onPrimary, ...FONT_DISPLAY },
  howStep: { fontSize: 18, fontWeight: '700', color: M.ink, ...FONT_DISPLAY },
  howBody: { fontSize: 14, lineHeight: 21, color: M.ink2, ...FONT_BODY },
  priceBand: { backgroundColor: M.bg2, paddingBottom: 36 },
  priceTitle: { fontSize: 28, fontWeight: '800', color: M.ink, letterSpacing: -0.4, ...FONT_DISPLAY },
  priceNote: { fontSize: 14, color: M.ink2, ...FONT_BODY },
  priceGrid: {
    width: '100%',
    maxWidth: 1200,
    marginHorizontal: 'auto' as any,
    paddingHorizontal: 20,
    gap: 16,
  },
  priceCell: {
    flex: 1,
    padding: 20,
    gap: 6,
    backgroundColor: M.bg,
    borderRadius: 16,
    ...CARD_SHADOW,
  },
  priceName: { fontSize: 14, fontWeight: '700', color: M.ink, ...FONT_BODY },
  priceVal: { fontSize: 32, fontWeight: '800', color: M.ink, fontVariantNumeric: 'tabular-nums', ...FONT_DISPLAY },
  priceMo: { fontSize: 14, fontWeight: '500', color: M.ink2, ...FONT_BODY },
  priceFee: { fontSize: 14, color: M.ink2, ...FONT_BODY },
});
