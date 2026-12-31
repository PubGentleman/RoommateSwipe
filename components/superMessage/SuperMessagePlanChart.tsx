import React, { useState } from 'react';
import { SuperMessagePackPreviewLink } from './SuperMessagePackPreview';
import { Linking, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import {
  cancelLocationForPlatform,
  HOST_SUPER_MESSAGE_PLANS,
  RENTER_SUPER_MESSAGE_PLANS,
  SUPER_MESSAGE_COPY,
  SUPER_MESSAGE_PACKS,
  type SuperMessagePlanRow,
} from '../../constants/superMessageCopy';

const CORAL = '#FF5A4A';
const INK = '#111111';
const MUTED = '#5F6368';
const BORDER = '#E5E7EB';

export interface SuperMessagePlanChartProps {
  audience: 'renter' | 'host';
  chargingEnabled: boolean;
  onSelectPlan?: (plan: SuperMessagePlanRow) => void;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
}

export function SuperMessagePlanChart({
  audience,
  chargingEnabled,
  onSelectPlan,
  onOpenTerms,
  onOpenPrivacy,
}: SuperMessagePlanChartProps) {
  const { width } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' && width >= 900;
  const plans = audience === 'host' ? HOST_SUPER_MESSAGE_PLANS : RENTER_SUPER_MESSAGE_PLANS;
  const cancelLocation = cancelLocationForPlatform(Platform.OS);
  const [selectedPlan, setSelectedPlan] = useState<SuperMessagePlanRow | null>(null);

  const openUrl = (url: string) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      Linking.openURL(url).catch(() => {});
    }
  };

  return (
    <View style={st.wrap} testID={`super-message-plan-chart-${audience}`}>
      <Text style={st.heading}>Super messages by plan</Text>
      <Text style={st.subtitle}>{SUPER_MESSAGE_COPY.planChartSubtitle}</Text>
      {!chargingEnabled ? (
        <View style={{ marginTop: 4 }}>
          <Text style={st.muted} testID="super-plan-coming-soon">{SUPER_MESSAGE_COPY.comingSoonLabel}</Text>
          <Text style={st.muted}>{SUPER_MESSAGE_COPY.betaLabel} {SUPER_MESSAGE_COPY.betaAllowance}</Text>
        </View>
      ) : null}

      {isDesktop ? (
        <View style={st.table}>
          <View style={[st.tr, st.thRow]}>
            <Text style={[st.th, { flex: 1.3 }]}>Plan</Text>
            <Text style={[st.th, { flex: 0.9 }]}>Price</Text>
            <Text style={[st.th, { flex: 1.2 }]}>Super messages</Text>
            <Text style={[st.th, { flex: 1.6 }]}>Included</Text>
            {chargingEnabled ? <Text style={[st.th, { flex: 0.9 }]}>Action</Text> : null}
          </View>
          {plans.map((p) => {
            const isPaid = p.monthlyPriceNumber !== '$0';
            return (
              <View key={p.id} style={[st.tr, p.recommended && st.trRecommended]}>
                <View style={{ flex: 1.3, gap: 4 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Text style={st.planName}>{p.name}</Text>
                    {p.recommended ? (
                      <View style={st.recBadge}>
                        <Text style={st.recBadgeText}>{SUPER_MESSAGE_COPY.recommendedLabel}</Text>
                      </View>
                    ) : null}
                  </View>
                  {isPaid && chargingEnabled ? (
                    <Text style={st.smallDisclosure}>
                      {SUPER_MESSAGE_COPY.planPaidDisclosure(p.monthlyPriceNumber, cancelLocation)}
                    </Text>
                  ) : null}
                </View>
                <View style={{ flex: 0.9, gap: 4 }}>
                  <Text style={[st.cell, { fontWeight: '600' }]}>{p.price}</Text>
                  {!chargingEnabled ? <Text style={st.muted}>{SUPER_MESSAGE_COPY.comingSoonLabel}</Text> : null}
                </View>
                <Text style={[st.cell, { flex: 1.2 }]}>{p.weekly} per week{!chargingEnabled ? ' (planned)' : ''}</Text>
                <View style={{ flex: 1.6, gap: 2 }}>
                  {p.features.map((f) => (
                    <Text key={f} style={st.muted}>
                      • {f}
                    </Text>
                  ))}
                </View>
                {chargingEnabled ? (
                  <View style={{ flex: 0.9, justifyContent: 'center' }}>
                    {isPaid ? (
                      <Pressable
                        onPress={() => {
                          setSelectedPlan(p);
                          onSelectPlan?.(p);
                        }}
                        style={p.recommended ? st.primaryBtn : st.outlineBtn}
                        testID={`plan-select-${p.id}`}
                      >
                        <Text style={p.recommended ? st.primaryBtnText : st.outlineBtnText}>Choose {p.name}</Text>
                      </Pressable>
                    ) : (
                      <Text style={st.muted}>Current free tier</Text>
                    )}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : (
        <View style={{ gap: 12, marginTop: 12 }}>
          {plans.map((p) => {
            const isPaid = p.monthlyPriceNumber !== '$0';
            return (
              <View key={p.id} style={[st.card, p.recommended && st.cardRecommended]}>
                <View style={st.cardHeader}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={st.planName}>{p.name}</Text>
                    {p.recommended ? (
                      <View style={st.recBadge}>
                        <Text style={st.recBadgeText}>{SUPER_MESSAGE_COPY.recommendedLabel}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={st.planPrice}>{p.price}</Text>
                </View>
                {!chargingEnabled ? <Text style={st.muted}>{SUPER_MESSAGE_COPY.comingSoonLabel}</Text> : null}
                <Text style={st.weeklyLine}>{p.weekly} Super messages per week{!chargingEnabled ? ' (planned)' : ''}</Text>
                <View style={{ gap: 2, marginTop: 6 }}>
                  {p.features.map((f) => (
                    <Text key={f} style={st.muted}>
                      • {f}
                    </Text>
                  ))}
                </View>
                {isPaid && chargingEnabled ? (
                  <>
                    <Text style={[st.smallDisclosure, { marginTop: 8 }]}>
                      {SUPER_MESSAGE_COPY.planPaidDisclosure(p.monthlyPriceNumber, cancelLocation)}
                    </Text>
                    <Pressable
                      onPress={() => {
                        setSelectedPlan(p);
                        onSelectPlan?.(p);
                      }}
                      style={[p.recommended ? st.primaryBtn : st.outlineBtn, { marginTop: 10 }]}
                      testID={`plan-select-${p.id}`}
                    >
                      <Text style={p.recommended ? st.primaryBtnText : st.outlineBtnText}>Choose {p.name}</Text>
                    </Pressable>
                  </>
                ) : null}
              </View>
            );
          })}
        </View>
      )}

      {/* Selected paid plan confirm disclosure (Legal #10) */}
      {chargingEnabled && selectedPlan && selectedPlan.monthlyPriceNumber !== '$0' ? (
        <View style={st.confirmBox} testID="super-plan-confirm-box">
          <Text style={st.planName}>
            Rhome {selectedPlan.name} · 1 month · {selectedPlan.price}
          </Text>
          <Text style={st.muted}>
            {SUPER_MESSAGE_COPY.planConfirmDisclosure(
              selectedPlan.name,
              selectedPlan.monthlyPriceNumber,
              selectedPlan.weekly
            )}
          </Text>
          <View style={st.legalLinksRow}>
            <Pressable
              onPress={() => (onOpenTerms ? onOpenTerms() : openUrl('https://rhomeapp.io/terms'))}
              style={st.linkBtn}
            >
              <Text style={st.linkText}>Terms</Text>
            </Pressable>
            <Pressable
              onPress={() => (onOpenPrivacy ? onOpenPrivacy() : openUrl('https://rhomeapp.io/privacy'))}
              style={st.linkBtn}
            >
              <Text style={st.linkText}>Privacy</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {!chargingEnabled ? (
        <View style={st.packsRow} testID="super-plan-packs-preview">
          <Text style={st.sectionSub}>One-time Super message packs</Text>
          <View style={{ flexDirection: isDesktop ? 'row' : 'column', gap: 10, marginTop: 8 }}>
            {SUPER_MESSAGE_PACKS.map((pk) => (
              <View key={pk.id} style={[st.packPill, isDesktop && { flex: 1 }]}>
                <Text style={st.planName}>{pk.title} · {pk.priceLabel}</Text>
                <Text style={st.muted}>{SUPER_MESSAGE_COPY.comingSoonLabel}</Text>
              </View>
            ))}
          </View>
          <SuperMessagePackPreviewLink />
        </View>
      ) : null}

      {/* Purchasable credit packs are never shown next to the beta preview. */}
      {chargingEnabled ? (
        <View style={st.packsRow}>
          <Text style={st.sectionSub}>One-time Super message packs</Text>
          <View style={{ flexDirection: isDesktop ? 'row' : 'column', gap: 10, marginTop: 8 }}>
            {SUPER_MESSAGE_PACKS.map((pk) => (
              <View key={pk.id} style={[st.packPill, isDesktop && { flex: 1 }]}>
                <Text style={st.planName}>{pk.title}</Text>
                <Text style={st.muted}>
                  {pk.priceLabel} · {pk.perCreditHint}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <Text style={[st.muted, { marginTop: 12 }]}>
        Weekly Super messages reset Monday at midnight ET and don't roll over. Everyone can send up to 5 per day.{' '}
        {SUPER_MESSAGE_COPY.noGuaranteeLine}
      </Text>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: '#FFFFFF',
    marginVertical: 12,
    width: '100%',
  },
  heading: { fontSize: 18, fontWeight: '700', color: INK },
  subtitle: { fontSize: 14, color: MUTED, marginTop: 2 },
  muted: { fontSize: 14, lineHeight: 20, color: MUTED },
  smallDisclosure: { fontSize: 14, lineHeight: 19, color: MUTED },
  table: { marginTop: 14, borderWidth: 1, borderColor: BORDER, borderRadius: 12, overflow: 'hidden' },
  tr: {
    flexDirection: 'row',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    alignItems: 'flex-start',
    gap: 12,
  },
  thRow: { backgroundColor: '#F9FAFB' },
  trRecommended: { backgroundColor: '#FFF7F6' },
  th: { fontSize: 14, fontWeight: '700', color: INK },
  cell: { fontSize: 14, color: INK },
  card: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: '#FFFFFF',
  },
  cardRecommended: { borderColor: CORAL, backgroundColor: '#FFF7F6' },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  planName: { fontSize: 16, fontWeight: '700', color: INK },
  planPrice: { fontSize: 16, fontWeight: '700', color: INK },
  weeklyLine: { fontSize: 14, fontWeight: '600', color: INK, marginTop: 6 },
  recBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: CORAL,
  },
  recBadgeText: { fontSize: 14, fontWeight: '700', color: INK },
  primaryBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: CORAL,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { fontSize: 14, fontWeight: '700', color: INK },
  outlineBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  outlineBtnText: { fontSize: 14, fontWeight: '600', color: INK },
  confirmBox: {
    marginTop: 14,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: '#F9FAFB',
    gap: 6,
  },
  legalLinksRow: { flexDirection: 'row', gap: 16, marginTop: 4 },
  linkBtn: { minHeight: 44, justifyContent: 'center' },
  linkText: { fontSize: 14, fontWeight: '600', color: INK, textDecorationLine: 'underline' },
  packsRow: { marginTop: 16 },
  sectionSub: { fontSize: 15, fontWeight: '700', color: INK },
  packPill: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: '#FFFFFF',
  },
});

/** Disabled notice used for plan purchase actions while the beta is on. No press handler. */
export function BetaPlanNotice() {
  return (
    <View accessible accessibilityRole="button" accessibilityState={{ disabled: true }} aria-disabled
          accessibilityLabel={SUPER_MESSAGE_COPY.comingSoonLabel} testID="beta-plan-coming-soon">
      <Text style={st.muted}>{SUPER_MESSAGE_COPY.comingSoonLabel}</Text>
    </View>
  );
}
