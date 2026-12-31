import { BoostSuperExplainers, BoostSuperPlanLines, isBoostOrSuperFeature } from '../../components/boost/BoostSuperPlanInfo';
import { WAVE2_D3 } from '../../theme/wave2D3';
import React, { useState } from 'react';
import WebPlansScreen from '../web/WebPlansScreen';
import { View, StyleSheet, Pressable, Text, ScrollView, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { ProfileStackParamList } from '../../navigation/ProfileStackNavigator';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../../contexts/AuthContext';
import { SuperMessagePlanChart } from '../../components/superMessage/SuperMessagePlanChart';
import { useMonetizationFlags } from '../../hooks/useMonetizationFlags';
import { useConfirm } from '../../contexts/ConfirmContext';
import { StorageService } from '../../utils/storage';
import * as Haptics from 'expo-haptics';
import { useStripePayment } from '../../hooks/useStripePayment';
import { useRevenueCat } from '../../contexts/RevenueCatContext';
import { PurchaseConfirmModal } from '../../components/modals/PurchaseConfirmModal';
import type { PurchaseConfig } from '../../constants/purchaseConfig';
import { RENTER_PLAN_CONFIGS } from '../../constants/purchaseConfig';
import { RENTER_PLAN_LIMITS, isRenterBillingOff, normalizeRenterPlan, type RenterPlan } from '../../constants/renterPlanLimits';
import { useEntitlements } from '../../hooks/useEntitlements';
import { useTheme } from '@/hooks/useTheme';
import { AppHeader } from '../../components/AppHeader';
import { RenterPlansPanel } from '../../components/renterPaywall/RenterPlansPanel';
import { RENTER_PAYWALL_ENABLED } from '../../constants/renterPaywall';
import { RENTER_PAID_PLANS_ENABLED, RHOME_FREE_TO_USE_COPY, RENTER_FREE_NOW_COPY } from '../../supabase/functions/_shared/pricing.ts';
import { RENTER_PLAN_FEATURES } from '../../supabase/functions/_shared/renterPaywall.ts';
import { palette } from '../../constants/tokens';
const ACCENT = palette.coral;

type PlansScreenNavigationProp = NativeStackNavigationProp<ProfileStackParamList, 'Plans'>;

const ROOMDR_CORAL = palette.coral;
const ACCENT_DARK = ROOMDR_CORAL;

type BillingCycle = 'monthly' | '3month' | 'annual';

const PLAN_ORDER: RenterPlan[] = ['free', 'plus', 'elite'];

const PRICING: Record<BillingCycle, { plus: number; elite: number }> = {
  monthly: { plus: 14.99, elite: 29.99 },
  '3month': { plus: 40.47, elite: 80.97 },
  annual: { plus: 149.30, elite: 298.70 },
};

const PLAN_ACCENT: Record<RenterPlan, string> = {
  free: '#4B5563',
  plus: '#C62F28',
  elite: '#7A4B00',
};

const PLAN_ICON: Record<RenterPlan, string> = {
  free: 'user',
  plus: 'star',
  elite: 'award',
};

const withIcons = (labels: string[], icons: string[]) => labels.map((label, k) => ({ icon: icons[k] ?? 'check', label }));
const RENTER_FREE_FEATURES: { icon: string; label: string }[] = [
  { icon: 'search', label: 'Browse every apartment' },
  { icon: 'heart', label: '"I\'m Interested" on any listing' },
  { icon: 'message-circle', label: 'Message hosts and join listing groups' },
];

const PLAN_FEATURES_ROOMMATE: Record<RenterPlan, { icon: string; label: string }[]> = {
  // Paid renter plans: the FINAL Plus / Elite split (Errol, Dec 14 2026 11:31 PM ET), from RENTER_PLAN_FEATURES. The plans only
  // add roommate tools; browsing apartments and contacting hosts stay free for everyone.
  free: RENTER_FREE_FEATURES,
  plus: withIcons(RENTER_PLAN_FEATURES.plus, ['repeat', 'message-circle', 'users', 'cpu', 'sliders']),
  elite: withIcons(RENTER_PLAN_FEATURES.elite, ['repeat', 'heart', 'users', 'bar-chart-2', 'trending-up', 'trending-up', 'sliders', 'eye']),
};

const PLAN_FEATURES_PLACE: Record<RenterPlan, { icon: string; label: string }[]> = {
  // Paid renter plans: the FINAL Plus / Elite split (Errol, Dec 14 2026 11:31 PM ET), from RENTER_PLAN_FEATURES. The plans only
  // add roommate tools; browsing apartments and contacting hosts stay free for everyone.
  free: RENTER_FREE_FEATURES,
  plus: withIcons(RENTER_PLAN_FEATURES.plus, ['repeat', 'message-circle', 'users', 'cpu', 'sliders']),
  elite: withIcons(RENTER_PLAN_FEATURES.elite, ['repeat', 'heart', 'users', 'bar-chart-2', 'trending-up', 'trending-up', 'sliders', 'eye']),
};

interface PlanDisplayInfo {
  id: RenterPlan;
  badge: string;
  badgeColor: string;
  subtitle: string;
  isPopular: boolean;
  ctaLabel: string;
  ctaStyle: 'primary' | 'gold' | 'outline';
  icon: string;
  featuresLabel: string;
}

const PLAN_DISPLAY: PlanDisplayInfo[] = [
  {
    id: 'free',
    badge: 'FREE',
    badgeColor: '#4B5563',
    subtitle: 'Get started with the basics',
    isPopular: false,
    ctaLabel: 'Free',
    ctaStyle: 'outline',
    icon: 'user',
    featuresLabel: "What's included",
  },
  {
    id: 'plus',
    badge: 'PLUS',
    badgeColor: '#C62F28',
    subtitle: 'More swipes, groups, and visibility',
    isPopular: false,
    ctaLabel: 'Subscribe Now',
    ctaStyle: 'primary',
    icon: 'star',
    featuresLabel: 'Everything in Free, plus',
  },
  {
    id: 'elite',
    badge: 'ELITE',
    badgeColor: '#7A4B00',
    subtitle: 'Every advantage in your search',
    isPopular: false,
    ctaLabel: 'Subscribe Now',
    ctaStyle: 'gold',
    icon: 'award',
    featuresLabel: 'Everything in Plus, plus',
  },
];

const LegacyRenterPlansScreen = () => {
  if (Platform.OS === 'web') return <WebPlansScreen />;
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const insets = useSafeAreaInsets();
  const { user, upgradeToPlus, upgradeToElite, downgradeToPlan, cancelSubscriptionAtPeriodEnd, reactivateSubscription, isPlaceSeeker } = useAuth();
  const PLAN_FEATURES = isPlaceSeeker() ? PLAN_FEATURES_PLACE : PLAN_FEATURES_ROOMMATE;
  const { processPayment } = useStripePayment();
  const { restore } = useRevenueCat();
  const { alert } = useConfirm();
  const navigation = useNavigation<PlansScreenNavigationProp>();
  const { isAnyHost, subscriptionSource, renterTier, hostTier } = useEntitlements();

  const [processing, setProcessing] = useState(false);
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);
  const [subscribing, setSubscribing] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [pendingAction, setPendingAction] = useState<{ type: 'downgrade' | 'cancel'; target: 'basic' | 'plus' } | null>(null);

  const currentPlan = normalizeRenterPlan(user?.subscription?.plan);
  const subscriptionStatus = user?.subscription?.status || 'active';
  const scheduledPlan = user?.subscription?.scheduledPlan;
  const scheduledChangeDate = user?.subscription?.scheduledChangeDate;

  const getMonthlyRate = (plan: 'plus' | 'elite') => {
    if (billingCycle === 'monthly') return PRICING.monthly[plan];
    if (billingCycle === '3month') return PRICING['3month'][plan] / 3;
    return PRICING.annual[plan] / 12;
  };

  const getTotalPrice = (plan: 'plus' | 'elite') => PRICING[billingCycle][plan];

  const getModalConfig = (plan: string): PurchaseConfig => {
    const base = RENTER_PLAN_CONFIGS[plan];
    if (!base) return RENTER_PLAN_CONFIGS.plus;
    const total = getTotalPrice(plan as 'plus' | 'elite');
    const monthlyRate = getMonthlyRate(plan as 'plus' | 'elite');
    let price: string;
    let priceNote: string;
    let disclaimer: string;
    if (billingCycle === '3month') {
      price = `$${total.toFixed(2)}`;
      priceNote = `every 3 months ($${monthlyRate.toFixed(2)}/mo)`;
      disclaimer = `You will be charged $${total.toFixed(2)} today and every 3 months after.\nCancel anytime in Account Settings.`;
    } else if (billingCycle === 'annual') {
      price = `$${total.toFixed(2)}`;
      priceNote = `per year ($${monthlyRate.toFixed(2)}/mo)`;
      disclaimer = `You will be charged $${total.toFixed(2)} today and annually after.\nCancel anytime in Account Settings.`;
    } else {
      price = `$${monthlyRate.toFixed(2)}/mo`;
      priceNote = 'billed monthly';
      disclaimer = `You will be charged $${monthlyRate.toFixed(2)} today and monthly after.\nCancel anytime in Account Settings.`;
    }
    return { ...base, price, priceNote, disclaimer };
  };

  const handleSelectPlan = (plan: RenterPlan) => {
    if (plan === currentPlan) return;
    if (plan === 'free' && currentPlan !== 'free') {
      handleDowngrade('basic');
      return;
    }
    if (plan === 'plus' && currentPlan === 'elite') {
      handleDowngrade('plus');
      return;
    }
    setSelectedPlan(plan);
  };

  const handleConfirmSubscription = async () => {
    if (!selectedPlan || !user) return;
    setSubscribing(true);
    const safetyTimeout = setTimeout(() => {
      setSubscribing(false);
      setSelectedPlan(null);
      alert({ title: 'Timed Out', message: 'The purchase is taking too long. Please check your subscription status in Account Settings and try again if needed.', variant: 'warning' });
    }, 30000);
    try {
      const { success, subscriptionId, error: paymentError } = await processPayment(user.id, user.email || '', selectedPlan, billingCycle, 'renter');
      if (!success) {
        clearTimeout(safetyTimeout);
        setSubscribing(false);
        setSelectedPlan(null);
        await alert({ title: 'Payment Failed', message: paymentError || 'Unable to process payment. Please try again.', variant: 'warning' });
        return;
      }
      if (selectedPlan === 'plus') await upgradeToPlus(billingCycle, subscriptionId);
      else await upgradeToElite(billingCycle, subscriptionId);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const planName = selectedPlan === 'plus' ? 'Plus' : 'Elite';
      await StorageService.addNotification({
        id: `notif-renter-plan-${selectedPlan}-${Date.now()}`,
        userId: user.id,
        type: 'system',
        title: 'Plan Updated',
        body: `Welcome to ${planName}! You now have access to all ${planName} features.`,
        isRead: false,
        createdAt: new Date().toISOString(),
        data: { plan: selectedPlan },
      });
      setSelectedPlan(null);
      await alert({ title: 'Success!', message: `Welcome to ${planName}! You now have access to all ${planName} features.`, variant: 'success' });
    } catch (err: any) {
      await alert({ title: 'Error', message: err.message || 'Something went wrong.', variant: 'warning' });
    } finally {
      clearTimeout(safetyTimeout);
      setSubscribing(false);
    }
  };

  const handleDowngrade = (targetPlan: 'basic' | 'plus') => {
    setPendingAction({ type: 'downgrade', target: targetPlan });
  };

  const handleCancel = () => {
    setPendingAction({ type: 'cancel', target: 'basic' });
  };

  const getActionModalConfig = (): PurchaseConfig | null => {
    if (!pendingAction) return null;
    if (pendingAction.type === 'cancel') {
      const expiryDate = user?.subscription?.expiresAt
        ? new Date(user.subscription.expiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
        : 'the end of your billing period';
      return {
        id: 'renter_cancel',
        type: 'subscription',
        title: 'Cancel Subscription',
        targetLabel: 'Free',
        price: '$0',
        priceNote: `active until ${expiryDate}`,
        icon: 'x-circle',
        iconColor: '#EF4444',
        confirmLabel: 'Cancel Subscription',
        disclaimer: `You'll keep your current features until ${expiryDate}, then revert to the Free plan.`,
        perks: [
          '10 swipes per day',
          '1 group membership',
        ],
      };
    }
    const planLabel = pendingAction.target === 'basic' ? 'Free' : 'Plus';
    const targetPlan = pendingAction.target === 'basic' ? 'free' : 'plus';
    const accent = PLAN_ACCENT[targetPlan as RenterPlan];
    const icon = PLAN_ICON[targetPlan as RenterPlan];
    const features = PLAN_FEATURES[targetPlan as RenterPlan];
    return {
      id: `renter_downgrade_${pendingAction.target}`,
      type: 'subscription',
      title: 'Confirm Plan Change',
      targetLabel: planLabel,
      price: pendingAction.target === 'plus' ? `$${getMonthlyRate('plus').toFixed(2)}/mo` : '$0',
      priceNote: pendingAction.target === 'plus' ? 'changes at end of billing period' : 'changes at end of billing period',
      icon,
      iconColor: accent,
      confirmLabel: `Switch to ${planLabel}`,
      disclaimer: `Your plan will change to ${planLabel} at the end of your billing period. You'll keep your current features until then.`,
      perks: features.map(f => f.label),
    };
  };

  const handleConfirmAction = async () => {
    if (!pendingAction) return;
    setProcessing(true);
    try {
      await new Promise(r => setTimeout(r, 1000));
      if (pendingAction.type === 'cancel') {
        await cancelSubscriptionAtPeriodEnd();
        const expiryDate = user?.subscription?.expiresAt
          ? new Date(user.subscription.expiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
          : 'the end of your billing period';
        await alert({ title: 'Subscription Cancelled', message: `You'll keep your features until ${expiryDate}.`, variant: 'info' });
      } else {
        await downgradeToPlan(pendingAction.target);
        const planLabel = pendingAction.target === 'basic' ? 'Free' : 'Plus';
        await alert({ title: 'Downgrade Scheduled', message: `Your plan will change to ${planLabel} at the end of your billing period.`, variant: 'info' });
      }
    } catch (err: any) {
      await alert({ title: 'Error', message: err.message || 'Something went wrong.', variant: 'warning' });
    } finally {
      setProcessing(false);
      setPendingAction(null);
    }
  };

  function getPlanCTA(plan: RenterPlan): string {
    const currentIndex = PLAN_ORDER.indexOf(currentPlan);
    const targetIndex = PLAN_ORDER.indexOf(plan);
    if (plan === currentPlan) return 'Current Plan';
    if (targetIndex > currentIndex) return 'Upgrade';
    return 'Downgrade';
  }

  const renderPlanCard = (display: PlanDisplayInfo) => {
    const plan = display.id;
    const limits = RENTER_PLAN_LIMITS[plan];
    const accent = PLAN_ACCENT[plan];
    const isCurrent = plan === currentPlan;
    const isPaid = plan !== 'free';
    const features = PLAN_FEATURES[plan];
    const cta = getPlanCTA(plan);

    let price = '$0';
    if (isPaid) {
      const monthlyRate = getMonthlyRate(plan as 'plus' | 'elite');
      price = `$${monthlyRate.toFixed(2)}`;
    }

    let priceSubtext = '';
    if (!isPaid) {
      priceSubtext = 'No credit card required';
    } else if (billingCycle === '3month') {
      const total = getTotalPrice(plan as 'plus' | 'elite');
      priceSubtext = `Billed $${total.toFixed(2)} every 3 months`;
    } else if (billingCycle === 'annual') {
      const total = getTotalPrice(plan as 'plus' | 'elite');
      priceSubtext = `Billed $${total.toFixed(2)}/yr`;
    } else {
      priceSubtext = 'billed monthly';
    }

    return (
      <View
        key={plan}
        style={[
          styles.planCard,
          isCurrent ? { borderColor: accent, borderWidth: 2 } : null,
        ]}
      >
        {isCurrent ? (
          <View style={[styles.currentBanner, { backgroundColor: '#E7F6EE' }]}>
            <Feather name="check-circle" size={12} color={theme.text} />
            <Text style={styles.currentBannerText}>Your Current Plan</Text>
          </View>
        ) : null}

        {plan === 'elite' && !isCurrent ? (
          <View style={[styles.bestValueBadge, { backgroundColor: '#FFB000' }]}>
            <Feather name="award" size={11} color={theme.text} />
            <Text style={styles.bestValueBadgeText}>Best Value</Text>
          </View>
        ) : null}

        <View style={styles.cardHeader}>
          <View style={[styles.planIcon, { backgroundColor: accent + '18' }]}>
            <Feather name={PLAN_ICON[plan] as any} size={20} color={accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.planLabel, { color: accent }]}>{limits.label}</Text>
            <Text style={styles.planSubtitle}>
              {isPaid ? (isRenterBillingOff() ? limits.price + ' · Free during beta · Coming soon' : limits.price + ' · ' + priceSubtext) : 'Free'}
            </Text>
          </View>
          {isPaid ? (
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={[styles.planBigPrice, { color: accent }]}>{price}</Text>
              <Text style={styles.planPricePeriod}>/mo</Text>
            </View>
          ) : null}
        </View>

        <View style={[styles.divider, { marginHorizontal: 20 }]} />

        <View style={styles.featureList}>
          {features.filter((f) => !isBoostOrSuperFeature(f.label)).map((f, i) => (
            <View key={i} style={styles.featureRow}>
              <View style={[styles.featureIconWrap, { backgroundColor: accent + '18' }]}>
                <Feather name={f.icon as any} size={12} color={accent} />
              </View>
              <Text style={styles.featureText}>{f.label}</Text>
            </View>
          ))}
          <BoostSuperPlanLines audience="renter" planId={plan} style={{ marginTop: 8 }} />
        </View>

        {isPaid ? (
          <Pressable
            style={[
              styles.ctaBtn,
              {
                backgroundColor: isCurrent ? theme.borderFaint : ROOMDR_CORAL,
                opacity: isCurrent ? 0.6 : 1,
              },
            ]}
            onPress={() => !isCurrent && handleSelectPlan(plan)}
            disabled={isCurrent || processing}
          >
            <Text
              style={[
                styles.ctaBtnText,
                { color: isCurrent ? '#4B5563' : theme.text },
              ]}
            >
              {processing && !isCurrent ? 'Processing...' : cta}
            </Text>
            {!isCurrent ? (
              <Feather name="arrow-right" size={16} color={theme.text} style={{ marginLeft: 6 }} />
            ) : null}
          </Pressable>
        ) : null}

        {isCurrent && currentPlan !== 'free' && subscriptionStatus === 'active' && !scheduledPlan ? (
          <View style={styles.manageRow}>
            <Pressable style={[styles.manageBtn, styles.manageBtnCancel]} onPress={handleCancel} disabled={processing}>
              <Text style={styles.manageBtnCancelText}>Cancel Subscription</Text>
            </Pressable>
          </View>
        ) : null}

        {plan === 'free' && currentPlan === 'free' ? (
          <View style={styles.upgradeNudge}>
            <Feather name="info" size={14} color={ROOMDR_CORAL} />
            <Text style={styles.upgradeNudgeText}>
              Plus unlocks roommate matching and chats. Elite adds unlimited swipes and advanced filters
            </Text>
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: WAVE2_D3.canvas }]}>
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <Pressable onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Feather name="arrow-left" size={22} color={theme.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Renter Plans</Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {isAnyHost && subscriptionSource === 'host' && renterTier !== 'free' ? (
          <View style={styles.hostBundleBanner}>
            <Feather name="check-circle" size={20} color="#166534" />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.hostBundleTitle}>Renter Access Included</Text>
              <Text style={styles.hostBundleBody}>
                Your host plan includes Renter {renterTier === 'elite' ? 'Elite' : 'Plus'} features. No extra subscription needed.
              </Text>
            </View>
          </View>
        ) : null}

        <View style={styles.heroSection}>
          <View style={styles.heroEyebrow}>
            <Text style={styles.heroEyebrowText}>RENTER PLANS</Text>
          </View>
          <Text style={styles.heroTitle}>
            Find Your Perfect Home.{'\n'}
            <Text style={{ color: '#C62F28' }}>Match smarter.</Text>
          </Text>
          <Text style={styles.heroSubtitle}>
            Plus unlocks roommate matching and chats.{'\n'}Elite adds unlimited swipes, See who liked you and priority placement.
          </Text>
        </View>

        {scheduledPlan && scheduledChangeDate ? (
          <View style={styles.scheduledBanner}>
            <Feather name="info" size={16} color={ACCENT} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.scheduledTitle}>
                {subscriptionStatus === 'cancelled' ? 'Subscription Cancelled' : 'Plan Change Scheduled'}
              </Text>
              <Text style={styles.scheduledBody}>
                {subscriptionStatus === 'cancelled'
                  ? `Ends on ${new Date(scheduledChangeDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}. Features remain until then.`
                  : `Changes to ${(scheduledPlan as string).charAt(0).toUpperCase() + (scheduledPlan as string).slice(1)} on ${new Date(scheduledChangeDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}.`
                }
              </Text>
              <Pressable style={styles.reactivateBtn} onPress={async () => {
                await reactivateSubscription();
                await alert({ title: 'Subscription Reactivated', message: 'Your subscription will continue on the current plan.', variant: 'success' });
              }}>
                <Text style={styles.reactivateBtnText}>{subscriptionStatus === 'cancelled' ? 'Reactivate' : 'Cancel Change'}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <View style={styles.billingRow}>
          <Pressable
            onPress={() => setBillingCycle('monthly')}
            style={[styles.billingChip, billingCycle === 'monthly' ? styles.billingChipActive : null]}
          >
            <Text style={[styles.billingChipText, billingCycle === 'monthly' ? styles.billingChipTextActive : null]}>
              Monthly
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setBillingCycle('3month')}
            style={[styles.billingChip, billingCycle === '3month' ? styles.billingChipActive : null]}
          >
            <Text style={[styles.billingChipText, billingCycle === '3month' ? styles.billingChipTextActive : null]}>
              3 Months
            </Text>
            {billingCycle !== '3month' ? <View style={styles.saveBadgeInline}><Text style={styles.saveBadgeInlineText}>-10%</Text></View> : null}
          </Pressable>
          <Pressable
            onPress={() => setBillingCycle('annual')}
            style={[styles.billingChip, billingCycle === 'annual' ? styles.billingChipActive : null]}
          >
            <Text style={[styles.billingChipText, billingCycle === 'annual' ? styles.billingChipTextActive : null]}>
              Annual
            </Text>
            {billingCycle !== 'annual' ? <View style={styles.saveBadgeInline}><Text style={styles.saveBadgeInlineText}>-17%</Text></View> : null}
          </Pressable>
        </View>

        <BoostSuperExplainers />
        {PLAN_DISPLAY.map(renderPlanCard)}

        <Pressable
          style={[styles.restoreBtn, restoring && { opacity: 0.5 }]}
          disabled={restoring}
          onPress={async () => {
            setRestoring(true);
            try {
              const result = await restore();
              if (result.success) {
                await alert({ title: 'Purchases Restored', message: 'Your previous purchases have been restored.', variant: 'success' });
              } else if (result.error) {
                await alert({ title: 'Restore Failed', message: result.error, variant: 'warning' });
              }
            } catch (e) {
              await alert({ title: 'Error', message: 'Could not restore purchases. Please try again.', variant: 'warning' });
            } finally {
              setRestoring(false);
            }
          }}
        >
          <Text style={styles.restoreBtnText}>{restoring ? 'Restoring...' : 'Restore Purchases'}</Text>
        </Pressable>

        <Text style={styles.finePrint}>
          Cancel anytime · No hidden fees{'\n'}
          {billingCycle === 'monthly'
            ? 'Subscriptions renew monthly.'
            : billingCycle === '3month'
              ? 'Subscriptions renew every 3 months.'
              : 'Subscriptions renew annually.'
          } Manage in Account Settings.
        </Text>

        <View style={{ height: insets.bottom + 100 }} />
      </ScrollView>

      {selectedPlan && RENTER_PLAN_CONFIGS[selectedPlan] ? (
        <PurchaseConfirmModal
          visible={!!selectedPlan}
          config={getModalConfig(selectedPlan)}
          currentPlan={RENTER_PLAN_LIMITS[currentPlan].label}
          loading={subscribing}
          onConfirm={handleConfirmSubscription}
          onCancel={() => { setSelectedPlan(null); setSubscribing(false); }}
        />
      ) : null}

      {pendingAction && getActionModalConfig() ? (
        <PurchaseConfirmModal
          visible={!!pendingAction}
          config={getActionModalConfig()!}
          currentPlan={RENTER_PLAN_LIMITS[currentPlan].label}
          loading={processing}
          onConfirm={handleConfirmAction}
          onCancel={() => setPendingAction(null)}
        />
      ) : null}
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  backBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: theme.borderSubtle,
    alignItems: 'center', justifyContent: 'center',
  },
  headerTitle: { fontSize: 18, fontWeight: '700', color: theme.text },
  scroll: { paddingHorizontal: 16, paddingBottom: 40 },

  heroSection: { alignItems: 'center', marginBottom: 24, marginTop: 8 },
  heroEyebrow: {
    backgroundColor: 'rgba(255,90,74,0.15)',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 5,
    marginBottom: 16,
  },
  heroEyebrowText: {
    fontSize: 14, fontWeight: '700', color: '#C62F28',
    letterSpacing: 1.5,
  },
  heroTitle: {
    fontSize: 26, fontWeight: '800', color: theme.text,
    textAlign: 'center', lineHeight: 32, marginBottom: 8,
  },
  heroSubtitle: {
    fontSize: 14, color: theme.textFaint,
    textAlign: 'center', lineHeight: 20, paddingHorizontal: 10,
  },

  scheduledBanner: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,90,74,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,90,74,0.2)',
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
  },
  scheduledTitle: { fontSize: 14, fontWeight: '700', color: '#C62F28', marginBottom: 3 },
  scheduledBody: { fontSize: 14, color: theme.textMuted, lineHeight: 20 },
  reactivateBtn: { minHeight: 44, justifyContent: 'center',
    backgroundColor: ACCENT,
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginTop: 8,
    alignSelf: 'flex-start',
  },
  reactivateBtnText: { fontSize: 14, fontWeight: '700', color: theme.text },

  billingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 24,
  },
  billingChip: { justifyContent: 'center', minHeight: 44,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: theme.card,
    alignItems: 'center' as const,
  },
  billingChipActive: {
    backgroundColor: ROOMDR_CORAL,
  },
  billingChipText: { fontSize: 14, fontWeight: '500', color: theme.textMuted },
  billingChipTextActive: { color: '#111111', fontWeight: '600' },
  savePill: { minHeight: 44, justifyContent: 'center',
    backgroundColor: '#E7F6EE',
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  savePillText: { fontSize: 14, fontWeight: '700', color: theme.text },
  saveBadgeInline: {
    backgroundColor: '#E7F6EE',
    borderRadius: 8,
    paddingHorizontal: 5,
    paddingVertical: 1,
    marginTop: 2,
  },
  saveBadgeInlineText: { fontSize: 14, fontWeight: '700', color: theme.text },

  planCard: {
    backgroundColor: theme.card,
    borderRadius: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
    overflow: 'hidden',
  },
  currentBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  currentBannerText: { fontSize: 14, fontWeight: '700', color: theme.text },
  bestValueBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    margin: 12,
    marginBottom: 0,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    gap: 4,
  },
  bestValueBadgeText: { fontSize: 14, fontWeight: '700', color: theme.text },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 20,
    gap: 10,
  },
  planIcon: {
    width: 44, height: 44, borderRadius: 13,
    alignItems: 'center', justifyContent: 'center',
  },
  planLabel: { fontSize: 15, fontWeight: '800' },
  planSubtitle: { fontSize: 14, color: theme.textFaint, marginTop: 2 },
  planBigPrice: { fontSize: 24, fontWeight: '800' },
  planPricePeriod: { fontSize: 14, color: theme.textFaint },

  divider: {
    height: 1,
    backgroundColor: theme.border,
  },
  featureList: {
    padding: 20,
    gap: 10,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  featureIconWrap: {
    width: 26, height: 26, borderRadius: 8,
    alignItems: 'center', justifyContent: 'center',
  },
  featureText: { fontSize: 14, color: '#4B5563', flex: 1, lineHeight: 19 },

  ctaBtn: { minHeight: 44,
    marginHorizontal: 20,
    marginBottom: 20,
    marginTop: 4,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
  },
  ctaBtnText: { fontSize: 15, fontWeight: '700' },

  manageRow: { paddingHorizontal: 20, paddingBottom: 16, gap: 6 },
  manageBtn: { minHeight: 44, justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.surface3,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  manageBtnCancel: { borderColor: 'rgba(239,68,68,0.3)' },
  manageBtnCancelText: { fontSize: 14, fontWeight: '600', color: '#B91C1C' },

  upgradeNudge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,90,74,0.08)',
    borderRadius: 10,
    padding: 12,
    marginHorizontal: 20,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,90,74,0.2)',
  },
  upgradeNudgeText: { fontSize: 14, color: '#C62F28', flex: 1, lineHeight: 20 },

  restoreBtn: { minHeight: 44, justifyContent: 'center',
    alignSelf: 'center',
    paddingVertical: 10,
    paddingHorizontal: 20,
    marginBottom: 8,
  },
  restoreBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textFaint,
    textDecorationLine: 'underline',
  },

  finePrint: {
    textAlign: 'center',
    fontSize: 14,
    color: theme.textSecondary,
    lineHeight: 20,
    marginTop: 4,
  },
  hostBundleBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(76,175,80,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(76,175,80,0.2)',
    borderRadius: 14,
    padding: 14,
    marginHorizontal: 20,
    marginBottom: 12,
  },
  hostBundleTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#166534',
    marginBottom: 3,
  },
  hostBundleBody: {
    fontSize: 14,
    color: theme.textMuted,
    lineHeight: 20,
  },
});


/**
 * Renter "Upgrade" screen. Renter payments are off (pricing.ts RENTER_PAID_PLANS_ENABLED=false): show the free-to-use
 * page, never the old Plus $14.99 / Elite $29.99 cards or host prices. The legacy screen stays for when payments switch on.
 */
const RENTER_INCLUDES = [
  'Create a profile and get roommate matches',
  'Message your matches',
  'Form groups and search apartments together',
  'Optional ID check (identity only)',
];

const RenterFreePlansScreen = () => {
  const { theme } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <AppHeader title="Your plan" mode="back" role="renter" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} testID="renter-free-plans">
        <Text style={{ fontSize: 24, fontWeight: '700', color: theme.text, marginBottom: 8 }}>Rhome is free to use</Text>
        <Text style={{ fontSize: 15, lineHeight: 22, color: theme.textSecondary, marginBottom: 16 }}>{RHOME_FREE_TO_USE_COPY}</Text>
        <BoostSuperExplainers style={{ marginTop: 0 }} />
        {RENTER_INCLUDES.map((line) => (
          <View key={line} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
            <Feather name="check-circle" size={16} color={ACCENT} />
            <Text style={{ marginLeft: 10, fontSize: 15, color: theme.text, flex: 1 }}>{line}</Text>
          </View>
        ))}
        <BoostSuperPlanLines audience="renter" planId="free" style={{ marginBottom: 16 }} />
        <SuperMessagePlanChart audience="renter" chargingEnabled={false} />
        <Text style={{ fontSize: 14, lineHeight: 19, color: theme.textFaint, marginTop: 12 }}>{RENTER_FREE_NOW_COPY}</Text>
      </ScrollView>
    </View>
  );
};

/** Paid renter plans (RENTER_PAYWALL_ENABLED, default OFF): Plus / Elite via Apple IAP (RevenueCat), Restore + Manage. */
const PaidRenterPlansScreen = () => {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: '#fff', paddingTop: insets.top }}>
      <AppHeader title="Plans" />
      <RenterPlansPanel />
    </View>
  );
};

export const PlansScreen = () => {
  if (Platform.OS === 'web') return <WebPlansScreen />;
  if (RENTER_PAYWALL_ENABLED) return <PaidRenterPlansScreen />;
  return RENTER_PAID_PLANS_ENABLED ? <LegacyRenterPlansScreen /> : <RenterFreePlansScreen />;
};
