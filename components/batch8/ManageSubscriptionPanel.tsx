/**
 * Redesign Batch 8b + addendum: S17 Manage subscription (Settings › Plans & billing › Manage subscription).
 * Shared by web (WebManageSubscriptionScreen) and native (ManageSubscriptionScreen), renter and host.
 *
 * Absorbs the old host management screens (web WebHostPricing legacy management + WebHostSubscription,
 * native HostSubscription / HostPricing management): billing cycles Monthly / 3 Months / Annual, plan
 * change review + confirm, Enterprise Contact Sales (company accounts), Restore purchases (iOS only),
 * Super message usage, billing links, cancel / reactivate.
 *
 * Beta (BETA_MODE true, billing off): every upgrade/downgrade button is outlined; the review sheet's
 * confirm is disabled and shows "Free during beta. You won't be charged." No checkout, payment or
 * plan write is attached. Prices and limits come only from pricing.ts, renterPlanLimits.ts and
 * superMessageCatalog.ts.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, Modal, StyleSheet, Platform, ActivityIndicator, Alert, Linking, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { BETA_MODE } from '../../constants/betaConfig';
import {
  plansFor, resolvePlanId, RENTER_PAID_PLANS, type PlanDef, type AccountType,
} from '../../supabase/functions/_shared/pricing.ts';
import { RENTER_PLAN_LIMITS } from '../../constants/renterPlanLimits';
import {
  RENTER_SUPER_MESSAGE_PLANS, HOST_SUPER_MESSAGE_PLANS, weeklyAllowanceForPlan,
  SUPER_MESSAGE_DAILY_LIMIT,
} from '../../supabase/functions/_shared/superMessageCatalog.ts';
import { getSubscription, cancelSubscription, reactivateSubscription } from '../../services/subscriptionService';
import { getMySuperMessageBalance, type SuperMessageBalance } from '../../services/superMessageService';
import { openEnterpriseSalesContact } from '../../constants/hostPlansByType';
import OfferGiftLine from '../OfferGiftLine';
import { useStripePayment } from '../../hooks/useStripePayment';
import { createBillingPortalUrl, openBillingPortal } from '../../services/billingPortalService';
import { configForCycle } from '../../utils/hostPlanPriceDisplay';
import { HOST_PLAN_CONFIGS, HOST_DOWNGRADE_CONFIG } from '../../constants/purchaseConfig';
import { confirmAction } from '../../screens/web/_actions';
import { notify } from './b8notify';
import {
  B8, B8Page, B8Grid, B8Card, B8Divider, B8Text, B8LinkRow, B8Button, B8Pill, B8Notice,
  BETA_LINE, BETA_PILL, BODY, DISPLAY, useB8Wide,
} from './b8ui';

type Cycle = 'monthly' | '3month' | 'annual';
const CYCLES: { id: Cycle; label: string; row: string }[] = [
  { id: 'monthly', label: 'Monthly', row: 'Monthly' },
  { id: '3month', label: '3 Months', row: 'Every 3 months' },
  { id: 'annual', label: 'Annual', row: 'Annual' },
];

const usd = (cents: number) => (cents === 0 ? '$0' : '$' + (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
/** Cycle total in cents, from pricing.ts: 3 months = 3 × monthly, annual = annualCents (10 × monthly). */
function cycleCents(monthlyCents: number | null, annualCents: number | null, cycle: Cycle): number {
  const m = monthlyCents ?? 0;
  if (cycle === '3month') return m * 3;
  if (cycle === 'annual') return annualCents ?? m * 10;
  return m;
}
const nOr = (v: number, word: string) => (v === -1 ? 'Unlimited' : String(v)) + ' ' + word;

type PlanCard = {
  id: string;
  label: string;
  monthlyCents: number | null;
  annualCents: number | null;
  contractOnly: boolean;
  lines: string[];
  limits: { label: string; value: string }[];
};

function hostCard(d: PlanDef): PlanCard {
  const weekly = weeklyAllowanceForPlan(d.accountType, d.id);
  const claims = (d.claimsPerMonth === -1 ? 'Unlimited' : String(d.claimsPerMonth)) + ' claim' + (d.claimsPerMonth === 1 ? '' : 's') + ' a month' + (d.id === 'host_business' ? ' (fair use)' : '');
  const lines = [
    d.listings === -1 ? 'Unlimited listings' : d.listings + ' active listing' + (d.listings === 1 ? '' : 's'),
    claims,
    weekly === 0 ? 'Super messages free during beta (' + SUPER_MESSAGE_DAILY_LIMIT + '/day)' : weekly + ' Super messages a week after beta',
  ];
  return {
    id: d.id, label: d.label, monthlyCents: d.monthlyCents, annualCents: d.annualCents, contractOnly: !!d.contractOnly, lines,
    limits: [
      { label: 'Active listings', value: d.listings === -1 ? 'Unlimited' : String(d.listings) },
      { label: 'Claims a month', value: d.claimsPerMonth === -1 ? 'Unlimited' : String(d.claimsPerMonth) },
      { label: 'Pi calls a month', value: d.piCallsPerMonth === -1 ? 'Unlimited' : String(d.piCallsPerMonth) },
      { label: 'Active groups', value: d.activeGroups === -1 ? 'Unlimited' : String(d.activeGroups) },
    ],
  };
}

function renterCards(): PlanCard[] {
  const free = RENTER_PLAN_LIMITS.free;
  const mk = (id: 'free' | 'plus' | 'elite'): PlanCard => {
    const l = RENTER_PLAN_LIMITS[id];
    const paid = id === 'plus' ? RENTER_PAID_PLANS.renter_plus : id === 'elite' ? RENTER_PAID_PLANS.renter_elite : null;
    const weekly = RENTER_SUPER_MESSAGE_PLANS.find((p) => p.id === id)?.weekly ?? 0;
    // Listed price from pricing.ts (Batch 3 decision: Plus $14.99, 25 Pi messages a day).
    const cents = paid ? paid.monthlyCents : 0;
    const pi = paid ? paid.piPerDay : free.piMessagesPerDay;
    return {
      id, label: id === 'free' ? 'Rhome Free' : paid!.label, monthlyCents: cents, annualCents: cents * 10, contractOnly: false,
      lines: [
        l.dailySwipes === -1 ? 'Unlimited daily swipes' : l.dailySwipes + ' daily swipes',
        pi + ' Pi messages / day',
        weekly === 0 ? 'Super messages free during beta (' + SUPER_MESSAGE_DAILY_LIMIT + '/day)' : weekly + ' Super messages / week' + (id === 'elite' ? ' + Who liked you' : ''),
      ],
      limits: [
        { label: 'Daily swipes', value: l.dailySwipes === -1 ? 'Unlimited' : String(l.dailySwipes) },
        { label: 'Pi messages a day', value: String(pi) },
        { label: 'Super messages a week', value: String(weekly) },
      ],
    };
  };
  return [mk('free'), mk('plus'), mk('elite')];
}

export default function ManageSubscriptionPanel() {
  const nav = useNavigation<any>();
  const auth = useAuth() as any;
  const user = auth?.user;
  const wide = useB8Wide();
  const { processPayment } = useStripePayment();
  const isWeb = Platform.OS === 'web';

  const hostType: string | undefined = user?.hostType;
  const isHostSide = !!(hostType || user?.role === 'host' || user?.role === 'agent' || user?.role === 'company');
  const accountType: AccountType = hostType === 'agent' ? 'agent' : hostType === 'company' ? 'company' : 'host';

  const [loading, setLoading] = useState(true);
  const [sub, setSub] = useState<any>(null);
  const [cycle, setCycle] = useState<Cycle>('monthly');
  const [review, setReview] = useState<PlanCard | null>(null);
  const [busy, setBusy] = useState(false);
  const [balance, setBalance] = useState<SuperMessageBalance | null>(null);
  const [balanceLoaded, setBalanceLoaded] = useState(false);
  const [restoreMsg, setRestoreMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    try { setSub(await getSubscription(user.id)); } catch { setSub(null); }
    setLoading(false);
  }, [user?.id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    let live = true;
    getMySuperMessageBalance().then((b) => { if (live) { setBalance(b); setBalanceLoaded(true); } }).catch(() => { if (live) setBalanceLoaded(true); });
    return () => { live = false; };
  }, [user?.id]);

  const go = (web: string, native: string, params?: any) => { try { nav.navigate((isWeb ? web : native) as any, params); } catch { /* no-op */ } };

  const cards: PlanCard[] = useMemo(() => {
    if (!isHostSide) return renterCards();
    return plansFor(accountType).filter((d) => !d.contractOnly).map(hostCard);
  }, [isHostSide, accountType]);

  const currentId = useMemo(() => {
    const raw = String(sub?.plan ?? '');
    if (!isHostSide) {
      const r = raw.toLowerCase();
      return r === 'plus' || r === 'renter_plus' ? 'plus' : r === 'elite' || r === 'renter_elite' ? 'elite' : 'free';
    }
    if (accountType === 'agent') {
      const a = String(user?.agentPlan || raw || '');
      return a ? resolvePlanId(a.startsWith('agent_') || a === 'free' || a === 'none' ? a : 'agent_' + a, 'agent') : 'agent_free';
    }
    if (accountType === 'company') {
      if (!raw) return 'company_starter';
      return resolvePlanId(raw.startsWith('company_') ? raw : 'company_' + raw, 'company');
    }
    return resolvePlanId(raw || 'free', 'host');
  }, [sub?.plan, isHostSide, accountType, user?.agentPlan]);

  const currentIdx = Math.max(0, cards.findIndex((c) => c.id === currentId));
  const current = cards[currentIdx] ?? cards[0];
  const isFreeCurrent = (current?.monthlyCents ?? 0) === 0;
  const cancelled = !!sub?.cancel_at_period_end || sub?.status === 'cancelling';
  const hasPaidSubscription = !!sub?.stripe_subscription_id || (!!sub && !isFreeCurrent);

  const onCancel = async () => {
    if (!user?.id) return;
    const msg = 'Cancel Subscription? Your plan stays active until the end of the billing period.';
    const ok = isWeb
      ? await confirmAction(msg, { title: 'Cancel Subscription?', confirmText: 'Yes, Cancel Plan', cancelText: 'Keep My Plan' })
      : await new Promise<boolean>((resolve) => Alert.alert('Cancel Subscription?', 'Your plan stays active until the end of the billing period.', [
          { text: 'Keep My Plan', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Yes, Cancel Plan', style: 'destructive', onPress: () => resolve(true) },
        ], { onDismiss: () => resolve(false) }));
    if (!ok) return;
    setBusy(true);
    try {
      await cancelSubscription(user.id);
      if (!isWeb && isHostSide && auth?.cancelHostSubscriptionAtPeriodEnd) await auth.cancelHostSubscriptionAtPeriodEnd();
      notify('Subscription cancelled. Access continues until the period ends.');
      await load();
    } catch (e: any) { notify(e?.message || 'Failed to update your plan. Please try again.'); }
    setBusy(false);
  };
  const onReactivate = async () => {
    if (!user?.id) return;
    setBusy(true);
    try {
      if (!isWeb && auth?.reactivateSubscription) await auth.reactivateSubscription();
      else await reactivateSubscription(user.id);
      notify('Subscription reactivated.');
      await load();
    } catch (e: any) { notify(e?.message || 'Failed to update your plan. Please try again.'); }
    setBusy(false);
  };

  const onRestore = async () => {
    setRestoreMsg(null);
    try {
      const { restorePurchases } = await import('../../lib/revenueCat');
      const result = await restorePurchases();
      if (result.success) setRestoreMsg('Purchases Restored. Your previous purchases have been restored.');
      else setRestoreMsg('Restore Failed. ' + (result.error || 'Please try again.'));
    } catch { setRestoreMsg('Error. Could not restore purchases. Please try again.'); }
  };

  const openPortal = async () => {
    setBusy(true);
    try {
      if (isWeb) await openBillingPortal();
      else {
        const url = await createBillingPortalUrl('https://rhomeapp.io/profile/subscription');
        await Linking.openURL(url);
      }
    } catch (e: any) { notify(e?.message || 'Could not open billing management.'); }
    setBusy(false);
  };

  const finishFirstTimeHost = async () => {
    if (!auth?.isFirstTimeHost || !auth?.completeHostOnboarding) return;
    setBusy(true);
    try {
      await auth.completeHostOnboarding();
      if (nav.canGoBack?.()) nav.goBack();
      else go('WebHostDashboard', 'HostTabs');
    } catch (e: any) { notify(e?.message || 'Could not finish setup. Please try again.'); }
    setBusy(false);
  };

  // Post-beta only. During beta the confirm button is disabled and has no handler.
  const confirmPlanChange = async () => {
    if (BETA_MODE || !review || !user?.id || !isHostSide || busy) return;
    const target = review;
    const idx = cards.findIndex((c) => c.id === target.id);
    setBusy(true);
    try {
      if ((target.monthlyCents ?? 0) === 0) {
        // Downgrade to Free takes effect at the end of the current billing period.
        try {
          await cancelSubscription(user.id);
        } catch (e: any) {
          if (String(e?.message || '').includes('Manage billing')) {
            setReview(null);
            setBusy(false);
            await openPortal();
            return;
          }
          throw e;
        }
        if (auth?.downgradeHostPlan) await auth.downgradeHostPlan(target.id);
        setReview(null);
        notify('Scheduled. You will move to the Free plan at the end of your billing period.');
        await load();
      } else if (idx < currentIdx && isWeb) {
        // Existing paid subscriptions change tiers through the payment provider.
        setReview(null);
        setBusy(false);
        await openPortal();
      } else if (idx < currentIdx && auth?.downgradeHostPlan) {
        await auth.downgradeHostPlan(target.id);
        setReview(null);
        notify('Scheduled. Your plan will change at the end of your billing period.');
      } else if (isWeb) {
        setReview(null);
        nav.navigate('WebPayment' as any, { plan: target.id, billingCycle: cycle, isHost: true });
      } else {
        const result = await processPayment(user.id, user.email || '', target.id, cycle, accountType);
        if (!result.success) throw new Error(result.error || 'Failed to update your plan. Please try again.');
        if (auth?.isFirstTimeHost && auth?.completeHostOnboarding) await auth.completeHostOnboarding();
        setReview(null);
        await load();
        notify('Payment received. Your plan will update when the payment is confirmed.');
      }
    } catch (e: any) {
      notify(e?.message || 'Failed to update your plan. Please try again.');
    }
    setBusy(false);
  };

  const renewalText = (target: PlanCard): string => {
    if (cards.findIndex((c) => c.id === target.id) < currentIdx) {
      return (target.monthlyCents ?? 0) === 0
        ? HOST_DOWNGRADE_CONFIG.disclaimer
        : 'Your plan will change at the end of your current billing period.';
    }
    const m = (target.monthlyCents ?? 0) / 100;
    const monthly = {
      ...HOST_PLAN_CONFIGS.starter,
      price: usd(target.monthlyCents ?? 0),
      disclaimer: "You will be charged " + usd(target.monthlyCents ?? 0) + " today and monthly after." + String.fromCharCode(10) + "Cancel anytime in Account Settings.",
    };
    return configForCycle(monthly, { monthlyPrice: m, threeMonthPrice: m * 3, annualPrice: (target.annualCents ?? (target.monthlyCents ?? 0) * 10) / 100 }, cycle).disclaimer;
  };

  if (!user) {
    return (
      <B8Page title="Manage subscription">
        <B8Card title="Sign in to manage your plan">
          <B8Button label="Sign in" variant="coral" onPress={() => go('Login', 'Login')} />
        </B8Card>
      </B8Page>
    );
  }

  const audience: 'renter' | 'host' = isHostSide ? 'host' : 'renter';
  const cycleLabel = CYCLES.find((c) => c.id === cycle)!.row;

  const planCards = (
    <B8Card title={isHostSide ? 'Change host plan' : 'Change renter plan'} testID="manage-change-plan">
      <B8Text muted>{BETA_MODE ? 'Review any plan before changing. Paid plan changes are turned off during beta.' : 'Review any plan before changing.'}</B8Text>
      <View style={[wide ? { flexDirection: 'row', gap: 12, alignItems: 'stretch' } : { gap: 12 }, { marginTop: 10 }]}>
        {cards.map((c, i) => {
          const isCur = c.id === current?.id;
          const paid = (c.monthlyCents ?? 0) > 0;
          let label = 'Current Plan';
          if (!isCur) {
            if (!paid) label = 'Downgrade to Free';
            else if (i > currentIdx) label = 'Review upgrade to ' + c.label.replace(/^(Host|Agent|Company) /, '');
            else label = 'Review downgrade to ' + c.label.replace(/^(Host|Agent|Company) /, '');
          }
          return (
            <View key={c.id} style={[st.planCard, wide && { flex: 1 }, isCur && st.planCardCurrent]} testID={'manage-plan-' + c.id}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <Text style={[st.planName, DISPLAY]}>{c.label}</Text>
                {isCur ? <B8Pill label="Current plan" tone="neutral" /> : null}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap' }}>
                <Text style={[st.planPrice, DISPLAY]}>{usd(c.monthlyCents ?? 0)}</Text>
                {paid ? <Text style={[st.per, BODY]}> / month after beta</Text> : null}
              </View>
              {paid && !BETA_MODE ? null : paid ? <B8Pill label="Free during beta · Coming soon" /> : null}
              <View style={{ marginTop: 8, gap: 4 }}>
                {CYCLES.filter((cy) => isHostSide || cy.id === 'monthly').map((cy) => {
                  const sel = cy.id === cycle;
                  return (
                    <View key={cy.id} style={st.priceRow}>
                      <Text style={[st.priceLabel, BODY, sel && st.bold]}>{cy.row}</Text>
                      <Text style={[st.priceVal, BODY, sel && st.bold]}>{usd(cycleCents(c.monthlyCents, c.annualCents, cy.id))}</Text>
                    </View>
                  );
                })}
              </View>
              <View style={{ marginTop: 8, gap: 2 }}>
                {c.lines.map((l, k) => <Text key={k} style={[st.line, BODY]}>{l}</Text>)}
              </View>
              <View style={{ flex: 1 }} />
              <View style={{ marginTop: 12 }}>
                {isCur ? (
                  <B8Button label="Current Plan" variant="disabled" testID={'manage-plan-cta-' + c.id} />
                ) : (
                  <B8Button label={label} variant="outline" onPress={() => setReview(c)} testID={'manage-plan-cta-' + c.id} />
                )}
              </View>
            </View>
          );
        })}
      </View>
    </B8Card>
  );

  const superRows: { id: string; name: string; weekly: number }[] = !isHostSide
    ? RENTER_SUPER_MESSAGE_PLANS.map((r) => ({ id: r.id, name: r.name, weekly: r.weekly }))
    : accountType === 'host'
      ? HOST_SUPER_MESSAGE_PLANS.map((r) => ({ id: r.id, name: r.name, weekly: r.weekly }))
      : cards.map((c) => ({ id: c.id, name: c.label, weekly: weeklyAllowanceForPlan(accountType, c.id) }));
  const maxWeekly = Math.max(1, ...superRows.map((r) => r.weekly));
  const usage = (
    <B8Card title="Super message usage" testID="manage-super-usage">
      {!balanceLoaded ? <ActivityIndicator color={B8.ink} /> : !balance ? (
        <B8Text muted testID="manage-super-unavailable">Super message usage is unavailable right now.</B8Text>
      ) : BETA_MODE || !balance.chargingEnabled ? (
        <>
          <B8Text>Super messages free during beta ({SUPER_MESSAGE_DAILY_LIMIT}/day)</B8Text>
          <Text style={[st.usageBig, BODY]} testID="manage-super-used"><Text style={[st.usageNum, DISPLAY]}>{balance.dailyUsed}</Text> of {balance.dailyLimit} used today</Text>
          <View style={st.segments} accessibilityLabel={balance.dailyUsed + ' of ' + balance.dailyLimit + ' Super messages used today'}>
            {Array.from({ length: Math.max(1, balance.dailyLimit) }).map((_, i) => (
              <View key={i} style={[st.segment, i < balance.dailyUsed && { backgroundColor: B8.coral }]} />
            ))}
          </View>
          <B8Text muted>{balance.dailyRemaining} of {balance.dailyLimit} left today</B8Text>
        </>
      ) : (
        <>
          <Text style={[st.usageBig, BODY]}><Text style={[st.usageNum, DISPLAY]}>{balance.weeklyUsed}</Text> of {balance.weeklyAllowance} used this week</Text>
          {balance.packCredits > 0 ? <B8Text muted>{balance.packCredits} pack credits left</B8Text> : null}
        </>
      )}
      <B8Divider />
      <Text style={[st.subHead, BODY]}>Super messages by plan after beta</Text>
      {superRows.map((r) => (
        <View key={r.id} style={st.barRow}>
          <Text style={[st.barLabel, BODY]}>{r.name}</Text>
          <View style={st.barTrack}><View style={[st.barFill, { width: ((r.weekly / maxWeekly) * 100 + '%') as any }]} /></View>
          <Text style={[st.barVal, BODY]}>{r.weekly}</Text>
        </View>
      ))}
      <B8Text muted>Planned Super messages per week.</B8Text>
    </B8Card>
  );

  const reviewIdx = review ? cards.findIndex((c) => c.id === review.id) : -1;
  const reviewSheet = review ? (
    <Modal visible transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={() => setReview(null)}>
      <View style={[st.scrim, wide && { justifyContent: 'center', alignItems: 'center' }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setReview(null)} accessibilityLabel="Close" accessibilityRole="button" />
        <ScrollView style={[{ backgroundColor: B8.card, flexGrow: 0, flexShrink: 1, maxHeight: '92%' }, wide ? st.dialog : st.bottom]} contentContainerStyle={{ padding: 20, gap: 10 }} testID="manage-review-sheet">
          {!wide ? <View style={st.grabber} /> : null}
          <Text style={[st.sheetTitle, DISPLAY]} accessibilityRole="header">Confirm Plan Change</Text>
          <View style={st.sheetCompare}>
            <View style={{ flex: 1 }}>
              <B8Text muted>Current</B8Text>
              <Text style={[st.planName, DISPLAY]}>{current?.label}</Text>
            </View>
            <Text style={{ fontSize: 20, color: B8.muted }}>→</Text>
            <View style={{ flex: 1, alignItems: 'flex-end' }}>
              <B8Text muted>New plan</B8Text>
              <Text style={[st.planName, DISPLAY]}>{review.label} · {usd(cycleCents(review.monthlyCents, review.annualCents, isHostSide ? cycle : 'monthly'))}</Text>
            </View>
          </View>
          {isHostSide ? <B8Text muted>Billing cycle: {cycleLabel}</B8Text> : null}
          <B8Text>{'Moving to ' + review.label + ' changes your limits to:'}</B8Text>
          {review.limits.map((l, i) => (
            <View key={l.label} style={st.priceRow}>
              <Text style={[st.priceLabel, BODY]}>{l.label}</Text>
              <Text style={[st.priceVal, BODY, st.bold]}>{current?.limits[i]?.value ?? '—'} → {l.value}</Text>
            </View>
          ))}
          {BETA_MODE ? (
            <>
              <B8Notice testID="manage-review-beta">{BETA_LINE + (isHostSide ? String.fromCharCode(10) + 'Super messages free during beta (' + SUPER_MESSAGE_DAILY_LIMIT + '/day)' : '')}</B8Notice>
              <B8Button label={BETA_LINE} variant="disabled" testID="manage-review-confirm" />
            </>
          ) : (
            <>
              {isHostSide ? <B8Text muted testID="manage-review-renewal">{renewalText(review)}</B8Text> : <B8Notice>{BETA_PILL}</B8Notice>}
              <B8Button label={reviewIdx > currentIdx ? 'Confirm upgrade' : 'Confirm downgrade'} variant="outline" disabled={busy || !isHostSide} onPress={confirmPlanChange} testID="manage-review-confirm" />
            </>
          )}
          <B8Button label={'Keep ' + (current?.label ?? 'current plan')} variant="outline" onPress={() => setReview(null)} testID="manage-review-keep" />
        </ScrollView>
      </View>
    </Modal>
  ) : null;

  return (
    <B8Page title="Manage subscription" testID="manage-subscription">
      {loading ? <ActivityIndicator color={B8.ink} /> : null}
      <B8Grid>
        <B8Card testID="manage-current-plan" right={BETA_MODE ? <B8Pill label="Beta active" tone="ok" /> : null} title="Current plan">
          <Text style={[st.currentName, DISPLAY]}>{current?.label}</Text>
          {BETA_MODE ? <B8Notice>{BETA_LINE}</B8Notice> : null}
          {!BETA_MODE && sub && !isFreeCurrent ? (
            <B8Text testID="manage-current-cost">
              {usd(cycleCents(current?.monthlyCents ?? 0, current?.annualCents ?? 0, (sub.billing_cycle as Cycle) || 'monthly')) + ' · ' + (CYCLES.find((c) => c.id === sub.billing_cycle)?.label ?? 'Monthly')}
            </B8Text>
          ) : null}
          <OfferGiftLine audience={audience} />
          {BETA_MODE ? (
            <View style={st.priceRow}><Text style={[st.priceLabel, BODY]}>Charged during beta</Text><Text style={[st.priceVal, BODY, st.bold]}>$0</Text></View>
          ) : null}
          {cancelled ? <B8Pill label="Cancellation scheduled" tone="neutral" testID="manage-cancel-scheduled" /> : null}
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            <B8Button label="View plans" onPress={() => go('WebPlans', 'Plans')} testID="manage-view-plans" />
            <B8Button label="Redeem offer link" onPress={() => go('WebRedeemPromo', 'RedeemPromo')} testID="manage-redeem" />
            {isHostSide && auth?.isFirstTimeHost ? (
              <B8Button label="Continue with Free" disabled={busy} onPress={finishFirstTimeHost} testID="manage-first-host-free" />
            ) : null}
          </View>
        </B8Card>

        {isHostSide ? (
          <B8Card title="Billing cycle" testID="manage-billing-cycle">
            <View style={st.cycleRow}>
              {CYCLES.map((c) => {
                const sel = c.id === cycle;
                return (
                  <Pressable key={c.id} onPress={() => setCycle(c.id)} accessibilityRole="button" accessibilityState={{ selected: sel }} testID={'manage-cycle-' + c.id} style={[st.cycleBtn, sel && st.cycleBtnSel]}>
                    <Text style={[st.cycleText, BODY, sel && { color: '#FFFFFF' }]}>{c.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <B8Text muted>Paid prices apply after beta. Annual price is 10 times the monthly price. Choosing a cycle only changes which prices are highlighted.</B8Text>
          </B8Card>
        ) : null}
      </B8Grid>

      {planCards}

      <B8Grid>
        {usage}
        <View style={{ gap: 16 }}>
          {accountType === 'company' && isHostSide ? (
            <B8Card title="Enterprise" right={<B8Pill label="Custom" tone="neutral" />} testID="manage-enterprise">
              <B8Text muted>For company accounts. Custom pricing for your organization.</B8Text>
              <B8Button label="Contact Sales" variant="outline" onPress={() => openEnterpriseSalesContact()} testID="manage-contact-sales" style={{ marginTop: 8 }} />
            </B8Card>
          ) : null}
          {Platform.OS === 'ios' ? (
            <B8Card title="Previous purchases" testID="manage-restore">
              <B8Button label="Restore Purchases" variant="outline" onPress={onRestore} testID="manage-restore-button" />
              {restoreMsg ? <B8Text testID="manage-restore-result">{restoreMsg}</B8Text> : null}
            </B8Card>
          ) : null}
          <B8Card title="Billing" testID="manage-billing-links">
            <B8LinkRow title="Billing history" onPress={() => go('WebBillingHistory', 'BillingHistory')} testID="manage-billing-history" />
            <B8LinkRow title="Payment methods" onPress={() => go('WebPaymentMethods', 'Payment')} testID="manage-payment-methods" />
            <B8LinkRow title="View plans" onPress={() => go('WebPlans', 'Plans')} testID="manage-billing-plans" />
            <B8LinkRow title="Redeem offer link" onPress={() => go('WebRedeemPromo', 'RedeemPromo')} testID="manage-billing-redeem" last={isFreeCurrent && !hasPaidSubscription} />
            {hasPaidSubscription ? (
              <B8LinkRow title="Manage billing with payment provider" onPress={() => { if (!busy) void openPortal(); }} testID="manage-billing-portal" />
            ) : null}
            {!isFreeCurrent || hasPaidSubscription ? (
              cancelled ? (
                <B8LinkRow title={busy ? 'Reactivating…' : 'Reactivate Plan'} onPress={onReactivate} testID="manage-reactivate" last />
              ) : (
                <B8LinkRow title="Cancel Subscription" destructive onPress={onCancel} testID="manage-cancel" last />
              )
            ) : null}
          </B8Card>
        </View>
      </B8Grid>
      {reviewSheet}
    </B8Page>
  );
}

const st = StyleSheet.create({
  planCard: { backgroundColor: B8.card, borderRadius: 16, borderWidth: 1, borderColor: B8.lineStrong, padding: 14, gap: 4 },
  planCardCurrent: { borderColor: B8.ink, borderWidth: 2 },
  planName: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: B8.ink },
  planPrice: { fontSize: 26, lineHeight: 32, fontWeight: '800', color: B8.ink },
  per: { fontSize: 14, color: B8.muted },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingVertical: 3 },
  priceLabel: { fontSize: 14, color: B8.secondary },
  priceVal: { fontSize: 14, color: B8.ink, fontWeight: '600' },
  bold: { fontWeight: '800', color: B8.ink },
  line: { fontSize: 14, lineHeight: 20, color: B8.secondary },
  currentName: { fontSize: 26, lineHeight: 32, fontWeight: '800', color: B8.ink, marginBottom: 8 },
  cycleRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  cycleBtn: { flex: 1, minHeight: 44, borderRadius: 999, borderWidth: 1, borderColor: B8.lineStrong, alignItems: 'center', justifyContent: 'center', backgroundColor: B8.card },
  cycleBtnSel: { backgroundColor: B8.ink, borderColor: B8.ink },
  cycleText: { fontSize: 14, fontWeight: '700', color: B8.ink },
  usageBig: { fontSize: 15, color: B8.secondary, marginTop: 6 },
  usageNum: { fontSize: 24, fontWeight: '800', color: B8.ink },
  segments: { flexDirection: 'row', gap: 6, marginVertical: 8 },
  segment: { flex: 1, height: 10, borderRadius: 999, backgroundColor: '#E5E7EB' },
  subHead: { fontSize: 15, fontWeight: '700', color: B8.ink, marginVertical: 6 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  barLabel: { width: 84, fontSize: 14, color: B8.ink },
  barTrack: { flex: 1, height: 10, borderRadius: 999, backgroundColor: '#E5E7EB', overflow: 'hidden' },
  barFill: { height: 10, borderRadius: 999, backgroundColor: B8.coral },
  barVal: { width: 28, textAlign: 'right', fontSize: 14, fontWeight: '700', color: B8.ink },
  scrim: { flex: 1, backgroundColor: 'rgba(17,17,17,0.48)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: B8.card, padding: 20, gap: 10 },
  bottom: { borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: 32 },
  dialog: { borderRadius: 20, width: 480, maxWidth: '92%' },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#D1D5DB' },
  sheetTitle: { fontSize: 22, lineHeight: 28, fontWeight: '800', color: B8.ink },
  sheetCompare: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: B8.canvas, borderRadius: 12, padding: 12 },
});
