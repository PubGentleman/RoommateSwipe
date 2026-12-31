import React, { useEffect, useState } from 'react';
import { SuperMessagePackPreviewLink } from '../../components/superMessage/SuperMessagePackPreview';
import { View, Text, Pressable, Platform } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { BETA_MODE } from '../../constants/betaConfig';
import { plansFor, RENTER_PAID_PLANS, type PlanDef } from '../../supabase/functions/_shared/pricing.ts';
import { RENTER_PLAN_LIMITS } from '../../constants/renterPlanLimits';
import { RENTER_SUPER_MESSAGE_PLANS, SUPER_MESSAGE_DAILY_LIMIT, weeklyAllowanceForPlan } from '../../supabase/functions/_shared/superMessageCatalog.ts';
import { getSubscription } from '../../services/subscriptionService';
import { notify } from '../../components/batch8/b8notify';
import {
  B8, B8Page, B8Card, B8Pill, B8Button, B8Notice, B8Text, BETA_LINE, BETA_PILL, FREE_TO_START, BODY, DISPLAY, useB8Wide,
} from '../../components/batch8/b8ui';

const usd = (cents: number | null) => (!cents ? '$0' : '$' + (cents / 100).toFixed(2));

type Card = { id: string; name: string; cents: number | null; lines: string[]; current: boolean; contract?: boolean };

function hostCards(type: 'host' | 'agent' | 'company', currentId: string | null): Card[] {
  return plansFor(type).map((d: PlanDef) => {
    const weekly = weeklyAllowanceForPlan(type, d.id);
    const lines = [
      d.listings === -1 ? 'Unlimited active listings' : d.listings + ' active listing' + (d.listings === 1 ? '' : 's'),
      (d.claimsPerMonth === -1 ? 'Unlimited claims' : String(d.claimsPerMonth) + (d.claimsPerMonth === 1 ? ' claim' : ' claims')) + ' a month' + (d.id === 'host_business' ? ' (fair use)' : ''),
      weekly === 0 ? 'Super messages free during beta (' + SUPER_MESSAGE_DAILY_LIMIT + '/day)' : weekly + ' Super messages a week after beta',
    ];
    if (d.activeGroups !== 0) lines.push(nOrU(d.activeGroups) + ' active group' + (d.activeGroups === 1 ? '' : 's'));
    return { id: d.id, name: d.label, cents: d.monthlyCents, lines, current: currentId === d.id, contract: !!d.contractOnly };
  });
}
const nOrU = (v: number) => (v === -1 ? 'Unlimited' : String(v));

function renterCards(current: string): Card[] {
  const free = RENTER_PLAN_LIMITS.free;
  const rows: Card[] = [
    { id: 'free', name: 'Free', cents: 0, current: current === 'free', lines: ['Browse NYC places, roommates & groups', free.piMessagesPerDay + ' Pi messages / day', 'Super messages free during beta (' + SUPER_MESSAGE_DAILY_LIMIT + '/day)'] },
  ];
  for (const id of ['plus', 'elite'] as const) {
    const p = id === 'plus' ? RENTER_PAID_PLANS.renter_plus : RENTER_PAID_PLANS.renter_elite;
    const l = RENTER_PLAN_LIMITS[id];
    const weekly = RENTER_SUPER_MESSAGE_PLANS.find((r) => r.id === id)?.weekly ?? 0;
    rows.push({
      id, name: p.label, cents: p.monthlyCents, current: current === id,
      lines: [
        l.dailySwipes === -1 ? 'Unlimited daily swipes' : l.dailySwipes + ' daily swipes',
        p.piPerDay + ' Pi messages / day',
        weekly + ' Super messages / week' + (id === 'elite' ? ' + Who liked you' : ''),
      ],
    });
  }
  return rows;
}

/** S15 Plans in-app and O10 onboarding plan step. Shared by web and native. */
export default function PlansB8Screen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user, activeMode, completeOnboardingStep } = useAuth() as any;
  const wide = useB8Wide();
  const hostType = user?.hostType;
  const isHost = !!(hostType || user?.role === 'host') && (activeMode ?? user?.activeMode) !== 'renter';
  const accountType: 'host' | 'agent' | 'company' = hostType === 'agent' ? 'agent' : hostType === 'company' ? 'company' : 'host';
  const compare = route?.name === 'WebPlanComparison' || route?.name === 'PlanComparison';
  const [tab, setTab] = useState<'renter' | 'host'>(isHost || compare ? 'host' : 'renter');
  const [subPlan, setSubPlan] = useState<string>('');
  const inOnboarding = user?.onboardingStep === 'plan';
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user?.id) return;
    getSubscription(user.id).then((s: any) => setSubPlan(String(s?.plan ?? ''))).catch(() => undefined);
  }, [user?.id]);

  const renterCurrent = ['plus', 'renter_plus'].includes(subPlan) ? 'plus' : ['elite', 'renter_elite'].includes(subPlan) ? 'elite' : 'free';
  const hostCurrent = (() => {
    const raw = String(user?.agentPlan || subPlan || '').toLowerCase();
    if (accountType === 'agent') return raw ? (raw.startsWith('agent_') ? raw : raw === 'free' ? 'agent_free' : 'agent_' + raw) : 'agent_free';
    if (accountType === 'company') return raw ? (raw.startsWith('company_') ? raw : 'company_' + raw) : 'company_starter';
    return raw ? (raw.startsWith('host_') ? raw : 'host_' + raw) : 'host_free';
  })();

  const onContinue = async () => {
    if (inOnboarding && completeOnboardingStep) {
      setBusy(true);
      try { await completeOnboardingStep('complete'); } catch (e: any) { notify(e?.message || 'Could not continue. Please try again.'); }
      finally { setBusy(false); }
      return;
    }
    try { navigation.navigate((Platform.OS === 'web' ? 'WebManageSubscription' : 'ManageSubscription') as never); } catch { /* no-op */ }
  };

  if (compare) return <HostCompare type={accountType} currentId={isHost ? hostCurrent : null} />;

  const cards = tab === 'renter' ? renterCards(isHost ? '' : renterCurrent) : hostCards(isHost ? accountType : 'host', isHost ? hostCurrent : null);

  return (
    <B8Page title="Plans" testID="plans-b8">
      <B8Card testID="plans-beta-banner">
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={[{ fontSize: 16, fontWeight: '700', color: B8.ink }, DISPLAY]}>{BETA_LINE}</Text>
            <B8Text muted style={{ marginTop: 4 }}>{FREE_TO_START} Paid plans below are preview pricing for launch.</B8Text>
          </View>
          {BETA_MODE ? <B8Pill label="Beta" tone="ok" /> : null}
        </View>
      </B8Card>
      <View style={{ flexDirection: 'row', backgroundColor: B8.card, borderRadius: 999, padding: 4, borderWidth: 1, borderColor: B8.line, alignSelf: wide ? 'flex-start' : 'stretch' }} accessibilityRole="tablist">
        {(['renter', 'host'] as const).map((t) => {
          const on = tab === t;
          return (
            <Pressable key={t} onPress={() => setTab(t)} accessibilityRole="tab" accessibilityState={{ selected: on }} testID={'plans-tab-' + t}
              style={{ flex: wide ? undefined : 1, minHeight: 44, paddingHorizontal: 20, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? B8.ink : 'transparent' }}>
              <Text style={[{ fontSize: 14, fontWeight: '700', color: on ? '#FFFFFF' : B8.ink }, BODY]}>{t === 'renter' ? 'Renter plans' : 'Host plans'}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={[wide ? { flexDirection: 'row', alignItems: 'stretch' } : null, { gap: 16 }]}>
        {cards.map((c) => (
          <View key={c.id} testID={'plans-card-' + c.id} style={{ flex: wide ? 1 : undefined, backgroundColor: B8.card, borderRadius: 16, borderWidth: c.current ? 2 : 1, borderColor: c.current ? B8.ink : B8.line, padding: 18, gap: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[{ fontSize: 18, fontWeight: '700', color: B8.ink }, DISPLAY]}>{c.name}</Text>
              {c.current ? <B8Pill label="Current plan" tone="neutral" /> : null}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap' }}>
              <Text style={[{ fontSize: 32, fontWeight: '800', color: B8.ink }, DISPLAY]}>{c.contract ? 'Custom' : usd(c.cents)}</Text>
              {c.cents ? <Text style={[{ fontSize: 14, color: B8.muted }, BODY]}> /mo after beta</Text> : null}
            </View>
            {c.cents ? <B8Pill label={BETA_PILL} /> : null}
            {c.lines.map((l) => (
              <View key={l} style={{ flexDirection: 'row', gap: 8 }}>
                <Text style={[{ fontSize: 14, fontWeight: '800', color: B8.ink }, BODY]}>✓</Text>
                <Text style={[{ flex: 1, fontSize: 14, lineHeight: 20, color: B8.ink }, BODY]}>{l}</Text>
              </View>
            ))}
          </View>
        ))}
      </View>
      {tab === 'host' ? (
        <B8Button label="Host plan comparison" onPress={() => { try { navigation.navigate((Platform.OS === 'web' ? 'WebPlanComparison' : 'PlanComparison') as never); } catch { /* */ } }} testID="plans-host-compare" style={{ alignSelf: 'flex-start' }} />
      ) : null}
      <B8Card title="Super message packs" testID="plans-super-packs">
        <SuperMessagePackPreviewLink />
      </B8Card>
      <B8Button label={busy ? 'Loading…' : inOnboarding ? 'Continue to Rhome' : 'Manage subscription'} variant={inOnboarding ? 'coral' : 'outline'} onPress={onContinue} testID="plans-continue" style={{ alignSelf: 'flex-start' }} />
    </B8Page>
  );
}

/** S16 Host plan comparison. */
function HostCompare({ type, currentId }: { type: 'host' | 'agent' | 'company'; currentId: string | null }) {
  const plans = plansFor(type === 'agent' || type === 'company' ? type : 'host');
  const cols = plans.filter((p) => !p.contractOnly);
  const rows: { label: string; get: (d: PlanDef) => string }[] = [
    { label: 'Active listings', get: (d) => nOrU(d.listings) },
    { label: 'Monthly claims', get: (d) => nOrU(d.claimsPerMonth) + ' / mo' + (d.id === 'host_business' ? ' (fair use)' : '') },
    { label: 'Active groups', get: (d) => nOrU(d.activeGroups) },
    { label: 'Pi calls / month', get: (d) => nOrU(d.piCallsPerMonth) },
    { label: 'AI chat / day', get: (d) => nOrU(d.aiChatPerDay) },
    { label: 'Outreach / day', get: (d) => nOrU(d.outreachPerDay) },
  ];
  const priceLine = cols.map((d) => d.label.replace(/^(Host|Agent|Company) /, '') + ' ' + usd(d.monthlyCents)).join(' · ');
  return (
    <B8Page title="Host plan comparison" testID="host-plan-compare">
      <B8Notice>{BETA_LINE}</B8Notice>
      <B8Text muted>{'Host plans after beta: ' + priceLine + '.'}</B8Text>
      <B8Card testID="host-plan-compare-table" style={{ padding: 0, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row', backgroundColor: B8.canvas, paddingVertical: 10, paddingHorizontal: 12 }}>
          <Text style={[{ flex: 1.4, fontSize: 14, fontWeight: '700', color: B8.ink }, BODY]}>Feature</Text>
          {cols.map((d) => (
            <Text key={d.id} style={[{ flex: 1, fontSize: 14, fontWeight: '700', color: B8.ink, textAlign: 'center' }, BODY]}>{d.label.replace(/^(Host|Agent|Company) /, '') + ' (' + usd(d.monthlyCents) + ')'}</Text>
          ))}
        </View>
        {rows.map((r) => (
          <View key={r.label} style={{ flexDirection: 'row', paddingVertical: 12, paddingHorizontal: 12, borderTopWidth: 1, borderTopColor: B8.line }}>
            <Text style={[{ flex: 1.4, fontSize: 14, color: B8.ink }, BODY]}>{r.label}</Text>
            {cols.map((d) => (
              <Text key={d.id} style={[{ flex: 1, fontSize: 14, color: B8.ink, textAlign: 'center', fontWeight: currentId === d.id ? '800' : '500' }, BODY]}>{r.get(d)}</Text>
            ))}
          </View>
        ))}
      </B8Card>
    </B8Page>
  );
}
