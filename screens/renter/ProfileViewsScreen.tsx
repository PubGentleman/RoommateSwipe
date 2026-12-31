import { WAVE2_D3 } from '../../theme/wave2D3';
import { useHeaderHeight } from '@react-navigation/elements';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { useState, useEffect } from 'react';
import WebProfileViewsScreen from '../web/WebProfileViewsScreen';
import { View, FlatList, StyleSheet, Pressable, Platform } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { useTheme } from '@/hooks/useTheme';
import { useAuth } from '@/contexts/AuthContext';
import { ThemedText } from '@/components/ThemedText';
import { ScreenScrollView } from '@/components/ScreenScrollView';
import { StorageService } from '@/utils/storage';
import { Typography, Spacing } from '@/constants/theme';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { normalizeRenterPlan, getRenterPlanLimits } from '../../constants/renterPlanLimits';

import { palette } from '../../constants/tokens';
interface LikeItem {
  likerId: string;
  likerName: string;
  likerPhoto?: string;
  likedAt: Date;
  isSuperLike: boolean;
}

export const ProfileViewsScreen = () => {
  if (Platform.OS === 'web') return <WebProfileViewsScreen />;
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const styles = createStyles(theme);
  const { user } = useAuth();
  const navigation = useNavigation();
  const [likes, setLikes] = useState<LikeItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const renterPlan = normalizeRenterPlan(user?.subscription?.plan);
  const renterLimits = getRenterPlanLimits(renterPlan);
  const canSeeLikes = true; // CTO-69: renter paid plans are off; likes are never behind an upgrade prompt.

  useEffect(() => {
    loadLikes();
  }, []);

  const loadLikes = async () => {
    if (!user) return;
    try {
      setIsLoading(true);
      const allUsers = await StorageService.getUsers();
      const currentUser = allUsers.find(u => u.id === user.id);
      const receivedLikes = currentUser?.receivedLikes || [];

      const mapped: LikeItem[] = receivedLikes.map((l: any) => ({
        likerId: l.likerId,
        likerName: l.likerName || 'Unknown',
        likerPhoto: l.likerPhoto,
        likedAt: new Date(l.likedAt),
        isSuperLike: l.isSuperLike || false,
      }));

      mapped.sort((a, b) => b.likedAt.getTime() - a.likedAt.getTime());
      setLikes(mapped);
    } catch (error) {
      console.error('[ProfileViewsScreen] Error loading likes:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const formatTimeAgo = (date: Date): string => {
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    const yyyy = date.getFullYear();
    return `${mm}/${dd}/${yyyy}`;
  };

  const renderLikeItem = ({ item }: { item: LikeItem }) => (
    <View
      style={[styles.viewItem, { backgroundColor: theme.card, borderColor: item.isSuperLike ? '#FF5A4A' : theme.borderLight }]}
    >
      {canSeeLikes && item.likerPhoto ? (
        <Image source={{ uri: item.likerPhoto }} style={styles.avatar} />
      ) : canSeeLikes ? (
        <View style={[styles.avatar, styles.avatarPlaceholder, { backgroundColor: theme.backgroundDefault }]}>
          <ThemedText style={{ fontSize: 22, fontWeight: '700' }}>
            {item.likerName.charAt(0).toUpperCase()}
          </ThemedText>
        </View>
      ) : (
        <View style={[styles.avatar, styles.avatarPlaceholder, { backgroundColor: theme.backgroundDefault }]}>
          <Feather name="lock" size={24} color={theme.textSecondary} />
        </View>
      )}
      <View style={styles.viewInfo}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <ThemedText style={[Typography.h3, { marginBottom: Spacing.xs }]}>
            {canSeeLikes ? item.likerName : '??????'}
          </ThemedText>
          {item.isSuperLike ? (
            <View style={styles.superLikeBadge}>
              <Feather name="star" size={14} color="#C62F28" />
              <ThemedText style={styles.superLikeText}>Super</ThemedText>
            </View>
          ) : null}
        </View>
        <ThemedText style={[Typography.caption, { color: theme.textSecondary }]}>
          {item.isSuperLike ? 'Sent you a Super message' : 'Liked you'} {formatTimeAgo(item.likedAt)}
        </ThemedText>
      </View>
      {item.isSuperLike ? (
        <Feather name="star" size={20} color="#7A4B00" />
      ) : (
        <Feather name="heart" size={20} color={palette.coral} />
      )}
    </View>
  );

  const renderUpgradePrompt = () => (
    <View style={[styles.upgradeContainer, { backgroundColor: theme.card }]}>
      <View style={[styles.upgradeIcon, { backgroundColor: palette.coral }]}>
        <Feather name="heart" size={32} color={theme.text} />
      </View>
      <ThemedText style={[Typography.h2, { textAlign: 'center', marginBottom: Spacing.sm }]}>
        See Who Likes You
      </ThemedText>
      <ThemedText style={[Typography.body, { textAlign: 'center', color: theme.textSecondary, marginBottom: Spacing.xl }]}>
        Super messages are free during beta: every renter and host can send up to 5 a day (2 a day during the first 24 hours of a new account). Planned paid options — Free during beta · Coming soon: Plus $14.99/mo (3 a week), Elite $29.99/mo (7 a week), and packs of 3 for $2.99 or 10 for $7.99.
      </ThemedText>
      <View style={styles.featuresList}>
        <View style={styles.featureItem}>
          <Feather name="check-circle" size={20} color="#166534" />
          <ThemedText style={[Typography.body, { marginLeft: Spacing.md, flex: 1 }]}>
            See everyone who liked your profile
          </ThemedText>
        </View>
        <View style={styles.featureItem}>
          <Feather name="check-circle" size={20} color="#166534" />
          <ThemedText style={[Typography.body, { marginLeft: Spacing.md, flex: 1 }]}>
            Spot Super messages instantly
          </ThemedText>
        </View>
        <View style={styles.featureItem}>
          <Feather name="check-circle" size={20} color="#166534" />
          <ThemedText style={[Typography.body, { marginLeft: Spacing.md, flex: 1 }]}>
            Match faster with people interested in you
          </ThemedText>
        </View>
      </View>
      {likes.length > 0 ? (
        <ThemedText style={[Typography.body, { color: '#C62F28', fontWeight: '700', marginBottom: Spacing.md }]}>
          {likes.length} {likes.length === 1 ? 'person has' : 'people have'} liked you!
        </ThemedText>
      ) : null}
      <Pressable
        style={[styles.upgradeButton, { backgroundColor: palette.coral }]}
        onPress={() => navigation.navigate('Plans' as never)}
      >
        <ThemedText style={[Typography.h3, { color: theme.text }]}>
          Optional upgrades
        </ThemedText>
      </Pressable>
    </View>
  );

  const renderEmptyState = () => (
    <View style={styles.emptyContainer}>
      <Feather name="heart" size={64} color={theme.textSecondary} style={{ marginBottom: Spacing.lg }} />
      <ThemedText style={[Typography.h2, { textAlign: 'center', marginBottom: Spacing.sm }]}>
        No Likes Yet
      </ThemedText>
      <ThemedText style={[Typography.body, { textAlign: 'center', color: theme.textSecondary }]}>
        When other users like your profile or send you a Super message, they'll appear here.
      </ThemedText>
    </View>
  );

  if (!canSeeLikes) {
    return (
      <ScreenScrollView style={{ backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ backgroundColor: theme.background, paddingBottom: Spacing.xl + insets.bottom }}>
        {renderUpgradePrompt()}
      </ScreenScrollView>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: WAVE2_D3.canvas, paddingTop: headerHeight > 0 ? 0 : insets.top }]}>
      <FlatList
        data={likes}
        renderItem={renderLikeItem}
        keyExtractor={(item) => item.likerId}
        contentContainerStyle={[styles.listContainer, { paddingBottom: Spacing.xxl + insets.bottom }]}
        ListEmptyComponent={isLoading ? null : renderEmptyState}
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
  },
  listContainer: {
    padding: Spacing.lg,
    paddingBottom: Spacing.xxl,
  },
  viewItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.lg,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: Spacing.md,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    marginRight: Spacing.md,
  },
  avatarPlaceholder: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  viewInfo: {
    flex: 1,
  },
  superLikeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF1EF',
    borderWidth: 1,
    borderColor: '#FF5A4A',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    gap: 3,
    marginBottom: 4,
  },
  superLikeText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111111',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: Spacing.xxl * 2,
  },
  upgradeContainer: {
    padding: Spacing.xl,
    borderRadius: 24,
    margin: Spacing.lg,
    alignItems: 'center',
  },
  upgradeIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  featuresList: {
    width: '100%',
    marginBottom: Spacing.xl,
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  upgradeButton: { minHeight: 44, justifyContent: 'center',
    width: '100%',
    paddingVertical: Spacing.lg,
    borderRadius: 16,
    alignItems: 'center',
  },
});
