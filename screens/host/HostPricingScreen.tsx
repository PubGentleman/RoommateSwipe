import NativeHostPricingRedesign from './NativeHostPricingRedesign';
import { WAVE2_D3 } from '../../theme/wave2D3';
import { BetaPlanNotice } from '../../components/superMessage/SuperMessagePlanChart';
import { BETA_MODE } from '../../constants/betaConfig';
import { Wave2D3Shadow } from '../../components/Wave2D3Card';
import React, { useState } from 'react';
import { View, StyleSheet, Pressable, Text, ScrollView } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { AppHeader } from '../../components/AppHeader';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../../contexts/AuthContext';
import { SuperMessagePlanChart } from '../../components/superMessage/SuperMessagePlanChart';
import { useMonetizationFlags } from '../../hooks/useMonetizationFlags';
import { useConfirm } from '../../contexts/ConfirmContext';
import { useStripePayment } from '../../hooks/useStripePayment';
import { useRevenueCat } from '../../contexts/RevenueCatContext';
import {
  HostType,
  HostPlanTier,
  getHostPlans,
  getPlanOrder,
  HOST_TYPE_LABELS,
  openEnterpriseSalesContact,
} from '../../constants/hostPlansByType';
import { BUNDLE_LABELS } from '../../utils/entitlements';
import { useEntitlements } from '../../hooks/useEntitlements';
import { useTheme } from '@/hooks/useTheme';
import { BOOST_TIERS, formatCents } from '../../supabase/functions/_shared/boosts.ts';
import { palette } from '../../constants/tokens';
const ACCENT = palette.coral;

const GOLD = '#7A4B00';

type BillingCycle = 'monthly' | '3month' | 'annual';

const ONE_TIME_PURCHASES = [
  {
    id: 'boost',
    name: 'Listing Boost',
    // Catalog: 24 hours $2.99 / 3 days $4.99 / 7 days $7.99 (Errol, Dec 7 2026). In-app checkout isn't built: Coming soon.
    desc: `${BOOST_TIERS.quick.durationText}, ${BOOST_TIERS.standard.durationText} or ${BOOST_TIERS.extended.durationText} at the top of renter search`,
    price: `from ${formatCents(BOOST_TIERS.quick.cents)}`,
    btnLabel: 'Boost',
    icon: 'trending-up' as const,
    iconColor: '#C62F28',
    iconBg: '#FFE9E6',
  },
  {
    id: 'verify',
    name: 'Host Verification Badge',
    desc: 'One-time ID & identity check — builds renter trust instantly',
    price: '$9.99',
    btnLabel: 'Verify',
    icon: 'shield' as const,
    iconColor: '#111111',
    iconBg: '#F2F3F5',
  },
];

export const HostPricingScreen = ({ route }: { route?: { params?: { legacyManagement?: boolean } } } = {}) =>
  route?.params?.legacyManagement ? <HostPricingManagementScreen /> : <NativeHostPricingRedesign />;

// Previous screen retained for billing cycles, Contact Sales, downgrades and restoring purchases.
const HostPricingManagementScreen = () => {
  const { theme } = useTheme();
  const monFlags = useMonetizationFlags();
  const styles = createStyles(theme);
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { user, getHostPlan, upgradeHostPlan, downgradeHostPlan, isFirstTimeHost, completeHostOnboarding } = useAuth();
  const { confirm, alert: showAlert } = useConfirm();
  const { processPayment } = useStripePayment();
  const { restore } = useRevenueCat();
  const hostType = (user?.hostType as HostType) ?? 'individual';
  const plans = getHostPlans(hostType);
  const { subscriptionSource: entSubscriptionSource, renterTier: entRenterTier } = useEntitlements();
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [restoring, setRestoring] = useState(false);
  const defaultSelected = plans.find(p => p.recommended)?.id ?? plans[1]?.id ?? 'pro';
  const [selectedTier, setSelectedTier] = useState<string>(defaultSelected);
  const currentPlan = getHostPlan();

  const getMonthlyRate = (plan: HostPlanTier) => {
    if (plan.monthlyPrice === 0) return 0;
    if (billingCycle === 'annual') return plan.annualPrice / 12;
    return plan.monthlyPrice;
  };

  const getDisplayPrice = (plan: HostPlanTier) => {
    if (plan.isContactSales) return 'Custom';
    if (plan.monthlyPrice === 0) return '$0';
    return `$${getMonthlyRate(plan).toFixed(2)}`;
  };

  const getStripPer = (plan: HostPlanTier) => {
    if (plan.isContactSales) return '';
    if (plan.monthlyPrice === 0) return 'forever';
    return '/mo';
  };

  const getCardPeriod = (plan: HostPlanTier) => {
    if (plan.isContactSales) return '';
    if (plan.monthlyPrice === 0) return '/ forever';
    return '/ mo';
  };

  const getBillingCtaSuffix = () => {
    if (billingCycle === 'annual') return 'Billed Annually';
    return 'Billed Monthly';
  };

  const handleSelectPlan = async (plan: HostPlanTier) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (plan.isContactSales) {
      openEnterpriseSalesContact();
      return;
    }
    if (BETA_MODE && plan.id !== currentPlan && plan.id !== 'free') return;
    if (plan.id === currentPlan) {
      await showAlert({ title: 'Current Plan', message: `You are already on the ${plan.name} plan.`, variant: 'info' });
      return;
    }
    if (plan.id === 'free' && currentPlan !== 'free') {
      const confirmed = await confirm({
        title: 'Downgrade to Free',
        message: 'Your current plan benefits will continue until the end of your billing period.',
        confirmText: 'Downgrade',
        variant: 'danger',
      });
      if (confirmed) {
        await downgradeHostPlan('free');
        await showAlert({ title: 'Scheduled', message: 'You will be moved to the Free plan at the end of your billing period.', variant: 'info' });
      }
      return;
    }
    const isUpgrade = getPlanOrder(plan.id) > getPlanOrder(currentPlan);
    let price: string;
    if (billingCycle === 'annual') price = `$${plan.annualPrice.toFixed(2)}/year`;
    else price = `$${plan.monthlyPrice.toFixed(2)}/month`;
    const title = isUpgrade ? `Upgrade to ${plan.name}` : `Switch to ${plan.name}`;
    const actionText = isUpgrade ? 'Subscribe' : 'Switch';
    const hasRenterSub = entSubscriptionSource === 'renter';
    const bundleNote = hostType === 'individual' && BUNDLE_LABELS[plan.id]
      ? `\n\n${BUNDLE_LABELS[plan.id]} — ${hasRenterSub ? 'your current renter subscription will be cancelled automatically.' : 'no extra renter subscription needed.'}`
      : '';
    const confirmed = await confirm({
      title,
      message: `${actionText} to ${plan.name} for ${price}?${bundleNote}`,
      confirmText: actionText,
      variant: 'info',
    });
    if (confirmed) {
      if (isUpgrade) {
        if (user) {
          const planPrefix = plan.id === 'free' ? '' : plan.id.startsWith('agent_') || plan.id.startsWith('company_') ? plan.id : `host_${plan.id}`;
          const hostPlanType = plan.id.startsWith('agent_') ? 'agent' : plan.id.startsWith('company_') ? 'company' : 'host';
          const { success, error: paymentError } = await processPayment(user.id, user.email || '', planPrefix, billingCycle, hostPlanType as any);
          if (!success) {
            await showAlert({ title: 'Payment Failed', message: paymentError || 'Unable to process payment. Please try again.', variant: 'warning' });
            return;
          }
        }
        await upgradeHostPlan(plan.id as any, billingCycle);
        if (isFirstTimeHost) {
          await completeHostOnboarding();
        }
      } else {
        await downgradeHostPlan(plan.id as any);
      }
      await showAlert({ title: 'Success', message: `You are now on the ${plan.name} plan!`, variant: 'success' });
    }
  };

  // One-time purchases have no in-app checkout yet, so every row is a disabled "Coming soon" button.
  // (Before Dec 7 2026 the boost and verification rows "purchased" without taking any payment.)
  // Hosts can buy listing boosts on the web (Stripe Checkout) from a listing's Boost button.

  const getCTAStyle = (plan: HostPlanTier) => {
    if (plan.isContactSales) return 'primary';
    if (plan.id === currentPlan) return 'ghost';
    if (plan.recommended) return 'primary';
    return 'outline';
  };

  const getCTALabel = (plan: HostPlanTier) => {
    if (plan.isContactSales) return 'Contact Sales';
    if (plan.id === currentPlan) return 'Current Plan';
    if (getPlanOrder(plan.id) > getPlanOrder(currentPlan)) return `Upgrade — ${getBillingCtaSuffix()}`;
    return `Switch to ${plan.name}`;
  };

  return (
    <View style={[styles.container, { backgroundColor: WAVE2_D3.canvas }]}>
      <AppHeader title="Subscription" mode="back" role="host" />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 40, gap: 10 }}
        showsVerticalScrollIndicator={false}
      >
        {entSubscriptionSource === 'renter' && entRenterTier !== 'free' ? (
          <View style={styles.subWarningBanner}>
            <Feather name="info" size={16} color="#C62F28" />
            <Text style={styles.subWarningText}>
              Your Renter {entRenterTier === 'elite' ? 'Elite' : 'Plus'} subscription will be cancelled automatically when your host plan activates. All renter features are included in every host plan.
            </Text>
          </View>
        ) : null}

        <View style={styles.hero}>
          <Text style={styles.heroTitle}>Grow Your <Text style={styles.heroAccent}>Listings</Text></Text>
          <Text style={styles.heroSub}>Reach more renters and fill vacancies faster</Text>
          <Text style={styles.heroHostType}>Plans for {HOST_TYPE_LABELS[hostType] ?? 'Hosts'}</Text>
        </View>

        <View style={styles.tierStrip}>
          {plans.map(plan => {
            const active = selectedTier === plan.id;
            const showSaveBadge = plan.monthlyPrice > 0 && billingCycle !== 'monthly';
            const savePct = billingCycle === 'annual' && plan.monthlyPrice > 0 && plan.annualPrice > 0
              ? Math.round(((plan.monthlyPrice * 12 - plan.annualPrice) / (plan.monthlyPrice * 12)) * 100) : 0;
            const saveBadgeLabel = savePct > 0 ? `SAVE ${savePct}%` : 'SAVE';
            return (
              <Pressable
                key={plan.id}
                style={[styles.tierTile, active ? styles.tierTileActive : null]}
                onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setSelectedTier(plan.id); }}
              >
                {active ? <LinearGradient colors={[ACCENT, ACCENT]} style={styles.tDot} /> : null}
                <Text style={[styles.tName, active ? styles.tNameActive : null]}>{plan.name.toUpperCase()}</Text>
                <Text style={styles.tPrice}>{getDisplayPrice(plan)}</Text>
                <Text style={styles.tPer}>{getStripPer(plan)}</Text>
                {showSaveBadge ? <LinearGradient colors={[ACCENT, ACCENT]} style={styles.tSaveBadge}><Text style={styles.tSaveText}>{saveBadgeLabel}</Text></LinearGradient> : null}
              </Pressable>
            );
          })}
        </View>

        <View style={styles.billingToggle}>
          {([
            { cycle: 'monthly' as BillingCycle, label: 'Monthly', badge: undefined },
            { cycle: 'annual' as BillingCycle, label: 'Annual', badge: (() => { const p = plans.find(pp => pp.monthlyPrice > 0); if (!p || !p.annualPrice) return 'SAVE'; const pct = Math.round(((p.monthlyPrice * 12 - p.annualPrice) / (p.monthlyPrice * 12)) * 100); return `SAVE ${pct}%`; })() },
          ]).map(opt => {
            const active = billingCycle === opt.cycle;
            return (
              <Pressable key={opt.cycle} style={styles.toggleBtn} onPress={() => setBillingCycle(opt.cycle)}>
                {active ? (
                  <LinearGradient colors={[ACCENT, ACCENT]} style={styles.toggleGradient}>
                    <Text style={styles.toggleActiveText}>{opt.label}</Text>
                    {opt.badge ? <View style={styles.saveBadgeOn}><Text style={styles.saveBadgeOnText}>{opt.badge}</Text></View> : null}
                  </LinearGradient>
                ) : (
                  <View style={styles.toggleInnerRow}>
                    <Text style={styles.toggleInactiveText}>{opt.label}</Text>
                    {opt.badge ? <View style={styles.saveBadgeOff}><Text style={styles.saveBadgeOffText}>{opt.badge}</Text></View> : null}
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>

        {plans.map(plan => {
          const isRec = plan.recommended;
          let priceNote = plan.monthlyNote;
          if (plan.monthlyPrice > 0 && billingCycle === 'annual') {
            const annualSavePct = plan.monthlyPrice > 0 ? Math.round(((plan.monthlyPrice * 12 - plan.annualPrice) / (plan.monthlyPrice * 12)) * 100) : 0;
            priceNote = `Billed $${plan.annualPrice.toFixed(2)}/yr · Save ${annualSavePct}%`;
          }
          const ctaStyle = getCTAStyle(plan);

          return (
            <Wave2D3Shadow key={plan.id} style={{}}><View style={[styles.planCard, isRec ? styles.planCardRec : null]}>
              <View style={[styles.planBand, isRec ? styles.planBandRec : null]}>
                <View style={styles.planTopRow}>
                  <Text style={[styles.planName, isRec ? styles.planNameCoral : null]}>{plan.name}</Text>
                  {isRec ? (
                    <LinearGradient colors={[ACCENT, ACCENT]} style={styles.planBadgePopular}>
                      <Feather name="star" size={12} color={theme.text} />
                      <Text style={styles.planBadgePopularText}>MOST POPULAR</Text>
                    </LinearGradient>
                  ) : plan.id === 'business' ? (
                    <View style={styles.planBadgeValue}>
                      <Feather name="award" size={12} color="#7A4B00" />
                      <Text style={styles.planBadgeValueText}>BEST VALUE</Text>
                    </View>
                  ) : null}
                </View>
                <View style={styles.priceRow}>
                  <Text style={styles.priceBig}>{getDisplayPrice(plan)}</Text>
                  <Text style={styles.pricePeriod}>{getCardPeriod(plan)}</Text>
                </View>
                <Text style={styles.priceNote}>{priceNote}</Text>
              </View>
              <View style={[styles.planDivider, isRec ? styles.planDividerCoral : null]} />
              <View style={styles.planFeatures}>
                {plan.features.map((feat, idx) => (
                  <View key={idx} style={styles.featRow}>
                    <View style={[styles.featIcon, feat.included ? styles.featIconOn : styles.featIconOff]}>
                      <Feather
                        name={feat.included ? 'check' : 'x'}
                        size={12}
                        color={feat.included ? '#C62F28' : '#4B5563'}
                      />
                    </View>
                    <Text style={feat.included ? styles.featLabelOn : styles.featLabelOff}>{feat.label}</Text>
                  </View>
                ))}
                {hostType === 'individual' && BUNDLE_LABELS[plan.id] ? (
                  <View style={styles.bundleBadge}>
                    <Feather name="gift" size={11} color="#C62F28" />
                    <Text style={styles.bundleBadgeText}>{BUNDLE_LABELS[plan.id]}</Text>
                  </View>
                ) : null}
              </View>
              {BETA_MODE && !plan.isContactSales && plan.id !== currentPlan && plan.id !== 'free' ? (
                <BetaPlanNotice />
              ) : (
              <Pressable
                style={[
                  styles.planCTA,
                  ctaStyle === 'primary' ? styles.planCTAPrimary : null,
                  ctaStyle === 'outline' ? styles.planCTAOutline : null,
                  ctaStyle === 'ghost' ? styles.planCTAGhost : null,
                ]}
                onPress={() => handleSelectPlan(plan)}
              >
                {ctaStyle === 'primary' ? (
                  <LinearGradient colors={[ACCENT, ACCENT]} style={styles.ctaGradient}>
                    <Text style={styles.ctaTextWhite}>{getCTALabel(plan)} →</Text>
                  </LinearGradient>
                ) : (
                  <Text style={ctaStyle === 'ghost' ? styles.ctaTextGhost : styles.ctaTextOutline}>{getCTALabel(plan)}</Text>
                )}
              </Pressable>
              )}
            </View></Wave2D3Shadow>
          );
        })}

        <Text style={styles.sectionLabel}>One-Time Purchases</Text>

        <Wave2D3Shadow style={{}}><View style={styles.oneshotCard}>
          {ONE_TIME_PURCHASES.map((item, idx) => (
            <View key={item.id} style={[styles.oneshotRow, idx < ONE_TIME_PURCHASES.length - 1 ? styles.oneshotRowBorder : null]}>
              <View style={[styles.oneshotIcon, { backgroundColor: item.iconBg }]}>
                <Feather name={item.icon} size={19} color={item.iconColor} />
              </View>
              <View style={styles.oneshotInfo}>
                <Text style={styles.oneshotName}>{item.name}</Text>
                <Text style={styles.oneshotDesc}>{item.desc}</Text>
              </View>
              <View style={styles.oneshotPriceCol}>
                <Text style={styles.oneshotAmount}>{item.price}</Text>
                <Pressable
                  disabled
                  accessibilityState={{ disabled: true }}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.name}: coming soon`}
                >
                  <View style={[styles.oneshotBuy, { opacity: 0.5 }]}>
                    <Text style={styles.oneshotBuyText}>Coming soon</Text>
                  </View>
                </Pressable>
              </View>
            </View>
          ))}
        </View></Wave2D3Shadow>

        <Pressable
          style={[styles.restoreBtn, restoring && { opacity: 0.5 }]}
          disabled={restoring}
          onPress={async () => {
            setRestoring(true);
            try {
              const result = await restore();
              if (result.success) {
                await showAlert({ title: 'Purchases Restored', message: 'Your previous purchases have been restored.', variant: 'success' });
              } else if (result.error) {
                await showAlert({ title: 'Restore Failed', message: result.error, variant: 'warning' });
              }
            } catch (e) {
              await showAlert({ title: 'Error', message: 'Could not restore purchases. Please try again.', variant: 'warning' });
            } finally {
              setRestoring(false);
            }
          }}
        >
          <Text style={styles.restoreBtnText}>{restoring ? 'Restoring...' : 'Restore Purchases'}</Text>
        </Pressable>

        <View style={{ paddingHorizontal: 16 }}><SuperMessagePlanChart audience="host" chargingEnabled={monFlags.superMessageChargingEnabled} /></View>
        <Text style={styles.finePrint}>
          Cancel anytime in Account Settings  ·  Prices in USD{'\n'}
          Subscriptions renew automatically. Terms & Privacy apply.
        </Text>
      </ScrollView>
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1 },
  subWarningBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
    borderRadius: 16,
    padding: 14,
    marginHorizontal: 20,
    marginBottom: 4,
  },
  subWarningText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 18,
    color: theme.textMuted,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: theme.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: theme.text,
  },
  hostBadge: {
    marginLeft: 'auto',
    backgroundColor: 'rgba(255,90,74,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,90,74,0.22)',
    borderRadius: 8,
    paddingVertical: 3,
    paddingHorizontal: 9,
  },
  hostBadgeText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#C62F28',
  },
  scroll: {
    flex: 1,
    paddingHorizontal: 16,
  },
  hero: {
    marginBottom: 2,
  },
  heroTitle: {
    fontSize: 24,
    fontWeight: '900',
    color: theme.text,
    letterSpacing: -0.5,
    lineHeight: 28,
  },
  heroAccent: {
    color: '#C62F28',
  },
  heroSub: {
    fontSize: 14,
    color: theme.textFaint,
    marginTop: 4,
  },
  heroHostType: {
    fontSize: 14,
    fontWeight: '600',
    color: '#C62F28',
    marginTop: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  tierStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tierTile: {
    flexGrow: 1,
    flexBasis: '45%',
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
    position: 'relative',
  },
  tierTileActive: {
    borderColor: '#FF5A4A',
    backgroundColor: '#FFE9E6',
  },
  tDot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  tName: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.textFaint,
    letterSpacing: 0.4,
  },
  tNameActive: {
    color: '#C62F28',
  },
  tPrice: {
    fontSize: 17,
    fontWeight: '900',
    color: theme.text,
    letterSpacing: -0.5,
    marginTop: 1,
  },
  tPer: {
    fontSize: 14,
    color: theme.textFaint,
    fontWeight: '500',
  },
  tSaveBadge: {
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginTop: 2,
  },
  tSaveText: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.text,
  },
  billingToggle: {
    flexDirection: 'row',
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.borderSubtle,
    borderRadius: 14,
    padding: 4,
  },
  toggleBtn: {
    flex: 1,
    borderRadius: 10,
    overflow: 'hidden',
  },
  toggleBtnActive: {},
  toggleGradient: {
    minHeight: 44,
    borderRadius: 10,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  toggleActiveText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.text,
    textAlign: 'center' as const,
  },
  toggleInactiveText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.textFaint,
    textAlign: 'center' as const,
  },
  toggleInnerRow: {
    minHeight: 44,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  saveBadgeOff: {
    backgroundColor: 'rgba(255,90,74,0.13)',
    borderWidth: 1,
    borderColor: 'rgba(255,90,74,0.22)',
    borderRadius: 5,
    paddingVertical: 1,
    paddingHorizontal: 5,
    marginTop: 3,
  },
  saveBadgeOffText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#C62F28',
  },
  saveBadgeOn: {
    backgroundColor: '#FFFFFF',
    borderRadius: 5,
    paddingVertical: 1,
    paddingHorizontal: 5,
    marginTop: 3,
  },
  saveBadgeOnText: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.text,
  },
  planCard: {
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
    borderRadius: 16,
    overflow: 'hidden',
  },
  planCardRec: {
    borderColor: '#FF5A4A',
  },
  planBand: {
    padding: 13,
    paddingHorizontal: 15,
    paddingBottom: 11,
  },
  planBandRec: {
    backgroundColor: 'rgba(255,90,74,0.06)',
  },
  planTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  planName: {
    fontSize: 17,
    fontWeight: '900',
    color: theme.text,
    letterSpacing: -0.3,
  },
  planNameCoral: {
    color: '#C62F28',
  },
  planBadgePopular: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 6,
    paddingVertical: 3,
    paddingHorizontal: 8,
    marginTop: 3,
  },
  planBadgePopularText: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.text,
  },
  planBadgeValue: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFF1D6',
    borderWidth: 1,
    borderColor: '#FFB000',
    borderRadius: 6,
    paddingVertical: 3,
    paddingHorizontal: 8,
    marginTop: 3,
  },
  planBadgeValueText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#7A4B00',
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 3,
  },
  priceBig: {
    fontSize: 28,
    fontWeight: '900',
    color: theme.text,
    letterSpacing: -1,
  },
  pricePeriod: {
    fontSize: 14,
    color: theme.textFaint,
    fontWeight: '500',
  },
  priceNote: {
    fontSize: 14,
    color: theme.textFaint,
    marginTop: 3,
    fontWeight: '500',
  },
  savingsTag: {
    color: '#C62F28',
    fontWeight: '700',
  },
  planDivider: {
    height: 1,
    backgroundColor: theme.borderSubtle,
    marginHorizontal: 15,
  },
  planDividerCoral: {
    backgroundColor: 'rgba(255,90,74,0.1)',
  },
  planFeatures: {
    padding: 11,
    paddingHorizontal: 15,
    paddingBottom: 12,
    gap: 7,
  },
  featRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  featIcon: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featIconOn: {
    backgroundColor: 'rgba(255,90,74,0.14)',
  },
  featIconOff: {
    backgroundColor: theme.borderFaint,
  },
  featLabelOn: {
    fontSize: 14,
    fontWeight: '500',
    color: theme.text,
    flex: 1,
  },
  featLabelOff: {
    fontSize: 14,
    fontWeight: '500',
    color: theme.textSecondary,
    textDecorationLine: 'line-through',
    flex: 1,
  },
  planCTA: {
    marginHorizontal: 15,
    marginBottom: 13,
    height: 44,
    borderRadius: 13,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  planCTAPrimary: {},
  planCTAOutline: {
    borderWidth: 1.5,
    borderColor: theme.surface3,
  },
  planCTAGhost: {
    backgroundColor: theme.surface1,
  },
  ctaGradient: {
    width: '100%',
    height: 44,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaTextWhite: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.text,
  },
  ctaTextOutline: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.textFaint,
  },
  ctaTextGhost: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.textSecondary,
  },
  sectionLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.textFaint,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 2,
  },
  oneshotCard: {
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
    borderRadius: 16,
    overflow: 'hidden',
  },
  oneshotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
    paddingHorizontal: 15,
  },
  oneshotRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: theme.borderFaint,
  },
  oneshotIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  oneshotInfo: {
    flex: 1,
  },
  oneshotName: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.text,
    marginBottom: 2,
  },
  oneshotDesc: {
    fontSize: 14,
    color: theme.textFaint,
    lineHeight: 20,
  },
  oneshotPriceCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  oneshotAmount: {
    fontSize: 14,
    fontWeight: '900',
    color: theme.text,
    letterSpacing: -0.3,
  },
  oneshotBuy: {
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: 12,
    paddingVertical: 3,
    paddingHorizontal: 9,
  },
  oneshotBuyText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.text,
  },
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
    paddingBottom: 2,
  },
  bundleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,90,74,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,90,74,0.18)',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    marginTop: 8,
  },
  bundleBadgeText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#C62F28',
  },
});
