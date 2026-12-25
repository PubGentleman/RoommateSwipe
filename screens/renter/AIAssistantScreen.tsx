import React, { useState, useRef, useEffect, useMemo } from 'react';
import { View, Text, StyleSheet, Pressable, TextInput, FlatList, KeyboardAvoidingView, Platform } from 'react-native';
import { Feather } from '../../components/VectorIcons';
import WebAIAssistantScreen from '../web/WebAIAssistantScreen';
import { useAuth } from '../../contexts/AuthContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { sendAIMessage, createSessionId } from '../../utils/aiService';
import { useNotificationContext } from '../../contexts/NotificationContext';
import { StorageService } from '../../utils/storage';
import { analyzePrice, isPriceQuestion } from '../../utils/priceAnalysis';
import { getAreaDemand } from '../../utils/demandIntelligence';
import { useRoute } from '@react-navigation/native';
import { useTheme } from '@/hooks/useTheme';
import { withRenterGate } from '../../components/renterPaywall/RenterGate';

type PiMode = 'general' | 'listing_advisor' | 'price_analysis' | 'photo_analysis' | 'compatibility';

type AIMessage = {
  id: string;
  text: string;
  isUser: boolean;
  timestamp: Date;
  suggestions?: string[];
  isWelcome?: boolean;
  isLimitMessage?: boolean;
};

type ListingContext = {
  listingId?: string;
  title?: string;
  price?: number;
  location?: string;
  zipCode?: string;
  city?: string;
  bedrooms?: number;
  bathrooms?: number;
  amenities?: string[];
  description?: string;
  hostName?: string;
};

type AIAssistantScreenProps = {
  navigation: any;
};

const QUICK_ACTIONS_ROOMMATE = [
  { icon: 'search' as const, label: 'Find my best\nmatches today', action: 'best_matches' },
  { icon: 'trending-up' as const, label: 'Improve my\nprofile', action: 'improve_profile' },
  { icon: 'map-pin' as const, label: 'Best neighborhoods\nfor my budget', action: 'neighborhoods' },
  { icon: 'calendar' as const, label: 'Plan my\nmove-in timeline', action: 'timeline' },
];

const QUICK_ACTIONS_PLACE = [
  { icon: 'search' as const, label: 'What to look for\nin an apartment', action: 'apartment_tips' },
  { icon: 'dollar-sign' as const, label: 'How to\nnegotiate rent', action: 'negotiate' },
  { icon: 'map-pin' as const, label: 'Best neighborhoods\nfor my budget', action: 'neighborhoods' },
  { icon: 'calendar' as const, label: 'Plan my\nmove-in timeline', action: 'timeline' },
];

const QUICK_ACTION_PROMPTS: Record<string, string> = {
  best_matches: 'Based on my profile, who should I be swiping right on today and why?',
  improve_profile: 'What changes to my profile would get me the most matches?',
  neighborhoods: 'What neighborhoods fit my budget and lifestyle best?',
  timeline: 'Help me plan a realistic move-in timeline based on when I need to be moved in.',
  apartment_tips: 'What should I look for when touring an apartment? Any red flags?',
  negotiate: 'How do I negotiate rent with a landlord? What leverage do I have?',
};

function getSuggestedQuestions(piMode: PiMode, placeSeekerFlag: boolean, listingContext: ListingContext | null): string[] {
  if (piMode === 'listing_advisor' && listingContext) {
    return [
      "Is this a good price for this area?",
      "Tell me about this neighborhood",
      "How competitive is this area?",
      "What should I ask the host?",
    ];
  }
  if (piMode === 'listing_advisor') {
    return [
      "Where's demand lowest right now?",
      "What should I look for in an apartment?",
      "How do I negotiate rent?",
      "What red flags should I watch for?",
    ];
  }
  if (piMode === 'compatibility') {
    return [
      "Are we a good match?",
      "What do we have in common?",
      "What might cause friction?",
      "Tips for our living situation?",
    ];
  }
  return placeSeekerFlag
    ? [
        "How do I write a strong rental application?",
        "What's a fair security deposit?",
        "Should I get renter's insurance?",
        "Tips for apartment tours?",
      ]
    : [
        "How do I write a good roommate profile?",
        "What questions should I ask potential roommates?",
        "How do we split expenses fairly?",
        "Tips for co-living agreements?",
      ];
}

const PROFILE_FIELDS = [
  'sleep_schedule', 'cleanliness', 'smoking', 'pets',
  'move_in_date', 'budget_max', 'preferred_trains', 'apartment_prefs_complete',
] as const;

function calculateProfileCompletion(profileData: any): number {
  if (!profileData) return 0;
  const fields = [
    profileData.sleep_schedule,
    profileData.cleanliness,
    profileData.smoking,
    profileData.pets,
    profileData.move_in_date,
    profileData.budget_max,
    profileData.preferred_trains?.length > 0,
    profileData.apartment_prefs_complete,
  ];
  const filled = fields.filter(Boolean).length;
  return Math.round((filled / fields.length) * 100);
}

function getPiIntro(piMode: PiMode, placeSeekerFlag: boolean, listingContext: ListingContext | null, profileContext: any): string {
  switch (piMode) {
    case 'listing_advisor':
      return listingContext?.title
        ? `Hi! I'm Pi, your apartment search assistant. I can see you're looking at "${listingContext.title}" \u2014 ask me anything about this listing, the neighborhood, or whether the price is fair for this area.`
        : "Hi! I'm Pi, your apartment search assistant. Ask me about any listing you're viewing \u2014 pricing, neighborhoods, commute times, or whether a place is right for you.";
    case 'compatibility':
      return profileContext?.name
        ? `Hi! I'm Pi. Let me analyze your compatibility with ${profileContext.name} and help you decide if you'd be a good roommate match.`
        : "Hi! I'm Pi, your roommate matching assistant. I can help you understand compatibility scores, improve your profile, and find your ideal roommate.";
    case 'general':
    default:
      return placeSeekerFlag
        ? "Hi! I'm Pi. Ask me anything about apartment hunting \u2014 what to look for, questions to ask landlords, lease tips, and more."
        : "Hi! I'm Pi. Ask me anything about finding a roommate \u2014 what to look for, how to screen potential matches, co-living tips, and more.";
  }
}

function getPiTitle(piMode: PiMode): string {
  switch (piMode) {
    case 'listing_advisor': return 'Pi Apartment Advisor';
    case 'compatibility': return 'Pi Compatibility';
    case 'general':
    default: return 'Pi Assistant';
  }
}

const AIAssistantScreenInner = ({ navigation }: AIAssistantScreenProps) => {
  if (Platform.OS === 'web') return <WebAIAssistantScreen />;
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const { user, isPlaceSeeker, canAskPi, incrementPiUsage, isBasicUser } = useAuth();
  const insets = useSafeAreaInsets();
  const route = useRoute();
  const params = (route.params || {}) as { listingContext?: ListingContext; profileContext?: any; mode?: PiMode };

  const listingContext = params.listingContext || null;
  const profileContext = params.profileContext || null;

  const piMode: PiMode = useMemo(() => {
    if (params.mode) return params.mode;
    if (listingContext && isPlaceSeeker()) return 'listing_advisor';
    if (isPlaceSeeker()) return 'listing_advisor';
    if (profileContext) return 'compatibility';
    return 'general';
  }, []);

  const placeSeekerFlag = isPlaceSeeker();
  const quickActions = placeSeekerFlag ? QUICK_ACTIONS_PLACE : QUICK_ACTIONS_ROOMMATE;

  const [messages, setMessages] = useState<AIMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [limitWarning, setLimitWarning] = useState<string | null>(null);
  const [profileCompletion, setProfileCompletion] = useState<number | null>(null);
  const flatListRef = useRef<FlatList>(null);
  const sessionId = useRef(createSessionId());
  const prevCompletion = useRef<number>(0);
  const { showToast } = useNotificationContext();

  const piAccess = canAskPi(piMode);
  const showRemainingCounter = piMode !== 'general' && isBasicUser() && piAccess.limit !== Infinity;

  const checkProfileCompletion = async () => {
    if (!user) return 0;
    try {
      const profiles = await StorageService.getRoommateProfiles();
      const myProfile = profiles.find(p => p.id === user.id);
      const profileData = myProfile?.profileData ?? myProfile?.preferences ?? {};
      const lifestyle = myProfile?.lifestyle ?? {};
      const combined = {
        sleep_schedule: lifestyle.workSchedule ?? profileData.sleep_schedule,
        cleanliness: lifestyle.cleanliness ?? profileData.cleanliness,
        smoking: lifestyle.smoking ?? profileData.smoking,
        pets: lifestyle.pets ?? profileData.pets,
        move_in_date: myProfile?.preferences?.moveInDate ?? profileData.move_in_date,
        budget_max: myProfile?.budget ?? profileData.budget_max,
        preferred_trains: profileData.preferred_trains,
        apartment_prefs_complete: profileData.apartment_prefs_complete,
      };
      const pct = calculateProfileCompletion(combined);
      setProfileCompletion(pct);
      return pct;
    } catch {
      return 0;
    }
  };

  useEffect(() => {
    checkProfileCompletion().then(pct => {
      prevCompletion.current = pct;
      const introText = getPiIntro(piMode, placeSeekerFlag, listingContext, profileContext);
      const suggestedQuestions = getSuggestedQuestions(piMode, placeSeekerFlag, listingContext);
      const welcomeMessage: AIMessage = {
        id: 'welcome',
        text: introText,
        isUser: false,
        timestamp: new Date().toISOString(),
        isWelcome: true,
        suggestions: suggestedQuestions,
      };
      setMessages([welcomeMessage]);
    });
  }, []);

  useEffect(() => {
    if (profileCompletion !== null && profileCompletion > prevCompletion.current) {
      showToast({
        id: `profile_update_${Date.now()}`,
        title: 'Profile Updated',
        body: 'Your profile info was saved from the conversation',
        type: 'system',
      });
      prevCompletion.current = profileCompletion;
    }
  }, [profileCompletion]);

  const handleSend = async (text?: string) => {
    const messageText = text || inputText.trim();
    if (!messageText) return;
    if (!user) return;

    if (piMode !== 'general') {
      const access = canAskPi(piMode);
      if (!access.canAsk) {
        const limitMsg: AIMessage = {
          id: `limit_${Date.now()}`,
          text: access.message || "You've reached your daily limit. Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99.",
          isUser: false,
          timestamp: new Date().toISOString(),
          isLimitMessage: true,
        };
        setMessages(prev => [...prev, limitMsg]);
        setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
        return;
      }
    }

    const userMessage: AIMessage = {
      id: `user_${Date.now()}`,
      text: messageText,
      isUser: true,
      timestamp: new Date().toISOString(),
    };

    setMessages(prev => [...prev, userMessage]);
    setInputText('');
    setIsTyping(true);

    const aiMessageId = `ai_${Date.now()}`;
    const aiMessage: AIMessage = {
      id: aiMessageId,
      text: '',
      isUser: false,
      timestamp: new Date().toISOString(),
    };
    setMessages(prev => [...prev, aiMessage]);

    try {
      let priceAnalysisAddition = '';
      if (piMode === 'listing_advisor' && listingContext && isPriceQuestion(messageText)) {
        try {
          const analysis = await analyzePrice({
            listingPrice: listingContext.price || 0,
            bedrooms: listingContext.bedrooms || 1,
            zipCode: listingContext.zip_code || '',
            city: listingContext.city || '',
          });
          priceAnalysisAddition = `\n\nPRICE ANALYSIS DATA:\n${analysis.summary}\n\nRaw data:\n- Listing price: $${listingContext.price}/month\n- Area median (Rhome): ${analysis.rhomeMedian ? '$' + analysis.rhomeMedian : 'Not enough data'}\n- Comparable listings: ${analysis.rhomeCount}\n- HUD Fair Market Rent: ${analysis.hudFairMarketRent ? '$' + analysis.hudFairMarketRent : 'Not available'}\n- Market position: ${analysis.comparedToMarket}`;
        } catch {
        }
      }

      let demandAddition = '';
      if (piMode === 'listing_advisor') {
        try {
          const city = listingContext?.city || user?.profileData?.preferred_city;
          if (city) {
            const neighborhood = listingContext?.location?.split(',')[0]?.trim();
            const demand = await getAreaDemand(city, neighborhood);
            if (demand) {
              demandAddition = `\n\nMARKET DEMAND DATA:\n${demand.summary}`;
            }
          }
        } catch {
        }
      }

      const contextParts = [messageText];
      if (priceAnalysisAddition || demandAddition) {
        contextParts.push(`[CONTEXT FOR PI: ${priceAnalysisAddition}${demandAddition}]`);
      }
      const contextMessage = contextParts.join('\n\n');

      await sendAIMessage(
        contextMessage,
        sessionId.current,
        (delta: string) => {
          setMessages(prev => prev.map(m =>
            m.id === aiMessageId ? { ...m, text: m.text + delta } : m
          ));
          setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 50);
        },
        (remaining: number, _plan: string) => {
          setIsTyping(false);
          if (remaining <= 3) {
            setLimitWarning(`${remaining} AI message${remaining !== 1 ? 's' : ''} remaining today`);
          }
        },
        listingContext,
      );

      setIsTyping(false);
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);

      if (piMode !== 'general') {
        await incrementPiUsage(piMode as 'listing_advisor' | 'price_analysis' | 'compatibility');
      }

      await checkProfileCompletion();
    } catch {
      setIsTyping(false);
      setMessages(prev => prev.map(m =>
        m.id === aiMessageId
          ? { ...m, text: "I'm having a bit of trouble connecting right now. Try sending your message again in a moment \u2014 I should be back up shortly." }
          : m
      ));
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
    }
  };

  const handleQuickAction = (action: string) => {
    const prompt = QUICK_ACTION_PROMPTS[action];
    if (prompt) {
      handleSend(prompt);
    }
  };

  const renderMessage = ({ item }: { item: AIMessage }) => {
    if (item.isUser) {
      return (
        <View style={styles.messageWrapper}>
          <View style={styles.userBubble}>
            <Text style={styles.userBubbleText}>{item.text}</Text>
          </View>
        </View>
      );
    }

    if (item.isLimitMessage) {
      return (
        <View style={styles.messageWrapper}>
          <View style={styles.messageRow}>
            <LinearGradient colors={['#f59e0b', '#f97316']} style={styles.msgAvatar}>
              <Feather name="lock" size={12} color="#fff" />
            </LinearGradient>
            <View style={[styles.aiBubble, styles.limitBubble]}>
              <Text style={styles.aiBubbleText}>{item.text}</Text>
            </View>
          </View>
        </View>
      );
    }

    return (
      <View style={styles.messageWrapper}>
        <View style={styles.messageRow}>
          <LinearGradient colors={['#ff6b5b', '#ff8c7a']} style={styles.msgAvatar}>
            <Feather name="cpu" size={12} color="#fff" />
          </LinearGradient>
          <View style={styles.aiBubble}>
            <Text style={styles.aiBubbleText}>{item.text}</Text>
          </View>
        </View>

        {item.isWelcome && !listingContext ? (
          <View style={styles.quickActionsWrap}>
            <Text style={styles.quickActionsLabel}>Quick actions</Text>
            <View style={styles.quickActionsGrid}>
              {quickActions.map((qa) => (
                <Pressable
                  key={qa.action}
                  style={styles.quickCard}
                  onPress={() => handleQuickAction(qa.action)}
                >
                  <View style={styles.quickCardIcon}>
                    <Feather name={qa.icon} size={18} color="#ff6b5b" />
                  </View>
                  <Text style={styles.quickCardText}>{qa.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {item.suggestions && item.suggestions.length > 0 && (item.isWelcome && listingContext) ? (
          <View style={styles.suggestionsContainer}>
            {item.suggestions.map((suggestion, index) => (
              <Pressable
                key={index}
                style={styles.suggestionChip}
                onPress={() => handleSend(suggestion)}
              >
                <Text style={styles.suggestionChipText}>{suggestion}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {item.suggestions && item.suggestions.length > 0 && !item.isWelcome ? (
          <View style={styles.suggestionsContainer}>
            {item.suggestions.map((suggestion, index) => (
              <Pressable
                key={index}
                style={styles.suggestionChip}
                onPress={() => handleSend(suggestion)}
              >
                <Text style={styles.suggestionChipText}>{suggestion}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={0}
    >
      <View style={styles.aiHeader}>
        <Pressable onPress={() => navigation.goBack()} style={styles.aiBackBtn}>
          <Feather name="chevron-left" size={26} color="#fff" />
        </Pressable>
        <LinearGradient colors={['#ff6b5b', '#ff8c7a']} style={styles.aiAvatarCircle}>
          <Feather name="cpu" size={18} color="#fff" />
        </LinearGradient>
        <View style={styles.aiTitleWrap}>
          <View style={styles.aiTitleRow}>
            <Text style={styles.aiTitle}>{getPiTitle(piMode)}</Text>
            {piMode !== 'general' ? (
              <View style={styles.premiumBadge}>
                <Feather name="zap" size={9} color="#a855f7" />
                <Text style={styles.premiumBadgeText}>
                  {piMode === 'compatibility' ? 'MATCH' : 'ADVISOR'}
                </Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.aiSubtitle}>Powered by Pi</Text>
        </View>
      </View>

      {showRemainingCounter ? (
        <View style={styles.piLimitContainer}>
          <Feather name="cpu" size={11} color="#ff6b5b" />
          <Text style={styles.piLimitBadge}>
            {canAskPi(piMode).remaining} {piMode === 'compatibility' ? 'matches' : 'questions'} left today
          </Text>
        </View>
      ) : null}

      {profileCompletion !== null && profileCompletion < 100 && piMode === 'general' ? (
        <View style={styles.completionBanner}>
          <View style={styles.completionBarTrack}>
            <View style={[styles.completionBarFill, { width: `${profileCompletion}%` }]} />
          </View>
          <Text style={styles.completionText}>
            Profile {profileCompletion}% complete {profileCompletion < 100 ? '\u2014 chat with me to finish it' : ''}
          </Text>
        </View>
      ) : null}

      {listingContext ? (
        <View style={styles.listingBanner}>
          <Feather name="home" size={14} color="#ff6b5b" />
          <Text style={styles.listingBannerText} numberOfLines={1}>
            {listingContext.title || 'Listing'} {listingContext.price ? `\u2014 $${listingContext.price}/mo` : ''}
          </Text>
        </View>
      ) : null}

      <FlatList
        ref={flatListRef}
        data={messages}
        renderItem={renderMessage}
        keyExtractor={item => item.id}
        contentContainerStyle={styles.messagesList}
        onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      />

      {isTyping ? (
        <View style={styles.typingRow}>
          <LinearGradient colors={['#ff6b5b', '#ff8c7a']} style={styles.msgAvatar}>
            <Feather name="cpu" size={12} color="#fff" />
          </LinearGradient>
          <View style={styles.aiBubble}>
            <Text style={[styles.aiBubbleText, { color: theme.surface3 }]}>Thinking...</Text>
          </View>
        </View>
      ) : null}

      {limitWarning ? (
        <View style={styles.limitWarningBar}>
          <Feather name="alert-circle" size={12} color="#f59e0b" />
          <Text style={styles.limitWarningText}>{limitWarning}</Text>
        </View>
      ) : null}
      <View style={[styles.inputBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={styles.inputWrap}>
          <TextInput
            style={styles.inputField}
            placeholder="Ask me anything..."
            placeholderTextColor={theme.surface3}
            value={inputText}
            onChangeText={setInputText}
            multiline
            maxLength={500}
            returnKeyType="send"
            onSubmitEditing={() => handleSend()}
            blurOnSubmit={false}
          />
        </View>
        <Pressable
          style={[styles.sendBtn, !inputText.trim() && styles.sendBtnDisabled]}
          onPress={() => handleSend()}
          disabled={!inputText.trim() || isTyping}
        >
          <Feather name="send" size={18} color="#fff" />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.background,
  },
  aiHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.borderSubtle,
  },
  aiBackBtn: {
    padding: 4,
  },
  aiAvatarCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiTitleWrap: {
    flex: 1,
    gap: 2,
  },
  aiTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  aiTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: theme.text,
    letterSpacing: -0.3,
  },
  premiumBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(168,85,247,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(168,85,247,0.3)',
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  premiumBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#a855f7',
    letterSpacing: 0.5,
  },
  aiSubtitle: {
    fontSize: 11,
    color: theme.textSecondary,
    fontWeight: '500',
  },
  piLimitContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
    backgroundColor: 'rgba(255,107,91,0.08)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,107,91,0.15)',
  },
  piLimitBadge: {
    fontSize: 12,
    fontWeight: '600',
    color: '#ff6b5b',
  },
  listingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: 'rgba(255,107,91,0.06)',
    borderBottomWidth: 1,
    borderBottomColor: theme.borderFaint,
  },
  listingBannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: theme.textMuted,
  },
  completionBanner: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: theme.card,
  },
  completionBarTrack: {
    height: 4,
    backgroundColor: theme.borderLight,
    borderRadius: 2,
    marginBottom: 4,
    overflow: 'hidden',
  },
  completionBarFill: {
    height: 4,
    backgroundColor: '#ff6b5b',
    borderRadius: 2,
  },
  completionText: {
    color: '#888',
    fontSize: 11,
    textAlign: 'center',
  },
  messagesList: {
    paddingTop: 8,
    paddingBottom: 24,
  },
  messageWrapper: {
    marginBottom: 8,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  msgAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginBottom: 2,
  },
  aiBubble: {
    flex: 1,
    backgroundColor: theme.card,
    borderRadius: 18,
    borderBottomLeftRadius: 4,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: theme.borderSubtle,
  },
  limitBubble: {
    borderColor: 'rgba(245,158,11,0.25)',
    backgroundColor: 'rgba(245,158,11,0.08)',
  },
  aiBubbleText: {
    fontSize: 14,
    color: theme.textSecondary,
    lineHeight: 20,
  },
  userBubble: {
    alignSelf: 'flex-end',
    backgroundColor: '#ff6b5b',
    borderRadius: 18,
    borderBottomRightRadius: 4,
    paddingHorizontal: 16,
    paddingVertical: 12,
    maxWidth: '78%',
    marginRight: 16,
    marginTop: 10,
  },
  userBubbleText: {
    fontSize: 14,
    color: theme.text,
    lineHeight: 20,
  },
  suggestionsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
    marginLeft: 54,
    paddingRight: 16,
  },
  suggestionChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(255,107,91,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.25)',
  },
  suggestionChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#ff6b5b',
  },
  quickActionsWrap: {
    paddingHorizontal: 16,
    paddingTop: 24,
    paddingBottom: 8,
    marginLeft: 38,
  },
  quickActionsLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  quickActionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  quickCard: {
    width: '47%',
    backgroundColor: theme.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.surface2,
    gap: 12,
  },
  quickCardIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255,107,91,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickCardText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.textSecondary,
    lineHeight: 18,
  },
  typingRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: theme.surface2,
    backgroundColor: theme.background,
  },
  inputWrap: {
    flex: 1,
    backgroundColor: theme.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: theme.surface3,
    paddingHorizontal: 16,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: 'center',
  },
  inputField: {
    fontSize: 15,
    color: theme.text,
    maxHeight: 100,
    lineHeight: 20,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#ff6b5b',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  sendBtnDisabled: {
    backgroundColor: 'rgba(255,107,91,0.3)',
  },
  limitWarningBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
    backgroundColor: 'rgba(245,158,11,0.1)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(245,158,11,0.2)',
  },
  limitWarningText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#f59e0b',
  },
});

/** Paid renter plans: 'pi' gate (lock); unchanged while RENTER_PAYWALL_ENABLED is OFF. */
export const AIAssistantScreen = withRenterGate(AIAssistantScreenInner, 'pi', 'lock');
