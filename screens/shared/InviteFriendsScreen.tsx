import React, { useState, useCallback, useEffect } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Image, Share, Linking, Platform } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '../../components/VectorIcons';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import {
  getMyReferralCode,
  getReferralLink,
  getReferralStats,
  getMyReferrals,
  getRewardMilestones,
  trackLinkShare,
  type Referral,
  type ReferralStats,
  type RewardMilestone,
} from '../../services/referralService';
import { ContactInviteSheet } from '../../components/ContactInviteSheet';
import { createErrorHandler } from '../../utils/errorLogger';
import { useTheme } from '@/hooks/useTheme';

import { palette } from '../../constants/tokens';
const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  invited: { label: 'Invited', color: '#A0A0A0', bg: 'rgba(160,160,160,0.12)' },
  signed_up: { label: 'Signed Up', color: '#3b82f6', bg: 'rgba(59,130,246,0.12)' },
  onboarded: { label: 'Active', color: '#22C55E', bg: 'rgba(34,197,94,0.12)' },
  subscribed: { label: 'Subscribed', color: '#f59e0b', bg: 'rgba(245,158,11,0.12)' },
};

const INVITE_METHODS = [
  { key: 'contacts', icon: 'users', label: 'Contacts', color: palette.coral },
  { key: 'sms', icon: 'message-circle', label: 'SMS', color: '#22C55E' },
  { key: 'copy', icon: 'copy', label: 'Copy Link', color: '#3b82f6' },
  { key: 'whatsapp', icon: 'phone', label: 'WhatsApp', color: '#25D366' },
  { key: 'share', icon: 'share-2', label: 'Share', color: palette.amber },
  { key: 'twitter', icon: 'globe', label: 'Twitter/X', color: '#1DA1F2' },
];

const REWARD_ICONS: Record<string, { icon: string; color: string }> = {
  first_signup: { icon: 'user-plus', color: '#3b82f6' },
  first_onboarded: { icon: 'check-circle', color: '#22C55E' },
  first_subscribed: { icon: 'star', color: '#f59e0b' },
  '5_referrals': { icon: 'zap', color: palette.coral },
  '10_referrals': { icon: 'award', color: palette.amber },
  '25_referrals': { icon: 'shield', color: '#3ECF8E' },
  '50_referrals': { icon: 'gift', color: '#ec4899' },
};

export default function InviteFriendsScreen() {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const navigation = useNavigation();
  const { user } = useAuth();
  const { alert: showAlert } = useConfirm();
  const [code, setCode] = useState('');
  const [stats, setStats] = useState<ReferralStats | null>(null);
  const [referrals, setReferrals] = useState<Referral[]>([]);
  const [rewards, setRewards] = useState<RewardMilestone[]>([]);
  const [showContacts, setShowContacts] = useState(false);

  const loadData = useCallback(async () => {
    if (!user?.id) return;
    try {
      const [c, s, r, rw] = await Promise.all([
        getMyReferralCode(user.id),
        getReferralStats(user.id),
        getMyReferrals(user.id),
        getRewardMilestones(),
      ]);
      setCode(c);
      setStats(s);
      setReferrals(r);
      setRewards(rw);
    } catch (e) {
      console.warn('[InviteFriends] Load failed:', e);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { loadData(); }, [loadData]));

  const link = getReferralLink(code);
  const shareMessage = `Hey! I've been using Rhome to find roommates and it's been great. Join me and we both earn credits: ${link}`;

  const handleCopyLink = async () => {
    await Clipboard.setStringAsync(link);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(createErrorHandler('InviteFriendsScreen', 'notificationAsync'));
    await showAlert({ title: 'Copied!', message: 'Referral link copied to clipboard' });
  };

  const handleSMS = async () => {
    if (user?.id) trackLinkShare(user.id, 'sms').catch(createErrorHandler('InviteFriendsScreen', 'trackLinkShare'));
    const url = Platform.OS === 'ios'
      ? `sms:&body=${encodeURIComponent(shareMessage)}`
      : `sms:?body=${encodeURIComponent(shareMessage)}`;
    try {
      const canOpen = await Linking.canOpenURL(url);
      if (canOpen) await Linking.openURL(url);
      else { await Clipboard.setStringAsync(shareMessage); await showAlert({ title: 'Copied!', message: 'Message copied' }); }
    } catch { await Clipboard.setStringAsync(shareMessage); await showAlert({ title: 'Copied!', message: 'Message copied' }); }
  };

  const handleWhatsApp = async () => {
    if (user?.id) trackLinkShare(user.id, 'social').catch(createErrorHandler('InviteFriendsScreen', 'trackLinkShare'));
    const url = `https://wa.me/?text=${encodeURIComponent(shareMessage)}`;
    try {
      const canOpen = await Linking.canOpenURL(url);
      if (canOpen) await Linking.openURL(url);
      else await showAlert({ title: 'Not Available', message: 'WhatsApp is not installed.' });
    } catch { await showAlert({ title: 'Error', message: 'Failed to open WhatsApp' }); }
  };

  const handleTwitter = async () => {
    if (user?.id) trackLinkShare(user.id, 'social').catch(createErrorHandler('InviteFriendsScreen', 'trackLinkShare'));
    const text = `I've been using @RhomeApp to find roommates. Join me:`;
    const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(link)}`;
    try { await Linking.openURL(url); } catch {}
  };

  const handleNativeShare = async () => {
    if (user?.id) trackLinkShare(user.id, 'link').catch(createErrorHandler('InviteFriendsScreen', 'trackLinkShare'));
    try { await Share.share({ message: shareMessage }); } catch {}
  };

  const handleMethod = (key: string) => {
    switch (key) {
      case 'contacts': setShowContacts(true); break;
      case 'sms': handleSMS(); break;
      case 'copy': handleCopyLink(); break;
      case 'whatsapp': handleWhatsApp(); break;
      case 'share': handleNativeShare(); break;
      case 'twitter': handleTwitter(); break;
    }
  };

  const milestoneTargets: Record<string, number> = {
    first_signup: 1, first_onboarded: 1, first_subscribed: 1,
    '5_referrals': 5, '10_referrals': 10, '25_referrals': 25, '50_referrals': 50,
  };

  const isMilestoneCompleted = (m: string): boolean => {
    const target = milestoneTargets[m] || 0;
    return (stats?.signedUp || 0) >= target;
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Feather name="arrow-left" size={22} color={theme.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Invite Friends</Text>
        <View style={styles.creditsBadge}>
          <Feather name="gift" size={12} color={palette.coral} />
          <Text style={styles.creditsText}>${stats?.currentCredits || 0}</Text>
        </View>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <LinearGradient
          colors={['rgba(255,107,91,0.2)', 'rgba(108,92,231,0.15)', 'transparent']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroCard}
        >
          <Text style={styles.heroTitle}>Give $5, Get $5</Text>
          <Text style={styles.heroSubtitle}>
            Invite friends to Rhome. When they sign up, you both earn credits toward your subscription.
          </Text>
          <Pressable style={styles.heroShareBtn} onPress={handleNativeShare}>
            <Feather name="share-2" size={16} color={theme.text} />
            <Text style={styles.heroShareText}>Share Invite</Text>
          </Pressable>
        </LinearGradient>

        <View style={styles.codeCard}>
          <Text style={styles.codeLabel}>Your Referral Code</Text>
          <View style={styles.codeRow}>
            <Text style={styles.codeText}>{code || '...'}</Text>
            <Pressable onPress={handleCopyLink} style={styles.codeCopyBtn}>
              <Feather name="copy" size={14} color={palette.coral} />
            </Pressable>
          </View>
          <Text style={styles.codeLinkText} numberOfLines={1}>{link}</Text>
        </View>

        <View style={styles.methodsGrid}>
          {INVITE_METHODS.map(m => (
            <Pressable key={m.key} style={styles.methodItem} onPress={() => handleMethod(m.key)}>
              <View style={[styles.methodIcon, { backgroundColor: `${m.color}20` }]}>
                <Feather name={m.icon} size={20} color={m.color} />
              </View>
              <Text style={styles.methodLabel}>{m.label}</Text>
            </Pressable>
          ))}
        </View>

        {stats ? (
          <View style={styles.statsCard}>
            <Text style={styles.sectionTitle}>Your Stats</Text>
            <View style={styles.statsRow}>
              <View style={styles.statItem}>
                <Text style={styles.statValue}>{stats.totalInvited}</Text>
                <Text style={styles.statLabel}>Invited</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Text style={styles.statValue}>{stats.signedUp}</Text>
                <Text style={styles.statLabel}>Signed Up</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Text style={[styles.statValue, { color: palette.coral }]}>${stats.totalCreditsEarned}</Text>
                <Text style={styles.statLabel}>Earned</Text>
              </View>
            </View>

            {stats.nextMilestone ? (
              <View style={styles.milestoneProgress}>
                <Text style={styles.milestoneLabel}>
                  {stats.nextMilestone.progress} of {stats.nextMilestone.target} for: {stats.nextMilestone.description}
                </Text>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, {
                    width: `${Math.min(100, (stats.nextMilestone.progress / stats.nextMilestone.target) * 100)}%`,
                  }]} />
                </View>
              </View>
            ) : null}
          </View>
        ) : null}

        {referrals.length > 0 ? (
          <View style={styles.referralsCard}>
            <Text style={styles.sectionTitle}>Your Referrals</Text>
            {referrals.map(r => {
              const cfg = STATUS_CONFIG[r.status] || STATUS_CONFIG.invited;
              const displayName = r.referredName || r.referredEmail || r.referredPhone || 'Pending';
              const initial = displayName.charAt(0).toUpperCase();
              return (
                <View key={r.id} style={styles.referralRow}>
                  {r.referredPhoto ? (
                    <Image source={{ uri: r.referredPhoto }} style={styles.referralAvatar} />
                  ) : (
                    <View style={[styles.referralAvatar, styles.referralAvatarFallback]}>
                      <Text style={styles.referralAvatarText}>{initial}</Text>
                    </View>
                  )}
                  <View style={styles.referralInfo}>
                    <Text style={styles.referralName} numberOfLines={1}>{displayName}</Text>
                    <Text style={styles.referralMethod}>{r.inviteMethod}</Text>
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: cfg.bg }]}>
                    <Text style={[styles.statusText, { color: cfg.color }]}>{cfg.label}</Text>
                  </View>
                  {r.rewardAmount > 0 ? (
                    <Text style={styles.rewardAmount}>+${r.rewardAmount}</Text>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : null}

        {rewards.length > 0 ? (
          <View style={styles.rewardsCard}>
            <Text style={styles.sectionTitle}>Rewards Ladder</Text>
            {rewards.map((r, i) => {
              const completed = isMilestoneCompleted(r.milestone);
              const iconCfg = REWARD_ICONS[r.milestone] || { icon: 'gift', color: theme.textSecondary };
              return (
                <View key={r.milestone} style={styles.rewardRow}>
                  <View style={styles.rewardTimeline}>
                    <View style={[styles.rewardDot, completed ? styles.rewardDotCompleted : null]}>
                      {completed ? (
                        <Feather name="check" size={10} color={theme.text} />
                      ) : (
                        <Feather name={iconCfg.icon} size={10} color={iconCfg.color} />
                      )}
                    </View>
                    {i < rewards.length - 1 ? (
                      <View style={[styles.rewardLine, completed ? styles.rewardLineCompleted : null]} />
                    ) : null}
                  </View>
                  <View style={styles.rewardContent}>
                    <Text style={[styles.rewardDesc, completed ? styles.rewardDescCompleted : null]}>
                      {r.description}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}

        <View style={{ height: 40 }} />
      </ScrollView>

      <ContactInviteSheet
        visible={showContacts}
        onClose={() => setShowContacts(false)}
        referralCode={code}
        onInvitesSent={(count) => {
          setShowContacts(false);
          if (count > 0) {
            showAlert({ title: 'Invites Sent', message: `${count} invite${count > 1 ? 's' : ''} sent!` });
            loadData();
          }
        }}
      />
    </View>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingTop: 56, paddingBottom: 12,
  },
  backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { fontSize: 17, fontWeight: '700', color: theme.text },
  creditsBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: 'rgba(255,107,91,0.12)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12,
  },
  creditsText: { fontSize: 13, fontWeight: '700', color: palette.coral },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, paddingTop: 4 },
  heroCard: {
    borderRadius: 20, padding: 24, marginBottom: 16,
    borderWidth: 1, borderColor: 'rgba(255,107,91,0.1)',
  },
  heroTitle: { fontSize: 26, fontWeight: '800', color: theme.text, marginBottom: 8 },
  heroSubtitle: { fontSize: 14, color: theme.textMuted, lineHeight: 20, marginBottom: 20 },
  heroShareBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: palette.coral, borderRadius: 14, padding: 14,
  },
  heroShareText: { fontSize: 15, fontWeight: '700', color: theme.text },
  codeCard: {
    backgroundColor: theme.card, borderRadius: 16, padding: 16, marginBottom: 16,
    borderWidth: 1, borderColor: theme.borderFaint,
  },
  codeLabel: { fontSize: 12, color: theme.textSecondary, fontWeight: '600', marginBottom: 8 },
  codeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  codeText: { fontSize: 22, fontWeight: '800', color: theme.text, letterSpacing: 2 },
  codeCopyBtn: {
    width: 36, height: 36, borderRadius: 12, backgroundColor: 'rgba(255,107,91,0.12)',
    justifyContent: 'center', alignItems: 'center',
  },
  codeLinkText: { fontSize: 12, color: '#555', marginTop: 6 },
  methodsGrid: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 16,
  },
  methodItem: { width: '30%', alignItems: 'center', gap: 6, marginBottom: 4 },
  methodIcon: {
    width: 48, height: 48, borderRadius: 16, justifyContent: 'center', alignItems: 'center',
  },
  methodLabel: { fontSize: 11, color: theme.textSecondary, textAlign: 'center' },
  statsCard: {
    backgroundColor: theme.card, borderRadius: 16, padding: 16, marginBottom: 16,
    borderWidth: 1, borderColor: theme.borderFaint,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: theme.text, marginBottom: 14 },
  statsRow: {
    flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center',
    marginBottom: 14,
  },
  statItem: { alignItems: 'center' },
  statValue: { fontSize: 22, fontWeight: '800', color: theme.text },
  statLabel: { fontSize: 11, color: theme.textSecondary, marginTop: 2 },
  statDivider: { width: 1, height: 30, backgroundColor: theme.surface2 },
  milestoneProgress: { marginTop: 4 },
  milestoneLabel: { fontSize: 12, color: theme.textSecondary, marginBottom: 8 },
  progressTrack: {
    height: 6, backgroundColor: theme.surface2, borderRadius: 3, overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: palette.coral, borderRadius: 3 },
  referralsCard: {
    backgroundColor: theme.card, borderRadius: 16, padding: 16, marginBottom: 16,
    borderWidth: 1, borderColor: theme.borderFaint,
  },
  referralRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: theme.surface1,
  },
  referralAvatar: { width: 36, height: 36, borderRadius: 18 },
  referralAvatarFallback: {
    backgroundColor: 'rgba(255,107,91,0.12)', justifyContent: 'center', alignItems: 'center',
  },
  referralAvatarText: { fontSize: 14, fontWeight: '700', color: palette.coral },
  referralInfo: { flex: 1 },
  referralName: { fontSize: 14, fontWeight: '600', color: theme.text },
  referralMethod: { fontSize: 11, color: '#555', marginTop: 1, textTransform: 'capitalize' },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  statusText: { fontSize: 11, fontWeight: '600' },
  rewardAmount: { fontSize: 13, fontWeight: '700', color: '#22C55E', marginLeft: 4 },
  rewardsCard: {
    backgroundColor: theme.card, borderRadius: 16, padding: 16, marginBottom: 16,
    borderWidth: 1, borderColor: theme.borderFaint,
  },
  rewardRow: { flexDirection: 'row', minHeight: 44 },
  rewardTimeline: { width: 24, alignItems: 'center' },
  rewardDot: {
    width: 22, height: 22, borderRadius: 11,
    backgroundColor: theme.card, borderWidth: 2, borderColor: theme.borderLight,
    justifyContent: 'center', alignItems: 'center',
  },
  rewardDotCompleted: { backgroundColor: '#22C55E', borderColor: '#22C55E' },
  rewardLine: {
    flex: 1, width: 2, backgroundColor: theme.borderLight, marginVertical: 2,
  },
  rewardLineCompleted: { backgroundColor: '#22C55E' },
  rewardContent: { flex: 1, paddingLeft: 12, paddingBottom: 14 },
  rewardDesc: { fontSize: 13, color: theme.textSecondary, lineHeight: 18 },
  rewardDescCompleted: { color: '#22C55E', fontWeight: '600' },
});
