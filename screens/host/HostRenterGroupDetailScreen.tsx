import React, { useState, useEffect, useRef, useCallback } from 'react';
import { getGroupRoomsNeeded } from '../../utils/groupUtils';
import { View, Text, ScrollView, FlatList, StyleSheet, Pressable, ActivityIndicator, Modal, TextInput, Dimensions, Platform } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { Feather } from '../../components/VectorIcons';
import { AppHeader } from '../../components/AppHeader';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { StorageService } from '../../utils/storage';
import {
  getOutreachQuotaStatus,
  sendProactiveOutreach,
  checkGroupCooldown,
  addPaidCreditsLocal,
  OutreachQuotaStatus,
} from '../../services/hostOutreachService';
import { UNLOCK_PACKAGES } from '../../constants/planLimits';
import { createListingInquiryGroup } from '../../services/groupService';
import { isFreePlan } from '../../utils/hostPricing';
import { ReportBlockModal } from '../../components/ReportBlockModal';
import { reportUser, blockUser as blockUserRemote } from '../../services/moderationService';
import { useTheme } from '@/hooks/useTheme';
import { palette } from '../../constants/tokens';
import { G1GroupDetail } from '../../components/groups/G1GroupDetail';
import { useG1Group, useG1Shortlist } from '../../hooks/useG1Group';
import { G1, fromHostGroup, lifestyleChips } from '../../utils/groupG1';
const ACCENT = palette.coral;

const AMBER_PI = palette.amber;
const ROOMDR_AMBER_PI = '#FF5A4A';
const MIN_MSG_LENGTH = 50;

interface MemberDetail {
  id: string;
  name: string;
  photo: string;
  bio: string;
  cleanliness: number;
  socialLevel: number;
  workSchedule: string;
  pets: boolean;
  smoking: boolean;
  interests: string[];
  verified: boolean;
  isCouple?: boolean;
}

interface GroupPageProps {
  group: any;
  userId: string;
  plan: string;
  onReport: (member: { id: string; name: string }) => void;
}

const GroupDetailPage = React.memo(({ group, userId, plan, onReport }: GroupPageProps) => {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const { alert: showAlert } = useConfirm();
  const [members, setMembers] = useState<MemberDetail[]>([]);
  const [membersError, setMembersError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [quota, setQuota] = useState<OutreachQuotaStatus | null>(null);
  const [alreadySent, setAlreadySent] = useState(false);
  const [onCooldown, setOnCooldown] = useState(false);

  const [showCompose, setShowCompose] = useState(false);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const [showUnlock, setShowUnlock] = useState(false);
  const [purchasing, setPurchasing] = useState<string | null>(null);
  const base = React.useMemo(() => fromHostGroup({
    ...group,
    members: members.length ? members.map((m) => ({ id: m.id, name: m.name, photo: m.photo, bio: m.bio, verified: m.verified, lifestyle: lifestyleChips({ cleanliness: m.cleanliness, has_pets: m.pets, smoking: m.smoking }) })) : group?.members,
  }), [group, members]);
  const { group: model } = useG1Group(base, { id: userId, role: 'host' }, { host: true, withFit: false });
  const shortlist = useG1Shortlist(group ? model : null, userId, group?.kind || 'group');

  useEffect(() => {
    loadData();
  }, [group?.groupId, userId, plan]);

  const loadData = async () => {
    if (!userId || !group) return;
    setLoading(true);
    setMembersError(false);
    try {
      const [quotaData, cooldownOk] = await Promise.all([
        getOutreachQuotaStatus(userId, plan),
        checkGroupCooldown(userId, group.groupId),
      ]);
      setQuota(quotaData);
      setOnCooldown(!cooldownOk);
      await loadMembers();
    } catch {
      setMembers([]);
      setMembersError(true);
    } finally {
      setLoading(false);
    }
  };

  const loadMembers = async () => {
    try {
      const profiles = await StorageService.getRoommateProfiles();
      const groups = await StorageService.getGroups();
      const fullGroup = groups.find(g => g.id === group.groupId);
      if (fullGroup && Array.isArray(fullGroup.members)) {
        const memberEntries = fullGroup.members.map((m: any) => {
          if (typeof m === 'string') return { uid: m, isCouple: false };
          return { uid: m.userId || m.id || m.user_id, isCouple: m.is_couple || m.isCouple || false };
        });
        const memberDetails: MemberDetail[] = memberEntries.map((entry: any) => {
          const profile = profiles.find(p => p.id === entry.uid || (p as any).userId === entry.uid);
          if (profile) {
            return {
              id: entry.uid,
              name: profile.name,
              photo: profile.photos?.[0] || '',
              bio: profile.bio,
              cleanliness: profile.lifestyle?.cleanliness ?? 3,
              socialLevel: profile.lifestyle?.socialLevel ?? 3,
              workSchedule: profile.lifestyle?.workSchedule || 'Standard',
              pets: profile.lifestyle?.pets ?? false,
              smoking: profile.lifestyle?.smoking ?? false,
              interests: profile.profileData?.interests ?? [],
              verified: !!profile.verification?.phone,
              isCouple: entry.isCouple,
            };
          }
          return null;
        }).filter(Boolean) as MemberDetail[];
        if (memberDetails.length > 0) {
          setMembers(memberDetails);
          return;
        }
      }
      setMembers([]);
    } catch {
      setMembers([]);
      setMembersError(true);
    }
  };

  const openCompose = () => {
    if (alreadySent || onCooldown) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setShowCompose(true);
    setMessage('');
  };

  const handleSend = async () => {
    if (!userId || !group) return;
    if (message.trim().length < MIN_MSG_LENGTH) {
      await showAlert({ title: 'Too Short', message: `Your message must be at least ${MIN_MSG_LENGTH} characters.`, variant: 'warning' });
      return;
    }
    setSending(true);
    try {
      await sendProactiveOutreach(userId, group.groupId, message.trim(), plan);
      const properties = await StorageService.getProperties();
      const activeListing = properties.find(p => p.hostId === userId && p.available);
      if (activeListing) {
        try {
          await createListingInquiryGroup(
            userId,
            activeListing.id, userId,
            activeListing.address || activeListing.city || 'Your listing',
            group.groupId,
            `Inquiry — ${group.location || group.neighborhoods?.[0] || 'Listing'}`,
          );
        } catch {}
      }
      setAlreadySent(true);
      setShowCompose(false);
      setMessage('');
      const newQuota = await getOutreachQuotaStatus(userId, plan);
      setQuota(newQuota);
      await showAlert({ title: 'Message Sent', message: 'Your message was delivered to the group.', variant: 'success' });
    } catch (e: any) {
      const err = e.message || '';
      if (err === 'DAILY_LIMIT_REACHED') { setShowCompose(false); setShowUnlock(true); }
      else if (err === 'HOURLY_LIMIT_REACHED') {
        await showAlert({ title: 'Rate Limit', message: 'Slow down — try again shortly.', variant: 'warning' });
      } else if (err === 'GROUP_COOLDOWN') {
        await showAlert({ title: 'Already Contacted', message: 'You messaged this group recently. Wait 30 days.', variant: 'warning' });
      } else {
        await showAlert({ title: 'Error', message: 'Could not send. Please try again.', variant: 'warning' });
      }
    } finally {
      setSending(false);
    }
  };

  const handleUnlock = async (packageId: string) => {
    setPurchasing(packageId);
    const pkg = UNLOCK_PACKAGES.find(p => p.id === packageId)!;
    try {
      await addPaidCreditsLocal(userId, pkg.credits);
      const newQuota = await getOutreachQuotaStatus(userId, plan);
      setQuota(newQuota);
      setShowUnlock(false);
      await showAlert({ title: 'Unlocked!', message: `${pkg.credits} additional messages added for today.`, variant: 'success' });
    } catch {
      await showAlert({ title: 'Error', message: 'Payment failed.', variant: 'warning' });
    } finally {
      setPurchasing(null);
    }
  };

  const renderLevelDots = (level: number, max: number = 5) => (
    <View style={styles.levelDots}>
      {Array.from({ length: max }, (_, i) => (
        <View key={i} style={[styles.dot, i < level ? styles.dotFilled : styles.dotEmpty]} />
      ))}
    </View>
  );

  if (!group) return null;

  const spotsLeft = group.maxMembers - group.memberCount;

  return (
    <View style={{ flex: 1 }}>
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={AMBER_PI} />
        </View>
      ) : (
        <G1GroupDetail
          group={model}
          host
          hideAppBar
          listings={shortlist.items}
          listingsTitle={shortlist.title}
          onReportMember={(m) => onReport({ id: m.id, name: m.name })}
          actions={[{
            key: 'message', label: alreadySent ? 'Message sent' : onCooldown ? 'Recently contacted' : 'Message this group',
            icon: alreadySent ? 'check' : 'message-circle', kind: 'primary', disabled: alreadySent || onCooldown || quota?.suspended === true, onPress: openCompose, testID: 'g1-host-message',
          }]}
          actionNote={onCooldown ? 'Recently contacted — wait 30 days' : membersError ? "Couldn't load some group members. Please try again later." : null}
        />
      )}

      <Modal visible={showCompose} transparent animationType="slide" onRequestClose={() => setShowCompose(false)}>
        <Pressable style={styles.modalOverlay} onPress={() => setShowCompose(false)}>
          <View style={styles.composeSheet} onStartShouldSetResponder={() => true}>
            <View style={styles.composeHeader}>
              <Text style={styles.composeTitle}>Message {group.name}</Text>
              <Pressable onPress={() => setShowCompose(false)}>
                <Feather name="x" size={20} color={theme.textFaint} />
              </Pressable>
            </View>
            <Text style={styles.composeHint}>
              Introduce your listing and why it fits this group. Be specific — groups respond better to tailored messages.
            </Text>
            <TextInput
              style={styles.composeInput}
              multiline
              placeholder="Hi! I have a great apartment that would be perfect for your group..."
              placeholderTextColor={theme.surface3}
              value={message}
              onChangeText={setMessage}
              maxLength={500}
            />
            <View style={styles.charRow}>
              <Text style={[styles.charCount, message.trim().length < MIN_MSG_LENGTH ? { color: '#ef4444' } : { color: theme.textFaint }]}>
                {message.trim().length}/{MIN_MSG_LENGTH} min
              </Text>
              <Text style={styles.charMax}>{message.length}/500</Text>
            </View>
            {message.trim().length > 0 && message.trim().length < MIN_MSG_LENGTH ? (
              <View style={styles.warningRow}>
                <Feather name="alert-circle" size={14} color="#f59e0b" />
                <Text style={styles.warningText}>{MIN_MSG_LENGTH - message.trim().length} more characters needed</Text>
              </View>
            ) : null}
            <Pressable
              style={[styles.sendBtn, { opacity: message.trim().length < MIN_MSG_LENGTH || sending ? 0.5 : 1 }]}
              onPress={handleSend}
              disabled={message.trim().length < MIN_MSG_LENGTH || sending}
            >
              <LinearGradient colors={[ROOMDR_AMBER_PI, ROOMDR_AMBER_PI]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.sendBtnGradient}>
                {sending ? <ActivityIndicator size="small" color="#111111" /> : (
                  <>
                    <Feather name="send" size={15} color="#111111" />
                    <Text style={[styles.sendBtnText, { color: '#111111' }]}>Send Message</Text>
                  </>
                )}
              </LinearGradient>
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
            <Text style={styles.unlockDesc}>Purchase additional sends to keep reaching groups.</Text>
            {UNLOCK_PACKAGES.map(pkg => (
              <Pressable key={pkg.id} style={styles.unlockPackage} onPress={() => handleUnlock(pkg.id)} disabled={purchasing !== null}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.unlockPkgLabel}>{pkg.label}</Text>
                  <Text style={styles.unlockPkgNote}>Expires at midnight</Text>
                </View>
                {purchasing === pkg.id ? <ActivityIndicator size="small" color={ACCENT} /> : (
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
    </View>
  );
});

export const HostRenterGroupDetailScreen = () => {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const { user, blockUser: blockUserLocal } = useAuth();
  const flatListRef = useRef<FlatList>(null);

  const singleGroup = route.params?.group;
  const allGroups: any[] = route.params?.groups || [singleGroup];
  const startIndex = route.params?.initialIndex ?? 0;

  const [currentIndex, setCurrentIndex] = useState(startIndex);
  const [plan, setPlan] = useState('free');
  const [showMemberReport, setShowMemberReport] = useState(false);
  const [reportMemberTarget, setReportMemberTarget] = useState<{ id: string; name: string } | null>(null);
  const [screenWidth, setScreenWidth] = useState(Dimensions.get('window').width);

  const currentGroup = allGroups[currentIndex] || singleGroup;
  const hasMultiple = allGroups.length > 1;

  useEffect(() => {
    if (!user) return;
    StorageService.getHostSubscription(user.id).then(sub => {
      setPlan(sub.plan);
    }).catch(() => {});
  }, [user?.id]);

  const onViewableItemsChanged = useRef(({ viewableItems }: any) => {
    if (viewableItems.length > 0) {
      const idx = viewableItems[0].index;
      if (typeof idx === 'number') {
        setCurrentIndex(idx);
        if (Platform.OS !== 'web') {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
      }
    }
  }).current;

  const viewabilityConfig = useRef({ viewAreaCoveragePercentThreshold: 50 }).current;

  const handleReport = useCallback((member: { id: string; name: string }) => {
    setReportMemberTarget(member);
    setShowMemberReport(true);
  }, []);

  const renderPage = useCallback(({ item: g }: { item: any }) => (
    <View style={{ width: screenWidth, flex: 1 }}>
      <GroupDetailPage
        group={g}
        userId={user?.id || ''}
        plan={plan}
        onReport={handleReport}
      />
    </View>
  ), [screenWidth, user?.id, plan, handleReport]);

  const getItemLayout = useCallback((_: any, index: number) => ({
    length: screenWidth,
    offset: screenWidth * index,
    index,
  }), [screenWidth]);

  return (
    <View
      style={styles.container}
      onLayout={(e) => setScreenWidth(e.nativeEvent.layout.width)}
    >
      <AppHeader
        title="Roommate group"
        subtitle={hasMultiple ? `${currentIndex + 1} of ${allGroups.length}` : undefined}
        mode="back"
        role="host"
      />

      {hasMultiple ? (
        <View style={styles.pagerDotsRow}>
          {allGroups.map((_, i) => (
            <View
              key={i}
              style={[
                styles.pagerDot,
                i === currentIndex ? styles.pagerDotActive : null,
              ]}
            />
          ))}
        </View>
      ) : null}

      {hasMultiple ? (
        <FlatList
          ref={flatListRef}
          data={allGroups}
          renderItem={renderPage}
          keyExtractor={(g, i) => g.groupId || String(i)}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={startIndex}
          getItemLayout={getItemLayout}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={viewabilityConfig}
          bounces={false}
          decelerationRate="fast"
          snapToInterval={screenWidth}
          snapToAlignment="start"
          initialNumToRender={1}
          maxToRenderPerBatch={2}
          windowSize={3}
          removeClippedSubviews={Platform.OS !== 'web'}
        />
      ) : (
        <GroupDetailPage
          group={singleGroup}
          userId={user?.id || ''}
          plan={plan}
          onReport={handleReport}
        />
      )}

      <ReportBlockModal
        visible={showMemberReport}
        onClose={() => { setShowMemberReport(false); setReportMemberTarget(null); }}
        userName={reportMemberTarget?.name || 'User'}
        type="user"
        onReport={async (reason) => {
          if (!(reportMemberTarget)) throw new Error('Sign in and pick what you are reporting, then try again.'); await reportUser(user!.id, reportMemberTarget.id, reason);
        }}
        onBlock={async () => {
          try {
            if (reportMemberTarget) {
              await blockUserRemote(user!.id, reportMemberTarget.id);
              await blockUserLocal(reportMemberTarget.id);
              setShowMemberReport(false);
              setReportMemberTarget(null);
              navigation.goBack();
            }
          } catch {}
        }}
      />
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: G1.canvas },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: theme.borderSubtle,
  },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: theme.borderSubtle },
  headerCenter: { flex: 1, alignItems: 'center' },
  headerTitle: { fontSize: 18, fontWeight: '800', color: theme.text, textAlign: 'center' },
  headerCounter: { fontSize: 14, fontWeight: '600', color: theme.textFaint, marginTop: 2 },

  pagerDotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    backgroundColor: theme.background,
  },
  pagerDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: theme.surface3,
  },
  pagerDotActive: {
    width: 20,
    backgroundColor: AMBER_PI,
    borderRadius: 4,
  },

  loadingContainer: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  heroSection: { alignItems: 'center', paddingVertical: 28, paddingHorizontal: 20 },
  photoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  heroAvatarWrap: { width: 72, height: 72, borderRadius: 36, borderWidth: 3, borderColor: theme.background, marginLeft: -14 },
  heroAvatar: { width: '100%', height: '100%', borderRadius: 34, alignItems: 'center', justifyContent: 'center' },
  heroAvatarLetter: { fontSize: 26, fontWeight: '800', color: theme.text },
  heroAvatarEmpty: {
    backgroundColor: theme.surface2,
    borderStyle: 'dashed' as any,
    borderColor: theme.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroAvatarPlus: { fontSize: 16, fontWeight: '700', color: theme.textFaint },
  heroName: { fontSize: 24, fontWeight: '800', color: theme.text, marginBottom: 10, textAlign: 'center' },
  heroBadgeRow: { flexDirection: 'row', gap: 8 },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.surface3,
    backgroundColor: theme.surface1,
  },
  heroBadgeText: { fontSize: 14, color: theme.textFaint, fontWeight: '600' },

  section: { paddingHorizontal: 20, marginBottom: 22 },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: theme.text, marginBottom: 12 },
  descText: { fontSize: 14, color: theme.textMuted, lineHeight: 22 },

  detailGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  detailCard: {
    width: '48%' as any,
    backgroundColor: theme.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.borderSubtle,
  },
  detailIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  detailLabel: { fontSize: 14, fontWeight: '700', color: theme.textFaint, letterSpacing: 0.3, marginBottom: 4 },
  detailValue: { fontSize: 14, fontWeight: '700', color: theme.text },

  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  neighborhoodChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: theme.borderFaint,
    borderWidth: 1,
    borderColor: theme.surface2,
  },
  neighborhoodText: { fontSize: 14, color: theme.textMuted, fontWeight: '500' },
  lifestyleChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: 'rgba(123,94,167,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(123,94,167,0.25)',
  },
  lifestyleText: { fontSize: 14, fontWeight: '500', color: AMBER_PI },

  memberCard: {
    backgroundColor: theme.card,
    borderRadius: 18,
    padding: 18,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: theme.borderSubtle,
  },
  memberHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  memberPhoto: { width: 56, height: 56, borderRadius: 28 },
  memberInfo: { flex: 1, marginLeft: 14 },
  memberNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  memberName: { fontSize: 17, fontWeight: '800', color: theme.text },
  verifiedBadge: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(34,197,94,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(34,197,94,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberOccupation: { fontSize: 14, color: theme.textFaint, marginTop: 2 },
  memberBio: { fontSize: 14, color: theme.textFaint, lineHeight: 20, marginBottom: 12 },

  memberTraits: {
    backgroundColor: theme.surface1,
    borderRadius: 12,
    padding: 12,
    gap: 8,
    marginBottom: 10,
  },
  traitRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  traitLabel: { fontSize: 14, color: theme.textFaint, fontWeight: '600' },
  traitValue: { fontSize: 14, color: theme.textMuted, fontWeight: '600' },
  levelDots: { flexDirection: 'row', gap: 4 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dotFilled: { backgroundColor: AMBER_PI },
  dotEmpty: { backgroundColor: theme.surface3 },

  interestRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  interestChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: 'rgba(255,107,91,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.2)',
  },
  interestText: { fontSize: 14, fontWeight: '600', color: ACCENT },

  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 20,
    paddingTop: 14,
    backgroundColor: theme.background,
    borderTopWidth: 1,
    borderTopColor: theme.surface3,
    zIndex: 10,
    elevation: 10,
    shadowColor: theme.text,
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  messageBtn: { borderRadius: 16, overflow: 'hidden' },
  messageBtnGradient: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 16 },
  messageBtnText: { fontSize: 16, fontWeight: '700', color: theme.text },
  sentBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14 },
  sentBarText: { fontSize: 15, fontWeight: '600', color: '#22c55e' },
  cooldownBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14 },
  cooldownText: { fontSize: 14, color: '#f59e0b', fontWeight: '600' },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  composeSheet: { backgroundColor: theme.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderColor: theme.border, padding: 24 },
  composeHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  composeTitle: { fontSize: 18, fontWeight: '800', color: theme.text },
  composeHint: { fontSize: 14, color: theme.textFaint, lineHeight: 19, marginBottom: 16 },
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
  charRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, marginBottom: 8 },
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
  sendBtn: { borderRadius: 14, overflow: 'hidden' },
  sendBtnGradient: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 16 },
  sendBtnText: { fontSize: 16, fontWeight: '700', color: theme.text },

  unlockSheet: { backgroundColor: theme.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderColor: theme.border, padding: 24, alignItems: 'center' },
  unlockIconWrap: { width: 60, height: 60, borderRadius: 30, backgroundColor: 'rgba(255,107,91,0.12)', alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  unlockTitle: { fontSize: 20, fontWeight: '800', color: theme.text, marginBottom: 8 },
  unlockDesc: { fontSize: 14, color: theme.textFaint, textAlign: 'center', lineHeight: 21, marginBottom: 20 },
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
  unlockPricePill: { backgroundColor: ACCENT, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  unlockPriceText: { fontSize: 14, fontWeight: '800', color: theme.text },
  cancelUnlock: { marginTop: 8, paddingVertical: 10 },
  cancelUnlockText: { fontSize: 14, color: theme.textFaint },
});
