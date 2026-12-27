/**
 * Upfront cost tag, freshness badge, live interest counter (only when > 0), and top dealbreaker
 * icon pills for apartment cards across mobile web, desktop web, native iOS, and native Android.
 */
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { formatInterestCount, type DealbreakerSpec } from '../utils/apartmentCardMeta';

export interface ApartmentCardMetaBadgesProps {
  upfrontCostTag?: string | null;
  freshnessBadge?: string | null;
  interestCount?: number | null;
  dealbreakers?: DealbreakerSpec[];
  compact?: boolean;
  isDark?: boolean;
  testIDPrefix?: string;
}

export function ApartmentCardMetaBadges({
  upfrontCostTag,
  freshnessBadge,
  interestCount,
  dealbreakers = [],
  compact = false,
  isDark = false,
  testIDPrefix,
}: ApartmentCardMetaBadgesProps) {
  const interestLabel = formatInterestCount(interestCount, compact);
  const hasMetaRow = Boolean(upfrontCostTag || freshnessBadge || interestLabel);
  const hasDealbreakers = dealbreakers.length > 0;
  if (!hasMetaRow && !hasDealbreakers) return null;

  const upfrontBg = isDark ? 'rgba(16,185,129,0.18)' : '#ECFDF5';
  const upfrontBorder = isDark ? 'rgba(16,185,129,0.35)' : '#A7F3D0';
  const upfrontInk = isDark ? '#6EE7B7' : '#065F46';

  const freshBg = isDark ? '#262626' : '#F3F4F6';
  const freshInk = isDark ? '#D1D5DB' : '#4B5563';

  const interestBg = isDark ? 'rgba(255,90,74,0.18)' : '#FFF0EE';
  const interestBorder = isDark ? 'rgba(255,90,74,0.35)' : '#FFD2CC';
  const interestInk = isDark ? '#FF8B7F' : '#C93A2B';

  const dealBg = isDark ? '#232326' : '#F8F9FA';
  const dealBorder = isDark ? '#323236' : '#E5E7EB';
  const dealInk = isDark ? '#E5E7EB' : '#1F2937';

  return (
    <View style={styles.container}>
      {hasMetaRow ? (
        <View style={[styles.row, compact && styles.rowCompact]}>
          {upfrontCostTag ? (
            <View
              style={[
                styles.pill,
                compact && styles.pillCompact,
                { backgroundColor: upfrontBg, borderColor: upfrontBorder, borderWidth: 1 },
              ]}
              testID={testIDPrefix ? `${testIDPrefix}-upfront` : undefined}
            >
              <Text style={[styles.pillText, compact && styles.pillTextCompact, { color: upfrontInk }]} numberOfLines={1}>
                {upfrontCostTag}
              </Text>
            </View>
          ) : null}
          {freshnessBadge ? (
            <View
              style={[styles.pill, compact && styles.pillCompact, { backgroundColor: freshBg }]}
              testID={testIDPrefix ? `${testIDPrefix}-freshness` : undefined}
            >
              <Feather name="clock" size={compact ? 10 : 11} color={freshInk} />
              <Text style={[styles.pillText, compact && styles.pillTextCompact, { color: freshInk }]} numberOfLines={1}>
                {freshnessBadge}
              </Text>
            </View>
          ) : null}
          {interestLabel ? (
            <View
              style={[
                styles.pill,
                compact && styles.pillCompact,
                { backgroundColor: interestBg, borderColor: interestBorder, borderWidth: 1 },
              ]}
              testID={testIDPrefix ? `${testIDPrefix}-interest-count` : undefined}
            >
              <Feather name="users" size={compact ? 10 : 11} color={interestInk} />
              <Text style={[styles.pillText, compact && styles.pillTextCompact, { color: interestInk }]} numberOfLines={1}>
                {interestLabel}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
      {hasDealbreakers ? (
        <View
          style={[styles.row, compact && styles.rowCompact]}
          testID={testIDPrefix ? `${testIDPrefix}-dealbreakers` : undefined}
        >
          {dealbreakers.map((spec) => (
            <View
              key={spec.key}
              style={[
                styles.pill,
                compact && styles.pillCompact,
                { backgroundColor: dealBg, borderColor: dealBorder, borderWidth: 1 },
              ]}
            >
              <Feather name={spec.icon as any} size={compact ? 10 : 12} color={dealInk} />
              <Text style={[styles.pillText, compact && styles.pillTextCompact, { color: dealInk }]} numberOfLines={1}>
                {spec.label}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 5,
    marginTop: 4,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
  },
  rowCompact: {
    gap: 4,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    maxWidth: '100%',
  },
  pillCompact: {
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  pillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  pillTextCompact: {
    fontSize: 10.5,
  },
});

export default ApartmentCardMetaBadges;
