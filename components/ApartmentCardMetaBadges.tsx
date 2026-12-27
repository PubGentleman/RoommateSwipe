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

  // A1 Clean Marketplace (Dec 27 2026): upfront / freshness / interest become a typographic "deal strip";
  // dealbreakers become a borderless icon + text flow. Every label, icon and testID is kept.
  const upfrontInk = isDark ? '#6EE7B7' : '#166534';
  const freshInk = isDark ? '#D1D5DB' : '#374151';
  const interestInk = isDark ? '#FF8B7F' : '#C62F28';
  const dealInk = isDark ? '#E5E7EB' : '#1F2937';
  const dealIcon = isDark ? '#B8B8B8' : '#4A4F55';
  const stripBg = isDark ? '#232326' : '#F8F9FA';
  const stripBorder = isDark ? '#323236' : 'rgba(17,17,17,0.06)';

  return (
    <View style={styles.container}>
      {hasMetaRow ? (
        <View
          style={[styles.dealStrip, compact && styles.dealStripCompact, { backgroundColor: stripBg, borderColor: stripBorder }]}
          testID={testIDPrefix ? `${testIDPrefix}-deal-strip` : undefined}
        >
          {upfrontCostTag ? (
            <View style={styles.item} testID={testIDPrefix ? `${testIDPrefix}-upfront` : undefined}>
              <Text style={[styles.upfrontText, { color: upfrontInk }]}>{upfrontCostTag}</Text>
            </View>
          ) : null}
          {upfrontCostTag && freshnessBadge ? <Text style={[styles.sep, { color: isDark ? '#B8BDC7' : '#5F6672' }]}>·</Text> : null}
          {freshnessBadge ? (
            <View style={styles.item} testID={testIDPrefix ? `${testIDPrefix}-freshness` : undefined}>
              <Feather name="clock" size={14} color={freshInk} />
              <Text style={[styles.freshText, { color: freshInk }]}>{freshnessBadge}</Text>
            </View>
          ) : null}
          {interestLabel ? (
            <View
              style={[styles.item, styles.interestItem]}
              testID={testIDPrefix ? `${testIDPrefix}-interest-count` : undefined}
            >
              <Feather name="users" size={14} color={interestInk} />
              <Text style={[styles.interestText, { color: interestInk }]}>{interestLabel}</Text>
            </View>
          ) : null}
        </View>
      ) : null}
      {hasDealbreakers ? (
        <View
          style={[styles.flow, compact && styles.flowCompact]}
          testID={testIDPrefix ? `${testIDPrefix}-dealbreakers` : undefined}
        >
          {dealbreakers.map((spec) => (
            <View key={spec.key} style={styles.flowItem}>
              <Feather name={spec.icon as any} size={15} color={dealIcon} />
              <Text style={[styles.flowText, { color: dealInk }]}>{spec.label}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 8,
    marginTop: 4,
  },
  dealStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 7,
    rowGap: 4,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  dealStripCompact: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: '100%',
  },
  interestItem: {
    flexBasis: '100%',
  },
  sep: {
    fontSize: 14,
    fontWeight: '700',
  },
  upfrontText: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
  },
  freshText: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '600',
  },
  interestText: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
  },
  flow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 14,
    rowGap: 6,
    paddingVertical: 2,
  },
  flowCompact: {
    columnGap: 10,
  },
  flowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: '100%',
  },
  flowText: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '600',
    flexShrink: 1,
  },
});

export default ApartmentCardMetaBadges;
