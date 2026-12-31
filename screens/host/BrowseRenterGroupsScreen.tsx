import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, FlatList, StyleSheet, Pressable, Modal, ActivityIndicator, TextInput, Platform } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import WebBrowseRenterGroupsScreen from '../web/WebBrowseRenterGroupsScreen';
import { Feather } from '../../components/VectorIcons';
import { AppHeader } from '../../components/AppHeader';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { StorageService } from '../../utils/storage';
import { isFreePlan } from '../../utils/hostPricing';
import { HostSubscriptionData } from '../../types/models';
import { createListingInquiryGroup } from '../../services/groupService';
import {
  getOutreachQuotaStatus,
  sendProactiveOutreach,
  getRecentlySentGroupIds,
  addPaidCreditsLocal,
  OutreachQuotaStatus,
} from '../../services/hostOutreachService';
import { UNLOCK_PACKAGES, canUseProactiveOutreach, type HostPlan } from '../../constants/planLimits';
import { PurchaseConfirmModal } from '../../components/modals/PurchaseConfirmModal';
import { OUTREACH_CREDIT_CONFIGS } from '../../constants/purchaseConfig';
import FeatureGate from '../../components/FeatureGate';
import { BETA_MODE } from '../../constants/betaConfig';
import { useTheme } from '@/hooks/useTheme';
import { palette } from '../../constants/tokens';
import { LiveG1Card } from '../../components/groups/LiveG1Card';
import { fromHostGroup } from '../../utils/groupG1';
import { getGroups } from '../../services/groupService';
const ACCENT = palette.coral;

const AMBER_PI = palette.amber;
const ROOMDR_AMBER_PI = '#7B5EA7';
const MIN_MSG_LENGTH = 50;

interface RenterGroupCard {
  groupId: string;
  name: string;
  description: string;
  memberCount: number;
  maxMembers: number;
  budgetMin: number;
  budgetMax: number;
  moveInDate: string;
  location: string;
  neighborhoods: string[];
  lifestyleTags: string[];
  memberPhotos: string[];
  createdAt: string;
}

export const BrowseRenterGroupsScreen = () => {
  if (Platform.OS === 'web') return <WebBrowseRenterGroupsScreen />;
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { alert: showAlert } = useConfirm();
  const [groups, setGroups] = useState<RenterGroupCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [sentGroupIds, setSentGroupIds] = useState<Set<string>>(new Set());
  const [hostSub, setHostSub] = useState<HostSubscriptionData | null>(null);
  const [quota, setQuota] = useState<OutreachQuotaStatus | null>(null);

  const [composeTarget, setComposeTarget] = useState<RenterGroupCard | null>(null);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const [showUnlock, setShowUnlock] = useState(false);
  const [purchasing, setPurchasing] = useState<string | null>(null);
  const [unlockPackage, setUnlockPackage] = useState<'small' | 'large' | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  const plan = hostSub?.plan ?? 'free';

  useFocusEffect(
    useCallback(() => {
      if (user) loadAll();
    }, [user])
  );

  const withTimeout = <T,>(promise: Promise<T>, ms: number, fallback: T): Promise<T> =>
    Promise.race([promise, new Promise<T>(r => setTimeout(() => r(fallback), ms))]);

  const loadAll = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const sub = await StorageService.getHostSubscription(user.id);
      setHostSub(sub);
      if (!BETA_MODE && isFreePlan(sub.plan)) {
        setLoading(false);
        return;
      }

      await loadGroups();

      const [quotaData, sentIds] = await Promise.all([
        withTimeout(getOutreachQuotaStatus(user.id, sub.plan), 5000, null),
        withTimeout(getRecentlySentGroupIds(user.id), 5000, [] as string[]),
      ]);
      if (quotaData) setQuota(quotaData);
      setSentGroupIds(new Set(sentIds));
    } catch {
      setGroups([]);
    } finally {
      setLoading(false);
    }
  };

  const loadGroups = async () => {
    try {
      const rows: any[] = await getGroups(undefined, 'roommate');
      if (rows.length > 0) {
        setGroups(rows.map((g) => ({
          groupId: g.id, name: g.name || 'Roommate group', description: '',
          memberCount: Number(g.member_count) || 0, maxMembers: Number(g.max_members) || 4,
          budgetMin: g.budget_min || 0, budgetMax: g.budget_max || 0, moveInDate: g.move_in_date || '',
          location: [g.city, g.state].filter(Boolean).join(', '), neighborhoods: [], lifestyleTags: [], memberPhotos: [],
          createdAt: g.created_at || '',
        })));
        return;
      }
      const [data, stored] = await Promise.all([StorageService.getVisibleRenterGroups(), StorageService.getGroups()]);
      setGroups((data || []).map(({ occupationTypes, ...rest }: any) => {
        const src: any = stored.find((g: any) => g.id === rest.groupId) || {};
        return { ...rest, budgetMin: src.budgetMin || 0, budgetMax: src.budgetMax || 0, moveInDate: src.moveInDate || '', memberCount: Array.isArray(src.members) ? src.members.length : 0 };
      }));
    } catch {
      setGroups([]);
    }
  };

  const openCompose = (group: RenterGroupCard) => {
    if (sentGroupIds.has(group.groupId)) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setComposeTarget(group);
    setMessage('');
  };

  const handleSend = async () => {
    if (!composeTarget || !user) return;

    if (message.trim().length < MIN_MSG_LENGTH) {
      await showAlert({ title: 'Too Short', message: `Your message must be at least ${MIN_MSG_LENGTH} characters to prevent spam.`, variant: 'warning' });
      return;
    }

    setSending(true);
    try {
      await sendProactiveOutreach(user.id, composeTarget.groupId, message.trim(), plan);

      const properties = await StorageService.getProperties();
      const activeListing = properties.find(p => p.hostId === user.id && p.available);
      if (activeListing) {
        try {
          const groupName = `Inquiry — ${composeTarget.location || composeTarget.neighborhoods[0] || 'Listing'}`;
          await createListingInquiryGroup(
            user.id,
            activeListing.id,
            user.id,
            activeListing.address || activeListing.city || 'Your listing',
            composeTarget.groupId,
            groupName,
          );
        } catch {}
      }

      setSentGroupIds(prev => new Set([...prev, composeTarget.groupId]));
      setComposeTarget(null);
      setMessage('');

      const newQuota = await getOutreachQuotaStatus(user.id, plan);
      setQuota(newQuota);

      await showAlert({ title: 'Message Sent', message: 'Your message was delivered to the group.', variant: 'success' });
    } catch (e: any) {
      const errMsg = e.message || '';
      if (errMsg === 'DAILY_LIMIT_REACHED') {
        setComposeTarget(null);
        setShowUnlock(true);
      } else if (errMsg === 'HOURLY_LIMIT_REACHED') {
        await showAlert({ title: 'Slow Down', message: 'You can only send a few messages per hour. Try again shortly.', variant: 'warning' });
      } else if (errMsg === 'GROUP_COOLDOWN') {
        await showAlert({ title: 'Already Contacted', message: 'You messaged this group recently. Wait 30 days before reaching out again.', variant: 'warning' });
      } else if (errMsg === 'MESSAGE_TOO_SHORT') {
        await showAlert({ title: 'Too Short', message: `Write at least ${MIN_MSG_LENGTH} characters.`, variant: 'warning' });
      } else if (errMsg === 'SUSPENDED') {
        await showAlert({ title: 'Outreach Suspended', message: 'Your outreach privileges have been suspended due to reports. Contact support to appeal.', variant: 'danger' });
      } else {
        await showAlert({ title: 'Error', message: 'Could not send message. Please try again.', variant: 'warning' });
      }
    } finally {
      setSending(false);
    }
  };

  const handleUnlock = (packageId: string) => {
    setShowUnlock(false);
    setUnlockPackage(packageId as 'small' | 'large');
  };

  const handleConfirmUnlock = async () => {
    if (!unlockPackage || !user) return;
    setUnlocking(true);
    const credits = unlockPackage === 'small' ? 3 : 10;
    try {
      await addPaidCreditsLocal(user.id, credits);
      const newQuota = await getOutreachQuotaStatus(user.id, plan);
      setQuota(newQuota);
      setUnlockPackage(null);
      await showAlert({ title: 'Unlocked!', message: `${credits} additional messages added for today.`, variant: 'success' });
    } catch (e: any) {
      await showAlert({ title: 'Error', message: e.message || 'Payment failed.', variant: 'warning' });
    } finally {
      setUnlocking(false);
    }
  };

  if (hostSub && !canUseProactiveOutreach(hostSub.plan as HostPlan)) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Renter Groups</Text>
            <Text style={styles.subtitle}>Groups actively looking for a place together</Text>
          </View>
        </View>
        <FeatureGate
          isUnlocked={false}
          requiredPlan="starter"
          requiredPlanLabel="Starter"
          featureName="Renter Group Outreach"
          featureDescription="Browse renter groups and message them directly with your listing."
          lockStyle="replace"
          onUpgrade={() => navigation.navigate('Dashboard', { screen: 'ManageSubscription' })}
          showPlanCompare
          role="host"
          currentPlan={hostSub?.plan || 'free'}
        >
          <View />
        </FeatureGate>
      </View>
    );
  }

  const quotaFill = quota && quota.dailyCap > 0 ? Math.min(1, quota.used / (quota.dailyCap + quota.paidExtra)) : 0;
  const quotaColor = quotaFill >= 1 ? '#ef4444' : quotaFill >= 0.66 ? '#f59e0b' : '#22c55e';

  const renderGroup = ({ item }: { item: RenterGroupCard }) => {
    const alreadySent = sentGroupIds.has(item.groupId);
    const open = () => navigation.navigate('RenterGroupDetail', { group: item, groups, initialIndex: groups.indexOf(item) });
    return (
      <LiveG1Card
        group={fromHostGroup(item)}
        variant="host"
        style={{ marginBottom: 16 }}
        onOpen={open}
        actions={[
          { key: 'message', label: alreadySent ? 'Message sent' : 'Message this group', icon: alreadySent ? 'check' : 'message-circle', kind: 'primary', disabled: alreadySent || quota?.suspended === true, onPress: () => openCompose(item) },
          { key: 'view', label: 'View group', onPress: open },
        ]}
      />
    );
  };

  return (
    <View style={styles.container}>
      <AppHeader
        title="Renter Groups"
        subtitle={groups.length > 0 ? `${groups.length} groups looking for a place` : 'Groups actively looking for a place together'}
        mode="back"
        role="host"
        rightActions={
          <View style={styles.headerBadge}>
            <Feather name="users" size={14} color={AMBER_PI} />
            <Text style={styles.headerBadgeText}>{groups.length}</Text>
          </View>
        }
      />

      {quota && !quota.suspended && quota.dailyCap > 0 ? (
        <View style={styles.quotaBar}>
          <Feather name="send" size={14} color={quotaColor} />
          <Text style={styles.quotaText}>
            {quota.remaining} of {quota.dailyCap + quota.paidExtra} left today
          </Text>
          <View style={styles.quotaTrack}>
            <View style={[styles.quotaFill, { flex: quotaFill, backgroundColor: quotaColor }]} />
            <View style={{ flex: 1 - quotaFill }} />
          </View>
          {quota.hitDailyLimit ? (
            <Pressable style={styles.unlockBtn} onPress={() => setShowUnlock(true)}>
              <Feather name="unlock" size={12} color={ACCENT} />
              <Text style={styles.unlockBtnText}>Unlock</Text>
            </Pressable>
          ) : null}
          {quota.paidExtra > 0 ? (
            <View style={styles.paidPill}>
              <Text style={styles.paidPillText}>+{quota.paidExtra} paid</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {quota?.suspended ? (
        <View style={styles.suspendedBar}>
          <Feather name="alert-triangle" size={14} color="#ef4444" />
          <Text style={styles.suspendedText}>Outreach suspended due to reports. Contact support to appeal.</Text>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={AMBER_PI} />
          <Text style={styles.loadingText}>Finding renter groups...</Text>
        </View>
      ) : (
        <FlatList
          data={groups}
          renderItem={renderGroup}
          keyExtractor={item => item.groupId}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 100 }]}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Feather name="users" size={32} color={theme.textSecondary} />
              <Text style={styles.emptyText}>No groups visible right now</Text>
              <Text style={styles.emptySubtext}>Check back soon for new renter groups.</Text>
            </View>
          }
        />
      )}

      <Modal visible={!!composeTarget} transparent animationType="slide" onRequestClose={() => setComposeTarget(null)}>
        <Pressable style={styles.modalOverlay} onPress={() => setComposeTarget(null)}>
          <View style={styles.composeSheet} onStartShouldSetResponder={() => true}>
            <View style={styles.composeHeader}>
              <Text style={styles.composeTitle}>Message {composeTarget?.name}</Text>
              <Pressable onPress={() => setComposeTarget(null)}>
                <Feather name="x" size={20} color={theme.textFaint} />
              </Pressable>
            </View>

            <Text style={styles.composeHint}>
              Introduce your listing and why it's a great fit for this group. Be specific and personal — groups respond better to tailored messages.
            </Text>

            <TextInput
              style={styles.composeInput}
              multiline
              placeholder="Hi! I have a beautiful 3-bedroom apartment in Williamsburg that I think would be perfect for your group..."
              placeholderTextColor={theme.surface3}
              value={message}
              onChangeText={setMessage}
              maxLength={500}
            />

            <View style={styles.charRow}>
              <Text style={[
                styles.charCount,
                message.trim().length < MIN_MSG_LENGTH ? { color: '#ef4444' } : { color: theme.textFaint },
              ]}>
                {message.trim().length}/{MIN_MSG_LENGTH} min
              </Text>
              <Text style={styles.charMax}>{message.length}/500</Text>
            </View>

            {message.trim().length > 0 && message.trim().length < MIN_MSG_LENGTH ? (
              <View style={styles.warningRow}>
                <Feather name="alert-circle" size={14} color="#f59e0b" />
                <Text style={styles.warningText}>
                  {MIN_MSG_LENGTH - message.trim().length} more characters needed
                </Text>
              </View>
            ) : null}

            <Pressable
              style={[styles.sendBtn, { opacity: message.trim().length < MIN_MSG_LENGTH || sending ? 0.5 : 1 }]}
              onPress={handleSend}
              disabled={message.trim().length < MIN_MSG_LENGTH || sending}
            >
              {sending ? (
                <ActivityIndicator size="small" color="#111111" />
              ) : (
                <>
                  <Feather name="send" size={15} color="#111111" />
                  <Text style={styles.sendBtnText}>Send Message</Text>
                </>
              )}
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      <Modal visible={showUnlock} transparent animationType="slide" onRequestClose={() => setShowUnlock(false)}>
        <Pressable style={styles.modalOverlay} onPress={() => setShowUnlock(false)}>
          <View style={styles.unlockSheet} onStartShouldSetResponder={() => true}>
            <View style={styles.unlockIconWrap}>
              <Feather name="zap" size={28} color={ACCENT} />
            </View>
            <Text style={styles.unlockTitle}>Daily Limit Reached</Text>
            <Text style={styles.unlockDesc}>
              You've used all your outreach messages for today. Purchase additional sends to keep reaching groups.
            </Text>

            {UNLOCK_PACKAGES.map(pkg => (
              <Pressable
                key={pkg.id}
                style={styles.unlockPackage}
                onPress={() => handleUnlock(pkg.id)}
                disabled={purchasing !== null}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.unlockPkgLabel}>{pkg.label}</Text>
                  <Text style={styles.unlockPkgNote}>Expires at midnight</Text>
                </View>
                {purchasing === pkg.id ? (
                  <ActivityIndicator size="small" color={ACCENT} />
                ) : (
                  <View style={styles.unlockPricePill}>
                    <Text style={styles.unlockPriceText}>${(pkg.priceCents / 100).toFixed(2)}</Text>
                  </View>
                )}
              </Pressable>
            ))}

            <Pressable style={styles.cancelUnlock} onPress={() => setShowUnlock(false)}>
              <Text style={styles.cancelUnlockText}>Not Now</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      {unlockPackage ? (
        <PurchaseConfirmModal
          visible={!!unlockPackage}
          config={OUTREACH_CREDIT_CONFIGS[unlockPackage]}
          loading={unlocking}
          onConfirm={handleConfirmUnlock}
          onCancel={() => setUnlockPackage(null)}
        />
      ) : null}
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F2F3F5' },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: theme.borderSubtle,
  },
  title: { fontSize: 22, fontWeight: '800', color: theme.text, marginBottom: 3, letterSpacing: -0.3 },
  subtitle: { fontSize: 14, color: theme.textFaint },
  headerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(123,94,167,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(123,94,167,0.3)',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  headerBadgeText: { fontSize: 14, fontWeight: '700', color: AMBER_PI },

  quotaBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.borderSubtle,
    backgroundColor: theme.surface1,
    gap: 8,
  },
  quotaText: { fontSize: 14, color: theme.textFaint, fontWeight: '600' },
  quotaTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: theme.surface2, overflow: 'hidden', flexDirection: 'row' },
  quotaFill: { height: 6, borderRadius: 3 },
  unlockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: 'rgba(255,107,91,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.25)',
  },
  unlockBtnText: { fontSize: 14, fontWeight: '700', color: ACCENT },
  paidPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: 'rgba(34,197,94,0.12)',
  },
  paidPillText: { fontSize: 14, fontWeight: '700', color: '#22c55e' },

  suspendedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.2)',
    backgroundColor: 'rgba(239,68,68,0.06)',
    gap: 8,
  },
  suspendedText: { fontSize: 14, color: '#ef4444', flex: 1 },

  list: { padding: 16, paddingBottom: 100 },

  card: {
    backgroundColor: theme.card,
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: theme.surface2,
    marginBottom: 14,
    shadowColor: theme.text,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 6,
  },

  avatarCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  avatarWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2.5,
    borderColor: theme.card,
    overflow: 'hidden',
  },
  avatarCircle: {
    width: '100%',
    height: '100%',
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
    borderRadius: 30,
  },
  avatarLetter: { fontSize: 18, fontWeight: '800', color: theme.text },

  memberCountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginBottom: 10,
  },
  memberCountText: { fontSize: 14, color: theme.textFaint },
  spotPill: {
    backgroundColor: 'rgba(46,204,113,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(46,204,113,0.2)',
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginLeft: 6,
  },
  spotPillText: { fontSize: 14, fontWeight: '700', color: '#2ecc71', letterSpacing: 0.3 },

  groupName: {
    fontSize: 20,
    fontWeight: '800',
    color: theme.text,
    textAlign: 'center',
    marginBottom: 6,
  },
  groupDesc: {
    fontSize: 14,
    color: theme.textFaint,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 16,
    paddingHorizontal: 8,
  },

  statsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  statCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.surface1,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.borderSubtle,
  },
  statIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statLabel: { fontSize: 14, fontWeight: '700', color: theme.textFaint, letterSpacing: 0.5 },
  statValue: { fontSize: 14, fontWeight: '700', color: theme.text, marginTop: 1 },

  cardDivider: { height: 1, backgroundColor: theme.borderSubtle, marginBottom: 14 },

  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  lifestyleChip: {
    backgroundColor: 'rgba(255,176,0,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,176,0,0.35)',
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  lifestyleText: { fontSize: 14, fontWeight: '600', color: 'rgba(255,176,0,0.75)' },

  moveInRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 14,
  },
  moveInText: { fontSize: 14, color: theme.textFaint },

  ctaButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: palette.coral,
    borderRadius: 14,
    paddingVertical: 14,
    marginTop: 16,
  },
  ctaButtonSent: {
    backgroundColor: 'rgba(34,197,94,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(34,197,94,0.2)',
  },
  ctaInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  ctaText: { color: theme.text, fontWeight: '700', fontSize: 15, letterSpacing: 0.3 },

  loadingContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  loadingText: { fontSize: 14, color: theme.textFaint },
  emptyContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, gap: 10 },
  emptyText: { color: theme.textFaint, fontSize: 16, fontWeight: '700' },
  emptySubtext: { color: theme.textFaint, fontSize: 14, textAlign: 'center', lineHeight: 19 },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'flex-end',
  },

  composeSheet: {
    backgroundColor: theme.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1, borderColor: theme.border,
    padding: 24,
  },
  composeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  composeTitle: { fontSize: 18, fontWeight: '800', color: theme.text },
  composeHint: {
    fontSize: 14,
    color: theme.textFaint,
    lineHeight: 19,
    marginBottom: 16,
  },
  composeInput: {
    borderWidth: 1,
    borderColor: theme.surface3,
    borderRadius: 14,
    padding: 14,
    minHeight: 130,
    color: theme.text,
    fontSize: 14,
    lineHeight: 20,
    textAlignVertical: 'top',
    backgroundColor: theme.surface1,
  },
  charRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
    marginBottom: 8,
  },
  charCount: { fontSize: 14, fontWeight: '600' },
  charMax: { fontSize: 14, color: theme.surface3 },
  warningRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.2)',
    backgroundColor: 'rgba(245,158,11,0.06)',
    marginBottom: 12,
  },
  warningText: { fontSize: 14, color: '#f59e0b' },
  sendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: palette.coral,
    borderRadius: 14,
    paddingVertical: 16,
  },
  sendBtnText: { fontSize: 16, fontWeight: '700', color: '#111111' },

  unlockSheet: {
    backgroundColor: theme.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1, borderColor: theme.border,
    padding: 24,
    alignItems: 'center',
  },
  unlockIconWrap: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(255,107,91,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  unlockTitle: { fontSize: 20, fontWeight: '800', color: theme.text, marginBottom: 8 },
  unlockDesc: {
    fontSize: 14,
    color: theme.textFaint,
    textAlign: 'center',
    lineHeight: 21,
    marginBottom: 20,
  },
  unlockPackage: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.surface2,
    backgroundColor: theme.surface1,
    marginBottom: 10,
  },
  unlockPkgLabel: { fontSize: 15, fontWeight: '700', color: theme.text },
  unlockPkgNote: { fontSize: 14, color: theme.textFaint, marginTop: 2 },
  unlockPricePill: {
    backgroundColor: ACCENT,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  unlockPriceText: { fontSize: 14, fontWeight: '800', color: theme.text },
  cancelUnlock: { marginTop: 8, paddingVertical: 10 },
  cancelUnlockText: { fontSize: 14, color: theme.textFaint },
});
