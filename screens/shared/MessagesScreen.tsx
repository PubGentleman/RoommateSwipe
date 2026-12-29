import { HostRenterGender } from '../../components/HostRenterGender';
import { chatRowTag } from '../../utils/chatRowTag';
import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Pressable, FlatList, ScrollView, TextInput, ActivityIndicator, Platform, KeyboardAvoidingView } from 'react-native';
import WebMessagesScreen from '../web/WebMessagesScreen';
import Animated, { useSharedValue, useAnimatedScrollHandler, useAnimatedStyle, interpolate, Extrapolation } from 'react-native-reanimated';
import { Feather } from '../../components/VectorIcons';
import { Conversation, Match, RoommateProfile } from '../../types/models';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StorageService } from '../../utils/storage';
import { useAuth } from '../../contexts/AuthContext';
import { canAccessMessages, canAccessConversation } from '../../utils/messagingAccess';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { MessagesStackParamList } from '../../navigation/MessagesStackNavigator';
import { PrivateImage as Image } from '../../components/PrivateImage';
import { calculateCompatibility } from '../../utils/matchingAlgorithm';
import { LinearGradient } from 'expo-linear-gradient';
import { User } from '../../types/models';
import { getConversations as getSupabaseConversations, subscribeToAllMessages, getHostConversations, searchMessages, searchGroupMessages, getGroupConversations } from '../../services/messageService';
import { isNativeGroupConversation, mapGroupConversationForNativeInbox, mergeGroupConversations } from '../../utils/nativeGroupInbox';
import { getMyInquiryGroups } from '../../services/groupService';
import { useConfirm } from '../../contexts/ConfirmContext';
import { Group } from '../../types/models';
import { AppHeader, HeaderIconButton } from '../../components/AppHeader';
import { isWholeRenterProfile } from '../../utils/wholeApartment';
import CoachMarkOverlay from '../../components/CoachMark';
import { useTourSetup } from '../../hooks/useTourSetup';
import { TOUR_CONTENT } from '../../constants/tourSteps';
import { isUserOnline, subscribeToPresence } from '../../services/presenceService';
import { OnlineDot } from '../../components/OnlineDot';
import { createErrorHandler } from '../../utils/errorLogger';
import { findOpenSupportThread, SUPPORT_USER_ID } from '../../services/supportChatService';
import { supabase } from '../../lib/supabase';
import { useTheme } from '@/hooks/useTheme';
import { displayNameOf } from '../../utils/displayName';
import { reconcileInquiryConversations, isLocalInterestConvId , filterVisibleConversations, getConversationCategory } from '../../utils/inquiryChatSync';
import { HOST_D3, filterHostMessages, type HostMessageFilter } from '../../utils/hostTabsD3';
import { startListingInquiry } from '../../services/listingInquiryService';
import { chatParamsForMatch } from '../../utils/chatRoute';
import { SuperMessageRequestsPanel } from '../../components/superMessage/SuperMessageRequestsPanel';
import { listMySuperMessageRequests, listMySentSuperMessages, type SuperMessageRequestItem, type SentSuperMessageItem } from '../../services/superMessageService';

import { palette } from '../../constants/tokens';
function safeDate(value: any): Date {
  if (value instanceof Date && !isNaN(value.getTime())) return value;
  if (typeof value === 'string' || typeof value === 'number') {
    const d = new Date(value);
    if (!isNaN(d.getTime())) return d;
  }
  return new Date();
}

function highlightSearchText(text: string, query: string): React.ReactNode {
  if (!query || query.length < 2) return text;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  return (
    <Text>
      {parts.map((part, i) =>
        part.toLowerCase() === query.toLowerCase() ? (
          <Text key={i} style={{ color: palette.coral, fontWeight: '700' }}>{part}</Text>
        ) : (
          <Text key={i}>{part}</Text>
        )
      )}
    </Text>
  );
}

type MessagesScreenNavigationProp = NativeStackNavigationProp<MessagesStackParamList, 'MessagesList'>;

const AVATAR_GRADIENTS: [string, string][] = [
  ['#C62F28', '#9A241E'],
  ['#B45309', '#92400E'],
  ['#15803D', '#166534'],
  ['#9A3412', '#7C2D12'],
  ['#C62F28', '#B91C1C'],
  ['#374151', '#1F2937'],
  ['#7A4B00', '#5C3800'],
  ['#B45309', '#9A3412'],
];

const ICE_BREAKERS = [
  { icon: 'message-circle' as const, text: 'Say hi' },
  { icon: 'home' as const, text: 'Ask about their place' },
];

type ChatFilterKey = 'all' | 'people' | 'direct' | 'groups';

export const MessagesScreen = () => {
  if (Platform.OS === 'web') return <WebMessagesScreen />;
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const navigation = useNavigation<MessagesScreenNavigationProp>();
  const route = useRoute<any>();
  const role: 'host' | 'renter' | 'agent' | 'company' = route.params?.role || 'renter';
  const isHostMode = role === 'host' || role === 'agent' || role === 'company';
  const [hostMsgFilter, setHostMsgFilter] = useState<HostMessageFilter>('all');
  const isAgentMode = role === 'agent';
  const insets = useSafeAreaInsets();
  const { user, isPlaceSeeker } = useAuth();
  const { alert } = useConfirm();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [profilesMap, setProfilesMap] = useState<Map<string, RoommateProfile>>(new Map());
  const [usersMap, setUsersMap] = useState<Map<string, User>>(new Map()); // populated for future profile lookups
  const [newMatches, setNewMatches] = useState<{ profile: RoommateProfile; match: Match; compatibility: number }[]>([]);
  const [matchesMap, setMatchesMap] = useState<Map<string, Match>>(new Map());
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [inboxSegment, setInboxSegment] = useState<'chats' | 'requests'>('chats');
  const [superRequests, setSuperRequests] = useState<SuperMessageRequestItem[]>([]);
  const [undeliveredSent, setUndeliveredSent] = useState<SentSuperMessageItem[]>([]);
  const [superReqLoading, setSuperReqLoading] = useState(false);

  const loadSuperRequests = async () => {
    if (!user?.id) return;
    setSuperReqLoading(true);
    try {
      const [reqs, sent] = await Promise.all([listMySuperMessageRequests(), listMySentSuperMessages()]);
      setSuperRequests(reqs);
      setUndeliveredSent(sent.filter((s) => s.status === 'undelivered' && s.creditReturned));
    } finally {
      setSuperReqLoading(false);
    }
  };
  useEffect(() => { void loadSuperRequests(); }, [user?.id]);
  const [isSearchVisible, setIsSearchVisible] = useState(false);
  const [messageResults, setMessageResults] = useState<any[]>([]);
  const [groupMessageResults, setGroupMessageResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [inquiryGroups, setInquiryGroups] = useState<Group[]>([]);
  const chatFilter = 'all' as ChatFilterKey;
  const [supportThread, setSupportThread] = useState<{ id: string; lastMessage?: string; unread?: number } | null>(null);
  const messagesTour = useTourSetup('messages', TOUR_CONTENT.messages);

  const [, forcePresenceUpdate] = useState(0);
  useEffect(() => {
    const unsub = subscribeToPresence(() => {
      forcePresenceUpdate(v => v + 1);
    });
    return unsub;
  }, []);

  const MSG_COLLAPSE_H = 50;
  const msgScrollY = useSharedValue(0);
  const msgScrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => { msgScrollY.value = event.contentOffset.y; },
  });
  const msgCollapsibleStyle = useAnimatedStyle(() => {
    const translateY = interpolate(msgScrollY.value, [0, MSG_COLLAPSE_H], [0, -MSG_COLLAPSE_H], Extrapolation.CLAMP);
    const opacity = interpolate(msgScrollY.value, [0, MSG_COLLAPSE_H * 0.6], [1, 0], Extrapolation.CLAMP);
    const maxH = interpolate(msgScrollY.value, [0, MSG_COLLAPSE_H], [MSG_COLLAPSE_H, 0], Extrapolation.CLAMP);
    return { transform: [{ translateY }], opacity, maxHeight: maxH, overflow: 'hidden' as const };
  });
  const AnimatedFlatList = Animated.createAnimatedComponent(FlatList);

  useEffect(() => {
    if (!user) return;
    const unsubscribe = subscribeToAllMessages(user.id, () => {
      loadConversations();
    });
    return () => { unsubscribe(); };
  }, [user?.id]);

  const messagesLastLoadedRef = React.useRef<number>(0);
  const MESSAGES_STALE_MS = 30000;

  useFocusEffect(
    React.useCallback(() => {
      const now = Date.now();
      const isStale = now - messagesLastLoadedRef.current > MESSAGES_STALE_MS;
      if (!isStale && conversations.length > 0) {
        return;
      }
      messagesLastLoadedRef.current = now;
      loadConversations();
    }, [user, isHostMode])
  );

  const loadConversationsFromSupabase = async (): Promise<Conversation[]> => {
    const supaConvs = await getSupabaseConversations(user!.id);
    return supaConvs.map((sc: any) => ({
      id: `conv_${sc.matchId}`,
      participant: {
        id: sc.participant?.id || '',
        name: displayNameOf(sc.participant, 'Unknown'),
        photo: sc.participant?.avatar_url || undefined,
        online: false,
        // fixes-1215b: role drives the row tag (hosts were tagged "Roommate").
        role: sc.participant?.role || undefined,
      } as any,
      // fixes-1215b: "Contact host" threads carry the listing; the host inbox shows them.
      listingId: sc.listingId || undefined,
      listingTitle: sc.listingTitle || undefined,
      lastMessage: sc.lastMessage || 'You matched!',
      timestamp: safeDate(sc.lastMessageAt),
      unread: sc.unreadCount || 0,
      messages: [],
      matchType: sc.matchType === 'super_interest' ? 'super_interest' : sc.matchType === 'cold' ? 'cold' : 'mutual',
    }));
  };

  const loadConversations = async () => {
    if (!user) return;

    try {
      setIsLoading(true);

      let supaFailed = false;
      setLoadError(null);
      const [localConversations, supaConvResult, hostConvResult, matches, profiles, allUsers, groupConvResult] = await Promise.all([
        StorageService.getConversations().catch(() => [] as Conversation[]),
        loadConversationsFromSupabase().catch((err) => {
          supaFailed = true;
          createErrorHandler('MessagesScreen', 'loadConversationsFromSupabase')(err);
          return null;
        }),
        (isHostMode && user?.id) ? getHostConversations(user.id).catch(() => []) : Promise.resolve([]),
        isHostMode ? Promise.resolve([]) : StorageService.getMatches().catch(() => []),
        isHostMode ? Promise.resolve([]) : StorageService.getRoommateProfiles().catch(() => []),
        isHostMode ? Promise.resolve([]) : StorageService.getUsers().catch(() => []),
        // Same source as the web inbox (getGroupConversations): roommate group chats I'm an active member of.
        getGroupConversations(user.id).catch(() => [] as any[]),
      ]);

      const localConvMap = new Map(localConversations.map(c => [c.id, c]));

      let existingConversations: Conversation[] = [];
      // Group rows are loaded fresh each time; never resurrect stale copies saved by an older load.
      const localNonGroup = localConversations.filter(c => !isNativeGroupConversation(c as any));
      localConvMap.clear();
      for (const c of localNonGroup) localConvMap.set(c.id, c);

      if (supaConvResult) {
        existingConversations = supaConvResult.map(supaConv => {
          const localConv = localConvMap.get(supaConv.id);
          return { ...supaConv, messages: localConv?.messages || [] };
        });
      } else {
        existingConversations = [...localConversations];
      }

      for (const localConv of localNonGroup) {
        if (!existingConversations.some(c => c.id === localConv.id)) {
          existingConversations.push(localConv);
        }
      }

      if (isHostMode && user?.id) {
        for (const hc of hostConvResult) {
          if (!existingConversations.some(c => c.id === hc.id)) {
            existingConversations.push({
              id: hc.id,
              participant: {
                id: hc.participant?.id || '',
                name: hc.name || displayNameOf(hc.participant, 'Renter'),
                photo: hc.avatar || hc.participant?.avatar_url || undefined,
                online: false,
              },
              lastMessage: hc.lastMessage || 'New inquiry',
              timestamp: safeDate(hc.timestamp),
              unread: hc.unread || 0,
              messages: [],
              isInquiryThread: true,
              hostId: hc.hostId || user.id,
              inquiryStatus: hc.inquiryStatus,
              listingId: hc.listingId,
              listingAddress: hc.listingAddress,
            } as any);
          }
        }
      }
      const pMap = new Map(profiles.map(p => [p.id, p]));
      const uMap = new Map(allUsers.map(u => [u.id, u]));
      setProfilesMap(pMap);
      setUsersMap(uMap);

      const recentMatchProfiles: { profile: RoommateProfile; match: Match; compatibility: number }[] = [];

      const mMap = new Map<string, Match>();
      for (const match of matches) {
        if (match.userId1 !== user.id && match.userId2 !== user.id) continue;

        const otherUserId = match.userId1 === user.id ? match.userId2 : match.userId1;
        mMap.set(otherUserId, match);
        const conversationExists = existingConversations.some(
          c => c.participant.id === otherUserId
        );

        if (!conversationExists) {
          const otherProfile = profiles.find(p => p.id === otherUserId);
          if (otherProfile) {
            const existingInquiryThread = existingConversations.find(
              c => c.participant?.id === otherUserId && c.isInquiryThread
            );

            if (existingInquiryThread) {
              if (!existingInquiryThread.matchId) {
                existingInquiryThread.matchId = match.id;
                existingInquiryThread.matchType = match.matchType || 'mutual';
                if (existingInquiryThread.inquiryStatus === 'pending') {
                  existingInquiryThread.inquiryStatus = 'accepted';
                  existingInquiryThread.lastMessage = 'Interest accepted! You can now message each other.';
                }
              }
            } else {
              const localConv = localConvMap.get(`conv_${match.id}`);
              const newConversation: Conversation = {
                id: `conv_${match.id}`,
                participant: {
                  id: otherProfile.id,
                  name: otherProfile.name,
                  photo: otherProfile.photos?.[0],
                  online: false,
                },
                lastMessage: localConv?.lastMessage || 'You matched!',
                timestamp: localConv?.timestamp || match.matchedAt,
                unread: localConv?.unread || 0,
                messages: localConv?.messages || [],
                matchType: match.matchType || 'mutual',
              };
              existingConversations.push(newConversation);
            }
          }
        } else {
          const existingConv = existingConversations.find(c => c.participant.id === otherUserId);
          if (existingConv && !existingConv.matchType) {
            existingConv.matchType = match.matchType || 'mutual';
          }
        }

        const otherProfile = pMap.get(otherUserId);
        if (otherProfile) {
          const compatibility = user ? calculateCompatibility(user, otherProfile) : 50;
          recentMatchProfiles.push({ profile: otherProfile, match, compatibility });
        }
      }
      setMatchesMap(mMap);

      recentMatchProfiles.sort((a, b) => new Date(b.match.matchedAt).getTime() - new Date(a.match.matchedAt).getTime());
      setNewMatches(recentMatchProfiles.slice(0, 10));

      const reconciled = reconcileInquiryConversations(existingConversations, user.id);
      existingConversations = reconciled.merged;

      const userConversations = filterVisibleConversations(existingConversations, {
        userId: user.id,
        isHostMode: !!isHostMode,
        isPlaceSeeker: isPlaceSeeker(),
        blockedIds: user.blockedUsers || [],
        matches,
      });

      const accessibleConversations = userConversations.map(c => ({
        ...c,
        unread: canAccessConversation(user, c.id) ? c.unread : 0,
      }));

      // Dec 29 2026: native inbox lists the user's group chats like web. Added after the 1:1 visibility filter,
      // which only knows match / inquiry threads and would drop 'group-<id>' rows.
      const groupRows = (groupConvResult || [])
        .map((g: any) => mapGroupConversationForNativeInbox(g, safeDate))
        .filter((g: any) => typeof g.id === 'string' && g.id.startsWith('group-'));
      const withGroups = mergeGroupConversations(accessibleConversations as any[], groupRows as any[]) as typeof accessibleConversations;
      accessibleConversations.splice(0, accessibleConversations.length, ...withGroups);

      accessibleConversations.sort((a, b) => {
        if (a.isInquiryThread && a.isSuperInterest && !(b.isInquiryThread && b.isSuperInterest)) return -1;
        if (b.isInquiryThread && b.isSuperInterest && !(a.isInquiryThread && a.isSuperInterest)) return 1;
        return safeDate(b.timestamp).getTime() - safeDate(a.timestamp).getTime();
      });

      const safeToSave = existingConversations.filter(c => !isNativeGroupConversation(c as any)).map(c => {
        const local = localConvMap.get(c.id);
        if (local && local.messages && local.messages.length > 0 && (!c.messages || c.messages.length === 0)) {
          return { ...c, messages: local.messages };
        }
        return c;
      });
      await StorageService.setConversations(safeToSave);
      if (supaFailed && accessibleConversations.length === 0) {
        setLoadError('Could not load messages right now. Pull down to retry.');
      }
      setConversations(accessibleConversations);
      if (!isHostMode) {
        try {
          const groups = await getMyInquiryGroups(user!.id);
          const mapped = groups.map((g: any) => ({
            ...g,
            listingAddress: g.listing_address || g.listingAddress,
            listingId: g.listing_id || g.listingId,
            hostId: g.host_id || g.hostId,
            isArchived: g.is_archived || g.isArchived || false,
            hostName: displayNameOf(g.host, '') || g.hostName || 'Host',
            memberCount: g.members?.[0]?.count || g.memberCount || 0,
            listingPhoto: g.listing?.photos?.[0] || g.listingPhoto,
            inquiryStatus: g.inquiry_status || g.inquiryStatus || 'pending',
            addressRevealed: g.address_revealed || g.addressRevealed || false,
          }));
          setInquiryGroups(mapped.filter((g: any) => !g.isArchived));
        } catch (e) {
          console.warn('Failed to load inquiry groups:', e);
        }
      } else {
        setInquiryGroups([]);
      }

      if (!isHostMode && user?.id) {
        try {
          const openThread = await findOpenSupportThread(user.id);
          if (openThread) {
            const { data: lastMsg } = await supabase
              .from('messages')
              .select('content, sender_id, read')
              .eq('match_id', openThread.id)
              .order('created_at', { ascending: false })
              .limit(1)
              .single();
            const { count: unreadCount } = await supabase
              .from('messages')
              .select('id', { count: 'exact', head: true })
              .eq('match_id', openThread.id)
              .eq('sender_id', SUPPORT_USER_ID)
              .eq('read', false);
            setSupportThread({ id: openThread.id, lastMessage: lastMsg?.content || 'Tap to continue', unread: unreadCount || 0 });
          } else {
            setSupportThread(null);
          }
        } catch (_e) {
          setSupportThread(null);
        }
      }
    } catch (error) {
      console.error('Error loading conversations:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    // Don't show the "Search Messages" coach-mark over an empty inbox: there is nothing to search yet.
    if (!isLoading && conversations.length > 0 && messagesTour.shouldShowTour) {
      messagesTour.startTour();
    }
  }, [isLoading, conversations.length, messagesTour.shouldShowTour]);

  const formatTime = (date: Date) => {
    const now = new Date();
    const safe = safeDate(date);
    const diff = now.getTime() - safe.getTime();
    const mins = Math.floor(diff / (1000 * 60));
    const hours = Math.floor(diff / (1000 * 60 * 60));

    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days === 1) return 'Yesterday';
    return `${days}d ago`;
  };

  const canSeeOnlineStatus = () => {
    const userPlan = user?.subscription?.plan || 'basic';
    const userStatus = user?.subscription?.status || 'active';
    return (userPlan === 'plus' || userPlan === 'elite') && userStatus === 'active';
  };

  const getAvatarGradient = (id: string): [string, string] => {
    const hash = id.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
    return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length];
  };

  const getCompatibilityForConversation = (participantId: string): number | null => {
    const matchData = newMatches.find(m => m.profile.id === participantId);
    if (matchData) return matchData.compatibility;
    const profile = profilesMap.get(participantId);
    if (profile && user) return calculateCompatibility(user, profile);
    return null;
  };

  const isNewMatch = (conv: Conversation): boolean => {
    return conv.lastMessage === 'You matched!' && (!conv.messages || conv.messages.length === 0);
  };

  const navigateToChat = async (conv: Conversation) => {
    if (conv.unread > 0) {
      setConversations(prev =>
        prev.map(c => c.id === conv.id ? { ...c, unread: 0 } : c)
      );
      StorageService.updateConversation(conv.id, { unread: 0 });
    }
    const listingId = (conv as any).listingId || (conv as any).propertyId;
    const hostId = conv.hostId || conv.participant?.id;
    if (user?.id && isLocalInterestConvId(conv.id) && listingId && hostId && user.id !== hostId) {
      try {
        const matchId = await startListingInquiry(user.id, hostId, listingId);
        const params = chatParamsForMatch(matchId, hostId, conv.hostName || conv.participant?.name);
        const all = await StorageService.getConversations();
        const next = all.filter(c => c.id !== conv.id);
        if (!next.some(c => c.id === params.conversationId)) {
          next.push({
            ...conv,
            id: params.conversationId,
            matchId,
            matchType: 'cold',
            listingId,
            propertyId: listingId,
            hostId,
          } as Conversation);
        }
        await StorageService.setConversations(next);
        navigation.navigate('Chat', params as any);
        return;
      } catch (err) {
        console.warn('[MessagesScreen] Failed to upgrade local inquiry chat:', err);
      }
    }
    navigation.navigate('Chat', {
      conversationId: conv.id,
      otherUser: profilesMap.get(conv.participant.id) as unknown as RoommateProfile,
    });
  };

  const sendIceBreaker = async (conv: Conversation, text: string) => {
    navigation.navigate('Chat', {
      conversationId: conv.id,
      otherUser: profilesMap.get(conv.participant.id) as unknown as RoommateProfile,
    });
  };

  const navigateToMatchChat = async (profile: RoommateProfile, match: Match) => {
    let conv = conversations.find(c => c.participant.id === profile.id);
    if (!conv) {
      conv = {
        id: `conv_${match.id}`,
        participant: {
          id: profile.id,
          name: profile.name,
          photo: profile.photos?.[0],
          online: false,
        },
        lastMessage: 'You matched!',
        timestamp: match.matchedAt,
        unread: 0,
        messages: [],
      };
      const allConvs = await StorageService.getConversations();
      allConvs.push(conv);
      await StorageService.setConversations(allConvs);
    }
    navigateToChat(conv);
  };

  const renderMatchBubble = (item: { profile: RoommateProfile; match: Match; compatibility: number }, index: number) => {
    const gradient = getAvatarGradient(item.profile.id);
    const hasNewRing = index < 4;

    return (
      <Pressable
        key={item.profile.id}
        style={styles.matchBubble}
        onPress={() => navigateToMatchChat(item.profile, item.match)}
      >
        <View style={styles.matchAvatarWrap}>
          {item.profile.photos?.[0] ? (
            <Image
              source={{ uri: item.profile.photos[0] }}
              style={[
                styles.matchAvatar,
                hasNewRing ? styles.matchAvatarNewRing : null,
              ]}
            />
          ) : (
            <LinearGradient
              colors={gradient}
              style={[
                styles.matchAvatar,
                hasNewRing ? styles.matchAvatarNewRing : null,
              ]}
            >
              <Text style={styles.matchAvatarText}>
                {item.profile.name.charAt(0).toUpperCase()}
              </Text>
            </LinearGradient>
          )}
          <View style={styles.matchScoreDot}>
            <Text style={styles.matchScoreText}>{item.compatibility}%</Text>
          </View>
        </View>
        <Text style={styles.matchName} numberOfLines={1}>
          {item.profile.name.split(' ')[0]}
        </Text>
      </Pressable>
    );
  };

  const navigateToInquiryConv = (conv: Conversation) => {
    if (conv.unread > 0) {
      setConversations(prev =>
        prev.map(c => c.id === conv.id ? { ...c, unread: 0 } : c)
      );
      StorageService.updateConversation(conv.id, { unread: 0 });
    }
    navigation.navigate('Chat', {
      conversationId: conv.id,
      inquiryGroup: {
        id: conv.inquiryId || conv.id,
        name: conv.listingTitle || 'Listing Inquiry',
        listingAddress: conv.listingTitle || '',
        listingId: conv.propertyId,
        hostId: conv.hostId,
        listingPhoto: conv.listingPhoto,
        listingTitle: conv.listingTitle,
        listingPrice: conv.listingPrice,
        inquiryStatus: conv.inquiryStatus,
        isInquiryThread: true,
        isSuperInterest: conv.isSuperInterest || false,
        isArchived: false,
        type: 'listing_inquiry',
      },
    });
  };

  const renderInquiryConversation = (item: Conversation) => {
    if (item.isSuperInterest) {
      return renderSuperInterestConversation(item);
    }

    const statusColor =
      item.inquiryStatus === 'accepted' ? '#2ecc71' :
      item.inquiryStatus === 'declined' ? '#ff4757' :
      '#ffd700';
    const statusLabel =
      item.inquiryStatus === 'accepted' ? 'Accepted' :
      item.inquiryStatus === 'declined' ? 'Not Available' :
      'Pending';

    return (
      <Pressable
        key={item.id}
        style={styles.inquiryConvRow}
        onPress={() => navigateToInquiryConv(item)}
      >
        {item.listingPhoto ? (
          <Image source={{ uri: item.listingPhoto }} style={styles.inquiryConvThumb} />
        ) : (
          <View style={[styles.inquiryConvThumb, { backgroundColor: theme.surface2, alignItems: 'center', justifyContent: 'center' }]}>
            <Feather name="home" size={20} color={theme.textFaint} />
          </View>
        )}
        <View style={styles.inquiryConvInfo}>
          {isHostMode ? <HostRenterGender renterId={item.participant?.id} /> : null}
          <View style={styles.inquiryConvTop}>
            <Text style={styles.inquiryConvTitle} numberOfLines={1}>
              {item.listingTitle || 'Listing Inquiry'}
            </Text>
            <View style={[styles.inquiryStatusBadge, { backgroundColor: statusColor + '22', borderColor: statusColor + '55' }]}>
              <View style={[styles.inquiryStatusDot, { backgroundColor: statusColor }]} />
              <Text style={[styles.inquiryStatusLabel, { color: statusColor }]}>{statusLabel}</Text>
            </View>
          </View>
          <Text style={styles.inquiryConvPrice}>
            {item.listingPrice ? `$${item.listingPrice.toLocaleString()}/mo` : ''}
            {item.hostName ? `  ·  ${item.hostName}` : ''}
          </Text>
          <Text style={styles.inquiryConvLastMsg} numberOfLines={1}>
            {item.lastMessage}
          </Text>
        </View>
      </Pressable>
    );
  };

  const renderSuperInterestConversation = (item: Conversation) => {
    const statusColor =
      item.inquiryStatus === 'accepted' ? '#2ecc71' :
      item.inquiryStatus === 'declined' ? '#ff4757' :
      '#FFD700';
    const statusLabel =
      item.inquiryStatus === 'accepted' ? 'Accepted' :
      item.inquiryStatus === 'declined' ? 'Not Available' :
      'Awaiting Response';

    return (
      <Pressable
        key={item.id}
        style={[styles.inquiryConvRow, styles.superInterestRow]}
        onPress={() => navigateToInquiryConv(item)}
      >
        <View style={styles.superInterestAccent} />
        {item.listingPhoto ? (
          <Image source={{ uri: item.listingPhoto }} style={styles.inquiryConvThumb} />
        ) : (
          <View style={[styles.inquiryConvThumb, { backgroundColor: 'rgba(255,215,0,0.08)', alignItems: 'center', justifyContent: 'center' }]}>
            <Feather name="home" size={20} color="rgba(255,215,0,0.4)" />
          </View>
        )}
        <View style={styles.inquiryConvInfo}>
          {isHostMode ? <HostRenterGender renterId={item.participant?.id} /> : null}
          <View style={styles.inquiryConvTop}>
            <Text style={styles.inquiryConvTitle} numberOfLines={1}>
              {item.listingTitle || 'Super message'}
            </Text>
            <View style={styles.superInterestConvBadge}>
              <Feather name="star" size={10} color="#FFD700" />
              <Text style={styles.superInterestConvBadgeText}>Super message</Text>
            </View>
          </View>
          <Text style={styles.inquiryConvPrice}>
            {item.listingPrice ? `$${item.listingPrice.toLocaleString()}/mo` : ''}
            {item.hostName ? `  ·  ${item.hostName}` : ''}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
            <View style={[styles.inquiryStatusBadge, { backgroundColor: statusColor + '22', borderColor: statusColor + '55' }]}>
              <View style={[styles.inquiryStatusDot, { backgroundColor: statusColor }]} />
              <Text style={[styles.inquiryStatusLabel, { color: statusColor }]}>{statusLabel}</Text>
            </View>
          </View>
        </View>
      </Pressable>
    );
  };

  const getConvType = (conv: Conversation): 'people' | 'direct' | 'groups' => {
    return getConversationCategory(conv as any);
  };

  const totalUnread = conversations.reduce((sum, c) => sum + (c.unread || 0), 0);
  const peopleUnread = conversations.filter(c => getConvType(c) === 'people').reduce((sum, c) => sum + (c.unread || 0), 0);
  const directUnread = conversations.filter(c => getConvType(c) === 'direct').reduce((sum, c) => sum + (c.unread || 0), 0);
  const groupUnread = conversations.filter(c => getConvType(c) === 'groups').reduce((sum, c) => sum + (c.unread || 0), 0);

  const renderConversation = ({ item, index }: { item: any; index: number }) => {
    if (item.__isDivider) {
      return (
        <View style={styles.coldDivider}>
          <View style={styles.coldDividerLine} />
          <Text style={styles.coldDividerLabel}>DIRECT MESSAGES</Text>
          <View style={styles.coldDividerLine} />
        </View>
      );
    }

    if (item.isInquiryThread && item.matchType !== 'cold' && item.matchType !== 'mutual') {
      return renderInquiryConversation(item);
    }

    const hasUnread = item.unread > 0;
    const isNew = isNewMatch(item);
    const isGroupRow = isNativeGroupConversation(item);
    const compatibility = isGroupRow ? null : getCompatibilityForConversation(item.participant.id);
    const profile = profilesMap.get(item.participant.id);
    const match = matchesMap.get(item.participant.id);
    const convMatchType = item.matchType || match?.matchType || 'mutual';
    const isUnmatched = convMatchType === 'cold';

    return (
      <Pressable
        style={[styles.convRow, isUnmatched && styles.convRowUnmatched]}
        onPress={() => navigateToChat(item)}
      >
        <View style={styles.convAvatarWrap}>
          {item.participant.photo ? (
            <Image source={{ uri: item.participant.photo }} style={[styles.convAvatar, isUnmatched && { opacity: 0.4 }]} />
          ) : (
            <LinearGradient
              colors={getAvatarGradient(item.participant.id)}
              style={[styles.convAvatar, isUnmatched && { opacity: 0.4 }]}
            >
              <Text style={styles.convAvatarLetter}>
                {item.participant.name.charAt(0).toUpperCase()}
              </Text>
            </LinearGradient>
          )}
          {canSeeOnlineStatus() && !isUnmatched && !isGroupRow ? (
            <OnlineDot userId={item.participant.id} size="sm" />
          ) : null}
        </View>

        <View style={styles.convContent}>
          <View style={styles.convTopRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, gap: 6 }}>
              <Text style={[styles.convName, isUnmatched && styles.convNameMuted, { flexShrink: 1 }]} numberOfLines={1}>
                {item.participant.name}
              </Text>
              <Text style={{ fontSize: 14, fontWeight: '600', color: theme.textSecondary, borderWidth: 1, borderColor: theme.border, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 }} testID="chat-row-tag">
                {chatRowTag(item as any, isHostMode)}
              </Text>
            </View>
            <Text style={[styles.convTime, hasUnread && styles.convTimeUnread]}>
              {formatTime(item.timestamp)}
            </Text>
          </View>

          {isHostMode && !isGroupRow ? <HostRenterGender renterId={item.participant.id} /> : null}
          <View style={styles.convMidRow}>
            {(() => {
              const hasMessagingAccess = canAccessMessages(user || null);
              const convUnlocked = canAccessConversation(user || null, item.id);
              const showBlur = !hasMessagingAccess && !convUnlocked && !isNew;
              if (showBlur) {
                return (
                  <View style={styles.blurredPreviewContainer}>
                    <Text style={[styles.convPreview, styles.blurredPreviewText]} numberOfLines={1}>
                      {item.lastMessage || 'Message content hidden'}
                    </Text>
                    <View style={styles.blurPreviewOverlay} />
                  </View>
                );
              }
              return (
                <Text
                  style={[styles.convPreview, isUnmatched && styles.convPreviewMuted]}
                  numberOfLines={1}
                >
                  {isNew ? 'You matched! Say hello' : item.lastMessage}
                </Text>
              );
            })()}
            {hasUnread && !isUnmatched ? (
              <View style={styles.unreadBadge}>
                <Text style={styles.unreadBadgeText}>{item.unread}</Text>
              </View>
            ) : null}
          </View>
          {canSeeOnlineStatus() && !isGroupRow && isUserOnline(item.participant.id) && !isUnmatched ? (
            <Text style={{ fontSize: 14, color: '#22C55E', marginTop: 2 }}>Online</Text>
          ) : null}

          {isUnmatched ? (
            <View style={styles.convTagRow}>
              <View style={styles.coldTag}>
                <Feather name="send" size={9} color={theme.textFaint} />
                <Text style={styles.coldTagText}>Direct</Text>
              </View>
            </View>
          ) : (
            <View style={styles.convTagRow}>
              {compatibility !== null ? (
                <View style={styles.matchTag}>
                  <Feather name="heart" size={9} color={palette.coral} />
                  <Text style={styles.matchTagText}>{compatibility}% match</Text>
                </View>
              ) : null}
              {convMatchType === 'super_interest' ? (
                <View style={[styles.matchTag, { backgroundColor: 'rgba(255,215,0,0.12)' }]}>
                  <Feather name="zap" size={9} color="#FFD700" />
                  <Text style={[styles.matchTagText, { color: '#FFD700' }]}>Super message</Text>
                </View>
              ) : null}
            </View>
          )}

          {isNew && !isUnmatched ? (
            <View style={styles.iceRow}>
              {ICE_BREAKERS.map((ib, i) => (
                <Pressable
                  key={i}
                  style={styles.iceChip}
                  onPress={() => sendIceBreaker(item, ib.text)}
                >
                  <Feather name={ib.icon} size={12} color={theme.textFaint} />
                  <Text style={styles.iceChipText}>{ib.text}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      </Pressable>
    );
  };

  const navigateToInquiryChat = (group: Group) => {
    navigation.navigate('Chat', {
      conversationId: `inquiry_${group.id}`,
      inquiryGroup: group,
    });
  };

  const renderInquiryItem = (group: any) => {
    const photo = group.listingPhoto || group.listing?.photos?.[0];
    const count = group.memberCount || (Array.isArray(group.members) ? group.members.length : 0);
    return (
      <Pressable
        key={group.id}
        style={styles.inquiryItem}
        onPress={() => navigateToInquiryChat(group)}
      >
        {photo ? (
          <Image source={{ uri: photo }} style={styles.inquiryThumb} />
        ) : (
          <View style={styles.inquiryIconWrap}>
            <Feather name="home" size={18} color={palette.coral} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 14, fontWeight: '600', color: theme.text }} numberOfLines={1}>
            {group.addressRevealed
              ? (group.name || group.listingAddress || 'Listing Inquiry')
              : (group.listingAddress?.split(',').slice(-2).join(',').trim() || group.name || 'Listing Inquiry')}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}>
            <Feather
              name={group.addressRevealed ? 'unlock' : 'lock'}
              size={9}
              color={group.addressRevealed ? palette.coral : theme.textFaint}
              style={{ marginRight: 4 }}
            />
            <Text style={{ fontSize: 14, color: theme.textMuted }} numberOfLines={1}>
              {group.addressRevealed
                ? (group.listingAddress || 'No address')
                : (group.listingAddress?.split(',').slice(-2).join(',').trim() || 'No address')}
            </Text>
          </View>
        </View>
        {group.inquiryStatus === 'accepted' ? (
          <View style={[styles.inquiryStatusPill, { backgroundColor: 'rgba(255,107,91,0.15)' }]}>
            <Text style={{ fontSize: 14, color: palette.coral, fontWeight: '600' }}>Accepted</Text>
          </View>
        ) : group.inquiryStatus === 'declined' ? (
          <View style={[styles.inquiryStatusPill, { backgroundColor: 'rgba(239,68,68,0.15)' }]}>
            <Text style={{ fontSize: 14, color: '#ef4444', fontWeight: '600' }}>Declined</Text>
          </View>
        ) : (
          <View style={styles.inquiryMembersBadge}>
            <Feather name="users" size={12} color={theme.textMuted} />
            <Text style={{ fontSize: 14, color: theme.textMuted, marginLeft: 4 }}>
              {count}
            </Text>
          </View>
        )}
        <Feather name="chevron-right" size={16} color={theme.textFaint} style={{ marginLeft: 8 }} />
      </Pressable>
    );
  };

  const handleAIAssistantPress = async () => {
    (navigation as any).navigate('AIMatchAssistant');
  };

  const renderHeader = () => {
    const showAI = chatFilter === 'all';
    const showInquiries = (chatFilter === 'all' || chatFilter === 'groups') && inquiryGroups.length > 0;
    const showMatches = (chatFilter === 'all' || chatFilter === 'people') && !isHostMode && !isPlaceSeeker() && newMatches.length > 0;

    return (
      <View>
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 8 }} testID="messages-segment-bar">
          <Pressable
            onPress={() => setInboxSegment('chats')}
            style={{
              flex: 1, minHeight: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
              backgroundColor: inboxSegment === 'chats' ? '#FF5A4A' : '#FFFFFF',
              borderWidth: 1, borderColor: inboxSegment === 'chats' ? '#FF5A4A' : '#E5E7EB',
            }}
            testID="messages-tab-chats"
          >
            <Text style={{ fontSize: 14, fontWeight: '700', color: '#111111' }}>Chats</Text>
          </Pressable>
          <Pressable
            onPress={() => setInboxSegment('requests')}
            style={{
              flex: 1, minHeight: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6,
              backgroundColor: inboxSegment === 'requests' ? '#FF5A4A' : '#FFFFFF',
              borderWidth: 1, borderColor: inboxSegment === 'requests' ? '#FF5A4A' : '#E5E7EB',
            }}
            testID="messages-tab-requests"
          >
            <Text style={{ fontSize: 14, fontWeight: '700', color: '#111111' }}>Requests</Text>
            {superRequests.length > 0 ? (
              <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: inboxSegment === 'requests' ? '#111111' : '#FFE9E6', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: inboxSegment === 'requests' ? '#FFFFFF' : '#111111' }}>{superRequests.length}</Text>
              </View>
            ) : null}
          </Pressable>
        </View>
        {inboxSegment === 'requests' ? (
          <SuperMessageRequestsPanel
            requests={superRequests}
            undeliveredSent={undeliveredSent}
            loading={superReqLoading}
            onRefresh={() => { void loadSuperRequests(); }}
            onOpenChat={(matchId, senderName) => {
              setInboxSegment('chats');
              try { (navigation as any).navigate('Chat', { matchId, participantName: senderName }); } catch { /* ignore */ }
            }}
          />
        ) : null}
        {inboxSegment === 'chats' && showAI ? (
          <Pressable
            style={styles.aiConvRow}
            onPress={handleAIAssistantPress}
          >
            <LinearGradient colors={['#FFE9E6', '#FFE9E6']} style={[styles.aiConvAvatar, { borderWidth: 1, borderColor: '#FF5A4A' }]}>
              <Feather name="cpu" size={22} color="#C62F28" />
            </LinearGradient>
            <View style={styles.aiConvContent}>
              <View style={styles.convTopRow}>
                <Text style={styles.aiConvName}>Pi Assistant</Text>
              </View>
              <Text style={styles.aiConvSubtitle}>
                {isPlaceSeeker() ? 'Apartment advice, neighborhoods, pricing...' : 'Roommate tips, compatibility, co-living advice...'}
              </Text>
            </View>
            <Feather name="chevron-right" size={18} color={theme.textSecondary} />
          </Pressable>
        ) : null}

        {supportThread && (chatFilter === 'all' || chatFilter === 'direct') ? (
          <Pressable
            style={styles.aiConvRow}
            onPress={() => {
              navigation.navigate('Chat', {
                conversationId: `conv_${supportThread.id}`,
                matchId: supportThread.id,
                otherUser: { id: SUPPORT_USER_ID, name: 'Rhome Support', photos: [] },
                isSupportChat: true,
              } as any);
            }}
          >
            <View style={[styles.aiConvAvatar, { backgroundColor: '#3ECF8E' }]}>
              <Feather name="headphones" size={20} color={theme.text} />
            </View>
            <View style={styles.aiConvContent}>
              <View style={styles.convTopRow}>
                <Text style={styles.aiConvName}>Rhome Support</Text>
                {(supportThread.unread || 0) > 0 ? (
                  <View style={{ backgroundColor: palette.coral, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1, marginLeft: 6 }}>
                    <Text style={{ color: '#111111', fontSize: 14, fontWeight: '700' }}>{supportThread.unread}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.aiConvSubtitle} numberOfLines={1}>
                {supportThread.lastMessage || 'Tap to continue your conversation'}
              </Text>
            </View>
            <Feather name="chevron-right" size={18} color={theme.textSecondary} />
          </Pressable>
        ) : null}

        {showInquiries ? (
          <>
            <View style={styles.sectionLabelWrap}>
              <Text style={styles.sectionLabelText}>YOUR GROUPS</Text>
            </View>
            {inquiryGroups.map(g => renderInquiryItem(g))}
          </>
        ) : null}
        {showMatches ? (
          <>
            <View style={styles.sectionLabelWrap}>
              <Text style={styles.sectionLabelText}>NEW MATCHES</Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.matchesRow}
            >
              {newMatches.map((m, i) => renderMatchBubble(m, i))}
            </ScrollView>
          </>
        ) : null}
        <View style={styles.sectionLabelWrap}>
          <Text style={styles.sectionLabelText}>CONVERSATIONS</Text>
        </View>
      </View>
    );
  };

  const renderFooterNudge = () => {
    if (conversations.length === 0 || newMatches.length === 0) return null;
    const unmessaged = newMatches.filter(m => {
      const conv = conversations.find(c => c.participant.id === m.profile.id);
      return conv && isNewMatch(conv);
    });
    if (unmessaged.length === 0) return null;

    return (
      <View style={styles.nudgeContainer}>
        <View style={styles.nudgeIcon}>
          <Feather name="message-square" size={26} color={palette.coral} />
        </View>
        <Text style={styles.nudgeTitle}>Keep the momentum going</Text>
        <Text style={styles.nudgeSubtitle}>
          You have {unmessaged.length} new match{unmessaged.length !== 1 ? 'es' : ''} waiting.{'\n'}Don't let them go cold!
        </Text>
      </View>
    );
  };

  const renderEmptyState = () => (
    <View style={styles.chatEmptyWrap}>
      <View style={styles.chatEmptyIcon}>
        <Feather name="message-circle" size={30} color="rgba(255,107,91,0.5)" />
      </View>
      <Text style={styles.chatEmptyTitle}>{loadError ? 'Unable to load messages' : 'No conversations yet'}</Text>
      <Text style={styles.chatEmptySubtitle}>
        {loadError
          ? loadError
          : chatFilter === 'people'
          ? 'Match with someone to start chatting'
          : chatFilter === 'direct'
          ? 'No listing conversations yet'
          : chatFilter === 'groups'
          ? 'Join or create a group to start a group chat'
          : isHostMode
          ? "Accept renters' inquiries to start a conversation"
          : 'Message a host for free or match with a roommate to start chatting.'}
      </Text>
      <Pressable style={styles.chatEmptyCta} onPress={() => (navigation as any).navigate('Explore')}>
        <Text style={styles.chatEmptyCtaText}>Browse Listings</Text>
        <Feather name="arrow-right" size={14} color={palette.coral} />
      </Pressable>
    </View>
  );

  const handleSearchToggle = () => {
    setIsSearchVisible(!isSearchVisible);
    if (isSearchVisible) {
      setSearchQuery('');
      setMessageResults([]);
      setGroupMessageResults([]);
    }
  };

  const handleSearchChange = (text: string) => {
    setSearchQuery(text);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    if (text.length < 2) {
      setMessageResults([]);
      setGroupMessageResults([]);
      setIsSearching(false);
      return;
    }
    setIsSearching(true);
    searchTimeoutRef.current = setTimeout(async () => {
      try {
        const [directResults, groupResults] = await Promise.all([
          searchMessages(user!.id, text),
          searchGroupMessages(user!.id, text),
        ]);
        setMessageResults(directResults);
        setGroupMessageResults(groupResults);
      } catch (err) {
        console.warn('Message search error:', err);
      } finally {
        setIsSearching(false);
      }
    }, 500);
  };

  const handleCompose = () => {
    if (newMatches.length > 0) {
      const firstMatch = newMatches[0];
      navigateToMatchChat(firstMatch.profile, firstMatch.match);
    } else {
      alert({ title: 'No New Matches', message: 'Match with roommates on the Match tab to start a new conversation.', variant: 'info' });
    }
  };

  const DIVIDER_ITEM = { id: '__cold_divider__', __isDivider: true } as any;

  const filteredConversations = (() => {
    let convs = isHostMode
      ? filterHostMessages(
          conversations.map((c: any) => ({
            ...c,
            isGroup: typeof c.id === 'string' && c.id.startsWith('group-'),
            isInquiryThread: c.isInquiryThread || c.matchType === 'inquiry' || c.matchType === 'cold' || Boolean(c.listingId),
          })),
          hostMsgFilter
        )
      : conversations;
    if (searchQuery.trim()) {
      convs = convs.filter(c =>
        c.participant.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (c.lastMessage && c.lastMessage.toLowerCase().includes(searchQuery.toLowerCase()))
      );
    }

    if (chatFilter === 'people') {
      const peopleConvs = convs.filter(c => getConvType(c) === 'people');
      const matched = peopleConvs.filter(c => c.matchType !== 'cold');
      const cold = peopleConvs.filter(c => c.matchType === 'cold');
      if (matched.length > 0 && cold.length > 0) {
        return [...matched, DIVIDER_ITEM, ...cold];
      }
      return peopleConvs;
    }

    if (chatFilter !== 'all') {
      convs = convs.filter(c => getConvType(c) === chatFilter);
    }
    return convs;
  })();

  const placeSeekerMode = isPlaceSeeker();
  const FILTER_TABS: { key: ChatFilterKey; label: string; count: number }[] = [
    { key: 'all',    label: 'All',     count: totalUnread },
    ...(!placeSeekerMode ? [{ key: 'people' as ChatFilterKey, label: 'People', count: peopleUnread }] : []),
    { key: 'direct', label: 'Direct',  count: directUnread },
    { key: 'groups', label: 'Groups',  count: groupUnread },
  ];

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader
        title={isHostMode ? 'Renter Chats' : 'Messages'}
        role={isHostMode ? 'host' : 'renter'}
        hideSeparator
        rightActions={
          <>
            <View ref={messagesTour.setRef('search')} collapsable={false}>
              <HeaderIconButton
                icon={isSearchVisible ? 'x' : 'search'}
                onPress={handleSearchToggle}
              />
            </View>
            {!isHostMode && isWholeRenterProfile((user as any)?.profileData) ? (
              <HeaderIconButton
                icon="home"
                onPress={() => (navigation as any).navigate('MyApartments')}
              />
            ) : null}
            {!isHostMode ? (
              <HeaderIconButton
                icon="edit-2"
                onPress={handleCompose}
              />
            ) : null}
          </>
        }
      />

      {isHostMode ? (
        <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, backgroundColor: HOST_D3.canvas }} testID="host-messages-header-d3">
          <Text style={{ fontSize: 28, fontWeight: '800', color: HOST_D3.ink, marginBottom: 10 }} accessibilityRole="header">Messages</Text>
          <View style={{ flexDirection: 'row', gap: 6 }} accessibilityRole="tablist" accessibilityLabel="Message filters" testID="host-messages-filters">
            {([
              { key: 'all', label: 'All' },
              { key: 'inquiries', label: 'Inquiries' },
              { key: 'matches', label: 'Matches' },
              { key: 'groups', label: 'Groups' },
            ] as const).map((item) => {
              const on = hostMsgFilter === item.key;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => setHostMsgFilter(item.key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  testID={'host-messages-filter-' + item.key}
                  style={{
                    flex: 1,
                    minHeight: 40,
                    borderRadius: 999,
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingHorizontal: 6,
                    backgroundColor: on ? HOST_D3.coral : HOST_D3.card,
                    borderWidth: 1,
                    borderColor: on ? HOST_D3.coral : HOST_D3.border,
                  }}
                >
                  <Text style={{ fontSize: 14, fontWeight: on ? '800' : '600', color: on ? HOST_D3.inkOnCoral : HOST_D3.secondary }} numberOfLines={1}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      {isSearchVisible ? (
        <Animated.View style={msgCollapsibleStyle}>
          <View style={styles.searchBarContainer}>
            <Feather name="search" size={14} color={theme.textFaint} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search conversations..."
              placeholderTextColor={theme.textFaint}
              value={searchQuery}
              onChangeText={handleSearchChange}
              autoFocus
            />
            {searchQuery.length > 0 ? (
              <Pressable onPress={() => handleSearchChange('')} hitSlop={8}>
                <Feather name="x-circle" size={14} color={theme.textFaint} />
              </Pressable>
            ) : null}
          </View>
        </Animated.View>
      ) : null}

      {/* CTO-63: one inbox. The All/People/Direct/Groups tabs are gone (Groups never matched anything); rows carry a tag and search stays. */}

      {searchQuery.length >= 2 ? (
        <ScrollView style={styles.searchResults} contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}>
          {isSearching ? (
            <View style={styles.searchLoading}>
              <ActivityIndicator size="small" color={palette.coral} />
              <Text style={styles.searchLoadingText}>Searching messages...</Text>
            </View>
          ) : (
            <>
              {messageResults.length > 0 ? (
                <View>
                  <Text style={styles.searchSectionTitle}>Messages</Text>
                  {messageResults.map((result) => (
                    <Pressable
                      key={result.messageId}
                      style={styles.searchResultItem}
                      onPress={() => {
                        const convId = `conv_${result.matchId}`;
                        navigation.navigate('Chat', {
                          conversationId: convId,
                          matchId: result.matchId,
                        } as any);
                      }}
                    >
                      <View>
                        {result.senderPhoto ? (
                          <Image source={{ uri: result.senderPhoto }} style={styles.searchAvatar} />
                        ) : (
                          <View style={styles.searchAvatarFallback}>
                            <Text style={styles.searchAvatarText}>
                              {result.senderName.charAt(0).toUpperCase()}
                            </Text>
                          </View>
                        )}
                      </View>
                      <View style={styles.searchResultContent}>
                        <Text style={styles.searchResultName}>
                          {result.isMine ? 'You' : result.senderName}
                        </Text>
                        <Text style={styles.searchResultMessage} numberOfLines={2}>
                          {highlightSearchText(result.content, searchQuery)}
                        </Text>
                        <Text style={styles.searchResultDate}>
                          {new Date(result.createdAt).toLocaleDateString()}
                        </Text>
                      </View>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              {groupMessageResults.length > 0 ? (
                <View>
                  <Text style={styles.searchSectionTitle}>Group Messages</Text>
                  {groupMessageResults.map((result) => (
                    <Pressable
                      key={result.messageId}
                      style={styles.searchResultItem}
                      onPress={() => {
                        navigation.navigate('Chat', {
                          conversationId: `inquiry_${result.groupId}`,
                          inquiryGroup: { id: result.groupId, name: result.groupName },
                        } as any);
                      }}
                    >
                      <View style={[styles.searchAvatarFallback, { backgroundColor: '#FFE9E6' }]}>
                        <Feather name="users" size={16} color="#C62F28" />
                      </View>
                      <View style={styles.searchResultContent}>
                        <Text style={styles.searchResultName}>{result.groupName}</Text>
                        <Text style={styles.searchResultMessage} numberOfLines={2}>
                          {highlightSearchText(result.content, searchQuery)}
                        </Text>
                        <Text style={styles.searchResultDate}>
                          {new Date(result.createdAt).toLocaleDateString()}
                        </Text>
                      </View>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              {messageResults.length === 0 && groupMessageResults.length === 0 ? (
                <View style={styles.noSearchResults}>
                  <Feather name="search" size={32} color={theme.textSecondary} />
                  <Text style={styles.noSearchText}>No messages found for "{searchQuery}"</Text>
                </View>
              ) : null}
            </>
          )}
        </ScrollView>
      ) : (
        <AnimatedFlatList
          data={filteredConversations}
          renderItem={renderConversation}
          keyExtractor={(item: any) => item.__isDivider ? '__cold_divider__' : item.id}
          ListHeaderComponent={!isSearchVisible ? renderHeader : null}
          ListFooterComponent={!isSearchVisible ? renderFooterNudge : null}
          ListEmptyComponent={!isLoading ? renderEmptyState : null}
          contentContainerStyle={[
            styles.list,
            { paddingBottom: insets.bottom + 100, flexGrow: filteredConversations.length === 0 ? 1 : undefined },
          ]}
          showsVerticalScrollIndicator={false}
          onScroll={msgScrollHandler}
          scrollEventThrottle={16}
        />
      )}

      <CoachMarkOverlay
        steps={messagesTour.tourSteps}
        visible={messagesTour.showTour && conversations.length > 0}
        onComplete={messagesTour.completeTour}
      />
    </View>
    </KeyboardAvoidingView>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
  },
  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  chatHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  chatHeaderTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: theme.text,
    letterSpacing: -0.5,
  },
  chatHeaderBadge: {
    backgroundColor: palette.coral,
    borderRadius: 12,
    minWidth: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 7,
  },
  chatHeaderBadgeText: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.text,
  },
  chatHeaderActions: {
    flexDirection: 'row',
    gap: 8,
  },
  chatHeaderBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: theme.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.borderSubtle,
    borderRadius: 12,
    marginHorizontal: 20,
    marginBottom: 10,
    paddingHorizontal: 12,
    height: 40,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    color: theme.text,
    fontSize: 14,
    height: 40,
  },
  chatFilterWrap: {
    paddingBottom: 8,
  },
  chatFilterScroll: {
    paddingHorizontal: 20,
    paddingVertical: 4,
    gap: 8,
    flexDirection: 'row',
  },
  chatFilterTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: theme.surface2,
    borderWidth: 1,
    borderColor: theme.surface2,
  },
  chatFilterTabActive: {
    backgroundColor: palette.coral,
    borderColor: 'transparent',
  },
  chatFilterText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textFaint,
  },
  chatFilterTextActive: {
    color: '#111111',
    fontWeight: '700',
  },
  chatFilterBadge: {
    backgroundColor: theme.surface3,
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 1,
    minWidth: 20,
    alignItems: 'center',
  },
  chatFilterBadgeActive: {
    backgroundColor: theme.surface3,
  },
  chatFilterBadgeText: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.textMuted,
  },
  chatFilterBadgeTextActive: {
    color: theme.text,
  },
  aiConvRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    gap: 14,
    borderBottomWidth: 1,
    borderBottomColor: theme.borderFaint,
  },
  aiConvAvatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  aiConvContent: {
    flex: 1,
    gap: 4,
  },
  aiConvName: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
  },
  aiConvSubtitle: {
    fontSize: 14,
    color: theme.textFaint,
  },
  proBadge: {
    backgroundColor: 'rgba(255,176,0,0.2)',
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: 'rgba(255,176,0,0.35)',
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 3,
  },
  lockedBadge: {
    backgroundColor: 'rgba(255,176,0,0.1)',
    borderColor: 'rgba(255,176,0,0.25)',
  },
  proBadgeText: {
    fontSize: 14,
    fontWeight: '800',
    color: palette.amber,
    letterSpacing: 0.5,
  },
  sectionLabelWrap: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 8,
  },
  sectionLabelText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.textSecondary,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  matchesRow: {
    paddingHorizontal: 22,
    paddingBottom: 18,
    gap: 14,
  },
  matchBubble: {
    alignItems: 'center',
    gap: 6,
  },
  matchAvatarWrap: {
    position: 'relative',
  },
  matchAvatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderColor: theme.background,
  },
  matchAvatarNewRing: {
    borderWidth: 0,
    shadowColor: palette.coral,
    shadowOpacity: 0.6,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 0 },
    elevation: 2,
  },
  matchAvatarText: {
    fontSize: 20,
    fontWeight: '800',
    color: theme.text,
  },
  matchScoreDot: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    backgroundColor: palette.coral,
    borderWidth: 2,
    borderColor: theme.background,
    borderRadius: 10,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  matchScoreText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111111',
  },
  matchName: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textMuted,
    textAlign: 'center',
    maxWidth: 58,
  },
  list: {
    paddingHorizontal: 0,
  },
  convRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    paddingVertical: 14,
    gap: 14,
    borderBottomWidth: 1,
    borderBottomColor: theme.borderFaint,
  },
  convRowUnmatched: {
    opacity: 0.55,
  },
  convAvatarWrap: {
    position: 'relative',
    flexShrink: 0,
  },
  convAvatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  convAvatarLetter: {
    fontSize: 22,
    fontWeight: '700',
    color: theme.text,
  },
  onlineDot: {
    position: 'absolute',
    bottom: 1,
    right: 1,
    width: 13,
    height: 13,
    borderRadius: 7,
    backgroundColor: '#2ecc71',
    borderWidth: 2,
    borderColor: theme.background,
  },
  convContent: {
    flex: 1,
    gap: 4,
  },
  convTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  convName: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
    flex: 1,
    marginRight: 8,
  },
  convNameMuted: {
    color: theme.textFaint,
  },
  convTime: {
    fontSize: 14,
    color: theme.textFaint,
    fontWeight: '500',
    flexShrink: 0,
  },
  convTimeUnread: {
    color: palette.coral,
    fontWeight: '700',
  },
  convMidRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  convPreview: {
    fontSize: 14,
    color: theme.textFaint,
    flex: 1,
    marginRight: 8,
  },
  convPreviewMuted: {
    color: theme.textSecondary,
    fontStyle: 'italic',
  },
  unreadBadge: {
    backgroundColor: palette.coral,
    borderRadius: 12,
    minWidth: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    flexShrink: 0,
  },
  unreadBadgeText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#111111',
  },
  convTagRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 2,
  },
  matchTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,107,91,0.1)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  matchTagText: {
    fontSize: 14,
    fontWeight: '700',
    color: palette.coral,
  },
  directTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.surface2,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  directTagText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textFaint,
  },
  iceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 5,
  },
  iceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.surface2,
    borderWidth: 1,
    borderColor: theme.borderSubtle,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  iceChipText: {
    fontSize: 14,
    fontWeight: '500',
    color: theme.textFaint,
  },
  nudgeContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 40,
    paddingHorizontal: 32,
  },
  nudgeIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: 'rgba(255,107,91,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  nudgeTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.textMuted,
  },
  nudgeSubtitle: {
    fontSize: 14,
    color: theme.textSecondary,
    lineHeight: 18,
    textAlign: 'center',
  },
  chatEmptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
    paddingTop: 60,
  },
  chatEmptyIcon: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: 'rgba(255,107,91,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  chatEmptyTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: theme.text,
    marginBottom: 10,
    letterSpacing: -0.3,
  },
  chatEmptySubtitle: {
    fontSize: 14,
    color: theme.textFaint,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24,
  },
  chatEmptyCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: 'rgba(255,107,91,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.25)',
    borderRadius: 14,
  },
  chatEmptyCtaText: {
    fontSize: 14,
    fontWeight: '700',
    color: palette.coral,
  },
  inquiryItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingVertical: 12,
  },
  inquiryThumb: {
    width: 44,
    height: 44,
    borderRadius: 12,
    marginRight: 12,
  },
  inquiryIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(255,107,91,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  inquiryStatusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  inquiryMembersBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: theme.surface2,
  },
  inquiryConvRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.surface2,
    gap: 12,
  },
  inquiryConvThumb: {
    width: 52,
    height: 52,
    borderRadius: 10,
  },
  inquiryConvInfo: {
    flex: 1,
    gap: 3,
  },
  inquiryConvTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  inquiryConvTitle: {
    color: theme.text,
    fontWeight: '600',
    fontSize: 14,
    flex: 1,
  },
  inquiryStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 20,
    borderWidth: 1,
    gap: 4,
  },
  inquiryStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  inquiryStatusLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  inquiryConvPrice: {
    color: theme.textFaint,
    fontSize: 14,
  },
  inquiryConvLastMsg: {
    color: theme.textMuted,
    fontSize: 14,
  },
  superInterestRow: {
    backgroundColor: 'rgba(255,215,0,0.04)',
    borderBottomColor: 'rgba(255,215,0,0.1)',
  },
  superInterestAccent: {
    width: 3,
    height: '80%' as any,
    backgroundColor: '#FFD700',
    borderRadius: 2,
    marginRight: 4,
  },
  superInterestConvBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,215,0,0.15)',
    borderRadius: 20,
    paddingHorizontal: 7,
    paddingVertical: 3,
    gap: 3,
  },
  superInterestConvBadgeText: {
    color: '#FFD700',
    fontSize: 14,
    fontWeight: '700',
  },
  coldTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.surface2,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  coldTagText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textFaint,
  },
  coldDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  coldDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: theme.borderSubtle,
  },
  coldDividerLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.textSecondary,
    letterSpacing: 0.8,
  },
  blurredPreviewContainer: {
    position: 'relative' as const,
    overflow: 'hidden' as const,
    height: 18,
    flex: 1,
  },
  blurredPreviewText: {
    opacity: 0.3,
  },
  blurPreviewOverlay: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  searchResults: {
    flex: 1,
    paddingHorizontal: 16,
  },
  searchLoading: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 8,
    paddingVertical: 40,
  },
  searchLoadingText: {
    fontSize: 14,
    color: theme.textFaint,
  },
  searchSectionTitle: {
    fontSize: 14,
    fontWeight: '700' as const,
    color: theme.textFaint,
    textTransform: 'uppercase' as const,
    letterSpacing: 1,
    marginTop: 16,
    marginBottom: 8,
  },
  searchResultItem: {
    flexDirection: 'row' as const,
    alignItems: 'flex-start' as const,
    paddingVertical: 12,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.surface1,
  },
  searchAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  searchAvatarFallback: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,107,91,0.15)',
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  searchAvatarText: {
    fontSize: 16,
    fontWeight: '700' as const,
    color: palette.coral,
  },
  searchResultContent: {
    flex: 1,
    gap: 2,
  },
  searchResultName: {
    fontSize: 14,
    fontWeight: '600' as const,
    color: theme.text,
  },
  searchResultMessage: {
    fontSize: 14,
    color: theme.textMuted,
    lineHeight: 18,
  },
  searchResultDate: {
    fontSize: 14,
    color: theme.textSecondary,
    marginTop: 2,
  },
  noSearchResults: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingVertical: 60,
    gap: 12,
  },
  noSearchText: {
    fontSize: 14,
    color: theme.textFaint,
  },
});
