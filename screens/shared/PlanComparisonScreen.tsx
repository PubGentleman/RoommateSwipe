import { BoostSuperExplainers, BoostSuperPlanLines } from '../../components/boost/BoostSuperPlanInfo';
import { WAVE2_D3 } from '../../theme/wave2D3';
import { BetaPlanNotice } from '../../components/superMessage/SuperMessagePlanChart';
import { BETA_MODE } from '../../constants/betaConfig';
import { monthlyDollars, annualDollars } from '../../utils/planPrice';
import React, { useState, useRef } from 'react';
import { View, StyleSheet, Pressable, Text, ScrollView, Dimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../../contexts/AuthContext';
import { RENTER_PLAN_LIMITS, type RenterPlan } from '../../constants/renterPlanLimits';
import { PLAN_LIMITS } from '../../constants/planLimits';
import { useTheme } from '@/hooks/useTheme';
import { palette } from '../../constants/tokens';
const ACCENT = palette.coral;

const GREEN = '#166534';
const AMBER_PI = '#7A4B00';
const GOLD = '#7A4B00';

const { width: SCREEN_W } = Dimensions.get('window');
const COL_W = 80;
const LABEL_W = 110;

type RoleTab = 'renter' | 'host';
type BillingCycle = 'monthly' | '3month' | 'annual';

interface PlanColumn {
  key: string;
  label: string;
  prices: Record<BillingCycle, number>;
}

interface FeatureRow {
  key: string;
  label: string;
  type: 'boolean' | 'number' | 'string';
}

interface FeatureSection {
  title: string;
  features: FeatureRow[];
}

const RENTER_PLANS: PlanColumn[] = [
  { key: 'free', label: 'Free', prices: { monthly: 0, '3month': 0, annual: 0 } },
  { key: 'plus', label: 'Plus', prices: { monthly: 14.99, '3month': 38.97, annual: 152.88 } },
  { key: 'elite', label: 'Elite', prices: { monthly: 29.99, '3month': 77.97, annual: 269.88 } },
];

const HOST_PLANS: PlanColumn[] = [
  { key: 'free', label: 'Free', prices: { monthly: 0, '3month': 0, annual: 0 } },
  // Prices from pricing.ts (single source of truth); 3-month = 3× monthly, annual = 10× monthly.
  ...(['starter', 'pro', 'business'] as const).map((k) => ({
    key: k, label: k[0].toUpperCase() + k.slice(1),
    prices: { monthly: monthlyDollars(k, 'host'), '3month': Math.round(monthlyDollars(k, 'host') * 300) / 100, annual: annualDollars(k, 'host') },
  })),
];

const RENTER_SECTIONS: FeatureSection[] = [
  {
    title: 'Matching',
    features: [
      { key: 'dailySwipes', label: 'Daily Swipes', type: 'number' },
      { key: 'canSeeWhoLiked', label: 'See Who Liked', type: 'boolean' },
      { key: 'hasMatchBreakdown', label: 'Match Breakdown', type: 'boolean' },
      { key: 'hasAdvancedFilters', label: 'Advanced Filters', type: 'boolean' },
      { key: 'hasTransitFiltering', label: 'Transit Filtering', type: 'boolean' },
    ],
  },
  {
    title: 'Groups',
    features: [
      { key: 'maxGroups', label: 'Max Groups', type: 'number' },
      { key: 'hasGroupVoting', label: 'Group Voting', type: 'boolean' },
      { key: 'hasAIGroupSuggestions', label: 'AI Group Ideas', type: 'boolean' },
    ],
  },
  {
    title: 'AI Features',
    features: [
      { key: 'piMessagesPerDay', label: 'PI Msgs/Day', type: 'number' },
      { key: 'piInsightLevel', label: 'Insight Level', type: 'string' },
      { key: 'hasPiDeckReranking', label: 'Deck Re-ranking', type: 'boolean' },
    ],
  },
  {
    title: 'Profile',
    features: [
      { key: 'hasProfileBoost', label: 'Profile Boost', type: 'boolean' },
      { key: 'hasPriorityInSearch', label: 'Priority Search', type: 'boolean' },
      { key: 'hasReadReceipts', label: 'Read Receipts', type: 'boolean' },
      { key: 'hasDedicatedSupport', label: 'Dedicated Support', type: 'boolean' },
    ],
  },
];

const HOST_SECTIONS: FeatureSection[] = [
  {
    title: 'Listings',
    features: [
      { key: 'maxListings', label: 'Max Listings', type: 'number' },
      { key: 'listingPlacement', label: 'Listing position', type: 'string' },
    ],
  },
  {
    title: 'Outreach',
    features: [
      { key: 'proactiveOutreachPerDay', label: 'Outreach/Day', type: 'number' },
      { key: 'groupProfileAccess', label: 'Group Access', type: 'string' },
      { key: 'groupCooldownDays', label: 'Cooldown (days)', type: 'number' },
    ],
  },
  {
    title: 'Boosts',
    features: [
      { key: 'hasBoosts', label: 'Boosts', type: 'boolean' },
      { key: 'freeBoostsPerMonth', label: 'Free Boosts/Mo', type: 'number' },
      { key: 'simultaneousBoosts', label: 'Simultaneous', type: 'number' },
    ],
  },
  {
    title: 'Analytics & AI',
    features: [
      { key: 'analyticsLevel', label: 'Analytics', type: 'string' },
      { key: 'piCallsPerMonth', label: 'AI Calls/Mo', type: 'number' },
      { key: 'freeAutoClaimsPerMonth', label: 'Auto Claims/Mo', type: 'number' },
    ],
  },
  {
    title: 'Features',
    features: [
      { key: 'hasCompanyBranding', label: 'Branding', type: 'boolean' },
      { key: 'hasDedicatedSupport', label: 'Ded. Support', type: 'boolean' },
    ],
  },
];

function getValue(limits: any, key: string): any {
  const parts = key.split('.');
  let val = limits;
  for (const p of parts) {
    val = val?.[p];
  }
  return val;
}

function formatValue(val: any, type: string, textColor: string): { text: string; color: string; isCheck: boolean; isX: boolean } {
  if (type === 'boolean') {
    return val
      ? { text: '', color: GREEN, isCheck: true, isX: false }
      : { text: '', color: '#555', isCheck: false, isX: true };
  }
  if (type === 'number') {
    if (val === -1 || val === Infinity) return { text: '\u221E', color: GOLD, isCheck: false, isX: false };
    if (val === 0) return { text: '--', color: '#555', isCheck: false, isX: false };
    return { text: `${val}`, color: textColor, isCheck: false, isX: false };
  }
  if (type === 'string') {
    if (!val || val === 'none') return { text: '--', color: '#555', isCheck: false, isX: false };
    const display = typeof val === 'string' ? val.charAt(0).toUpperCase() + val.slice(1) : String(val);
    return { text: display, color: textColor, isCheck: false, isX: false };
  }
  return { text: String(val ?? '--'), color: textColor, isCheck: false, isX: false };
}

export const PlanComparisonScreen = () => {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  // CTO-69: renter paid plans are off, so the comparison only shows host plans.
  const [roleTab] = useState<RoleTab>('host');
  const [billing, setBilling] = useState<BillingCycle>('monthly');

  const isRenter = roleTab === 'renter';
  const plans = isRenter ? RENTER_PLANS : HOST_PLANS;
  const sections = isRenter ? RENTER_SECTIONS : HOST_SECTIONS;
  const limitsSource = isRenter ? RENTER_PLAN_LIMITS : PLAN_LIMITS;

  const currentPlan = user?.subscription?.plan || 'free';
  const normalizedCurrent = currentPlan.replace(/^(agent_|company_)/, '');

  const getMonthlyPrice = (plan: PlanColumn) => {
    const total = plan.prices[billing];
    if (billing === '3month') return (total / 3).toFixed(2);
    if (billing === 'annual') return (total / 12).toFixed(2);
    return total.toFixed(2);
  };

  const savingsPercent = billing === 'annual' ? 20 : billing === '3month' ? 10 : 0;

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={12}>
          <Feather name="arrow-left" size={22} color={theme.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Compare Plans</Text>
        <View style={{ width: 22 }} />
      </View>

      {/* CTO-69: the Renter / Host tabs are gone; renter Plus/Elite columns are no longer shown. */}

      <View style={styles.billingRow}>
        {(['monthly', '3month', 'annual'] as BillingCycle[]).map(cycle => (
          <Pressable
            key={cycle}
            style={[styles.billingChip, billing === cycle && styles.billingChipActive]}
            onPress={() => setBilling(cycle)}
          >
            <Text style={[styles.billingChipText, billing === cycle && styles.billingChipTextActive]}>
              {cycle === 'monthly' ? 'Monthly' : cycle === '3month' ? '3-Month' : 'Annual'}
            </Text>
          </Pressable>
        ))}
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}>
        <View style={{ paddingHorizontal: 16 }}>
          <BoostSuperExplainers listing={!isRenter} style={{ marginTop: 0 }} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} bounces={false}>
          <View>
            <View style={styles.tableHeaderRow}>
              <View style={[styles.labelCell, { width: LABEL_W }]}>
                <Text style={styles.labelCellText}>Feature</Text>
              </View>
              {plans.map(plan => {
                const isCurrent = plan.key === normalizedCurrent;
                return (
                  <View key={plan.key} style={[styles.planHeaderCell, isCurrent && styles.currentCol]}>
                    <Text style={[styles.planHeaderName, isCurrent && { color: '#C62F28' }]}>{plan.label}</Text>
                    <Text style={styles.planHeaderPrice}>
                      {plan.prices.monthly === 0 ? '$0' : `$${getMonthlyPrice(plan)}/mo`}
                    </Text>
                    {isCurrent ? <Text style={styles.currentBadge}>Current</Text> : null}
                  </View>
                );
              })}
            </View>

            {sections.map(section => (
              <View key={section.title}>
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionHeaderText}>{section.title}</Text>
                </View>
                {section.features.map(feature => (
                  <View key={feature.key} style={styles.featureRow}>
                    <View style={[styles.labelCell, { width: LABEL_W }]}>
                      <Text style={styles.featureLabelText}>{feature.label}</Text>
                    </View>
                    {plans.map(plan => {
                      const limits = (limitsSource as any)[plan.key];
                      const val = limits ? getValue(limits, feature.key) : undefined;
                      const formatted = formatValue(val, feature.type, theme.text);
                      const isCurrent = plan.key === normalizedCurrent;

                      return (
                        <View key={plan.key} style={[styles.valueCell, isCurrent && styles.currentCol]}>
                          {formatted.isCheck ? (
                            <Feather name="check-circle" size={16} color={GREEN} />
                          ) : formatted.isX ? (
                            <Feather name="x-circle" size={16} color="#444" />
                          ) : (
                            <Text style={[styles.valueText, { color: formatted.color }]}>{formatted.text}</Text>
                          )}
                        </View>
                      );
                    })}
                  </View>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>
        <View style={{ padding: 16, gap: 12 }}>
          {plans.map((plan) => (
            <View key={plan.key} style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', borderRadius: 16, padding: 16 }}>
              <Text style={{ fontSize: 16, fontWeight: '700', color: '#111111', marginBottom: 8 }}>{plan.label}</Text>
              <BoostSuperPlanLines audience={isRenter ? 'renter' : 'host'} planId={plan.key} divider={false} style={{ marginTop: 0 }} />
            </View>
          ))}
        </View>

        {savingsPercent > 0 ? (
          <View style={styles.savingsBanner}>
            <Feather name="tag" size={14} color={GREEN} />
            <Text style={styles.savingsText}>
              Save {savingsPercent}% with {billing === 'annual' ? 'annual' : '3-month'} billing
            </Text>
          </View>
        ) : null}
      </ScrollView>

      <View style={[styles.ctaBar, { paddingBottom: insets.bottom + 12 }]}>
        {BETA_MODE && !isRenter ? <BetaPlanNotice /> : (
        <Pressable
          style={styles.ctaButton}
          onPress={() => {
            if (isRenter) {
              navigation.navigate('Plans');
            } else {
              navigation.navigate('HostSubscription');
            }
          }}
        >
          <LinearGradient
            colors={[ACCENT, ACCENT]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.ctaGradient}
          >
            <Text style={styles.ctaText}>
              {normalizedCurrent === 'free' || normalizedCurrent === 'none' ? 'Upgrade Now' : 'Change Plan'}
            </Text>
          </LinearGradient>
        </Pressable>
        )}
      </View>
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: WAVE2_D3.canvas },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  headerTitle: { fontSize: 17, fontWeight: '700', color: theme.text },
  roleTabs: {
    flexDirection: 'row',
    marginHorizontal: 16,
    backgroundColor: theme.card,
    borderRadius: 10,
    padding: 3,
    marginBottom: 10,
  },
  roleTab: { minHeight: 44, justifyContent: 'center',
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 8,
  },
  roleTabActive: { backgroundColor: ACCENT + '20' },
  roleTabText: { fontSize: 14, fontWeight: '600', color: theme.textFaint },
  roleTabTextActive: { color: '#C62F28' },
  billingRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 8,
    marginBottom: 14,
  },
  billingChip: { minHeight: 44, justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.borderLight,
  },
  billingChipActive: { backgroundColor: AMBER_PI + '20', borderColor: AMBER_PI },
  billingChipText: { fontSize: 14, fontWeight: '600', color: theme.textFaint },
  billingChipTextActive: { color: AMBER_PI },
  tableHeaderRow: { flexDirection: 'row', paddingLeft: 16, borderBottomWidth: 1, borderBottomColor: theme.border },
  labelCell: { justifyContent: 'center', paddingVertical: 12, paddingRight: 8 },
  labelCellText: { fontSize: 14, fontWeight: '700', color: theme.textFaint, textTransform: 'uppercase' },
  planHeaderCell: { width: COL_W, alignItems: 'center', paddingVertical: 12 },
  planHeaderName: { fontSize: 14, fontWeight: '700', color: theme.text },
  planHeaderPrice: { fontSize: 14, color: theme.textFaint, marginTop: 2 },
  currentBadge: { fontSize: 14, fontWeight: '700', color: GREEN, marginTop: 4, textTransform: 'uppercase' },
  currentCol: { backgroundColor: 'rgba(255,90,74,0.04)' },
  sectionHeaderRow: { paddingLeft: 16, paddingVertical: 8, backgroundColor: theme.background },
  sectionHeaderText: { fontSize: 14, fontWeight: '700', color: '#C62F28', textTransform: 'uppercase', letterSpacing: 0.5 },
  featureRow: { flexDirection: 'row', paddingLeft: 16, borderBottomWidth: 1, borderBottomColor: theme.card },
  featureLabelText: { fontSize: 14, color: theme.textMuted },
  valueCell: { width: COL_W, alignItems: 'center', justifyContent: 'center', paddingVertical: 10 },
  valueText: { fontSize: 14, fontWeight: '600' },
  savingsBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 10,
    backgroundColor: GREEN + '10',
    borderWidth: 1,
    borderColor: GREEN + '20',
  },
  savingsText: { fontSize: 14, fontWeight: '600', color: GREEN },
  ctaBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: theme.background,
    borderTopWidth: 1,
    borderTopColor: theme.card,
  },
  ctaButton: { borderRadius: 14, overflow: 'hidden' },
  ctaGradient: { paddingVertical: 14, alignItems: 'center' },
  ctaText: { fontSize: 15, fontWeight: '700', color: theme.text },
});
