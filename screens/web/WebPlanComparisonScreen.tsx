import { BoostSuperExplainers, BoostSuperPlanLines, isBoostOrSuperFeature } from '../../components/boost/BoostSuperPlanInfo';
import { WAVE2_D3 } from '../../theme/wave2D3';
import React, { useEffect, useState } from 'react';
import { View, Pressable } from 'react-native';
import { WebPage, C, R, Card, Button, H1, H2, H3, Sub, Badge } from './_shell';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { getSubscription } from '../../services/subscriptionService';
import { RENTER_PLAN_FEATURES } from '../../supabase/functions/_shared/renterPaywall.ts';

type Cycle = 'monthly' | 'yearly';
type Tier = 'free' | 'plus' | 'elite';

const PLANS: { tier: Tier; name: string; tagline: string; monthly: number; yearly: number; features: string[]; highlight?: boolean }[] = [
  {
    tier: 'free', name: 'Free', tagline: 'Get started',
    monthly: 0, yearly: 0,
    features: ['Browse every apartment', '"I\'m Interested" on any listing', 'Message hosts and join listing groups'],
  },
  {
    tier: 'plus', name: 'Plus', tagline: 'Most popular',
    monthly: 14.99, yearly: 143.90,
    features: RENTER_PLAN_FEATURES.plus,   // FINAL Plus / Elite split (Dec 14 2026)
    highlight: true,
  },
  {
    tier: 'elite', name: 'Elite', tagline: 'Power users',
    monthly: 29.99, yearly: 287.90,
    features: RENTER_PLAN_FEATURES.elite,
  },
];

function PlanCard({ p, cycle, current, onSelect }: any) {
  const price = cycle === 'monthly' ? p.monthly : p.yearly / 12;
  const billed = cycle === 'monthly' ? `Billed monthly` : `Billed annually ($${p.yearly}/yr)`;
  const isCurrent = current === p.tier;
  return (
    <View style={{
      flex: 1, minWidth: 280,
      borderWidth: 2, borderColor: p.highlight ? C.primary : C.line,
      borderRadius: R.lg, padding: 24, gap: 16,
      backgroundColor: C.bg,
    }}>
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <H2>{p.name}</H2>
          {p.highlight ? <Badge variant="primary">POPULAR</Badge> : null}
          {isCurrent ? <Badge variant="success">CURRENT</Badge> : null}
        </View>
        <Sub>{p.tagline}</Sub>
      </View>
      <View>
        <Sub style={{ color: C.ink, fontSize: 36, fontWeight: '800' as any }}>
          ${price.toFixed(price % 1 === 0 ? 0 : 2)}
          <Sub style={{ fontSize: 16, fontWeight: '600' as any, color: C.ink3 }}>/mo</Sub>
        </Sub>
        <Sub style={{ marginTop: 2 }}>{billed}</Sub>
      </View>
      <View style={{ gap: 8 }}>
        {p.features.filter((f: string) => !isBoostOrSuperFeature(f)).map((f: string) => (
          <View key={f} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
            <Sub style={{ color: '#166534', fontWeight: '800' as any }}>✓</Sub>
            <Sub style={{ flex: 1, color: C.ink2 }}>{f}</Sub>
          </View>
        ))}
        <BoostSuperPlanLines audience="renter" planId={p.tier} />
      </View>
      <Button
        label={isCurrent ? 'Current plan' : p.tier === 'free' ? 'Downgrade' : `Choose ${p.name}`}
        variant={p.highlight ? 'primary' : 'outline'}
        onPress={onSelect}
        disabled={isCurrent}
      />
    </View>
  );
}

export default function WebPlanComparisonScreen() {
  const { user } = useAuth();
  const nav = useNavigation<any>();
  const [cycle, setCycle] = useState<Cycle>('monthly');
  const [currentTier, setCurrentTier] = useState<Tier>('free');

  useEffect(() => {
    (async () => {
      if (!user?.id) return;
      try {
        const sub: any = await getSubscription(user.id);
        const t = sub?.tier || sub?.plan || 'free';
        if (['free','plus','elite'].includes(t)) setCurrentTier(t);
      } catch {}
    })();
  }, [user?.id]);

  const onSelect = (tier: Tier) => {
    if (tier === 'free') return;
    try { nav.navigate('WebPayment' as never, { plan: tier, billingCycle: cycle === 'yearly' ? 'annual' : 'monthly' } as never); }
    catch {
      try { nav.navigate('WebPlans' as never); }
      catch { try { nav.navigate('WebProfile' as never); } catch {} }
    }
  };

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      <View style={{ maxWidth: 1100, padding: 32, gap: 28, alignSelf: 'center' as any, width: '100%' }}>
        <View style={{ alignItems: 'center', gap: 8 }}>
          <H1>Choose your plan</H1>
          <Sub style={{ textAlign: 'center', maxWidth: 560 }}>
            Find roommates faster with Plus. Unlock Pi AI matchmaking with Pro.
          </Sub>
        </View>

        <View style={{ flexDirection: 'row', alignSelf: 'center' as any, gap: 4, padding: 4, borderRadius: R.full, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg2 }}>
          {(['monthly','yearly'] as Cycle[]).map(c => (
            <Pressable key={c} onPress={() => setCycle(c)} style={{
              paddingHorizontal: 18, paddingVertical: 8, borderRadius: R.full,
              backgroundColor: cycle === c ? C.bg : 'transparent',
            }}>
              <Sub style={{ color: cycle === c ? C.ink : C.ink3, fontWeight: '700', textTransform: 'capitalize' }}>
                {c}{c === 'yearly' ? ' (save 20%)' : ''}
              </Sub>
            </Pressable>
          ))}
        </View>

        <BoostSuperExplainers style={{ marginVertical: 0 }} />
        <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
          {PLANS.map(p => (
            <PlanCard key={p.tier} p={p} cycle={cycle} current={currentTier} onSelect={() => onSelect(p.tier)} />
          ))}
        </View>

        <Card style={{ gap: 12 }}>
          <H3>Frequently asked</H3>
          <View style={{ gap: 6 }}>
            <Sub style={{ color: C.ink, fontWeight: '700' }}>Can I cancel anytime?</Sub>
            <Sub>Yes. Cancel from Settings; you'll keep access until the period ends.</Sub>
          </View>
          <View style={{ gap: 6 }}>
            <Sub style={{ color: C.ink, fontWeight: '700' }}>Do I need a credit card for Free?</Sub>
            <Sub>No. Free is forever — no card required.</Sub>
          </View>
        </Card>
      </View>
    </WebPage>
  );
}
