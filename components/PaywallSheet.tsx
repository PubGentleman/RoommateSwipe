import { monthlyPriceLabel, RENTER_PAID_PLANS_ENABLED } from '../utils/planPrice';
import React from 'react';
import { View, StyleSheet, Pressable, Modal, Dimensions, ScrollView } from 'react-native';
import { Feather } from '@expo/vector-icons';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  WithSpringConfig,
  withTiming,
  runOnJS,
} from 'react-native-reanimated';
import { useTheme } from '../hooks/useTheme';
import { ThemedText } from './ThemedText';
import { Spacing, BorderRadius } from '../constants/theme';
import { RENTER_PLAN_FEATURES } from '../supabase/functions/_shared/renterPaywall.ts';

import { palette } from '../constants/tokens';
const CORAL = palette.coral;
const { height: SCREEN_HEIGHT } = Dimensions.get('window');

interface PaywallSheetProps {
  visible: boolean;
  featureName: string;
  requiredPlan: 'plus' | 'elite' | 'pro' | 'business';
  onUpgrade: () => void;
  onDismiss: () => void;
  role: 'renter' | 'host';
}

const springConfig: WithSpringConfig = {
  damping: 20,
  mass: 0.8,
  stiffness: 120,
  overshootClamping: false,
};

const RENTER_TIERS = {
  basic: {
    name: 'Basic',
    price: 'Free',
    features: ['Browse listings and send "I\'m Interested"', 'Message hosts you connect with', 'Blurred preview of Roommates'],
  },
  plus: {
    name: 'Plus',
    price: '$14.99/mo',
    features: RENTER_PLAN_FEATURES.plus,   // FINAL Plus / Elite split (Dec 14 2026)
  },
  elite: {
    name: 'Elite',
    price: '$29.99/mo',
    features: RENTER_PLAN_FEATURES.elite,
  },
};

const HOST_TIERS = {
  free: {
    name: 'Host Free',
    price: 'Free',
    features: ['1 active listing', 'Basic inquiry management', 'Standard placement in search'],
  },
  starter: {
    name: 'Host Starter',
    price: monthlyPriceLabel('starter', 'host'),
    features: ['1 active listing', 'Renter group browsing', 'AI assistant', '1 free 24-hr boost/mo'],
  },
  pro: {
    name: 'Host Pro',
    price: monthlyPriceLabel('pro', 'host'),
    features: ['Up to 5 active listings', 'Priority placement', '2 free 12-hr boosts/mo', 'Advanced analytics', '3 simultaneous boosts'],
  },
  business: {
    name: 'Host Business',
    price: monthlyPriceLabel('business', 'host'),
    features: ['Up to 15 listings (+$5 overage)', '2 free 24-hr boosts/mo', '10 simultaneous boosts', 'Full analytics suite', 'Priority support'],
  },
};

type RenterPlanKey = keyof typeof RENTER_TIERS;
type HostPlanKey = keyof typeof HOST_TIERS;

const getRequiredTierInfo = (role: 'renter' | 'host', requiredPlan: string) => {
  if (role === 'renter') {
    const key = requiredPlan as RenterPlanKey;
    return RENTER_TIERS[key] || RENTER_TIERS.plus;
  }
  const key = requiredPlan as HostPlanKey;
  return HOST_TIERS[key] || HOST_TIERS.pro;
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function PaywallSheet({ visible, featureName, requiredPlan, onUpgrade, onDismiss, role }: PaywallSheetProps) {
  const { theme } = useTheme();
  const upgradeScale = useSharedValue(1);
  const dismissScale = useSharedValue(1);

  const tierInfo = getRequiredTierInfo(role, requiredPlan);

  const upgradeAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: upgradeScale.value }],
  }));

  const dismissAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: dismissScale.value }],
  }));

  const tiers = role === 'renter'
    ? [RENTER_TIERS.basic, RENTER_TIERS.plus, RENTER_TIERS.elite]
    : [HOST_TIERS.free, HOST_TIERS.starter, HOST_TIERS.pro, HOST_TIERS.business];

  const isRequiredTier = (tier: { name: string }) => {
    const tierKey = tier.name.replace('Host ', '').toLowerCase();
    return tierKey === requiredPlan.toLowerCase();
  };

  // Renters are always free (pricing.ts RENTER_PAID_PLANS_ENABLED=false): no renter paywall, no $14.99/$29.99 offer.
  if (role === 'renter' && !RENTER_PAID_PLANS_ENABLED) return null;
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onDismiss}
    >
      <Pressable style={styles.overlay} onPress={onDismiss}>
        <Pressable
          style={[styles.sheet, { backgroundColor: theme.backgroundDefault }]}
          onPress={() => {}}
        >
          <View style={styles.handle} />

          <Pressable
            onPress={onDismiss}
            style={styles.closeButton}
            hitSlop={8}
          >
            <Feather name="x" size={20} color="#111111" />
          </Pressable>

          <ScrollView
            showsVerticalScrollIndicator={false}
            bounces={false}
            contentContainerStyle={styles.scrollContent}
          >
            <View style={styles.headerSection}>
              <View style={[styles.lockIconContainer, { backgroundColor: CORAL + '20' }]}>
                <Feather name="lock" size={28} color={CORAL} />
              </View>
              <ThemedText type="h2" style={styles.title}>
                Unlock {featureName}
              </ThemedText>
              <ThemedText type="body" style={[styles.subtitle, { color: theme.textSecondary }]}>
                Upgrade to {tierInfo.name} to access this feature
              </ThemedText>
            </View>

            <View style={styles.tiersContainer}>
              {tiers.map((tier) => {
                const isRequired = isRequiredTier(tier);
                return (
                  <View
                    key={tier.name}
                    style={[
                      styles.tierCard,
                      {
                        backgroundColor: isRequired ? CORAL + '15' : theme.backgroundSecondary,
                        borderColor: isRequired ? CORAL : theme.border,
                        borderWidth: isRequired ? 2 : 1,
                      },
                    ]}
                  >
                    <View style={styles.tierHeader}>
                      <ThemedText type="h3" style={isRequired ? { color: '#C62F28' } : undefined}>
                        {tier.name}
                      </ThemedText>
                      <ThemedText type="body" style={[styles.tierPrice, isRequired ? { color: '#C62F28' } : { color: theme.textSecondary }]}>
                        {tier.price}
                      </ThemedText>
                    </View>
                    {tier.features.map((feature, idx) => (
                      <View key={idx} style={styles.featureRow}>
                        <Feather
                          name="check"
                          size={14}
                          color={isRequired ? '#C62F28' : theme.textSecondary}
                        />
                        <ThemedText type="small" style={[styles.featureText, { color: theme.textSecondary }]}>
                          {feature}
                        </ThemedText>
                      </View>
                    ))}
                  </View>
                );
              })}
            </View>

            <View style={styles.buttonsContainer}>
              <AnimatedPressable
                onPress={onUpgrade}
                onPressIn={() => { upgradeScale.value = withSpring(0.96, springConfig); }}
                onPressOut={() => { upgradeScale.value = withSpring(1, springConfig); }}
                style={[styles.upgradeButton, { backgroundColor: CORAL }, upgradeAnimatedStyle]}
              >
                <Feather name="zap" size={18} color="#111111" style={{ marginRight: Spacing.sm }} />
                <ThemedText type="body" style={styles.upgradeButtonText}>
                  Upgrade to {tierInfo.name} - {tierInfo.price}
                </ThemedText>
              </AnimatedPressable>

              <AnimatedPressable
                onPress={onDismiss}
                onPressIn={() => { dismissScale.value = withSpring(0.96, springConfig); }}
                onPressOut={() => { dismissScale.value = withSpring(1, springConfig); }}
                style={[styles.dismissButton, { borderColor: theme.border }, dismissAnimatedStyle]}
              >
                <ThemedText type="body" style={[styles.dismissButtonText, { color: theme.textSecondary }]}>
                  Maybe Later
                </ThemedText>
              </AnimatedPressable>
            </View>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: BorderRadius.large + 8,
    borderTopRightRadius: BorderRadius.large + 8,
    maxHeight: SCREEN_HEIGHT * 0.85,
  },
  scrollContent: {
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.xxl + 16,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#888',
    alignSelf: 'center',
    marginTop: Spacing.md,
    marginBottom: Spacing.sm,
  },
  closeButton: {
    position: 'absolute',
    top: Spacing.md + 4,
    right: Spacing.lg,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F2F3F5',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  headerSection: {
    alignItems: 'center',
    marginBottom: Spacing.xl,
  },
  lockIconContainer: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  title: {
    textAlign: 'center',
    marginBottom: Spacing.xs,
  },
  subtitle: {
    textAlign: 'center',
  },
  tiersContainer: {
    gap: Spacing.md,
    marginBottom: Spacing.xl,
  },
  tierCard: {
    borderRadius: BorderRadius.medium,
    padding: Spacing.lg,
  },
  tierHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  tierPrice: {
    fontWeight: '700',
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: Spacing.xs,
    gap: Spacing.sm,
  },
  featureText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
  },
  buttonsContainer: {
    gap: Spacing.md,
  },
  upgradeButton: {
    height: Spacing.buttonHeight,
    borderRadius: BorderRadius.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  upgradeButtonText: {
    color: '#111111',
    fontWeight: '600',
  },
  dismissButton: {
    height: Spacing.buttonHeight,
    borderRadius: BorderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  dismissButtonText: {
    fontWeight: '600',
  },
});
