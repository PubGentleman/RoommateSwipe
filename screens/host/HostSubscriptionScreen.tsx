import { audienceForHostType, BoostSuperExplainers, BoostSuperPlanLines, isBoostOrSuperFeature, SubscriptionBoostSuperSections } from '../../components/boost/BoostSuperPlanInfo';
import { WAVE2_D3 } from '../../theme/wave2D3';
import { BetaPlanNotice } from '../../components/superMessage/SuperMessagePlanChart';
import { BETA_MODE } from '../../constants/betaConfig';
import React, { useState, useEffect } from 'react';
import { View, StyleSheet, Pressable, Text, ScrollView } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { AppHeader } from '../../components/AppHeader';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { StorageService } from '../../utils/storage';
import { HostPlanType, HostSubscriptionData } from '../../types/models';
import { HOST_PLANS, AGENT_VERIFICATION_FEE, subscriptionFromPlan, calculateHostMonthlyCost, isFreePlan } from '../../utils/hostPricing';
import { PLAN_LIMITS, COMPANY_PI_LIMITS } from '../../constants/planLimits';
import { PurchaseConfirmModal } from '../../components/modals/PurchaseConfirmModal';
import { billedLine, configForCycle, fmtDollars, perMonth, savingsPercent } from '../../utils/hostPlanPriceDisplay';
import { HOST_PLAN_CONFIGS, HOST_DOWNGRADE_CONFIG } from '../../constants/purchaseConfig';
import {
  HostType,
  getHostPlanDisplay,
  getHostPlans,
  HOST_TYPE_LABELS,
  openEnterpriseSalesContact,
} from '../../constants/hostPlansByType';
import { useTheme } from '@/hooks/useTheme';
import { palette } from '../../constants/tokens';
const ACCENT = palette.coral;

const isDev = __DEV__;
const GOLD = '#7A4B00';
const AMBER_PI = '#7A4B00';
const ROOMDR_AMBER_PI = '#FF5A4A';

type BillingCycle = 'monthly' | '3month' | 'annual';

interface PlanDisplayInfo {
  id: HostPlanType;
  subtitle: string;
  badge: string;
  badgeColor: string;
  ctaLabel: string;
  isPopular: boolean;
  ctaStyle: 'outline' | 'primary' | 'gold';
  icon: 'user' | 'home' | 'trending-up' | 'briefcase';
  featuresLabel: string;
}

const DEFAULT_PLAN_DISPLAY: PlanDisplayInfo[] = [
  {
    id: 'free',
    subtitle: 'Just getting started',
    badge: 'Free',
    badgeColor: '#4B5563',
    ctaLabel: 'Get Started Free',
    isPopular: false,
    ctaStyle: 'outline',
    icon: 'user',
    featuresLabel: "What's included",
  },
  {
    id: 'starter',
    subtitle: 'Homeowner with 1 room to fill',
    badge: 'Host',
    badgeColor: '#111111',
    ctaLabel: 'Get Started',
    isPopular: false,
    ctaStyle: 'outline',
    icon: 'home',
    featuresLabel: "What's included",
  },
  {
    id: 'pro',
    subtitle: 'Own 2-5 units or rooms',
    badge: 'Small Landlord',
    badgeColor: '#C62F28',
    ctaLabel: 'Get Started',
    isPopular: true,
    ctaStyle: 'primary',
    icon: 'trending-up',
    featuresLabel: 'Everything in Starter, plus',
  },
  {
    id: 'business',
    subtitle: 'Landlord or property manager',
    badge: 'Professional',
    badgeColor: '#7A4B00',
    ctaLabel: 'Get Started',
    isPopular: false,
    ctaStyle: 'gold',
    icon: 'briefcase',
    featuresLabel: 'Everything in Pro, plus',
  },
];

function getDisplayPrice(typePlanConfig: { monthlyPrice: number; threeMonthPrice: number; annualPrice: number } | undefined, base: number, cycle: BillingCycle): number {
  if (!typePlanConfig || base === 0) return base;
  return perMonth(typePlanConfig, cycle);
}

export const HostSubscriptionScreen = () => {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { user, updateUser, cancelHostSubscriptionAtPeriodEnd, reactivateHostSubscription, isFirstTimeHost, completeHostOnboarding } = useAuth();
  const { confirm, alert: showAlert } = useConfirm();
  const hostType = (user?.hostType as HostType) ?? 'individual';
  const typePlans = getHostPlans(hostType);

  /** '' when a billing tab saves nothing (3 months is the monthly price x 3): no "-0%" badge. */
  const getSavingsBadge = (cycle: '3month' | 'annual'): string => {
    const midPlan = typePlans.find(p => p.id === 'pro') || typePlans[1];
    const pct = midPlan ? savingsPercent(midPlan, cycle) : 0;
    return pct > 0 ? `-${pct}%` : '';
  };

  const planDisplayItems = getHostPlanDisplay(hostType);
  const PLAN_DISPLAY: PlanDisplayInfo[] = planDisplayItems.map(d => ({
    id: d.id as HostPlanType,
    subtitle: d.subtitle,
    badge: d.badge,
    badgeColor: d.badgeColor,
    ctaLabel: d.ctaLabel,
    isPopular: d.isPopular,
    ctaStyle: d.ctaStyle,
    icon: d.icon as PlanDisplayInfo['icon'],
    featuresLabel: d.featuresLabel,
  }));
  const [hostSub, setHostSub] = useState<HostSubscriptionData | null>(null);
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);
  const [subscribing, setSubscribing] = useState(false);
  const [showDowngradeModal, setShowDowngradeModal] = useState(false);
  const [downgrading, setDowngrading] = useState(false);
  const [showCancelSheet, setShowCancelSheet] = useState(false);
  const [processingCancel, setProcessingCancel] = useState(false);

  useEffect(() => {
    if (!user) return;
    StorageService.getHostSubscription(user.id).then(sub => {
      setHostSub(sub);
    });
  }, [user]);

  const handleSelectPlan = async (plan: HostPlanType | string) => {
    if (!user || !hostSub) return;
    const planDisplay = PLAN_DISPLAY.find(d => d.id === plan);
    if (planDisplay?.ctaLabel === 'Contact Sales') {
      openEnterpriseSalesContact();
      return;
    }
    if (isFirstTimeHost && isFreePlan(plan as HostPlanType)) {
      await completeHostOnboarding();
      navigation.goBack();
      return;
    }
    const currentBase = (hostSub.plan || '').replace(/^(agent_|company_)/, '');
    if (plan === hostSub.plan || plan === currentBase) return;
    if (isFreePlan(plan as HostPlanType) && isFreePlan(hostSub.plan)) return;

    if (isFreePlan(plan as HostPlanType)) {
      setShowDowngradeModal(true);
      return;
    }

    if (BETA_MODE) return;
    setSelectedPlan(plan);
  };

  const handleCancelHostSub = async () => {
    setShowCancelSheet(false);
    setProcessingCancel(true);
    await cancelHostSubscriptionAtPeriodEnd();
    setProcessingCancel(false);
    const expiryDate = user?.hostSubscription?.expiresAt
      ? new Date(user.hostSubscription.expiresAt)
      : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await showAlert({ title: 'Subscription Cancelled', message: `You'll keep your features until ${expiryDate.toLocaleDateString()}. After that, your plan will switch to Free.`, variant: 'info' });
  };

  const handleReactivateHostSub = async () => {
    setProcessingCancel(true);
    await reactivateHostSubscription();
    setProcessingCancel(false);
  };

  const handleConfirmDowngrade = async () => {
    if (!user || !hostSub) return;
    setDowngrading(true);
    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const newSub = subscriptionFromPlan('free' as HostPlanType, hostSub);
      await StorageService.updateHostSubscription(user.id, newSub);
      setHostSub(newSub);
      const downgradeUpdates: any = {
        hostSubscription: {
          ...user.hostSubscription,
          plan: 'free' as const,
          status: 'active' as const,
          billingCycle: 'monthly' as const,
        },
      };
      if (hostType === 'agent') {
        downgradeUpdates.agentPlan = 'pay_per_use';
      }
      if (hostType === 'company') {
        downgradeUpdates.companyPlan = 'free';
      }
      await updateUser(downgradeUpdates);
      if (isFirstTimeHost) {
        await completeHostOnboarding();
      }
      setShowDowngradeModal(false);
      navigation.goBack();
    } catch (e) {
      console.error(e);
    } finally {
      setDowngrading(false);
    }
  };

  const handleConfirmSubscription = async () => {
    if (!selectedPlan || !user || !hostSub) return;
    if (BETA_MODE) { setSelectedPlan(null); return; }
    setSubscribing(true);

    const safetyTimeout = setTimeout(() => {
      setSubscribing(false);
      setSelectedPlan(null);
      showAlert({ title: 'Timed Out', message: 'This is taking too long. Please check your connection and try again.', variant: 'warning' });
    }, 30000);

    try {
      const rawPlan = selectedPlan as string;
      const alreadyPrefixed = rawPlan.startsWith('agent_') || rawPlan.startsWith('company_');
      const storedPlan = alreadyPrefixed ? rawPlan as HostPlanType
        : hostType === 'agent' ? `agent_${rawPlan}` as HostPlanType
        : hostType === 'company' ? `company_${rawPlan}` as HostPlanType
        : rawPlan as HostPlanType;
      const basePlan = rawPlan.replace(/^(agent_|company_)/, '') as HostPlanType;
      const planData = HOST_PLANS[storedPlan] || HOST_PLANS[basePlan];
      const matchedTypePlan = typePlans.find(p => p.id === selectedPlan || p.id === basePlan);
    const price = getDisplayPrice(matchedTypePlan, planData.price, billingCycle);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const newSub = subscriptionFromPlan(storedPlan, hostSub);
      await StorageService.updateHostSubscription(user.id, newSub);
      setHostSub(newSub);
      const userUpdates: any = {
        hostSubscription: {
          ...user.hostSubscription,
          plan: storedPlan,
          status: 'active' as const,
          billingCycle: billingCycle as any,
        },
      };
      if (hostType === 'agent') {
        userUpdates.agentPlan = basePlan === 'free' ? 'pay_per_use' : basePlan;
      }
      if (hostType === 'company') {
        userUpdates.companyPlan = basePlan;
      }
      await updateUser(userUpdates);
      if (isFirstTimeHost) {
        await completeHostOnboarding();
      }
      setSelectedPlan(null);
      await StorageService.addNotification({
        id: `notif-host-plan-${storedPlan}-${Date.now()}`,
        userId: user.id,
        type: 'system',
        title: 'Plan Updated',
        body: `You're now on the ${planData.label} plan at $${fmtDollars(price)}/mo`,
        isRead: false,
        createdAt: new Date().toISOString(),
        data: { plan: storedPlan },
      });
      clearTimeout(safetyTimeout);
      const successMsg = `You're now on the ${planData.label} plan at $${fmtDollars(price)}/mo!`;
      await showAlert({ title: 'Plan Updated', message: successMsg, variant: 'success' });
      navigation.goBack();
    } catch (e) {
      clearTimeout(safetyTimeout);
      console.error(e);
      await showAlert({ title: 'Error', message: 'Failed to update your plan. Please try again.', variant: 'warning' });
    } finally {
      setSubscribing(false);
      setSelectedPlan(null);
    }
  };

  const handleAgentVerification = async () => {
    if (!user || !hostSub) return;
    if (isDev) {
      const confirmed = await confirm({
        title: 'Agent Verification',
        message: `One-time fee of $${AGENT_VERIFICATION_FEE}. Required to list properties on behalf of other owners.`,
        confirmText: 'Verify (Mock)',
        variant: 'info',
      });
      if (confirmed) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        const newSub = { ...hostSub, agentVerificationPaid: true, isVerifiedAgent: true };
        await StorageService.updateHostSubscription(user.id, newSub);
        setHostSub(newSub);
        await showAlert({ title: 'Verified', message: 'You are now a verified agent.', variant: 'success' });
      }
    }
  };

  if (!hostSub) return null;

  const currentPlanIsFree = isFreePlan(hostSub.plan);

  const getCompanyMetrics = (planId: string) => {
    const isEnterprise = planId.includes('enterprise');
    const companyKey = isEnterprise ? 'enterprise' : planId.includes('pro') ? 'pro' : planId.includes('starter') ? 'starter' : null;
    const planKey = isEnterprise ? 'company_enterprise' : planId.includes('pro') ? 'company_pro' : planId.includes('starter') ? 'company_starter' : 'free';
    const limits = PLAN_LIMITS[planKey] || PLAN_LIMITS.free;
    const seats = companyKey ? COMPANY_PI_LIMITS[companyKey as keyof typeof COMPANY_PI_LIMITS]?.maxTeamMembers : 1;
    return {
      agentSeats: isEnterprise || seats === -1 ? 'Custom' : String(seats ?? 1),
      freeBoosts: isEnterprise ? 'Custom' : String(limits.freeBoostsPerMonth),
      piCalls: isEnterprise ? 'Custom' : (limits.piCallsPerMonth === -1 ? 'Custom' : String(limits.piCallsPerMonth)),
    };
  };

  const getAgentMetrics = (planId: string) => {
    const key = planId.includes('business') ? 'agent_business'
      : planId.includes('pro') ? 'agent_pro'
      : planId.includes('starter') ? 'agent_starter' : 'free';
    const limits = PLAN_LIMITS[key] || PLAN_LIMITS.free;
    return {
      freeBoosts: String(limits.freeBoostsPerMonth),
      piCalls: limits.piCallsPerMonth === -1 ? 'Custom' : String(limits.piCallsPerMonth),
    };
  };

  const renderPlanCard = (display: PlanDisplayInfo) => {
    const planKey = display.id;
    const hostPlanConfig = HOST_PLANS[planKey as HostPlanType];
    const typePlanConfig = typePlans.find(p => p.id === planKey);
    const isContactSales = display.ctaLabel === 'Contact Sales';
    const hostSubBase = (hostSub.plan || '').replace(/^(agent_|company_)/, '');
    const isCurrentPlan = hostSubBase === planKey || hostSub.plan === planKey || (isFreePlan(hostSub.plan) && isFreePlan(planKey as HostPlanType));

    const planLabel = typePlanConfig?.name ?? hostPlanConfig?.label ?? display.badge;
    const planPrice = isContactSales ? 0 : (hostPlanConfig?.price ?? typePlanConfig?.monthlyPrice ?? 0);
    const price = getDisplayPrice(typePlanConfig, planPrice, billingCycle);
    const planFeatures = hostPlanConfig?.features ?? { included: typePlanConfig?.features.filter(f => f.included).map(f => f.label) ?? [], locked: typePlanConfig?.features.filter(f => !f.included).map(f => f.label) ?? [] };
    const listingsIncluded = hostPlanConfig?.listingsIncluded ?? 0;

    const ctaText = isContactSales
      ? 'Contact Sales'
      : isCurrentPlan
        ? 'Current Plan'
        : (isFreePlan(planKey as HostPlanType) && !currentPlanIsFree)
          ? 'Downgrade'
          : display.ctaLabel;

    return (
      <View
        key={planKey}
        style={[
          styles.planCard,
          isCurrentPlan ? { borderColor: ROOMDR_AMBER_PI, borderWidth: 2 } : null,
          display.isPopular ? { borderColor: ROOMDR_AMBER_PI, borderWidth: 1.5 } : null,
        ]}
      >
        {display.isPopular ? (
          <View style={styles.popularBadge}>
            <Feather name="star" size={10} color={theme.text} />
            <Text style={styles.popularBadgeText}>Most Popular</Text>
          </View>
        ) : null}

        <View style={styles.badgeRow}>
          <View style={[styles.tierBadge, { backgroundColor: `${display.badgeColor}20` }]}>
            <Text style={[styles.tierBadgeText, { color: display.badgeColor }]}>{display.badge}</Text>
          </View>
          {isCurrentPlan ? (
            <View style={styles.currentLabel}>
              <Feather name="check-circle" size={12} color={ACCENT} />
              <Text style={styles.currentLabelText}>Your plan</Text>
            </View>
          ) : null}
        </View>

        <Text style={styles.planName}>{planLabel}</Text>
        <Text style={styles.planSubtitle}>{display.subtitle}</Text>

        <View style={styles.priceRow}>
          <Text style={styles.planPrice}>
            {isContactSales ? 'Custom' : price === 0 ? '$0' : `$${fmtDollars(price)}`}
          </Text>
          {isContactSales ? null : <Text style={styles.pricePeriod}>/mo</Text>}
        </View>

        {!isContactSales && !isFreePlan(planKey as HostPlanType) && billingCycle !== 'monthly' && typePlanConfig ? (
          <Text style={styles.billedTotal}>{billedLine(typePlanConfig, billingCycle)}</Text>
        ) : null}

        {isContactSales ? (
          <Text style={styles.noCreditCard}>Custom pricing for your organization</Text>
        ) : isFreePlan(planKey as HostPlanType) ? (
          <Text style={styles.noCreditCard}>No credit card required</Text>
        ) : billingCycle === 'monthly' ? (
          <Text style={styles.noCreditCard}>No overage fees</Text>
        ) : null}

        {!isContactSales ? (
          <View style={styles.listingCap}>
            <Feather name="layers" size={16} color={display.badgeColor} />
            <View>
              <Text style={styles.listingCapStrong}>
                {listingsIncluded === 1 || (listingsIncluded === 0 && isFreePlan(planKey as HostPlanType)) ? '1 Active Listing' : !isFinite(listingsIncluded) || listingsIncluded === 0 ? 'Unlimited Active Listings' : `Up to ${listingsIncluded} Active Listings`}
              </Text>
              <Text style={styles.listingCapSub}>
                {isFreePlan(planKey as HostPlanType) ? 'Post and receive inquiries' :
                 'List as many properties as you need'}
              </Text>
            </View>
          </View>
        ) : null}

        {hostType === 'company' ? (() => {
          const m = getCompanyMetrics(planKey);
          const isEnt = planKey.includes('enterprise');
          return (
            <View style={styles.metricsRow}>
              <View style={styles.metricPill}>
                <Feather name="users" size={16} color={display.badgeColor} />
                <Text style={[styles.metricValue, isEnt ? styles.metricValueSmall : null]}>{m.agentSeats}</Text>
                <Text style={styles.metricLabel}>Agents</Text>
              </View>
              <View style={styles.metricPill}>
                <Feather name="trending-up" size={16} color="#111111" />
                <Text style={[styles.metricValue, isEnt ? styles.metricValueSmall : null]}>{m.freeBoosts}</Text>
                <Text style={styles.metricLabel}>Free Boosts</Text>
              </View>
              <View style={styles.metricPill}>
                <Feather name="message-circle" size={16} color={display.badgeColor} />
                <Text style={[styles.metricValue, isEnt ? styles.metricValueSmall : null]}>{m.piCalls}</Text>
                <Text style={styles.metricLabel}>PI Calls/mo</Text>
              </View>
            </View>
          );
        })() : null}

        {hostType === 'agent' ? (() => {
          const m = getAgentMetrics(planKey);
          return (
            <View style={styles.metricsRow}>
              <View style={styles.metricPill}>
                <Feather name="trending-up" size={16} color="#111111" />
                <Text style={styles.metricValue}>{m.freeBoosts}</Text>
                <Text style={styles.metricLabel}>Free Boosts</Text>
              </View>
              <View style={styles.metricPill}>
                <Feather name="message-circle" size={16} color={display.badgeColor} />
                <Text style={styles.metricValue}>{m.piCalls}</Text>
                <Text style={styles.metricLabel}>PI Calls/mo</Text>
              </View>
            </View>
          );
        })() : null}

        {BETA_MODE && !isCurrentPlan && !isContactSales && !isFreePlan(planKey as HostPlanType) ? (
          <BetaPlanNotice />
        ) : isCurrentPlan ? (
          <View style={styles.ctaBtnDisabled}>
            <Text style={styles.ctaBtnDisabledText}>{ctaText}</Text>
          </View>
        ) : display.ctaStyle === 'primary' ? (
          <Pressable onPress={() => handleSelectPlan(planKey)}>
            <View style={[styles.ctaBtnPrimary]}>
              <Text style={styles.ctaBtnText}>{ctaText}</Text>
            </View>
          </Pressable>
        ) : display.ctaStyle === 'gold' ? (
          <Pressable onPress={() => handleSelectPlan(planKey)}>
            <LinearGradient colors={['#FFB000', '#FFB000']} style={styles.ctaBtnGold}>
              <Text style={styles.ctaBtnText}>{ctaText}</Text>
            </LinearGradient>
          </Pressable>
        ) : (
          <Pressable onPress={() => handleSelectPlan(planKey)}>
            <View style={styles.ctaBtnOutlined}>
              <Text style={styles.ctaBtnOutlinedText}>{ctaText}</Text>
            </View>
          </Pressable>
        )}

        <View style={styles.divider} />

        <Text style={styles.featuresLabel}>{display.featuresLabel}</Text>

        <View style={styles.featureList}>
          {planFeatures.included.filter((f) => !isBoostOrSuperFeature(f)).map((f, i) => (
            <View key={i} style={styles.featureRow}>
              <Feather
                name="check"
                size={14}
                color={isFreePlan(planKey as HostPlanType) ? '#555' : planKey.includes('business') || planKey.includes('enterprise') ? GOLD : '#C62F28'}
              />
              <Text style={[styles.featureText, isFreePlan(planKey as HostPlanType) ? { color: theme.textFaint } : null]}>{f}</Text>
            </View>
          ))}
          {planFeatures.locked.filter((f) => !isBoostOrSuperFeature(f)).map((f, i) => (
            <View key={`locked-${i}`} style={styles.featureRow}>
              <Feather name="x" size={14} color={theme.textSecondary} />
              <Text style={styles.lockedFeatureText}>{f}</Text>
            </View>
          ))}
          <BoostSuperPlanLines audience={audienceForHostType(hostType)} planId={planKey} style={{ marginTop: 8 }} />
        </View>

        {isFreePlan(planKey as HostPlanType) && currentPlanIsFree ? (
          <View style={styles.upgradeNudge}>
            <Feather name="info" size={14} color="#C62F28" />
            <Text style={styles.upgradeNudgeText}>
              Starter adds renter group access
            </Text>
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: WAVE2_D3.canvas }]}>
      <AppHeader title="Host Plans" mode="back" role="host" />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.heroSection}>
          <View style={styles.heroEyebrow}>
            <Text style={styles.heroEyebrowText}>{hostType === 'agent' ? 'AGENT PLANS' : hostType === 'company' ? 'COMPANY PLANS' : 'HOST PLANS'}</Text>
          </View>
          <Text style={styles.heroTitle}>
            Find great tenants.{'\n'}
            <Text style={{ color: '#C62F28' }}>Flat monthly plans.</Text>
          </Text>
          <Text style={styles.heroSubtitle}>
            {HOST_TYPE_LABELS[hostType] ? `Plans for ${HOST_TYPE_LABELS[hostType]}` : 'From filling one spare room to managing a full portfolio'} - a plan built for how you operate.
          </Text>
        </View>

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
            {billingCycle !== '3month' && getSavingsBadge('3month') ? <View style={styles.saveBadgeInline}><Text style={styles.saveBadgeInlineText}>{getSavingsBadge('3month')}</Text></View> : null}
          </Pressable>
          <Pressable
            onPress={() => setBillingCycle('annual')}
            style={[styles.billingChip, billingCycle === 'annual' ? styles.billingChipActive : null]}
          >
            <Text style={[styles.billingChipText, billingCycle === 'annual' ? styles.billingChipTextActive : null]}>
              Annual
            </Text>
            {billingCycle !== 'annual' && getSavingsBadge('annual') ? <View style={styles.saveBadgeInline}><Text style={styles.saveBadgeInlineText}>{getSavingsBadge('annual')}</Text></View> : null}
          </Pressable>
        </View>

        <SubscriptionBoostSuperSections plan={hostSub.plan || 'free'} style={{ marginBottom: 16 }} />
        <BoostSuperExplainers listing />
        {PLAN_DISPLAY.map(renderPlanCard)}

        {((hostSub.plan || '').replace(/^(agent_|company_)/, '') === 'business') && !hostSub.agentVerificationPaid ? (
          <Pressable style={styles.agentCard} onPress={handleAgentVerification}>
            <View style={styles.agentHeader}>
              <View style={styles.agentIcon}>
                <Feather name="shield" size={20} color={GOLD} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.agentTitle}>Agent Verification Badge</Text>
                <Text style={styles.agentDesc}>
                  Required to list properties on behalf of other owners. Includes verified agent badge.
                </Text>
              </View>
            </View>
            <View style={styles.agentBottom}>
              <Text style={styles.agentPrice}>${AGENT_VERIFICATION_FEE} <Text style={styles.agentPriceSub}>one-time</Text></Text>
              <View style={styles.agentCta}>
                <Text style={styles.agentCtaText}>Get Verified</Text>
              </View>
            </View>
          </Pressable>
        ) : null}

        {user?.hostSubscription?.status === 'cancelling' || user?.hostSubscription?.status === 'cancelled' ? (
          <View style={styles.cancelledBanner}>
            <View style={styles.cancelledBannerInner}>
              <Feather name="alert-circle" size={18} color="#7A4B00" />
              <View style={{ flex: 1 }}>
                <Text style={styles.cancelledBannerTitle}>
                  {user.hostSubscription.status === 'cancelled' ? 'Subscription Cancelled' : 'Cancellation Scheduled'}
                </Text>
                <Text style={styles.cancelledBannerDesc}>
                  {user.hostSubscription.scheduledChangeDate
                    ? `Your plan will switch to Free on ${new Date(user.hostSubscription.scheduledChangeDate).toLocaleDateString()}`
                    : 'Your plan will switch to Free at the end of your billing period'}
                </Text>
              </View>
            </View>
            <Pressable
              style={styles.reactivateBtn}
              onPress={handleReactivateHostSub}
              disabled={processingCancel}
            >
              <Text style={styles.reactivateBtnText}>{processingCancel ? 'Processing...' : 'Reactivate Plan'}</Text>
            </Pressable>
          </View>
        ) : !isFreePlan(hostSub.plan) ? (
          <Pressable
            style={styles.cancelBtn}
            onPress={() => setShowCancelSheet(true)}
            disabled={processingCancel}
          >
            <Text style={styles.cancelBtnText}>{processingCancel ? 'Processing...' : 'Cancel Subscription'}</Text>
          </Pressable>
        ) : null}

        {!isFreePlan(hostSub.plan) ? (
          <View style={styles.costSummary}>
            <Text style={styles.costTitle}>Monthly Cost Summary</Text>
            <View style={styles.costRow}>
              <Text style={styles.costLabel}>Plan base</Text>
              <Text style={styles.costValue}>${getDisplayPrice(typePlans.find(p => p.id === hostSub.plan || p.id === (hostSub.plan || '').replace(/^(agent_|company_)/, '')), (HOST_PLANS[hostSub.plan as HostPlanType] || HOST_PLANS[(hostSub.plan || '').replace(/^(agent_|company_)/, '') as HostPlanType])?.price ?? 0, billingCycle).toFixed(2)}</Text>
            </View>
            {((hostSub.plan || '').replace(/^(agent_|company_)/, '') === 'business') && hostSub.activeListingCount > hostSub.listingsIncluded ? (
              <View style={styles.costRow}>
                <Text style={styles.costLabel}>
                  Overage ({hostSub.activeListingCount - hostSub.listingsIncluded} extra)
                </Text>
                <Text style={[styles.costValue, { color: '#C62F28' }]}>
                  +${((hostSub.activeListingCount - hostSub.listingsIncluded) * hostSub.overagePerListing).toFixed(2)}
                </Text>
              </View>
            ) : null}
            <View style={[styles.costRow, styles.costTotal]}>
              <Text style={[styles.costLabel, { fontWeight: '700' }]}>Total</Text>
              <Text style={[styles.costValue, { fontWeight: '700', color: theme.text }]}>
                ${getDisplayPrice(typePlans.find(p => p.id === hostSub.plan || p.id === (hostSub.plan || '').replace(/^(agent_|company_)/, '')), calculateHostMonthlyCost(hostSub.plan, hostSub.activeListingCount), billingCycle).toFixed(2)}/mo
              </Text>
            </View>
          </View>
        ) : null}

        <Pressable
          style={styles.restoreBtn}
          onPress={async () => {
            try {
              const { restorePurchases } = await import('../../lib/revenueCat');
              const result = await restorePurchases();
              if (result.success) {
                await showAlert({ title: 'Purchases Restored', message: 'Your previous purchases have been restored.', variant: 'success' });
              } else if (result.error) {
                await showAlert({ title: 'Restore Failed', message: result.error, variant: 'warning' });
              }
            } catch (e) {
              await showAlert({ title: 'Error', message: 'Could not restore purchases. Please try again.', variant: 'warning' });
            }
          }}
        >
          <Text style={styles.restoreBtnText}>Restore Purchases</Text>
        </Pressable>

        <View style={{ height: insets.bottom + 100 }} />
      </ScrollView>

      {selectedPlan && HOST_PLAN_CONFIGS[selectedPlan] ? (
        <PurchaseConfirmModal
          visible={!!selectedPlan}
          config={configForCycle(HOST_PLAN_CONFIGS[selectedPlan], typePlans.find(p => p.id === selectedPlan || p.id === selectedPlan.replace(/^(agent_|company_)/, '')) ?? { monthlyPrice: 0, threeMonthPrice: 0, annualPrice: 0 }, billingCycle)}
          currentPlan={currentPlanIsFree ? (hostType === 'agent' ? 'Agent Free' : hostType === 'company' ? 'Company Free' : 'Free') : (HOST_PLANS[hostSub.plan as HostPlanType] || HOST_PLANS[(hostSub.plan || '').replace(/^(agent_|company_)/, '') as HostPlanType])?.label ?? 'Free'}
          loading={subscribing}
          onConfirm={handleConfirmSubscription}
          onCancel={() => setSelectedPlan(null)}
        />
      ) : null}

      {hostSub ? (
        <PurchaseConfirmModal
          visible={showDowngradeModal}
          config={HOST_DOWNGRADE_CONFIG}
          currentPlan={(HOST_PLANS[hostSub.plan as HostPlanType] || HOST_PLANS[(hostSub.plan || '').replace(/^(agent_|company_)/, '') as HostPlanType])?.label ?? 'Free'}
          loading={downgrading}
          onConfirm={handleConfirmDowngrade}
          onCancel={() => setShowDowngradeModal(false)}
        />
      ) : null}

      {showCancelSheet ? (
        <View style={styles.cancelOverlay}>
          <Pressable style={styles.cancelOverlayBg} onPress={() => setShowCancelSheet(false)} />
          <View style={styles.cancelSheet}>
            <Feather name="alert-circle" size={28} color="#7A4B00" style={{ alignSelf: 'center', marginBottom: 12 }} />
            <Text style={styles.cancelSheetTitle}>Cancel Subscription?</Text>
            <Text style={styles.cancelSheetDesc}>
              Your plan will remain active until the end of your current billing period. After that, it will switch to the Free plan. You can reactivate at any time before then.
            </Text>
            <Pressable style={styles.cancelSheetConfirmBtn} onPress={handleCancelHostSub}>
              <Text style={styles.cancelSheetConfirmText}>Yes, Cancel Plan</Text>
            </Pressable>
            <Pressable style={styles.cancelSheetKeepBtn} onPress={() => setShowCancelSheet(false)}>
              <Text style={styles.cancelSheetKeepText}>Keep My Plan</Text>
            </Pressable>
          </View>
        </View>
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
    backgroundColor: 'rgba(255,90,74,0.18)',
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

  billingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginBottom: 24,
  },
  billingChip: { minHeight: 44, justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: theme.card,
    alignItems: 'center' as const,
  },
  billingChipActive: {
    backgroundColor: ROOMDR_AMBER_PI,
  },
  billingChipText: { fontSize: 14, fontWeight: '500', color: theme.textFaint },
  billingChipTextActive: { color: '#111111', fontWeight: '600' },
  saveBadge: {
    backgroundColor: '#E7F6EE',
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  saveBadgeText: { fontSize: 14, fontWeight: '700', color: theme.text },
  saveBadgeInline: {
    backgroundColor: '#E7F6EE',
    borderRadius: 8,
    paddingHorizontal: 5,
    paddingVertical: 1,
    marginTop: 2,
  },
  saveBadgeInlineText: { fontSize: 14, fontWeight: '700', color: theme.text },

  planCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 24,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
  },
  popularBadge: {
    position: 'absolute',
    top: -12,
    alignSelf: 'center',
    left: '30%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: ROOMDR_AMBER_PI,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  popularBadgeText: { fontSize: 14, fontWeight: '700', color: theme.text, letterSpacing: 0.5 },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  tierBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tierBadgeText: { fontSize: 14, fontWeight: '700', letterSpacing: 1.5 },
  currentLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  currentLabelText: { fontSize: 14, fontWeight: '600', color: '#C62F28' },
  planName: { fontSize: 20, fontWeight: '800', color: theme.text, marginBottom: 4 },
  planSubtitle: { fontSize: 14, color: theme.textSecondary, marginBottom: 16 },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 2,
    marginBottom: 4,
  },
  planPrice: { fontSize: 36, fontWeight: '800', color: theme.text, letterSpacing: -2 },
  pricePeriod: { fontSize: 15, color: theme.textSecondary, fontWeight: '400' },
  billedTotal: { fontSize: 14, color: theme.textFaint, marginTop: 2 },
  noCreditCard: { fontSize: 14, color: '#555', marginBottom: 16 },
  overageNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 16,
  },
  overageNoteText: { fontSize: 14, color: '#7A4B00', fontWeight: '600' },
  listingCap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.card,
    borderRadius: 10,
    padding: 14,
    marginBottom: 16,
  },
  listingCapStrong: { fontSize: 15, fontWeight: '700', color: theme.text, marginBottom: 1 },
  listingCapSub: { fontSize: 14, color: '#4B5563' },
  metricsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  metricPill: { minHeight: 44, justifyContent: 'center',
    flex: 1,
    backgroundColor: theme.card,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  metricValue: {
    color: theme.text,
    fontSize: 18,
    fontWeight: '800',
    marginTop: 4,
  },
  metricValueSmall: {
    fontSize: 14,
  },
  metricLabel: {
    color: '#4B5563',
    fontSize: 14,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 2,
  },
  ctaBtnPrimary: {
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ROOMDR_AMBER_PI,
    marginBottom: 20,
  },
  ctaBtnGold: {
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  ctaBtnText: { fontSize: 15, fontWeight: '700', color: theme.text },
  ctaBtnOutlined: {
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: theme.borderLight,
    marginBottom: 20,
  },
  ctaBtnOutlinedText: { fontSize: 15, fontWeight: '700', color: theme.text },
  ctaBtnDisabled: {
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.borderFaint,
    marginBottom: 20,
  },
  ctaBtnDisabledText: { fontSize: 15, fontWeight: '700', color: '#4B5563' },
  divider: {
    height: 1,
    backgroundColor: theme.border,
    marginBottom: 16,
  },
  featuresLabel: {
    fontSize: 14, fontWeight: '700', color: '#555',
    letterSpacing: 1, marginBottom: 12,
  },
  featureList: { gap: 10 },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 2 },
  featureText: { fontSize: 14, color: '#4B5563', flex: 1, lineHeight: 19 },
  lockedFeatureText: { fontSize: 14, color: theme.textSecondary, flex: 1 },
  upgradeNudge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,90,74,0.08)',
    borderRadius: 10,
    padding: 12,
    marginTop: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,90,74,0.2)',
  },
  upgradeNudgeText: { fontSize: 14, color: '#C62F28', flex: 1, lineHeight: 20 },

  agentCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 22,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
  },
  agentHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    marginBottom: 14,
  },
  agentIcon: {
    width: 44, height: 44, borderRadius: 12,
    backgroundColor: 'rgba(255,215,0,0.12)',
    alignItems: 'center', justifyContent: 'center',
  },
  agentTitle: { fontSize: 16, fontWeight: '700', color: theme.text, marginBottom: 4 },
  agentDesc: { fontSize: 14, color: '#4B5563', lineHeight: 18 },
  agentBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  agentPrice: { fontSize: 22, fontWeight: '800', color: GOLD },
  agentPriceSub: { fontSize: 14, fontWeight: '400', color: '#4B5563' },
  agentCta: {
    backgroundColor: 'rgba(217,119,6,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(217,119,6,0.4)',
    borderRadius: 10,
    paddingHorizontal: 18,
    minHeight: 44, justifyContent: 'center', paddingVertical: 10,
  },
  agentCtaText: { fontSize: 14, fontWeight: '700', color: GOLD },

  costSummary: {
    backgroundColor: theme.card,
    borderRadius: 16,
    padding: 18,
    marginTop: 6,
  },
  costTitle: { fontSize: 14, fontWeight: '700', color: theme.text, marginBottom: 12 },
  costRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
  },
  costTotal: {
    borderTopWidth: 1,
    borderTopColor: theme.surface2,
    marginTop: 6,
    paddingTop: 10,
  },
  costLabel: { fontSize: 14, color: theme.textFaint },
  costValue: { fontSize: 14, color: theme.textMuted, fontWeight: '600' },

  cancelledBanner: {
    backgroundColor: 'rgba(245,158,11,0.08)',
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.25)',
  },
  cancelledBannerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  cancelledBannerTitle: { fontSize: 14, fontWeight: '700', color: '#7A4B00' },
  cancelledBannerDesc: { fontSize: 14, color: theme.textSecondary, lineHeight: 18 },
  reactivateBtn: {
    backgroundColor: ROOMDR_AMBER_PI,
    borderRadius: 10,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reactivateBtnText: { fontSize: 14, fontWeight: '700', color: theme.text },

  cancelBtn: {
    borderRadius: 10,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(220,38,38,0.3)',
    marginBottom: 16,
  },
  cancelBtnText: { fontSize: 14, fontWeight: '600', color: '#DC2626' },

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
    textDecorationLine: 'underline' as const,
  },
  cancelOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'flex-end',
    zIndex: 100,
  },
  cancelOverlayBg: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  cancelSheet: {
    backgroundColor: theme.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 24,
    paddingBottom: 40,
  },
  cancelSheetTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: theme.text,
    textAlign: 'center',
    marginBottom: 8,
  },
  cancelSheetDesc: {
    fontSize: 14,
    color: theme.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  cancelSheetConfirmBtn: {
    backgroundColor: '#DC2626',
    borderRadius: 12,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  cancelSheetConfirmText: { fontSize: 15, fontWeight: '700', color: theme.text },
  cancelSheetKeepBtn: {
    borderRadius: 12,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.borderLight,
  },
  cancelSheetKeepText: { fontSize: 15, fontWeight: '700', color: theme.text },
});
