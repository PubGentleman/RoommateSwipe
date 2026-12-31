import { BoostSuperExplainers, BoostSuperPlanLines, isBoostOrSuperFeature } from '../../components/boost/BoostSuperPlanInfo';
/**
 * Renter paywall (Plus / Elite). Pure presentational: the host decides how buying works (Apple IAP via RevenueCat on iOS,
 * Google Play via RevenueCat on Android, Stripe Checkout on the web). iOS copy never links to or mentions buying on the web.
 */
import React from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, ActivityIndicator, Linking } from 'react-native';
import {
  RENTER_PLAN_PRICES, RENTER_PLAN_FEATURES, RENTER_FREE_LINE, NO_MATCH_GUARANTEE, TERMS_URL, PRIVACY_URL,
  autoRenewDisclosure, priceLine, paywallReasonLabel, type PaywallPlatform,
} from '../../constants/renterPaywall';
import type { PaidRenterTier, RenterTier } from '../../supabase/functions/_shared/renterPaywall.ts';
import type { PaywallReason } from '../../utils/renterPaywallEvents';

import { palette } from '../../constants/tokens';
const CORAL = palette.coral;
const INK = '#1f2430';
const SUB = '#5b6170';

export interface RenterPaywallViewProps {
  platform: PaywallPlatform;
  reason?: PaywallReason | null;
  currentTier: RenterTier;
  busy?: PaidRenterTier | 'restore' | 'manage' | null;
  error?: string | null;
  notice?: string | null;
  onBuy: (tier: PaidRenterTier) => void;
  onRestore?: () => void;
  onManage?: () => void;
  onClose?: () => void;
  wide?: boolean;
}

const TIERS: PaidRenterTier[] = ['plus', 'elite'];

export function RenterPaywallView(p: RenterPaywallViewProps) {
  const reasonText = p.reason ? paywallReasonLabel(p.reason) : null;
  return (
    <ScrollView contentContainerStyle={[s.wrap, p.wide && s.wrapWide]} testID="renter-paywall">
      <View style={s.headRow}>
        <Text style={s.title} accessibilityRole="header">Unlock roommate matching</Text>
        {p.onClose ? (
          <Pressable onPress={p.onClose} accessibilityRole="button" accessibilityLabel="Close" style={s.close} testID="renter-paywall-close">
            <Text style={s.closeX}>{'\u2715'}</Text>
          </Pressable>
        ) : null}
      </View>
      {reasonText ? <Text style={s.reason} testID="renter-paywall-reason">{reasonText}</Text> : null}
      <Text style={s.free}>{RENTER_FREE_LINE}</Text>

      <BoostSuperExplainers />
      <View style={[s.cards, p.wide && s.cardsWide]}>
        {TIERS.map((tier) => {
          const price = RENTER_PLAN_PRICES[tier];
          const current = p.currentTier === tier;
          const isBusy = p.busy === tier;
          return (
            <View key={tier} style={[s.card, tier === 'elite' && s.cardElite, p.wide && s.cardWide]} testID={`renter-plan-${tier}`}>
              <Text style={s.planName}>{price.label}</Text>
              <Text style={s.price}>{price.display}<Text style={s.per}> / month</Text></Text>
              <Text style={s.renews}>Billed monthly. Renews automatically until you cancel.</Text>
              {RENTER_PLAN_FEATURES[tier].filter((f) => !isBoostOrSuperFeature(f)).map((f) => (
                <View key={f} style={s.featRow}><Text style={s.check}>{'\u2713'}</Text><Text style={s.feat}>{f}</Text></View>
              ))}
              <BoostSuperPlanLines audience="renter" planId={tier} style={{ marginTop: 12 }} />
              <Pressable
                onPress={() => p.onBuy(tier)}
                disabled={!!p.busy || current}
                accessibilityRole="button"
                accessibilityLabel={current ? `${price.label} is your current plan` : `Subscribe to ${price.label} for ${priceLine(tier)}`}
                style={[s.buy, tier === 'elite' && s.buyElite, (current || (!!p.busy && !isBusy)) && s.buyDisabled]}
                testID={`renter-buy-${tier}`}
              >
                {isBusy ? <ActivityIndicator color="#fff" /> : (
                  <Text style={s.buyText}>{current ? 'Current plan' : `Subscribe for ${priceLine(tier)}`}</Text>
                )}
              </Pressable>
            </View>
          );
        })}
      </View>

      {p.error ? <Text style={s.error} testID="renter-paywall-error">{p.error}</Text> : null}
      {p.notice ? <Text style={s.notice}>{p.notice}</Text> : null}

      <View style={s.legal} testID="renter-paywall-disclosure">
        <Text style={s.legalHead}>About auto-renewal</Text>
        {TIERS.map((tier) => (
          <View key={tier} style={{ marginBottom: 6 }}>
            {autoRenewDisclosure(tier, p.platform).map((line, i) => <Text key={i} style={s.legalText}>{line}</Text>)}
          </View>
        ))}
        <Text style={s.legalText}>{NO_MATCH_GUARANTEE}</Text>
        <View style={s.linkRow}>
          <Text style={s.link} accessibilityRole="link" onPress={() => Linking.openURL(TERMS_URL)}>Terms of Service</Text>
          <Text style={s.legalText}>  ·  </Text>
          <Text style={s.link} accessibilityRole="link" onPress={() => Linking.openURL(PRIVACY_URL)}>Privacy Policy</Text>
        </View>
      </View>

      <View style={s.footRow}>
        {p.onRestore ? (
          <Pressable onPress={p.onRestore} disabled={!!p.busy} accessibilityRole="button" style={s.footBtn} testID="renter-restore">
            {p.busy === 'restore' ? <ActivityIndicator color={CORAL} /> : <Text style={s.footText}>Restore Purchases</Text>}
          </Pressable>
        ) : null}
        {p.onManage ? (
          <Pressable onPress={p.onManage} disabled={!!p.busy} accessibilityRole="button" style={s.footBtn} testID="renter-manage">
            {p.busy === 'manage' ? <ActivityIndicator color={CORAL} /> : <Text style={s.footText}>Manage or cancel subscription</Text>}
          </Pressable>
        ) : null}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 20, paddingBottom: 40, backgroundColor: '#fff' },
  wrapWide: { padding: 32, maxWidth: 920, alignSelf: 'center', width: '100%' },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 24, fontWeight: '800', color: INK, flexShrink: 1 },
  close: { padding: 8 },
  closeX: { fontSize: 20, color: SUB },
  reason: { marginTop: 8, fontSize: 15, fontWeight: '600', color: CORAL },
  free: { marginTop: 8, fontSize: 14, color: SUB, lineHeight: 20 },
  cards: { marginTop: 16, gap: 14 },
  cardsWide: { flexDirection: 'row', alignItems: 'stretch' },
  card: { borderWidth: 1, borderColor: '#e6e8ee', borderRadius: 16, padding: 16, backgroundColor: '#fff' },
  cardWide: { flex: 1 },
  cardElite: { borderColor: CORAL, borderWidth: 2 },
  planName: { fontSize: 18, fontWeight: '800', color: INK },
  price: { marginTop: 4, fontSize: 28, fontWeight: '800', color: INK },
  per: { fontSize: 15, fontWeight: '600', color: SUB },
  renews: { marginTop: 2, marginBottom: 10, fontSize: 13, color: SUB },
  featRow: { flexDirection: 'row', marginBottom: 6 },
  check: { color: CORAL, fontWeight: '800', marginRight: 8 },
  feat: { flex: 1, fontSize: 14, color: INK, lineHeight: 20 },
  buy: { marginTop: 12, backgroundColor: INK, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  buyElite: { backgroundColor: CORAL },
  buyDisabled: { opacity: 0.5 },
  buyText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  error: { marginTop: 12, color: '#c0392b', fontSize: 14 },
  notice: { marginTop: 12, color: '#1e8449', fontSize: 14 },
  legal: { marginTop: 18, padding: 14, backgroundColor: '#f6f7f9', borderRadius: 12 },
  legalHead: { fontSize: 13, fontWeight: '700', color: INK, marginBottom: 6 },
  legalText: { fontSize: 12, color: SUB, lineHeight: 17 },
  linkRow: { flexDirection: 'row', marginTop: 8, flexWrap: 'wrap' },
  link: { fontSize: 12, color: CORAL, textDecorationLine: 'underline' },
  footRow: { marginTop: 14, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 16 },
  footBtn: { paddingVertical: 10, paddingHorizontal: 8 },
  footText: { color: CORAL, fontWeight: '700', fontSize: 14 },
});

export default RenterPaywallView;
