import { BoostSuperExplainers, BoostSuperPlanLines, isBoostOrSuperFeature } from '../../components/boost/BoostSuperPlanInfo';
import { WAVE2_D3 } from '../../theme/wave2D3';
/**
 * Pricing screen (approved pricing, Nov 30 2026 ~5:59 PM ET). Every number on this screen is read
 * from supabase/functions/_shared/pricing.ts — the single source of truth — and
 * tests/planConsistency.test.ts checks the rendered values against it.
 * Renters are not offered a paid plan yet (upgrades coming, not for sale). Enterprise is "contact us" (flat annual contract).
 */
import React, { useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import type { ThemeColors } from '@/constants/theme';
import { PLANS, plansFor, priceLabel, OWNER_ATTESTATION_TEXT, type AccountType, type PlanDef } from '../../supabase/functions/_shared/pricing.ts';

export interface PricingScreenProps {
  accountType: AccountType;
  currentPlanId?: string | null;
  onChoose?: (planId: string, cycle: 'monthly' | 'annual') => void;
}

const lim = (v: number) => (v === -1 ? 'Unlimited' : String(v));

export function planFacts(d: PlanDef): Array<[string, string, string]> {
  return [
    ['claims', 'Group claims / month', d.claimsPerMonth === -1 ? 'Fair-use cap' : String(d.claimsPerMonth)],
    ['groups', 'Active groups', lim(d.activeGroups)],
    ['listings', 'Listings', lim(d.listings)],
    ['seats', 'Seats', d.seats === -1 ? 'Custom' : String(d.seats)],
    ['outreach', 'Outreach / day', d.outreachPerDay === -1 ? 'Custom' : String(d.outreachPerDay)],
    ['pi', 'Pi calls / month', d.piCallsPerMonth === -1 ? 'Fair-use cap' : String(d.piCallsPerMonth)],
    ['boosts', 'Free boosts / month', String(d.freeBoostsPerMonth)],
  ];
}

export function PricingScreen({ accountType, currentPlanId, onChoose }: PricingScreenProps) {
  const { theme } = useTheme();
  const s = React.useMemo(() => makeStyles(theme), [theme]);
  const [cycle, setCycle] = useState<'monthly' | 'annual'>('monthly');
  if (accountType === 'renter') {
    return (
      <View style={s.page} testID="pricing-renter-free">
        <Text style={s.h1}>Rhome is free to use for renters</Text>
        <Text style={s.sub}>Super messages are free during beta: every renter and host can send up to 5 a day (2 a day during the first 24 hours of a new account). Planned paid options — Free during beta · Coming soon: Plus $14.99/mo (3 a week), Elite $29.99/mo (7 a week), and packs of 3 for $2.99 or 10 for $7.99.</Text>
        <BoostSuperExplainers />
        <BoostSuperPlanLines audience="renter" planId="free" divider={false} />
      </View>
    );
  }
  const plans = plansFor(accountType);
  return (
    <ScrollView style={s.page} contentContainerStyle={{ paddingBottom: 40 }} testID="pricing-screen">
      <Text style={s.h1}>{accountType === 'host' ? 'Host plans' : accountType === 'agent' ? 'Agent plans' : 'Company plans'}</Text>
      <Text style={s.sub}>Flat monthly subscription with a monthly allowance. Need more listings, Pi requests, shortlist spots or seats? Add a fixed-price top-up. More group requests come only with a plan upgrade. No per-claim, per-group, per-renter, per-lease or placement charges.</Text>
      <View style={s.toggle}>
        {(['monthly', 'annual'] as const).map((c) => (
          <Pressable key={c} onPress={() => setCycle(c)} style={[s.tbtn, cycle === c && s.tbtnOn]} testID={`pricing-cycle-${c}`}>
            <Text style={[s.ttext, cycle === c && { color: theme.onPi }]}>{c === 'monthly' ? 'Monthly' : 'Annual · 2 months free'}</Text>
          </Pressable>
        ))}
      </View>
      <BoostSuperExplainers listing />
      <View style={s.grid}>
        {plans.map((d) => (
          <View key={d.id} style={[s.card, currentPlanId === d.id && s.cardOn]} testID={`plan-${d.id}`}>
            <Text style={s.name}>{d.label}</Text>
            <Text style={s.price} testID={`plan-${d.id}-price`}>{d.contractOnly ? priceLabel(d) : priceLabel(d, cycle === 'annual' && d.monthlyCents ? 'annual' : 'monthly')}</Text>
            {planFacts(d).filter(([k]) => k !== 'boosts').map(([k, label, v]) => (
              <View key={k} style={s.row}>
                <Text style={s.k}>{label}</Text>
                <Text style={s.v} testID={`plan-${d.id}-${k}`}>{v}</Text>
              </View>
            ))}
            {d.features.filter((f) => !isBoostOrSuperFeature(f)).map((f) => <Text key={f} style={s.feat}>• {f}</Text>)}
            <BoostSuperPlanLines audience={d.accountType} planId={d.id} style={{ marginTop: 12 }} />
            <Pressable style={s.cta} onPress={() => onChoose?.(d.id, cycle)} testID={`plan-${d.id}-choose`}>
              <Text style={s.ctaText}>{d.contractOnly ? 'Contact us' : currentPlanId === d.id ? 'Current plan' : d.monthlyCents === 0 ? 'Start free' : 'Choose'}</Text>
            </Pressable>
          </View>
        ))}
      </View>
      {accountType === 'host' && <Text style={s.note} testID="pricing-owner-attestation">Paid host plans ask you to confirm: “{OWNER_ATTESTATION_TEXT}” Licensed agents use agent plans.</Text>}
      {accountType !== 'host' && <Text style={s.note}>Agent and company plans need a verified, active real estate license and are billed to the brokerage.</Text>}
    </ScrollView>
  );
}

export default PricingScreen;
export { PLANS };

const makeStyles = (t: ThemeColors) => StyleSheet.create({
  page: { flex: 1, backgroundColor: WAVE2_D3.canvas, padding: 20 },
  h1: { color: t.text, fontSize: 24, fontWeight: '700' },
  sub: { color: t.textSecondary, fontSize: 14, marginTop: 6, marginBottom: 14 },
  toggle: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  tbtn: { minHeight: 44, justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: t.border },
  tbtnOn: { backgroundColor: t.piFill, borderColor: t.piFill },
  ttext: { color: t.textSecondary, fontSize: 14, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: { width: 230, backgroundColor: t.card, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: t.border },
  cardOn: { borderColor: t.pi, borderWidth: 2 },
  name: { color: t.text, fontWeight: '700', fontSize: 16 },
  price: { color: t.success, fontSize: 22, fontWeight: '800', marginVertical: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  k: { color: t.textSecondary, fontSize: 14 },
  v: { color: t.text, fontSize: 14, fontWeight: '600' },
  feat: { color: t.textSecondary, fontSize: 14, marginTop: 4 },
  cta: { marginTop: 12, backgroundColor: t.primary, borderRadius: 10, paddingVertical: 10, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  ctaText: { color: t.buttonText, fontWeight: '700' },
  note: { color: t.textSecondary, fontSize: 14, marginTop: 16 },
});
