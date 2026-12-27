import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { Feather } from './VectorIcons';
import {
  NATIVE_D3_TOKENS,
  type PlaceWithMyGroupSummary,
} from '../utils/nativeMarketplaceLayout';

export interface PlaceWithMyGroupCardProps {
  summary: PlaceWithMyGroupSummary;
  onActionPress: () => void;
  isDark?: boolean;
}

const AVATAR_TONES = [
  { bg: NATIVE_D3_TOKENS.coralTint, fg: NATIVE_D3_TOKENS.coralText },
  { bg: NATIVE_D3_TOKENS.piAmberTint, fg: NATIVE_D3_TOKENS.piAmberText },
  { bg: '#E8F5ED', fg: '#166534' },
  { bg: NATIVE_D3_TOKENS.surfaceMuted, fg: NATIVE_D3_TOKENS.ink },
];

/**
 * Native Direction 3 ("Facebook Marketplace & Community Hub") Place-With-My-Group card.
 * Displays real active group shortlist counts / votes or lets solo renters start/join a group in 1 tap.
 */
export const PlaceWithMyGroupCard: React.FC<PlaceWithMyGroupCardProps> = ({
  summary,
  onActionPress,
  isDark = false,
}) => {
  const surfaceBg = isDark ? '#1A1A1A' : NATIVE_D3_TOKENS.surface;
  const borderCol = isDark ? '#2E2E2E' : NATIVE_D3_TOKENS.hairline;
  const inkCol = isDark ? '#F4F4F2' : NATIVE_D3_TOKENS.ink;
  const mutedCol = isDark ? '#B8B8B8' : NATIVE_D3_TOKENS.inkSecondary;
  const pillBg = isDark ? '#262626' : NATIVE_D3_TOKENS.canvas;

  const showMetaRow = summary.memberInitials.length > 0 || Boolean(summary.voteBadgeText);

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: surfaceBg, borderColor: borderCol },
      ]}
      testID="place-with-my-group-card"
    >
      <View style={styles.topRow}>
        <View style={styles.copyCol}>
          <Text style={[styles.title, { color: inkCol }]} numberOfLines={1}>
            {summary.title}
          </Text>
          <Text style={[styles.subtitle, { color: mutedCol }]} numberOfLines={2}>
            {summary.subtitle}
          </Text>
        </View>
        <Pressable
          onPress={onActionPress}
          style={({ pressed }) => [styles.ctaBtn, pressed && { opacity: 0.85 }]}
          accessibilityRole="button"
          accessibilityLabel={summary.ctaLabel}
          testID="place-with-my-group-cta"
        >
          <Text style={styles.ctaText}>{summary.ctaLabel}</Text>
        </Pressable>
      </View>

      {showMetaRow ? (
        <View style={styles.metaRow}>
          <View style={styles.avatarsRow}>
            {summary.memberInitials.map((m, i) => {
              const tone = AVATAR_TONES[i % AVATAR_TONES.length];
              return (
                <View key={m.id} style={[styles.avatar, { backgroundColor: tone.bg }]}>
                  <Text style={[styles.avatarText, { color: tone.fg }]}>{m.initials}</Text>
                </View>
              );
            })}
          </View>
          {summary.voteBadgeText ? (
            <View style={[styles.votePill, { backgroundColor: pillBg }]}>
              <Feather name="thumbs-up" size={13} color={NATIVE_D3_TOKENS.coralText} />
              <Text style={[styles.votePillText, { color: inkCol }]} numberOfLines={1}>
                {summary.voteBadgeText}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: NATIVE_D3_TOKENS.cardRadius,
    borderWidth: 1,
    padding: 14,
    marginHorizontal: 12,
    marginBottom: 12,
    gap: 10,
    ...Platform.select({
      ios: {
        shadowColor: '#111111',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
      },
      android: {
        elevation: 2,
      },
      default: {},
    }),
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  copyCol: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 14,
    fontWeight: '400',
    marginTop: 2,
    lineHeight: 19,
  },
  ctaBtn: {
    backgroundColor: NATIVE_D3_TOKENS.coralTint,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: NATIVE_D3_TOKENS.pillRadius,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaText: {
    fontSize: 14,
    fontWeight: '700',
    color: NATIVE_D3_TOKENS.coralText,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  avatarsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 11,
    fontWeight: '800',
  },
  votePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: NATIVE_D3_TOKENS.pillRadius,
    flexShrink: 1,
  },
  votePillText: {
    fontSize: 13,
    fontWeight: '700',
  },
});

export default PlaceWithMyGroupCard;
