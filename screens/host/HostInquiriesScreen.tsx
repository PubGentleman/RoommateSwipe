import { HostRenterGender } from '../../components/HostRenterGender';
import { WAVE2_D3 } from '../../theme/wave2D3';
import React, { useState, useCallback, useMemo } from 'react';
import WebHostInquiriesScreen from '../web/WebHostInquiriesScreen';
import { View, Text, StyleSheet, Pressable, ScrollView, Platform } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { Feather } from '@expo/vector-icons';
import { ScreenScrollView } from '../../components/ScreenScrollView';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { StorageService } from '../../utils/storage';
import { InterestCard, Conversation, Message } from '../../types/models';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useNotificationContext } from '../../contexts/NotificationContext';
import { getReceivedInterestCards, acceptInterestCard, rejectInterestCard } from '../../services/discoverService';
import { updateGroup, acceptInquiry, declineInquiry } from '../../services/groupService';
import { supabase } from '../../lib/supabase';
import { RhomeAISheet } from '../../components/RhomeAISheet';
import { getAgentPlanLimits, type AgentPlan } from '../../constants/planLimits';
import { AppHeader, HeaderActionButton } from '../../components/AppHeader';
import { notifyMatchAccepted } from '../../services/notificationService';
import { notifySidebarRefresh } from '../../utils/sidebarRefresh';
import { displayNameOf } from '../../utils/displayName';
import { useVerificationStatuses } from '../../hooks/useVerificationStatuses';
import { VerificationStatusChips } from '../../components/verification/VerificationStatusBadges';
import { VerifiedOnlyToggle } from '../../components/verification/VerifiedOnlyToggle';
import { isVerifiedStatus } from '../../utils/verificationBadges';
import HostApartmentInquiries from '../../components/wholeApartment/HostApartmentInquiries';
import { HostRenterScorePill } from '../../components/HostMatchScore';
import { chatParamsForMatch, acceptedInterestChatParams } from '../../utils/chatRoute';
import { LIGHT as WA_LIGHT, DARK as WA_DARK } from '../../components/wholeApartment/ui';
import { useHostRoomWants } from '../../hooks/useHostRoomWants';

import { palette } from '../../constants/tokens';
type FilterStatus = 'all' | 'pending' | 'accepted' | 'passed';

export const HostInquiriesScreen = () => {
  // Batch 6: phone uses the same host screen as web so all four surfaces match.
  if (Platform.OS !== 'web' || Platform.OS === 'web') return <WebHostInquiriesScreen />;
  const { theme, isDark } = useTheme();
  const styles = createStyles(theme);
  const { user, canRespondToInquiry, useInquiryResponse, getHostPlan } = useAuth();
  const { alert: showAlert, confirm: askConfirm } = useConfirm();
  const { refreshUnreadCount } = useNotificationContext();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  // Dec 27 2026: as the root of the host Inquiries tab there is nothing to go Back to, so show the tab header (logo)
  // instead of a dead Back arrow. Pushed from the Dashboard stack (or with history behind it) it keeps the Back arrow.
  const isInquiriesTabRoot = (() => {
    try {
      const parentState = (navigation.getParent?.() as any)?.getState?.();
      const parentRoute = parentState?.routes?.[parentState.index]?.name;
      const stackState = navigation.getState?.();
      return parentRoute === 'Inquiries' && (stackState?.index ?? 0) === 0;
    } catch { return false; }
  })();
  const isAgent = user?.hostType === 'agent';
  const agentPlanRaw = isAgent ? (user?.agentPlan || (user?.hostSubscription?.plan || '').replace(/^(agent_|company_)/, '') || 'pay_per_use') : null;
  const agentPlan = agentPlanRaw as AgentPlan | null;
  const agentLimits = agentPlan ? getAgentPlanLimits(agentPlan) : null;
  const canUseAI = isAgent ? (agentLimits?.hasAIChat ?? false) : true;
  const [interestCards, setInterestCards] = useState<InterestCard[]>([]);
  // Rooms for rent: which room(s) each renter picked (flag-gated inside the hook).
  const roomWants = useHostRoomWants(interestCards.map((c: any) => c.propertyId));
  const [activeFilter, setActiveFilter] = useState<FilterStatus>(route.params?.filter || 'all');
  const [showAISheet, setShowAISheet] = useState(false);
  const [verifiedRentersOnly, setVerifiedRentersOnly] = useState(false);
  const verificationStatuses = useVerificationStatuses(useMemo(() => interestCards.map((c) => c.renterId), [interestCards]));

  React.useEffect(() => {
    if (route.params?.filter) {
      setActiveFilter(route.params.filter);
    }
  }, [route.params?.filter]);

  const loadInterestCards = useCallback(async () => {
    if (!user) return;
    try {
      const supaCards = await getReceivedInterestCards(user.id);
      const mapped: InterestCard[] = (supaCards || []).map((c: any) => ({
        id: c.id,
        renterId: c.sender?.id || c.sender_id,
        renterName: displayNameOf(c.sender, 'Unknown'),
        renterPhoto: c.sender?.avatar_url,
        hostId: c.recipient_id || user.id,
        propertyId: c.listing_id || '',
        propertyTitle: c.listing_title || '',
        status: c.status || 'pending',
        isSuperInterest: c.action === 'super_interest',
        compatibilityScore: c.compatibility_score || 0,
        budgetRange: c.budget_range || '',
        moveInDate: c.move_in_date || '',
        lifestyleTags: c.lifestyle_tags || [],
        personalNote: c.personal_note || '',
        createdAt: c.created_at || new Date().toISOString(),
        respondedAt: c.responded_at,
        groupId: c.group_id || undefined,
      }));
      const sorted = [...mapped].sort((a, b) => {
        if (a.isSuperInterest && !b.isSuperInterest) return -1;
        if (!a.isSuperInterest && b.isSuperInterest) return 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
      setInterestCards(sorted);
    } catch {
      await StorageService.expireOldInterestCards();
      const cards = await StorageService.getInterestCardsForHost(user.id);
      const sorted = [...cards].sort((a, b) => {
        if (a.isSuperInterest && !b.isSuperInterest) return -1;
        if (!a.isSuperInterest && b.isSuperInterest) return 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
      setInterestCards(sorted);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      loadInterestCards();
    }, [loadInterestCards])
  );

  const allCount = interestCards.length;
  const pendingCount = interestCards.filter(c => c.status === 'pending').length;
  const acceptedCount = interestCards.filter(c => c.status === 'accepted').length;
  const passedCount = interestCards.filter(c => c.status === 'passed').length;

  const filtered = interestCards
    .filter(card => !verifiedRentersOnly || isVerifiedStatus(verificationStatuses[card.renterId]))
    .filter(card => {
      if (activeFilter === 'all') return true;
      return card.status === activeFilter;
    })
    .sort((a, b) => {
      if (a.isSuperInterest && !b.isSuperInterest) return -1;
      if (!a.isSuperInterest && b.isSuperInterest) return 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  const handleAcceptInterest = async (card: InterestCard) => {
    if (!user) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    const responseCheck = await canRespondToInquiry();
    if (!responseCheck.allowed) {
      await showAlert({
        title: 'Response Limit Reached',
        message: responseCheck.reason || `You've used all ${responseCheck.limit} inquiry responses this month. Upgrade to Pro for unlimited responses.`,
        variant: 'warning',
      });
      return;
    }
    await useInquiryResponse();

    const now = new Date();

    let supabaseMatchId: string | undefined;
    try {
      const result = await acceptInterestCard(user!.id, card.id, card.renterId);
      supabaseMatchId = result?.match?.id;
    } catch {
      await StorageService.updateInterestCard(card.id, {
        status: 'accepted',
        respondedAt: now.toISOString(),
      });
    }

    if (card.groupId) {
      try {
        await acceptInquiry(card.groupId); // respond_to_inquiry RPC
      } catch {
        console.warn('[HostInquiriesScreen] Failed to update group address reveal');
      }
    }

    const conversationId = `conv-interest-${card.id}`;
    const acceptedMessage: Message = {
      id: `msg-accept-${Date.now()}`,
      senderId: 'system',
      text: `${user.name} accepted your interest! You can now message each other.`,
      content: `${user.name} accepted your interest! You can now message each other.`,
      timestamp: now,
      read: false,
    };

    const existingConvs = await StorageService.getConversations();
    const existingConv = existingConvs.find(c => c.id === conversationId);
    const priorMessages = existingConv?.messages || [];

    const conversation: Conversation = {
      id: conversationId,
      participant: {
        id: card.renterId,
        name: card.renterName,
        photo: card.renterPhoto,
        online: false,
      },
      lastMessage: acceptedMessage.text || '',
      timestamp: now,
      unread: 0,
      messages: [...priorMessages, acceptedMessage],
      isInquiryThread: true,
      isSuperInterest: card.isSuperInterest || false,
      inquiryStatus: 'accepted',
      inquiryId: card.id,
      listingTitle: card.propertyTitle,
      hostId: user.id,
      hostName: user.name,
      propertyId: card.propertyId,
      matchId: supabaseMatchId,
    };
    await StorageService.addOrUpdateConversation(conversation);

    if (card.groupId) {
      const inquiryConvId = `inquiry-conv-${card.groupId}`;
      await StorageService.updateConversation(inquiryConvId, {
        inquiryStatus: 'accepted',
        lastMessage: 'Inquiry accepted! The host wants to connect.',
      });
    }

    if (card.isSuperInterest) {
      const superConvId = `super-conv-${card.id}`;
      await StorageService.updateConversation(superConvId, {
        inquiryStatus: 'accepted',
        lastMessage: 'Host accepted your Super message! Say hello.',
      });
    }

    await StorageService.addNotification({
      id: `notif-${Date.now()}-accept-renter`,
      userId: card.renterId,
      type: 'interest_accepted',
      title: "It's a Match!",
      body: `${user.name} accepted your interest for ${card.propertyTitle}. You can now message each other`,
      isRead: false,
      createdAt: now,
      data: {
        interestCardId: card.id,
        conversationId,
        propertyId: card.propertyId,
        fromUserId: user.id,
        fromUserName: user.name,
        fromUserPhoto: user.profilePicture,
      },
    });

    await notifyMatchAccepted(card.renterId, supabaseMatchId);
    notifySidebarRefresh();

    await StorageService.addNotification({
      id: `notif-${Date.now()}-accept-host`,
      userId: user.id,
      type: 'interest_accepted',
      title: 'Interest Accepted',
      body: `You accepted ${card.renterName}'s interest for ${card.propertyTitle}`,
      isRead: false,
      createdAt: now,
      data: {
        interestCardId: card.id,
        conversationId,
        propertyId: card.propertyId,
        fromUserId: card.renterId,
        fromUserName: card.renterName,
        fromUserPhoto: card.renterPhoto,
      },
    });

    await refreshUnreadCount();
    setInterestCards(prev =>
      prev.map(c => c.id === card.id ? { ...c, status: 'accepted' as const, respondedAt: now.toISOString() } : c)
    );
  };

  const handlePassInterest = async (card: InterestCard) => {
    if (!user) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    const responseCheck = await canRespondToInquiry();
    if (!responseCheck.allowed) {
      await showAlert({
        title: 'Response Limit Reached',
        message: responseCheck.reason || `You've used all ${responseCheck.limit} inquiry responses this month. Upgrade to Pro for unlimited responses.`,
        variant: 'warning',
      });
      return;
    }
    await useInquiryResponse();

    const now = new Date();

    try {
      await rejectInterestCard(user!.id, card.id);
      notifySidebarRefresh();
    } catch {
      await StorageService.updateInterestCard(card.id, {
        status: 'passed',
        respondedAt: now.toISOString(),
      });
    }

    if (card.groupId) {
      try {
        await declineInquiry(card.groupId); // respond_to_inquiry RPC
      } catch {
        console.warn('[HostInquiriesScreen] Failed to update group decline status');
      }
      const inquiryConvId = `inquiry-conv-${card.groupId}`;
      await StorageService.updateConversation(inquiryConvId, {
        inquiryStatus: 'declined',
        lastMessage: 'The host passed on this inquiry.',
      });
    }

    const mainConvId = `conv-interest-${card.id}`;
    await StorageService.updateConversation(mainConvId, {
      inquiryStatus: 'declined',
      lastMessage: 'The host passed on this inquiry.',
    });

    if (card.isSuperInterest) {
      const superConvId = `super-conv-${card.id}`;
      await StorageService.updateConversation(superConvId, {
        inquiryStatus: 'declined',
        lastMessage: 'This listing is no longer available.',
      });
    }

    await StorageService.addNotification({
      id: `notif-${Date.now()}-pass`,
      userId: card.renterId,
      type: 'interest_passed',
      title: 'Interest Update',
      body: `They passed this time for ${card.propertyTitle}`,
      isRead: false,
      createdAt: now,
      data: {
        interestCardId: card.id,
        propertyId: card.propertyId,
        fromUserId: user.id,
        fromUserName: user.name,
      },
    });

    await refreshUnreadCount();
    setInterestCards(prev =>
      prev.map(c => c.id === card.id ? { ...c, status: 'passed' as const, respondedAt: now.toISOString() } : c)
    );
  };

  const formatTimeAgo = (dateStr: string) => {
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return 'Unknown';
    const days = Math.floor((Date.now() - date.getTime()) / (1000 * 60 * 60 * 24));
    if (days === 0) return 'Today';
    if (days === 1) return 'Yesterday';
    return `${days}d ago`;
  };

  const emptyConfig = {
    all: {
      icon: 'inbox' as const,
      title: 'No inquiries yet',
      subtitle: 'Renters who tap "I\'m Interested" on your listing will appear here.',
      ctaLabel: 'Browse Renter Groups',
      ctaAction: () => navigation.navigate('BrowseRenterGroups'),
    },
    pending: {
      icon: 'clock' as const,
      title: 'No pending inquiries',
      subtitle: 'New inquiries will land here for you to accept or pass.',
      ctaLabel: 'Browse Renter Groups',
      ctaAction: () => navigation.navigate('BrowseRenterGroups'),
    },
    accepted: {
      icon: 'check-circle' as const,
      title: 'No accepted inquiries',
      subtitle: 'Inquiries you accept move here so you can track active conversations.',
      ctaLabel: null as string | null,
      ctaAction: null as (() => void) | null,
    },
    passed: {
      icon: 'x-circle' as const,
      title: 'No passed inquiries',
      subtitle: 'Renters you pass on will be archived here.',
      ctaLabel: null as string | null,
      ctaAction: null as (() => void) | null,
    },
  };

  const renderInquiryCard = (card: InterestCard) => (
    <View
      key={card.id}
      style={[
        styles.inquiryCard,
        card.isSuperInterest ? { borderColor: 'rgba(255,215,0,0.35)' } : null,
      ]}
    >
      {card.isSuperInterest ? (
        <View style={styles.superBanner}>
          <Feather name="star" size={12} color="#7A4B00" />
          <Text style={styles.superBannerText}>Super message</Text>
        </View>
      ) : null}

      <View style={styles.inquiryRow}>
        <View style={styles.inquiryAvatarWrap}>
          {card.renterPhoto ? (
            <Image source={{ uri: card.renterPhoto }} style={styles.inquiryAvatar} />
          ) : (
            <LinearGradient colors={['#FFE9E6', '#FFE9E6']} style={styles.inquiryAvatar}>
              <Text style={styles.inquiryAvatarLetter}>{card.renterName[0]}</Text>
            </LinearGradient>
          )}
          <View style={[
            styles.matchBadge,
            { backgroundColor: card.compatibilityScore >= 70 ? '#2ecc71' : card.compatibilityScore >= 40 ? '#f39c12' : '#e74c3c' }
          ]}>
            <Text style={styles.matchBadgeText}>{card.compatibilityScore}%</Text>
          </View>
        </View>

        <View style={styles.inquiryInfo}>
          <Text style={styles.inquiryName} numberOfLines={1}>{card.renterName}</Text>
          <HostRenterGender renterId={card.renterId} />
          <VerificationStatusChips status={verificationStatuses[card.renterId]} compact />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Feather name="home" size={11} color={theme.textFaint} />
            <Text style={styles.inquiryListing} numberOfLines={1}>{card.propertyTitle}</Text>
          </View>
          {roomWants.wantsText((card as any).propertyId, (card as any).renterId) ? (
            <Text testID={'native-inquiry-room-' + card.id} style={[styles.inquiryListing, { color: theme.text, fontWeight: '700' }]} numberOfLines={2}>{roomWants.wantsText((card as any).propertyId, (card as any).renterId)}</Text>
          ) : null}
          <Text style={styles.inquiryTime}>{formatTimeAgo(card.createdAt)}</Text>
          {/* Live-in listing: how you'd live together (renders nothing otherwise or while the switch is off). */}
          <HostRenterScorePill listingId={card.propertyId || null} renterId={card.renterId} compact />
        </View>

        <View style={styles.inquiryActions}>
          {card.status === 'pending' ? (
            <>
              <Pressable style={styles.actionPass} onPress={() => handlePassInterest(card)}>
                <Feather name="x" size={16} color={theme.textFaint} />
              </Pressable>
              <Pressable style={styles.actionAccept} onPress={() => handleAcceptInterest(card)}>
                <Feather name="check" size={16} color="#166534" />
              </Pressable>
            </>
          ) : (
            <Pressable
              style={styles.actionMessage}
              onPress={async () => {
                // Group interests open the inquiry group chat (group id, not the interest card id); 1:1 interests open
                // the match created on accept.
                let matchId: string | undefined;
                try {
                  const convs = await StorageService.getConversations();
                  matchId = convs.find(c => c.id === `conv-interest-${card.id}`)?.matchId;
                } catch { /* no local thread */ }
                navigation.navigate('Chat', acceptedInterestChatParams(card, user?.id || '', matchId) as any);
              }}
            >
              <Feather name="message-circle" size={16} color={theme.text} />
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );

  const empty = emptyConfig[activeFilter];

  return (
    <ScreenScrollView style={{ backgroundColor: WAVE2_D3.canvas }}>
      <View style={styles.container}>
        <AppHeader
          mode={isInquiriesTabRoot ? 'tab' : 'back'}
          title="Inquiries"
          hideSeparator
          rightActions={
            canUseAI ? (
              <HeaderActionButton
                label="AI Sort"
                icon="cpu"
                onPress={() => setShowAISheet(true)}
              />
            ) : null
          }
        />

        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={styles.statNum}>{allCount}</Text>
            <Text style={styles.statLabel}>Total</Text>
          </View>
          <View style={[styles.statCard, styles.statCardAccent]}>
            <Text style={[styles.statNum, { color: '#C62F28' }]}>{pendingCount}</Text>
            <Text style={styles.statLabel}>Pending</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={[styles.statNum, { color: '#166534' }]}>{acceptedCount}</Text>
            <Text style={styles.statLabel}>Accepted</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={[styles.statNum, { color: theme.textFaint }]}>{passedCount}</Text>
            <Text style={styles.statLabel}>Passed</Text>
          </View>
        </View>

        {/* CTO-55: whole-apartment tour requests and inquiries (draft 161), best fit first. */}
        <View style={{ paddingHorizontal: 16 }}>
          <HostApartmentInquiries
            p={isDark ? WA_DARK : WA_LIGHT}
            hasOtherInquiries={allCount > 0}
            confirm={(message) => askConfirm({ title: 'Are you sure?', message, confirmText: 'Yes' })}
            onOpenChat={(matchId, otherId, otherName) => navigation.navigate('Chat', chatParamsForMatch(matchId, otherId, otherName))}
          />
        </View>

        <View style={styles.filterWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterScroll}
          >
            {(['all', 'pending', 'accepted', 'passed'] as const).map((tab) => {
              const label = tab.charAt(0).toUpperCase() + tab.slice(1);
              const count = tab === 'all' ? allCount : tab === 'pending' ? pendingCount : tab === 'accepted' ? acceptedCount : passedCount;
              const isActive = activeFilter === tab;
              return (
                <Pressable
                  key={tab}
                  style={[styles.filterTab, isActive && styles.filterTabActive]}
                  onPress={() => setActiveFilter(tab)}
                >
                  <Text style={[styles.filterTabText, isActive && styles.filterTabTextActive]}>
                    {label}
                  </Text>
                  {count > 0 ? (
                    <View style={[styles.filterBadge, isActive && styles.filterBadgeActive]}>
                      <Text style={[styles.filterBadgeText, isActive && styles.filterBadgeTextActive]}>
                        {count}
                      </Text>
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
        <View style={{ paddingHorizontal: 16, marginBottom: 8 }}>
          <VerifiedOnlyToggle value={verifiedRentersOnly} onChange={setVerifiedRentersOnly} />
        </View>

        {filtered.length === 0 ? (
          <View style={styles.emptyWrap}>
            <View style={styles.emptyIconWrap}>
              <LinearGradient
                colors={['#FFE9E6', '#FFE9E6']}
                style={styles.emptyIconCircle}
              >
                <Feather name={empty.icon} size={32} color="#C62F28" />
              </LinearGradient>
            </View>
            <Text style={styles.emptyTitle}>{empty.title}</Text>
            <Text style={styles.emptySubtitle}>{empty.subtitle}</Text>
            {empty.ctaLabel ? (
              <Pressable style={styles.emptyCta} onPress={empty.ctaAction ?? undefined}>
                <Text style={styles.emptyCtaText}>{empty.ctaLabel}</Text>
                <Feather name="arrow-right" size={14} color={palette.coral} />
              </Pressable>
            ) : null}
          </View>
        ) : (
          <View style={{ marginTop: 8 }}>
            {filtered.map(card => renderInquiryCard(card))}
          </View>
        )}
      </View>
      {canUseAI ? <RhomeAISheet
        visible={showAISheet}
        onDismiss={() => setShowAISheet(false)}
        screenContext="host_inquiries"
        contextData={{
          host: {
            totalInquiries: interestCards.length,
            pendingInquiries: pendingCount,
            responseRate: interestCards.length > 0
              ? Math.round((interestCards.filter(c => c.status !== 'pending').length / interestCards.length) * 100)
              : 0,
            planName: getHostPlan() || 'starter',
          }
        }}
        onNavigate={(screen, params) => {
          try { navigation.navigate(screen as any, params); } catch {}
        }}
      /> : null}
    </ScreenScrollView>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    paddingBottom: 40,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 4,
  },
  backBtn: { minWidth: 44, minHeight: 44,
    marginRight: 8,
    padding: 4,
  },
  headerTitle: {
    flex: 1,
    fontSize: 26,
    fontWeight: '800',
    color: theme.text,
    letterSpacing: -0.5,
  },
  aiBtn: {
    borderRadius: 20,
    overflow: 'hidden',
  },
  aiBtnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
  },
  aiBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.text,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
    marginBottom: 6,
    paddingHorizontal: 20,
  },
  statCard: {
    flex: 1,
    backgroundColor: theme.card,
    borderRadius: 16,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
  },
  statCardAccent: {
    borderColor: 'rgba(255,90,74,0.2)',
    backgroundColor: 'rgba(255,90,74,0.07)',
  },
  statNum: {
    fontSize: 22,
    fontWeight: '800',
    color: theme.text,
    letterSpacing: -0.5,
  },
  statLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textFaint,
    marginTop: 2,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  filterWrap: {
    paddingTop: 8,
    paddingBottom: 4,
  },
  filterScroll: {
    paddingHorizontal: 20,
    gap: 8,
    flexDirection: 'row',
  },
  filterTab: { minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: theme.borderSubtle,
    borderWidth: 1,
    borderColor: theme.surface2,
  },
  filterTabActive: {
    backgroundColor: palette.coral,
    borderColor: 'transparent',
  },
  filterTabText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textFaint,
  },
  filterTabTextActive: {
    color: '#111111',
  },
  filterBadge: {
    backgroundColor: theme.surface3,
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 1,
    minWidth: 20,
    alignItems: 'center',
  },
  filterBadgeActive: {
    backgroundColor: theme.surface3,
  },
  filterBadgeText: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.textFaint,
  },
  filterBadgeTextActive: {
    color: theme.text,
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
    paddingTop: 80,
    paddingBottom: 60,
  },
  emptyIconWrap: {
    marginBottom: 20,
  },
  emptyIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: theme.text,
    textAlign: 'center',
    marginBottom: 10,
    letterSpacing: -0.3,
  },
  emptySubtitle: {
    fontSize: 14,
    color: theme.textFaint,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24,
  },
  emptyCta: { minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: 'rgba(255,90,74,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,90,74,0.25)',
    borderRadius: 14,
  },
  emptyCtaText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#C62F28',
  },
  inquiryCard: {
    flexDirection: 'column',
    backgroundColor: theme.card,
    borderRadius: 16,
    padding: 14,
    marginHorizontal: 20,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: theme.borderSubtle,
    shadowColor: theme.text,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 4,
  },
  superBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,215,0,0.1)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    marginBottom: 10,
  },
  superBannerText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#7A4B00',
  },
  inquiryRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  inquiryAvatarWrap: {
    position: 'relative',
    marginRight: 12,
  },
  inquiryAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inquiryAvatarLetter: {
    fontSize: 20,
    fontWeight: '700',
    color: '#C62F28',
  },
  matchBadge: {
    position: 'absolute',
    bottom: -2,
    right: -4,
    borderRadius: 10,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderWidth: 1.5,
    borderColor: theme.background,
  },
  matchBadgeText: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.text,
  },
  inquiryInfo: {
    flex: 1,
    gap: 3,
  },
  inquiryName: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
  },
  inquiryListing: {
    fontSize: 14,
    color: theme.textFaint,
    flex: 1,
  },
  inquiryTime: {
    fontSize: 14,
    color: theme.textSecondary,
    marginTop: 1,
  },
  inquiryActions: {
    flexDirection: 'row',
    gap: 8,
    marginLeft: 8,
  },
  actionPass: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionAccept: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E7F6EE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionMessage: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: palette.coral,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
