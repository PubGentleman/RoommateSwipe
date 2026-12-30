import { WAVE2_D3 } from '../../theme/wave2D3';
import React, { useState, useEffect } from 'react';
import WebWhoLikedMeScreen from '../web/WebWhoLikedMeScreen';
import { View, FlatList, Pressable, StyleSheet, Platform } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../hooks/useTheme';
import { ThemedText } from '../../components/ThemedText';
import { StorageService } from '../../utils/storage';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Typography, Spacing } from '../../constants/theme';
import { LinearGradient } from 'expo-linear-gradient';
import { withRenterGate } from '../../components/renterPaywall/RenterGate';
import { useRenterAccess } from '../../hooks/useRenterAccess';
import { RENTER_PAYWALL_ENABLED } from '../../constants/renterPaywall';

import { palette } from '../../constants/tokens';
const WhoLikedMeScreenInner = () => {
  if (Platform.OS === 'web') return <WebWhoLikedMeScreen />;
  const { user } = useAuth();
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const [likers, setLikers] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const plan = user?.subscription?.plan || 'basic';
  // See who liked you is an Elite extra (FINAL split); while the paid plans are ON, Elite comes from the server.
  const renterAccess = useRenterAccess();
  // CTO-69: while renter paid plans are off nobody is blurred.
  const canReveal = !RENTER_PAYWALL_ENABLED || plan === 'elite' || (renterAccess.access.gated && !renterAccess.eliteLocked('see_who_liked'));

  useEffect(() => {
    loadLikers();
  }, []);

  const loadLikers = async () => {
    if (!user) return;
    try {
      setIsLoading(true);
      const allUsers = await StorageService.getUsers();
      const currentUser = allUsers.find(u => u.id === user.id);
      const receivedLikes = currentUser?.receivedLikes || [];
      const superLikesOnly = receivedLikes.filter((l: any) => l.isSuperLike);
      const profiles = await StorageService.getRoommateProfiles();
      const profileMap = new Map(profiles.map(p => [p.id, p]));

      const received = superLikesOnly
        .map((l: any) => ({
          likerId: l.likerId,
          profile: profileMap.get(l.likerId),
          likedAt: l.likedAt,
        }))
        .filter((l: any) => l.profile)
        .sort((a: any, b: any) => new Date(b.likedAt).getTime() - new Date(a.likedAt).getTime());

      setLikers(received);
    } catch (e) {
      console.error('Failed to load likers:', e);
    } finally {
      setIsLoading(false);
    }
  };

  const handleUpgrade = () => {
    navigation.navigate('Plans' as never);
  };

  return (
    <View style={[styles.container, { backgroundColor: WAVE2_D3.canvas, paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Feather name="arrow-left" size={22} color={theme.text} />
        </Pressable>
        <ThemedText style={[Typography.h2, { flex: 1, textAlign: 'center' }]}>
          {likers.length} Super {likers.length === 1 ? 'Like' : 'Likes'}
        </ThemedText>
        <View style={{ width: 40 }} />
      </View>

      {!canReveal && likers.length > 0 ? (
        <Pressable onPress={handleUpgrade} style={styles.upgradeBanner}>
          <LinearGradient
            colors={[palette.coral, palette.coral]}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
            style={styles.upgradeBannerInner}
          >
            <Feather name="lock" size={16} color={theme.text} />
            <ThemedText style={styles.upgradeBannerText}>
              Super messages are free during beta: every renter and host can send up to 5 a day (2 a day during the first 24 hours of a new account). Planned paid options — Free during beta · Coming soon: Plus $14.99/mo (3 a week), Elite $29.99/mo (7 a week), and packs of 3 for $2.99 or 10 for $7.99.
            </ThemedText>
            <Feather name="chevron-right" size={16} color={theme.text} />
          </LinearGradient>
        </Pressable>
      ) : null}

      {isLoading ? (
        <View style={styles.center}>
          <ThemedText style={{ color: theme.textSecondary }}>Loading...</ThemedText>
        </View>
      ) : likers.length === 0 ? (
        <View style={styles.center}>
          <Feather name="star" size={48} color="#7A4B00" style={{ marginBottom: Spacing.md }} />
          <ThemedText style={[Typography.h3, { textAlign: 'center', marginBottom: Spacing.sm }]}>No Super messages Yet</ThemedText>
          <ThemedText style={[Typography.body, { color: theme.textSecondary, textAlign: 'center' }]}>
            When someone sends you a Super message, they'll appear here.
          </ThemedText>
        </View>
      ) : (
        <FlatList
          data={likers}
          keyExtractor={item => item.likerId}
          contentContainerStyle={{ padding: Spacing.md }}
          numColumns={2}
          columnWrapperStyle={{ gap: 10 }}
          renderItem={({ item }) => (
            <View style={[styles.likerCard, { backgroundColor: theme.card, borderColor: theme.borderLight }]}>
              <View style={styles.avatarWrap}>
                {item.profile?.photos?.[0] ? (
                  <Image
                    source={{ uri: item.profile.photos[0] }}
                    style={[styles.avatar, !canReveal && styles.blurred]}
                    blurRadius={canReveal ? 0 : 20}
                  />
                ) : (
                  <View style={[styles.avatar, styles.avatarPlaceholder, { backgroundColor: theme.borderLight }]}>
                    <Feather name="user" size={32} color="#4B5563" />
                  </View>
                )}
                {!canReveal ? (
                  <View style={styles.lockOverlay}>
                    <Feather name="lock" size={20} color={theme.text} />
                  </View>
                ) : null}
              </View>
              <ThemedText style={[Typography.body, { fontWeight: '700', textAlign: 'center', marginTop: 8 }]} numberOfLines={1}>
                {canReveal ? (item.profile?.name || 'Unknown') : '??????'}
              </ThemedText>
              {canReveal && item.profile?.budget ? (
                <ThemedText style={[Typography.caption, { color: theme.textSecondary, textAlign: 'center' }]}>
                  ${item.profile.budget}/mo
                </ThemedText>
              ) : null}
            </View>
          )}
        />
      )}
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  backBtn: { width: 44, height: 44, justifyContent: 'center' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  upgradeBanner: { marginHorizontal: 16, marginBottom: 8, borderRadius: 12, overflow: 'hidden' },
  upgradeBannerInner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 },
  upgradeBannerText: { flex: 1, color: theme.text, fontWeight: '600', fontSize: 14 },
  likerCard: { flex: 1, borderRadius: 14, borderWidth: 1, padding: 12, alignItems: 'center', marginBottom: 10 },
  avatarWrap: { position: 'relative', width: 80, height: 80 },
  avatar: { width: 80, height: 80, borderRadius: 40 },
  avatarPlaceholder: { justifyContent: 'center', alignItems: 'center' },
  blurred: { opacity: 0.4 },
  lockOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', alignItems: 'center', borderRadius: 40, backgroundColor: 'rgba(0,0,0,0.4)' },
});

/** Paid renter plans: 'see_who_liked' gate (blur); unchanged while RENTER_PAYWALL_ENABLED is OFF. */
export const WhoLikedMeScreen = withRenterGate(WhoLikedMeScreenInner, 'see_who_liked', 'blur');
