/** Boost vs Super: shared explainers, plan lines and Manage subscription sections (Designer spec, surfaces 7–9). */
import React, { useEffect, useState } from 'react';
import { View, Text, Platform, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { PLANS, RENTER_PAID_PLANS, resolvePlanId, type AccountType } from '../../supabase/functions/_shared/pricing.ts';
import { weeklyAllowanceForPlan, SUPER_MESSAGE_PACKS, HOST_SUPER_MESSAGE_PLANS, RENTER_SUPER_MESSAGE_PLANS } from '../../supabase/functions/_shared/superMessageCatalog.ts';
import {
  BOOST_EXPLAINER_PROFILE, BOOST_EXPLAINER_LISTING, SUPER_EXPLAINER, EXPLAINER_COLOR,
  BOOST_SUPER_NAV_COPY, BOOST_SUPER_PLAN_COPY, SUPER_STAR_COLOR, SUPER_BORDER_COLOR,
} from '../../constants/boostVsSuperCopy';
import { SUPER_MESSAGE_COPY } from '../../constants/superMessageCopy';
import { SuperStarIcon } from '../superMessage/SuperStarIcon';
import { BBtn, BODY, BODY_600, BODY_700, BoostTile, BoostedBadge, TrendUp, T, DISPLAY } from './BoostKit';
import { useProfileBoostStatus } from '../../hooks/useProfileBoost';
import { isHostSide, resolveAppRole } from '../../utils/roleAccess';
import { getMySuperMessageBalance, type SuperMessageBalance } from '../../services/superMessageService';
import { BETA_MODE } from '../../constants/betaConfig';

export type PlanAudience = 'renter' | 'host' | 'agent' | 'company';

export const isBoostOrSuperFeature = (label: string): boolean => /\bboosts?\b|\bsuper messages?\b/i.test(label);

export function boostSuperPlanLines(
  audience: PlanAudience,
  id: string | null | undefined,
  weeklyOverride?: number,
): { boost: string; super: string } {
  const key = String(id || '').toLowerCase();
  let boost: string;
  let weekly = 0;
  if (audience === 'renter') {
    const paid = key.includes('elite') ? RENTER_PAID_PLANS.renter_elite : key.includes('plus') ? RENTER_PAID_PLANS.renter_plus : null;
    boost = paid && paid.freeBoostsPerMonth > 0
      ? BOOST_SUPER_PLAN_COPY.renterMonthly(paid.freeBoostsPerMonth)
      : BOOST_SUPER_PLAN_COPY.renterWeekly;
    weekly = RENTER_SUPER_MESSAGE_PLANS.find((p) => p.id === (paid ? paid.tier : 'free'))?.weekly ?? 0;
  } else {
    const canonical = resolvePlanId(key === 'company_free' ? 'company_starter' : (key || 'free'), audience as AccountType);
    const d = PLANS[canonical];
    boost = BOOST_SUPER_PLAN_COPY.hostBoost(d.freeBoostsPerMonth);
    const hostRow: Record<string, string> = { host_free: 'host-free', host_starter: 'starter', host_pro: 'pro', host_business: 'business' };
    weekly = hostRow[canonical]
      ? HOST_SUPER_MESSAGE_PLANS.find((p) => p.id === hostRow[canonical])?.weekly ?? 0
      : weeklyAllowanceForPlan(d.accountType, d.id);
  }
  if (typeof weeklyOverride === 'number') weekly = weeklyOverride;
  return { boost, super: weekly > 0 ? BOOST_SUPER_PLAN_COPY.superWeek(weekly) : BOOST_SUPER_PLAN_COPY.superBeta };
}

const card: ViewStyle = { backgroundColor: T.card, borderWidth: 1, borderColor: T.line, borderRadius: 16, padding: 16, gap: 12, minWidth: 0 };
const explainer = { fontSize: 14, lineHeight: 20, fontWeight: '400' as const, color: EXPLAINER_COLOR };

export function SuperHeaderIcon({ size = 44 }: { size?: number }) {
  return (
    <View aria-hidden style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: SUPER_BORDER_COLOR, alignItems: 'center', justifyContent: 'center' }}>
      <SuperStarIcon size={Math.round(size / 2)} />
    </View>
  );
}

export function BoostSuperExplainers({ listing = false, style }: { listing?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <View testID="boost-super-explainers" style={[card, { marginVertical: 16, width: '100%' }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
        <View style={{ marginTop: 1 }}><TrendUp size={18} color={T.ink} /></View>
        <Text style={[BODY, explainer, { flex: 1 }]}>{listing ? BOOST_EXPLAINER_LISTING : BOOST_EXPLAINER_PROFILE}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
        <View style={{ marginTop: 1 }}><SuperStarIcon size={18} /></View>
        <Text style={[BODY, explainer, { flex: 1 }]}>{SUPER_EXPLAINER}</Text>
      </View>
    </View>
  );
}

export function audienceForHostType(hostType?: string | null): PlanAudience {
  return hostType === 'agent' ? 'agent' : hostType === 'company' ? 'company' : 'host';
}

function Line({ kind, text }: { kind: 'boost' | 'super'; text: string }) {
  return (
    <View testID={kind === 'boost' ? 'plan-boost-line' : 'plan-super-line'} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
      <View style={{ marginTop: 1 }}>{kind === 'boost' ? <TrendUp size={18} color={T.ink} /> : <SuperStarIcon size={18} color={SUPER_STAR_COLOR} />}</View>
      <Text style={[BODY, { flex: 1, fontSize: 14, lineHeight: 20, color: T.ink }]}>{text}</Text>
    </View>
  );
}

export function BoostSuperPlanLines({
  audience, planId, weekly, divider = true, style,
}: { audience: PlanAudience; planId: string | null | undefined; weekly?: number; divider?: boolean; style?: StyleProp<ViewStyle> }) {
  const lines = boostSuperPlanLines(audience, planId, weekly);
  return (
    <View style={[{ gap: 12, marginTop: 4 }, style]}>
      {divider ? <View style={{ height: 1, backgroundColor: T.line, width: '100%' }} /> : null}
      <Line kind="boost" text={lines.boost} />
      <Line kind="super" text={lines.super} />
    </View>
  );
}

function useSubscriptionPlanAudience(plan?: string | null): { audience: PlanAudience; planId: string } {
  const { user } = useAuth();
  const role = resolveAppRole((user ?? null) as any);
  const p = String(plan || '').toLowerCase();
  if (p.startsWith('agent_')) return { audience: 'agent', planId: p };
  if (p.startsWith('company_')) return { audience: 'company', planId: p };
  if (p.startsWith('host_')) return { audience: 'host', planId: p };
  if (isHostSide(role)) {
    return { audience: role === 'agent' || role === 'company' ? role : 'host', planId: p };
  }
  return { audience: 'renter', planId: p };
}

export function SubscriptionBoostSuperLines({ plan, style }: { plan?: string | null; style?: StyleProp<ViewStyle> }) {
  const { audience, planId } = useSubscriptionPlanAudience(plan);
  return <BoostSuperPlanLines audience={audience} planId={planId} style={[{ marginTop: 16 }, style]} />;
}

export function SubscriptionBoostSuperSections({ plan, style }: { plan?: string | null; style?: StyleProp<ViewStyle> }) {
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const { audience, planId } = useSubscriptionPlanAudience(plan);
  const host = audience !== 'renter';
  const boost = useProfileBoostStatus(!host);
  const [bal, setBal] = useState<SuperMessageBalance | null>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let alive = true;
    getMySuperMessageBalance()
      .then((b) => { if (alive) { setBal(b); setLoaded(true); } })
      .catch(() => { if (alive) setLoaded(true); });
    return () => { alive = false; };
  }, []);
  const lines = boostSuperPlanLines(audience, planId);
  const desktop = Platform.OS === 'web' && width >= 1024;
  const beta = BETA_MODE || (bal ? !bal.chargingEnabled : true);
  const active = !host && !!boost.status?.isBoosted && boost.secondsLeft > 0;
  const heading = [DISPLAY, { flexShrink: 1 as const, fontSize: 18, lineHeight: 23, color: T.ink }];

  return (
    <View testID="subscription-boost-super" style={[{ flexDirection: desktop ? 'row' : 'column', gap: 16 }, style]}>
      <View testID="subscription-boosts" style={[card, desktop && { flex: 1 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <BoostTile />
          <Text accessibilityRole="header" style={heading}>{BOOST_SUPER_NAV_COPY.boostsRow}</Text>
        </View>
        <Text style={[BODY, explainer]}>{host ? BOOST_EXPLAINER_LISTING : BOOST_EXPLAINER_PROFILE}</Text>
        {active ? <BoostedBadge msLeft={boost.secondsLeft * 1000} style={{ alignSelf: 'flex-start' }} /> : null}
        <View style={{ height: 1, backgroundColor: T.line }} />
        <Line kind="boost" text={lines.boost} />
        <BBtn kind="outline" label={BOOST_SUPER_NAV_COPY.viewBoosts} onPress={() => {
          if (host) navigation.navigate(Platform.OS === 'web' ? 'WebBoostManagement' : 'BoostManagement');
          else navigation.navigate('WebProfileBoost');
        }} />
      </View>
      <View testID="subscription-super-messages" style={[card, desktop && { flex: 1 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <SuperHeaderIcon />
          <Text accessibilityRole="header" style={heading}>{BOOST_SUPER_NAV_COPY.superRow}</Text>
        </View>
        <Text style={[BODY, explainer]}>{SUPER_EXPLAINER}</Text>
        {bal ? (
          <Text style={[BODY_600, { fontSize: 15, lineHeight: 20, color: T.ink }]}>
            {beta || bal.weeklyAllowance <= 0
              ? SUPER_MESSAGE_COPY.dailyLeftLine(bal.dailyRemaining, bal.dailyLimit)
              : bal.weeklyRemaining + ' of ' + bal.weeklyAllowance + ' left this week'}
          </Text>
        ) : loaded ? <Text style={[BODY, explainer]}>{BOOST_SUPER_PLAN_COPY.balanceUnavailable}</Text> : null}
        {beta ? <Text style={[BODY, explainer]}>{SUPER_MESSAGE_COPY.betaAllowance}</Text> : null}
        <View style={{ height: 1, backgroundColor: T.line }} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <Text accessibilityRole="header" style={[BODY_700, { fontSize: 16, color: T.ink }]}>{BOOST_SUPER_NAV_COPY.superPacksTitle}</Text>
          <View style={{ backgroundColor: '#FFF1EF', borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10 }}>
            <Text style={[BODY_700, { fontSize: 14, lineHeight: 20, color: T.ink }]}>{SUPER_MESSAGE_COPY.comingSoonLabel}</Text>
          </View>
        </View>
        {SUPER_MESSAGE_PACKS.map((p) => (
          <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: T.line, borderRadius: 12, padding: 12 }}>
            <SuperStarIcon size={18} />
            <Text style={[BODY_600, { flex: 1, fontSize: 14, lineHeight: 20, color: T.ink }]}>{p.title}</Text>
            <Text style={[BODY_700, { fontSize: 14, lineHeight: 20, color: T.ink }]}>{p.priceLabel}</Text>
          </View>
        ))}
        <BBtn kind="outline" label={BOOST_SUPER_NAV_COPY.viewSuperMessages} onPress={() => navigation.navigate('WebSuperMessages')} />
      </View>
    </View>
  );
}
