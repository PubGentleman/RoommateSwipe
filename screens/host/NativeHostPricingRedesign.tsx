import { SUPER_MESSAGE_COPY } from '../../constants/superMessageCopy';
import React from 'react';
import { View, Text, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppHeader } from '../../components/AppHeader';
import { useAuth } from '../../contexts/AuthContext';
import { plansFor, resolveAccountPlan, resolvePlanId, type PlanDef } from '../../supabase/functions/_shared/pricing.ts';
import { weeklyAllowanceForPlan } from '../../supabase/functions/_shared/superMessageCatalog.ts';
import { B3, B3Container, B3Display, B3Lead, B3Card, B3H2, B3H3, B3Sub, B3Pill, B3Grid, B3Link } from '../web/marketing/_batch3';
import { FONT_BODY as WEB_BODY, FONT_DISPLAY as WEB_DISPLAY } from '../web/marketing/_shell';
import { Platform } from 'react-native';

const bodyFont = Platform.OS === 'web' ? WEB_BODY : { fontFamily: 'Inter-Regular' };
const displayFont = Platform.OS === 'web' ? WEB_DISPLAY : { fontFamily: 'PlusJakartaSans-Bold' };
const usd = (cents: number) => (cents % 100 === 0 ? '$' + cents / 100 : '$' + (cents / 100).toFixed(2));
const n = (v: number, one: string, many: string) => (v === -1 ? 'Unlimited ' + many : v + ' ' + (v === 1 ? one : many));

function features(d: PlanDef): string[] {
  const out = [n(d.listings, 'active listing', 'active listings')];
  const hasClaimFeature = d.id === 'host_business' && d.features.some((f) => f.includes('claims a month'));
  if (d.claimsPerMonth !== 0 && !hasClaimFeature) {
    out.push((d.claimsPerMonth === -1 ? 'Unlimited' : String(d.claimsPerMonth)) + ' group request' + (d.claimsPerMonth === 1 ? '' : 's') + ' a month');
  }
  if (d.seats > 1 || d.seats === -1) out.push(n(d.seats, 'seat', 'seats'));
  for (const f of d.features) {
    if (!/^(\d+|unlimited) listings?$/i.test(f.trim())) out.push(f);
  }
  const weekly = weeklyAllowanceForPlan(d.accountType, d.id);
  out.push(weekly + ' ' + (weekly === 1 ? 'Super message' : 'Super messages') + '/week');
  return out;
}

export default function NativeHostPricingRedesign() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { user } = useAuth() as any;
  const type = user?.hostType ?? 'individual';
  const accountType = type === 'agent' || type === 'company' ? type : 'host';
  const raw = String(user?.hostSubscription?.plan || user?.subscription?.plan || '');
  let current: string;
  if (accountType === 'agent') {
    const a = String(user?.agentPlan || raw || '');
    current = a ? resolvePlanId(a.startsWith('agent_') || a === 'free' || a === 'none' ? a : 'agent_' + a, 'agent') : 'agent_free';
  } else if (accountType === 'company') {
    current = resolveAccountPlan({ role: 'host', hostType: 'company', subscriptionPlan: raw || undefined });
  } else {
    current = resolvePlanId(raw || 'free', 'host');
  }

  return (
    <View style={{ flex: 1, backgroundColor: B3.canvas }}>
      <AppHeader title="Subscription" mode="back" role="host" />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        <B3Container>
          <View style={{ gap: 14, alignItems: 'flex-start' }}>
            <B3Pill label="Paid plans coming soon" tone="tint" testID="pricing-beta-pill" />
            <B3Display>Simple pricing for NYC renters and hosts.</B3Display>
            <Text testID="pricing-beta-notice" style={[{ fontSize: 15, lineHeight: 22, fontWeight: '600', color: B3.ink }, bodyFont]}>{SUPER_MESSAGE_COPY.betaLabel}</Text>
            <B3Lead>Free to start for hosts and renters. Paid upgrades are off during beta — every core browse, match, and direct messaging tool is open today.</B3Lead>
          </View>
          <B3Card testID="pricing-host-plans" style={{ gap: 14 }}>
            <B3H2>{accountType === 'agent' ? 'Agent plans' : accountType === 'company' ? 'Company plans' : 'Host plans'}</B3H2>
            {/* TODO(Batch 8): point this to Settings › Plans & billing › Manage subscription (S17). */}
            <B3Link label="Manage subscription" testID="pricing-manage-subscription"
              onPress={() => navigation.navigate('Main', { screen: 'Profile', params: { screen: 'ManageSubscription' } })} />
            <B3Sub>Free to start for hosts and renters. Paid host tiers launch after beta.</B3Sub>
            <B3Grid cols={4} gap={16}>
              {plansFor(accountType).map((d) => (
                <View key={d.id} testID={'pricing-' + d.id} style={{ flexGrow: 1, backgroundColor: B3.canvas, borderRadius: 16, borderWidth: 1, borderColor: B3.line, padding: 18, gap: 10 }}>
                  {current === d.id ? <B3Pill label="Current plan" tone="coral" testID="pricing-current-plan" /> : d.monthlyCents !== 0 ? <B3Pill label="Coming soon" tone="tint" /> : null}
                  <B3H3>{d.label}</B3H3>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap' }}>
                    <Text style={[{ fontSize: 32, fontWeight: '800', color: B3.ink, letterSpacing: -0.8 }, displayFont]}>{d.contractOnly ? 'Custom' : usd(d.monthlyCents ?? 0)}</Text>
                    {d.monthlyCents ? <Text style={[{ fontSize: 14, color: B3.ink2, marginLeft: 4 }, bodyFont]}>/mo</Text> : null}
                  </View>
                  <View style={{ gap: 8 }}>
                    {features(d).map((f, i) => (
                      <View key={i} style={{ flexDirection: 'row', gap: 6 }}>
                        <Text style={[{ fontSize: 14, lineHeight: 22, fontWeight: '800', color: B3.ink }, bodyFont]}>✓</Text>
                        <Text style={[{ flex: 1, fontSize: 14, lineHeight: 22, color: B3.ink }, bodyFont]}>{f}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              ))}
            </B3Grid>
          </B3Card>
        </B3Container>
      </ScrollView>
    </View>
  );
}
