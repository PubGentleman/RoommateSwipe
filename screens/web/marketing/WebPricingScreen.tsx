import React, { useState } from 'react';
import { useAuth } from '../../../contexts/AuthContext';
import { isHostSide, resolveAppRole } from '../../../utils/roleAccess';
import { SUPER_MESSAGE_COPY } from '../../../constants/superMessageCopy';
import { View, Text, Pressable, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { PublicBatch3Shell } from './_publicBatch3Shell';
import { B3, B3Link, B3Container, B3Display, B3Lead, B3Sub, B3H2, B3H3, B3Pill, B3Button, B3Card, B3Grid, useB3Width } from './_batch3';
import { FONT_BODY, FONT_DISPLAY } from './_shell';
import { PLANS, plansFor, RENTER_PAID_PLANS, type PlanDef, type RenterPaidPlanDef } from '../../../supabase/functions/_shared/pricing.ts';
import { weeklyAllowanceForPlan, RENTER_SUPER_MESSAGE_PLANS, HOST_SUPER_MESSAGE_PLANS, SUPER_MESSAGE_DAILY_LIMIT } from '../../../supabase/functions/_shared/superMessageCatalog.ts';
import { BETA_MODE } from '../../../constants/betaConfig';
import { RENTER_PLAN_LIMITS } from '../../../constants/renterPlanLimits';

/**
 * /pricing — Redesign Batch 3 (P03). Layout and styling from BATCH-3-SPEC.md.
 * Plan names, prices, bullets and limits come from the approved code data, not the mock:
 *  - prices/limits: supabase/functions/_shared/pricing.ts (PLANS, RENTER_PAID_PLANS)
 *  - Super message weekly allowances: supabase/functions/_shared/superMessageCatalog.ts
 * BETA_MODE stays on: paid plans are shown as "Coming soon" with an informational
 * "Available at launch" button. Nothing here starts a purchase.
 */

const usd = (cents: number) => (cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`);
const plural = (v: number, one: string, many: string) => `${v} ${v === 1 ? one : many}`;
const superWeek = (n: number) => `${plural(n, 'Super message', 'Super messages')}/week`;

const renterSuper = (id: string) => RENTER_SUPER_MESSAGE_PLANS.find((p) => p.id === id)?.weekly ?? 0;
const hostSuper = (id: string) => HOST_SUPER_MESSAGE_PLANS.find((p) => p.id === id)?.weekly ?? 0;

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

const n = (v: number, one: string, many: string) => (v === -1 ? `Unlimited ${many}` : `${v} ${v === 1 ? one : many}`);
// Host bullets, same rules as the live page (planFeatures) plus the weekly Super allowance.
function hostFeatures(d: PlanDef, weeklySuper: number): string[] {
  const out: string[] = [n(d.listings, 'active listing', 'active listings')];
  // Business already lists its monthly claims in features ('40 claims a month (fair use)').
  if (d.claimsPerMonth !== 0 && !(d.id === 'host_business' && d.features.some((f) => f.includes('claims a month')))) out.push(`${d.claimsPerMonth === -1 ? 'Unlimited' : d.claimsPerMonth} group request${d.claimsPerMonth === 1 ? '' : 's'} a month`);
  if (d.seats > 1 || d.seats === -1) out.push(n(d.seats, 'seat', 'seats'));
  for (const f of d.features) {
    if (/^(\d+|unlimited) listings?$/i.test(f.trim())) continue;
    out.push(f);
  }
  out.push(superWeek(weeklySuper));
  return out;
}

function FeatureList({ items, size = 15 }: { items: string[]; size?: number }) {
  return (
    <View style={{ gap: 8 }}>
      {items.map((t, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6 }}>
          <Text style={[{ fontSize: size, lineHeight: 22, fontWeight: '800', color: B3.ink }, FONT_BODY]}>✓</Text>
          <Text style={[{ flex: 1, fontSize: size, lineHeight: 22, color: B3.ink }, FONT_BODY]}>{t}</Text>
        </View>
      ))}
    </View>
  );
}

function Price({ amount, period }: { amount: string; period?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap' }}>
      <Text style={[{ fontSize: 32, fontWeight: '800', color: B3.ink, letterSpacing: -0.8 }, FONT_DISPLAY]}>{amount}</Text>
      {period ? <Text style={[{ fontSize: 14, color: B3.ink2, marginLeft: 4 }, FONT_BODY]}>{period}</Text> : null}
    </View>
  );
}

function SegButton({ label, on, onPress, testID }: { label: string; on: boolean; onPress: () => void; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={{ height: 40, paddingHorizontal: 20, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? B3.surface : 'transparent', ...(on && Platform.OS === 'web' ? ({ boxShadow: '0 1px 3px rgba(17,17,17,0.08)' } as any) : {}), ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}) }}
    >
      <Text style={[{ fontSize: 15, fontWeight: '700', color: on ? B3.ink : B3.ink2 }, FONT_BODY]}>{label}</Text>
    </Pressable>
  );
}

type HostPricingContext = {
  accountType: 'host' | 'agent' | 'company';
  currentPlanId: string | null;
};
export type { HostPricingContext };

export default function WebPricingScreen({ initialTab = 'renters', hostContext }: { initialTab?: 'renters' | 'hosts'; hostContext?: HostPricingContext } = {}) {
  if (Platform.OS !== 'web') return null;
  const navigation = useNavigation<any>();
  const { mobile } = useB3Width();
  const { user } = useAuth();
  const signedInHost = !!user && isHostSide(resolveAppRole(user as any));
  const defaultTab: 'renters' | 'hosts' = hostContext || initialTab === 'hosts' || signedInHost ? 'hosts' : 'renters';
  const [selectedTab, setTab] = useState<'renters' | 'hosts' | null>(null);
  const tab = selectedTab ?? defaultTab;
  const go = (k: string) => { try { navigation.navigate(k); } catch { /* no-op */ } };

  const plus = RENTER_PAID_PLANS.renter_plus;
  const elite = RENTER_PAID_PLANS.renter_elite;
  const hosts: { d: PlanDef; superId: string }[] = [
    { d: PLANS.host_free, superId: 'host-free' },
    { d: PLANS.host_starter, superId: 'starter' },
    { d: PLANS.host_pro, superId: 'pro' },
    { d: PLANS.host_business, superId: 'business' },
  ];
  let visibleHosts = hosts;
  if (hostContext && hostContext.accountType !== 'host') {
    visibleHosts = plansFor(hostContext.accountType).map((d) => ({ d, superId: '' }));
  }
  const hostTitle = hostContext?.accountType === 'agent' ? 'Agent plans' : hostContext?.accountType === 'company' ? 'Company plans' : 'Host plans';
  const paidComingSoon = BETA_MODE; // plans visible, nothing charged

  return (
    <PublicBatch3Shell active="WebPricing">
      <B3Container>
        <View style={{ gap: 14, alignItems: 'flex-start' }}>
          <B3Pill label="Paid plans coming soon" tone="tint" testID="pricing-beta-pill" />
          <B3Display>Simple pricing for NYC renters and hosts.</B3Display>
          <Text testID="pricing-beta-notice" style={[{ fontSize: 15, lineHeight: 22, fontWeight: '600', color: B3.ink }, FONT_BODY]}>{SUPER_MESSAGE_COPY.betaLabel}</Text>
          <B3Lead>Free to start for hosts and renters. Paid upgrades are off during beta — every core browse, match, and direct messaging tool is open today.</B3Lead>
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: B3.segBg, borderRadius: 12, padding: 4, gap: 4 }}>
            <SegButton label="Renters" testID="pricing-tab-renters" on={tab === 'renters'} onPress={() => setTab('renters')} />
            <SegButton label="Hosts" testID="pricing-tab-hosts" on={tab === 'hosts'} onPress={() => setTab('hosts')} />
          </View>
        </View>

        {tab === 'renters' ? (<View testID="pricing-renters-view">
          <B3Grid cols={3}>
            <B3Card style={{ flexGrow: 1 }} testID="pricing-renter-free">
              <B3Pill label="Active today" tone="coral" />
              <B3H3>Renter {FREE_RENTER.label}</B3H3>
              <Price amount={FREE_RENTER.price} period="/ mo" />
              <FeatureList items={RENTER_FREE_FEATURES} />
              <View style={{ marginTop: 'auto' as any }}>
                <B3Button label="Get started free" full onPress={() => go('WebSignUp')} href="/signup" />
              </View>
            </B3Card>
            {[plus, elite].map((d) => (
              <B3Card key={d.id} style={d.id === 'renter_plus' ? { flexGrow: 1, borderWidth: 2, borderColor: B3.ink } : { flexGrow: 1 }} testID={`pricing-${d.id}`}>
                <B3Pill label="Free during beta · Coming soon" tone="tint" wrap testID="pricing-beta-plan-pill" />
                <B3H3>{d.label}</B3H3>
                <Price amount={usd(d.monthlyCents)} period="/ mo" />
                <FeatureList items={paidRenterFeatures(d, renterSuper(d.tier))} />
                <View style={{ marginTop: 'auto' as any }}>
                  <B3Button label={paidComingSoon ? 'Available at launch' : 'Available at launch'} variant="outline" full disabled />
                </View>
              </B3Card>
            ))}
          </B3Grid>
        </View>) : null}

        {tab === 'hosts' ? (<View testID="pricing-hosts-view">
          <B3Card testID="pricing-host-plans" style={{ gap: 14 }}>
            <B3H2>{hostTitle}</B3H2>
            {hostContext ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 20 }}>
                {/* TODO(Batch 8): point this to Settings › Plans & billing › Manage subscription (S17). */}
                <B3Link label="Manage subscription" href="/profile/subscription" onPress={() => go('WebManageSubscription')} testID="pricing-manage-subscription" />
              </View>
            ) : null}
            <B3Sub>Free to start for hosts and renters. Paid host tiers launch after beta.</B3Sub>
            <B3Grid cols={visibleHosts.length === 3 ? 3 : 4} gap={16}>
              {visibleHosts.map(({ d, superId }) => {
                const free = !d.monthlyCents && !d.contractOnly;
                const current = hostContext?.currentPlanId === d.id;
                const weekly = superId ? hostSuper(superId) : weeklyAllowanceForPlan(d.accountType, d.id);
                return (
                  <View key={d.id} testID={`pricing-${d.id}`} style={{ flexGrow: 1, backgroundColor: B3.canvas, borderRadius: 16, borderWidth: 1, borderColor: B3.line, padding: mobile ? 18 : 24, gap: 10 }}>
                    {current ? <B3Pill label="Current plan" tone="coral" testID="pricing-current-plan" /> : !free ? <B3Pill label="Free during beta · Coming soon" tone="tint" wrap testID="pricing-beta-plan-pill" /> : null}
                    <B3H3>{d.label}</B3H3>
                    {d.contractOnly ? <Price amount="Custom" /> : <Price amount={usd(d.monthlyCents ?? 0)} period={free ? undefined : '/mo'} />}
                    <FeatureList items={hostFeatures(d, weekly)} size={14} />
                  </View>
                );
              })}
            </B3Grid>
          </B3Card>
        </View>) : null}
      </B3Container>
    </PublicBatch3Shell>
  );
}
