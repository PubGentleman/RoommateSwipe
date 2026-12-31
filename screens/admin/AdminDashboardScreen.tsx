import React, { useState, useCallback } from 'react';
import { AFFILIATE_PROGRAM_ENABLED } from '../../constants/noLicenseFlags';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, RefreshControl } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '../../components/VectorIcons';
import { useTheme } from '../../hooks/useTheme';
import { getDashboardStats } from '../../services/adminService';

import { palette } from '../../constants/tokens';
import { NativeAdminRolePill } from '../../components/offerLinks/AdminRolePill';
export default function AdminDashboardScreen({ navigation }: any) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await getDashboardStats();
      setStats(data);
    } catch {}
    setLoading(false);
    setRefreshing(false);
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const cards = stats ? [
    { label: 'Total Users', value: stats.totalUsers, icon: 'users', color: '#667eea' },
    { label: 'Active (7d)', value: stats.activeUsers, icon: 'activity', color: '#22c55e' },
    { label: 'New Today', value: stats.newToday, icon: 'user-plus', color: '#f59e0b' },
    { label: 'New This Week', value: stats.newWeek, icon: 'trending-up', color: '#3b82f6' },
    { label: 'New This Month', value: stats.newMonth, icon: 'calendar', color: palette.amber },
    { label: 'Total Matches', value: stats.totalMatches, icon: 'heart', color: '#ef4444' },
    { label: 'Open Support', value: stats.openSupport, icon: 'headphones', color: palette.coral },
  ] : [];

  const quickLinks = [
    { label: 'Support Inbox', icon: 'headphones', screen: 'AdminSupport' },
    { label: 'User Management', icon: 'users', screen: 'AdminUsers' },
    { label: 'Moderation', icon: 'shield', screen: 'AdminModeration' },
    { label: 'Offer links', icon: 'gift', screen: 'AdminPromotions' },
    { label: 'Affiliate Payouts', icon: 'dollar-sign', screen: 'AdminAffiliatePayouts' },
    { label: 'Notifications', icon: 'bell', screen: 'AdminNotifications' },
    { label: 'Announcements', icon: 'volume-2', screen: 'AdminAnnouncements' },
    { label: 'Feature Flags', icon: 'toggle-left', screen: 'AdminSettings' },
    { label: 'Affiliate Receipts', icon: 'mail', screen: 'AdminAffiliateReceipts' },
    { label: 'Yearly Summary Emails', icon: 'calendar', screen: 'AdminAffiliateSummaryEmails' },
    { label: 'Contact Inquiries', icon: 'mail', screen: 'AdminMarketingInquiries' },
    { label: 'SMS Download Requests', icon: 'message-square', screen: 'AdminMarketingSms' },
  ].filter((l) => AFFILIATE_PROGRAM_ENABLED || !l.screen.startsWith('AdminAffiliate')); // affiliate program on hold

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: theme.background }]}
      contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={theme.primary} />}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]}>Admin Dashboard</Text>
        <Text style={[styles.subtitle, { color: theme.textSecondary }]}>Rhome overview</Text>
        <NativeAdminRolePill />
      </View>

      {loading ? (
        <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 60 }} />
      ) : (
        <>
          <View style={styles.grid}>
            {cards.map((card, i) => (
              <View key={i} style={[styles.statCard, { backgroundColor: theme.card }]}>
                <View style={[styles.statIcon, { backgroundColor: card.color + '20' }]}>
                  <Feather name={card.icon as any} size={20} color={card.color} />
                </View>
                <Text style={[styles.statValue, { color: theme.text }]}>{card.value}</Text>
                <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{card.label}</Text>
              </View>
            ))}
          </View>

          <Text style={[styles.sectionTitle, { color: theme.text }]}>Quick Actions</Text>
          <View style={styles.quickLinks}>
            {quickLinks.map((link, i) => (
              <Pressable key={i} style={[styles.quickLink, { backgroundColor: theme.card }]} onPress={() => navigation.navigate(link.screen)}>
                <Feather name={link.icon as any} size={20} color={theme.primary} />
                <Text style={[styles.quickLinkText, { color: theme.text }]}>{link.label}</Text>
                <Feather name="chevron-right" size={16} color={theme.textSecondary} />
              </Pressable>
            ))}
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  title: { fontSize: 28, fontWeight: '800' },
  subtitle: { fontSize: 14, marginTop: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12, gap: 8, marginTop: 16 },
  statCard: { width: '47%', borderRadius: 14, padding: 16, marginHorizontal: '1.5%' },
  statIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  statValue: { fontSize: 28, fontWeight: '800' },
  statLabel: { fontSize: 12, marginTop: 2 },
  sectionTitle: { fontSize: 18, fontWeight: '700', paddingHorizontal: 20, marginTop: 24, marginBottom: 12 },
  quickLinks: { paddingHorizontal: 16, gap: 6 },
  quickLink: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 12, gap: 12 },
  quickLinkText: { flex: 1, fontSize: 15, fontWeight: '600' },
});
