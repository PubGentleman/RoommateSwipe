import { Pressable } from 'react-native';
import { RENTER_PAID_PLANS, type RenterPaidPlanDef } from '../../supabase/functions/_shared/pricing.ts';
import { RENTER_SUPER_MESSAGE_PLANS, SUPER_MESSAGE_DAILY_LIMIT } from '../../supabase/functions/_shared/superMessageCatalog.ts';
import { RENTER_PLAN_LIMITS } from '../../constants/renterPlanLimits';
import { isHostSide, resolveAppRole } from '../../utils/roleAccess';
import { useEntitlements } from '../../hooks/useEntitlements';
import { SUPER_MESSAGE_COPY } from '../../constants/superMessageCopy';
import React, { useState } from 'react';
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

const plural = (v: number, one: string, many: string) => `${v} ${v === 1 ? one : many}`;
const superWeek = (n: number) => `${plural(n, 'Super message', 'Super messages')}/week`;

const renterSuper = (id: string) => RENTER_SUPER_MESSAGE_PLANS.find((p) => p.id === id)?.weekly ?? 0;

const FREE_RENTER = RENTER_PLAN_LIMITS.free;

// Free renter bullets come from constants/renterPlanLimits.ts (raw tier, not the beta entitlement override).
const RENTER_FREE_FEATURES: string[] = [
  FREE_RENTER.dailySwipes === -1 ? 'Unlimited roommate swipes' : plural(FREE_RENTER.dailySwipes, 'roommate swipe', 'roommate swipes') + '/day',
  FREE_RENTER.maxGroups === -1 ? 'Unlimited created roommate groups' : 'Create ' + plural(FREE_RENTER.maxGroups, 'roommate group', 'roommate groups'),
  FREE_RENTER.piMessagesPerDay + ' Pi AI messages/day',
  ...(FREE_RENTER.savedSearchLimit > 0 ? [plural(FREE_RENTER.savedSearchLimit, 'saved search', 'saved searches')] : []),
  ...(FREE_RENTER.hasApartmentPreferences ? ['Apartment preferences'] : []),
  ...(renterSuper('free') > 0 ? [superWeek(renterSuper('free'))] : []),
  'Up to ' + SUPER_MESSAGE_DAILY_LIMIT + ' free Super messages/day during beta',
];

// Paid renter bullets, same rules as the live page (paidRenterFeatures), minus "See who liked you" (unconfirmed).
function paidRenterFeatures(d: RenterPaidPlanDef, weeklySuper: number): string[] {
  const out: string[] = [];
  if (d.dailyRoommateSwipes === -1) out.push(d.undoLastSwipe ? 'Unlimited roommate swipes & Undo' : 'Unlimited roommate swipes');
  else {
    out.push(`${d.dailyRoommateSwipes} roommate swipes/day`);
    if (d.undoLastSwipe) out.push('Undo last swipe');
  }
  out.push(d.activeRoommateGroups === -1 ? 'Unlimited created roommate groups' : `Create ${plural(d.activeRoommateGroups, 'roommate group', 'roommate groups')}`);
  out.push(`${d.piPerDay} Pi AI messages/day with ${d.piInsight === 'full' ? 'full insights' : 'highlights'}`);
  if (d.compatibilityBreakdown) out.push('Compatibility breakdown');
  if (d.priority) out.push('Priority deck placement');
  if (d.freeBoostsPerMonth > 0) out.push(`${d.freeBoostsPerMonth} free ${d.freeBoostHours}h profile boost/mo`);
  out.push(d.filters === 'advanced' ? (d.readReceipts ? 'Advanced filters & read receipts' : 'Advanced filters') : (d.readReceipts ? 'Basic filters & read receipts' : 'Basic filters'));
  out.push(superWeek(weeklySuper));
  return out;
}

export default function NativeHostPricingRedesign() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { user } = useAuth() as any;
  const { renterTier } = useEntitlements();
  const signedInHost = !!user && isHostSide(resolveAppRole(user as any));
  const [selectedTab, setSelectedTab] = useState<'renters' | 'hosts' | null>(null);
  const tab = selectedTab ?? (signedInHost ? 'hosts' : 'renters');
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
            <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: B3.segBg, borderRadius: 12, padding: 4, gap: 4 }}>
              {(['renters', 'hosts'] as const).map((t) => (
                <Pressable key={t} testID={'pricing-tab-' + t} accessibilityRole="tab" accessibilityState={{ selected: tab === t }}
                  onPress={() => setSelectedTab(t)}
                  style={{ height: 40, paddingHorizontal: 20, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: tab === t ? B3.surface : 'transparent' }}>
                  <Text style={[{ fontSize: 15, fontWeight: '700', color: tab === t ? B3.ink : B3.ink2 }, bodyFont]}>{t === 'renters' ? 'Renters' : 'Hosts'}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          {tab === 'renters' ? (
          <View testID="pricing-renters-view" style={{ gap: 14 }}>
            {[
              { id: 'renter-free', title: 'Renter ' + FREE_RENTER.label, price: FREE_RENTER.price, paid: false, tier: 'free', items: RENTER_FREE_FEATURES },
              ...[RENTER_PAID_PLANS.renter_plus, RENTER_PAID_PLANS.renter_elite].map((d) => ({
                id: d.id as string, title: d.label, price: usd(d.monthlyCents), paid: true, tier: d.tier as string,
                items: paidRenterFeatures(d, renterSuper(d.tier)),
              })),
            ].map((r) => (
              <B3Card key={r.id} testID={'pricing-' + r.id}>
                {!!user && !signedInHost && (renterTier || 'free') === r.tier
                  ? <B3Pill label="Current plan" tone="coral" testID="pricing-current-plan" />
                  : <B3Pill label={r.paid ? 'Free during beta · Coming soon' : 'Active today'} tone={r.paid ? 'tint' : 'coral'} wrap={r.paid} />}
                <B3H3>{r.title}</B3H3>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap' }}>
                  <Text style={[{ fontSize: 32, fontWeight: '800', color: B3.ink, letterSpacing: -0.8 }, displayFont]}>{r.price}</Text>
                  <Text style={[{ fontSize: 14, color: B3.ink2, marginLeft: 4 }, bodyFont]}>/ mo</Text>
                </View>
                <View style={{ gap: 8 }}>
                  {r.items.map((f, i) => (
                    <View key={i} style={{ flexDirection: 'row', gap: 6 }}>
                      <Text style={[{ fontSize: 14, lineHeight: 22, fontWeight: '800', color: B3.ink }, bodyFont]}>✓</Text>
                      <Text style={[{ flex: 1, fontSize: 14, lineHeight: 22, color: B3.ink }, bodyFont]}>{f}</Text>
                    </View>
                  ))}
                </View>
              </B3Card>
            ))}
          </View>
          ) : (
          <B3Card testID="pricing-host-plans" style={{ gap: 14 }}>
            <B3H2>{accountType === 'agent' ? 'Agent plans' : accountType === 'company' ? 'Company plans' : 'Host plans'}</B3H2>
            {/* TODO(Batch 8): point this to Settings › Plans & billing › Manage subscription (S17). */}
            <B3Link label="Manage subscription" testID="pricing-manage-subscription"
              onPress={() => navigation.navigate('Main', { screen: 'Profile', params: { screen: 'ManageSubscription' } })} />
            <B3Sub>Free to start for hosts and renters. Paid host tiers launch after beta.</B3Sub>
            <B3Grid cols={4} gap={16}>
              {plansFor(accountType).map((d) => (
                <View key={d.id} testID={'pricing-' + d.id} style={{ flexGrow: 1, backgroundColor: B3.canvas, borderRadius: 16, borderWidth: 1, borderColor: B3.line, padding: 18, gap: 10 }}>
                  {current === d.id ? <B3Pill label="Current plan" tone="coral" testID="pricing-current-plan" /> : d.monthlyCents !== 0 ? <B3Pill label="Free during beta · Coming soon" tone="tint" wrap /> : null}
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
          )}
        </B3Container>
      </ScrollView>
    </View>
  );
}
