import { WAVE2_D3 } from '../../theme/wave2D3';
import { Wave2D3Shadow } from '../../components/Wave2D3Card';
import { TransitInputs, useCommuteDraft } from '../../components/TransitInputs';
import { BudgetRangeSlider } from '../../components/BudgetRangeSlider';
import { BUDGET_NO_LIMIT } from '../../utils/money';
import { resetMyTransitCache } from '../../hooks/useMyTransit';
import { resetMyApartmentFitCache } from '../../hooks/useMyApartmentFit';
import { uploadProfilePhoto } from '../../services/profileService';
import { GENDER_PREFERENCES_ENABLED } from '../../constants/featureFlags';
import React, { useState, useEffect, useCallback } from 'react';
import WebProfileQuestionnaireScreen from '../web/WebProfileQuestionnaireScreen';
import WebFirstProfileWizardScreen from '../web/WebFirstProfileWizardScreen';
import { useAuth as useAuthForWebEntry } from '../../contexts/AuthContext';
import { shouldUseFirstProfileWizard } from '../../utils/firstProfileWizard';
import { splitFullName } from '../../utils/signupValidation';

import { palette } from '../../constants/tokens';
function WebProfileEntry() {
  const { user } = useAuthForWebEntry();
  return shouldUseFirstProfileWizard(user) ? <WebFirstProfileWizardScreen /> : user?.role === 'renter' ? <WebProfileQuestionnaireScreen /> : <ProfileQuestionnaireScreenNative />;
}
import {
  View,
  StyleSheet,
  Pressable,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Platform,
  ActivityIndicator,
  KeyboardAvoidingView,
  Keyboard,
  Text,
  Dimensions,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { PrivateImage as Image } from '../../components/PrivateImage';
import { DatePickerModal } from '../../components/DatePickerModal';
import { nextStepAfterProfile } from '../../utils/onboardingGate';
import { formatDate, isAtLeast18, getTierLimit } from '../../utils/dateUtils';
import { InterestCategoryBars } from '../../components/InterestCategoryBars';
import { INTEREST_TAGS, MIN_TAGS } from '../../constants/interestTags';
import { validateInterestTags } from '../../utils/profileReminderUtils';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSpring,
  withRepeat,
  withSequence,
  FadeIn,
  FadeInDown,
  FadeInRight,
  FadeOutLeft,
  FadeInLeft,
  FadeOutRight,
  BounceIn,
  ZoomIn,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText } from '../../components/ThemedText';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { gateGenderPreferenceChange } from '../../utils/genderPreferenceConfirm';
import { genderPreferenceConfirmStore } from '../../utils/genderPreferenceConfirmStore';
import { ProgressBar } from '../../components/questionnaire/ProgressBar';
import { LocationPicker } from '../../components/LocationPicker';
import { getCoordinatesFromNeighborhood } from '../../utils/locationData';
import { BOROUGH_NEIGHBORHOODS } from '../../constants/transitData';
import { updateProfile } from '../../services/profileService';
import WholeApartmentPrefsForm from '../../components/wholeApartment/WholeApartmentPrefsForm';
import { LIGHT as WA_LIGHT, DARK as WA_DARK } from '../../components/wholeApartment/ui';
import { isWholeRenterProfile } from '../../utils/wholeApartment';
import { AppHeader } from '../../components/AppHeader';
import { RhomeLogo } from '../../components/RhomeLogo';
import { createErrorHandler } from '../../utils/errorLogger';
import { tokens } from '../../constants/tokens';
import { RoommateGenderOptIn, genderOptInSavedFields } from '../../components/RoommateGenderOptIn';
import { getGenderFieldOptions, GENDER_FIELD, GENDER_PREFERENCE_HELP, GENDER_PREFERENCE_CONFIRM, nextGenderValue, type GenderFieldValue, isGenderFieldValue } from '../../constants/genderFieldCopy';
import { normalizeSelfGender } from '../../utils/matchingCore';
import { useGenderNonbinaryFlag } from '../../hooks/useGenderNonbinaryFlag';
// Matching gaps (Dec 15 2026): required "Your move" step for renters (move-in date + budget, lease length + flexible).
import MoveBasicsFields from '../../components/MoveBasicsFields';
import { EMPTY_MOVE_BASICS, MOVE_BUDGET_NO_LIMIT_VALUE, moveBasicsFromRow, moveBasicsMissing, moveBasicsProblem, moveBasicsToSave, type MoveBasicsForm } from '../../supabase/functions/_shared/matching/moveBasics';
import { MATCHING_GAPS_ENABLED } from '../../constants/matchingGapsFlags';
// onboard-fix-1215: renters always get the move-in date step; while MATCHING_GAPS_ENABLED is off it asks only the date.
import { moveInDateProblem, moveInDateToSave } from '../../utils/onboardingMoveIn';
import { fetchMyProfileRow } from '../../lib/publicColumns';

const SCREEN_WIDTH = Dimensions.get('window').width;

type StepId =
  | 'photos'
  | 'basicInfo'
  | 'moveBasics'
  | 'budgetLocation'
  | 'dealbreakers'
  | 'houseRules'
  | 'lifestyle'
  | 'yourSetup'
  | 'interests'
  | 'personality'
  | 'finalWords';

const STEP_ORDER: StepId[] = [
  'photos',
  'basicInfo',
  'moveBasics',
  'budgetLocation',
  'dealbreakers',
  'houseRules',
  'lifestyle',
  'yourSetup',
  'interests',
  'personality',
  'finalWords',
];

const ONBOARDING_STEPS: StepId[] = [
  'photos',
  'basicInfo',
  'moveBasics',
  'budgetLocation',
];

const ONBOARDING_STEPS_LITE: StepId[] = [
  'photos',
  'basicInfo',
  'moveBasics',
];

const PLACE_SEEKER_STEPS: StepId[] = [
  'photos',
  'basicInfo',
  'moveBasics',
];

const LEGACY_STEP_MAP: Record<string, StepId> = {
  sleepCleanliness: 'houseRules',
  smokingPets: 'houseRules',
  housing: 'yourSetup',
  roommateSetup: 'yourSetup',
  profileNote: 'finalWords',
  idealRoommate: 'finalWords',
};

const STEP_TITLES: Record<StepId, string> = {
  photos: 'First impressions matter',
  basicInfo: "Let's get to know you",
  moveBasics: 'Your move',
  budgetLocation: "What's the plan?",
  dealbreakers: "What's a dealbreaker?",
  houseRules: 'The make-or-break stuff',
  lifestyle: 'A day in your life',
  yourSetup: 'Build your crew',
  interests: 'What makes you, you?',
  personality: 'Living with you',
  finalWords: 'Almost done!',
};

const STEP_SUBTITLES: Record<StepId, string> = {
  photos: 'Roommates want to know who they\'ll be living with. Add at least one photo.',
  basicInfo: 'Just the essentials \u2014 takes 30 seconds',
  moveBasics: 'When you want to move and what you can spend. Hosts see places that fit.',
  budgetLocation: 'Budget and location \u2014 the two things that matter most',
  dealbreakers: 'These are non-negotiable. We\'ll filter out anyone who doesn\'t fit.',
  houseRules: 'Sleep and cleanliness cause 80% of roommate conflicts. Be honest.',
  lifestyle: 'How do you actually spend your time at home?',
  yourSetup: 'What kind of household are you looking for?',
  interests: 'Pick what resonates. This helps roommates see if you\'d vibe.',
  personality: 'Five quick scenarios. Pick what feels most like you.',
  finalWords: 'Tell us about yourself and your ideal roommate in your own words.',
};

const PLACE_SEEKER_TITLES: Partial<Record<StepId, string>> = {
  finalWords: 'In Your Own Words',
};

const PLACE_SEEKER_SUBTITLES: Partial<Record<StepId, string>> = {
  interests: 'Pick at least 1 tag from each category.',
  finalWords: 'Write anything you want others to know about you.',
};

const STEP_ICONS: Record<StepId, keyof typeof Feather.glyphMap> = {
  photos: 'camera',
  basicInfo: 'user',
  moveBasics: 'calendar',
  budgetLocation: 'dollar-sign',
  dealbreakers: 'shield',
  houseRules: 'home',
  lifestyle: 'users',
  yourSetup: 'layout',
  interests: 'star',
  personality: 'cpu',
  finalWords: 'edit-3',
};

const STEP_ACCENT_COLORS: Record<StepId, string[]> = {
  photos: ['rgba(255,90,74,0.10)', 'rgba(255,90,74,0)'],
  basicInfo: ['rgba(255,90,74,0.10)', 'rgba(255,90,74,0)'],
  moveBasics: ['rgba(39,174,96,0.10)', 'rgba(39,174,96,0)'],
  budgetLocation: ['rgba(39,174,96,0.10)', 'rgba(39,174,96,0)'],
  dealbreakers: ['rgba(231,76,60,0.10)', 'rgba(231,76,60,0)'],
  houseRules: ['rgba(255,90,74,0.10)', 'rgba(255,90,74,0)'],
  lifestyle: ['rgba(255,176,0,0.10)', 'rgba(255,176,0,0)'],
  yourSetup: ['rgba(46,204,113,0.10)', 'rgba(46,204,113,0)'],
  interests: ['rgba(241,196,15,0.10)', 'rgba(241,196,15,0)'],
  personality: ['rgba(255,90,74,0.10)', 'rgba(255,90,74,0)'],
  finalWords: ['rgba(255,90,74,0.10)', 'rgba(255,90,74,0)'],
};

const BIO_PLACEHOLDERS = [
  "I'm a software engineer who loves cooking...",
  "Film student, big coffee person, clean freak...",
  "Night owl, gym rat, always down for takeout...",
  "Teacher by day, gamer by night. Quiet but friendly...",
  "Dog mom, WFH, love a clean kitchen...",
];

const PROFILE_NOTE_SNIPPETS = [
  { label: 'I work from home', text: "I work from home so I'm around during the day, but I keep to myself and wear headphones." },
  { label: "I'm pretty quiet", text: "I'm on the quieter side. I like peaceful evenings and keeping shared spaces clean." },
  { label: 'I love cooking', text: "I love cooking and always make extra. Happy to share meals with a roommate who appreciates good food." },
  { label: 'Looking for friends', text: "Looking for roommates who could become actual friends, not just people who split rent." },
];

const IDEAL_SNIPPETS = [
  { label: 'Clean and quiet', text: "Someone who's clean but not uptight about it. Keeps shared spaces tidy." },
  { label: 'Social and outgoing', text: "A social person who loves going out. Someone who's down for weekend plans." },
  { label: 'Remote worker', text: "Another remote worker on a similar schedule. WFH buddies who respect focus time." },
  { label: 'Chill vibes', text: "Someone laid back and easygoing. Low drama, good energy." },
];

function generateVibeSummary(selectedInterests: string[]): string {
  if (selectedInterests.length < 3) return '';
  const vibes: string[] = [];
  const has = (s: string) => selectedInterests.some(i => i.toLowerCase().includes(s.toLowerCase()));
  if (has('Early Bird') && has('Fitness')) vibes.push('morning wellness');
  if (has('Night Owl') && has('Gaming')) vibes.push('late-night gaming');
  if (has('Cooking') && has('Foodie')) vibes.push('kitchen enthusiast');
  if (has('Introvert') && has('Reading')) vibes.push('quiet bookworm');
  if (has('Social') && has('Host')) vibes.push('social host');
  if (has('Minimalist') && has('Clean')) vibes.push('tidy minimalist');
  if (has('Plant')) vibes.push('green thumb');
  if (has('Music')) vibes.push('music lover');
  if (has('Travel')) vibes.push('wanderlust');
  if (vibes.length === 0) return `${selectedInterests.length} interests selected`;
  return `You're giving ${vibes.join(' + ')} energy`;
}

function SelectionCard({
  icon,
  label,
  subtitle,
  selected,
  onPress,
  accentColor = palette.coral,
  danger = false,
}: {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  subtitle?: string;
  selected: boolean;
  onPress: () => void;
  accentColor?: string;
  danger?: boolean;
}) {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const borderColor = danger
    ? (selected ? '#E74C3C' : theme.backgroundDefault)
    : (selected ? accentColor : theme.backgroundDefault);
  const bgColor = danger
    ? (selected ? 'rgba(231,76,60,0.08)' : theme.card)
    : (selected ? '#FFE9E6' : theme.card);

  return (
    <Pressable
      onPress={onPress}
      style={[styles.selectionCard, { borderColor, backgroundColor: bgColor }]}
    >
      <View style={[styles.selectionCardIcon, { backgroundColor: danger && selected ? '#E74C3C15' : '#FFE9E6' }]}>
        <Feather name={icon} size={20} color={danger && selected ? '#B91C1C' : (selected ? '#C62F28' : theme.textMuted)} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.selectionCardLabel, selected ? { color: danger ? '#B91C1C' : '#111111' } : null]}>
          {label}
        </Text>
        {subtitle ? (
          <Text style={styles.selectionCardSubtitle}>{subtitle}</Text>
        ) : null}
      </View>
      {selected ? (
        <Feather name="check-circle" size={18} color={danger ? '#B91C1C' : '#C62F28'} />
      ) : null}
    </Pressable>
  );
}

function OptionCard({
  icon,
  label,
  subtitle,
  selected,
  onPress,
  accentColor = palette.coral,
  wide = false,
}: {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  subtitle?: string;
  selected: boolean;
  onPress: () => void;
  accentColor?: string;
  wide?: boolean;
}) {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.optionCard,
        wide ? { width: '100%' } : { width: '47%' },
        selected ? { borderColor: accentColor, backgroundColor: '#FFE9E6' } : null,
      ]}
    >
      <View style={[styles.optionCardIconWrap, { backgroundColor: '#FFE9E6' }]}>
        <Feather name={icon} size={22} color={selected ? '#C62F28' : theme.textMuted} />
      </View>
      <Text style={[styles.optionCardLabel, selected ? { color: '#111111' } : null]}>
        {label}
      </Text>
      {subtitle ? (
        <Text style={styles.optionCardSubtitle}>{subtitle}</Text>
      ) : null}
    </Pressable>
  );
}

function ScaleSelector({
  levels,
  selected,
  onSelect,
  accentColor = palette.coral,
}: {
  levels: { value: string; icon: keyof typeof Feather.glyphMap; label: string; desc?: string }[];
  selected: string;
  onSelect: (v: string) => void;
  accentColor?: string;
}) {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  return (
    <View style={{ gap: 8 }}>
      {levels.map((level) => {
        const active = selected === level.value;
        return (
          <Pressable
            key={level.value}
            onPress={() => onSelect(level.value)}
            style={[
              styles.scaleItem,
              active ? { borderColor: accentColor, backgroundColor: '#FFE9E6' } : null,
            ]}
          >
            <View style={[styles.scaleIcon, { backgroundColor: '#FFE9E6' }]}>
              <Feather name={level.icon} size={18} color={active ? '#C62F28' : theme.textFaint} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.scaleLabel, active ? { color: '#111111' } : null]}>{level.label}</Text>
              {level.desc ? <Text style={styles.scaleDesc}>{level.desc}</Text> : null}
            </View>
            {active ? <Feather name="check" size={16} color="#C62F28" /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

function MilestoneToast({ text }: { text: string }) {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  return (
    <Animated.View entering={BounceIn.duration(400)} style={styles.milestoneToast}>
      <LinearGradient
        colors={['#FFE9E6', '#FFE9E6']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.milestoneGradient}
      >
        <Feather name="award" size={16} color={palette.coral} />
        <Text style={styles.milestoneText}>{text}</Text>
      </LinearGradient>
    </Animated.View>
  );
}

function NativeProfileEntry() {
  const { user } = useAuthForWebEntry();
  return shouldUseFirstProfileWizard(user) ? <WebFirstProfileWizardScreen /> : user?.role === 'renter' ? <WebProfileQuestionnaireScreen /> : <ProfileQuestionnaireScreenNative />;
}

const ProfileQuestionnaireScreenNative = () => {
  // Web: a renter's FIRST profile uses the one-question-per-screen wizard; later edits (and hosts) keep the Edit profile screen.
  if (Platform.OS === 'web') return <WebProfileEntry />;
  const { theme, isDark } = useTheme();
  const styles = createStyles(theme);
  const { user, updateUser, completeOnboardingStep, logout, abandonSignup } = useAuth();
  const { confirm, alert: showAlert } = useConfirm();
  const navigation = useNavigation();
  const route = useRoute();
  const insets = useSafeAreaInsets();
  // Wave 1 (CTO-55): whole-apartment renters finish onboarding with the whole-apartment preferences step.
  const [wholePrefsStep, setWholePrefsStep] = useState(false);

  const isOnboarding = user?.onboardingStep === 'profile';
  const searchType = user?.profileData?.apartment_search_type;
  const isPlaceSeekerUser = !!searchType && searchType !== 'with_roommates';
  const isLiteOnboarding = isOnboarding && user?.role === 'renter' && (
    searchType === 'solo' || searchType === 'with_partner' || searchType === 'entire_apartment'
  );
  const missingStepsParam = (route.params as any)?.missingSteps as string[] | undefined;
  const allStepsForType = isPlaceSeekerUser ? PLACE_SEEKER_STEPS : STEP_ORDER;

  const shouldSkipStep = (stepName: StepId): boolean => {
    if (!user) return false;
    const pd = user.profileData || {};
    const prefs = pd.preferences || {};
    switch (stepName) {
      case 'photos':
        return (Array.isArray(user.photos) && user.photos.length > 0) || !!user.profile_picture;
      case 'basicInfo':
        return !!(
          user.name?.trim() &&
          user.email?.trim() &&
          (pd.bio?.trim()?.length ?? 0) >= 20 &&
          user.birthday
        );
      case 'moveBasics':
        // Renters only; skipped once both move-in date and a real budget (or No limit) are on file.
        return user.role !== 'renter' || moveBasicsMissing({
          move_in_date: (pd as any).moveInDate ?? prefs.moveInDate, budget_max: pd.budget ?? (pd as any).budgetMax, budget_no_limit: (pd as any).budgetNoLimit,
        }).length === 0;
      case 'budgetLocation':
        return !!((pd.budget || pd.budgetMin || pd.budgetMax) && (pd.city || user.city));
      case 'houseRules':
        return !!(prefs.sleepSchedule && prefs.cleanliness && prefs.smoking && prefs.pets);
      case 'dealbreakers':
        return Array.isArray(pd.dealbreakers) && pd.dealbreakers.length > 0;
      case 'yourSetup':
        return isPlaceSeekerUser || !!(prefs.moveInDate || user.moveInTimeline || pd.lookingFor);
      case 'finalWords':
        return !!((pd.ideal_roommate_text || user.ideal_roommate_text)?.trim()?.length >= 10);
      case 'lifestyle':
        if (isPlaceSeekerUser) return true;
        return !!(prefs.workLocation && prefs.guestPolicy && prefs.noiseTolerance);
      case 'interests':
        if (isPlaceSeekerUser) return true;
        return Array.isArray(pd.interests) && pd.interests.length >= 3;
      case 'personality':
        return !!(pd.personalityAnswers && Object.keys(pd.personalityAnswers).length >= 5);
      default:
        return false;
    }
  };

  const filteredSteps = React.useMemo(() => {
    if (missingStepsParam?.length) {
      const mapped = missingStepsParam.map(s => LEGACY_STEP_MAP[s] || s).filter(s => allStepsForType.includes(s as StepId));
      return [...new Set(mapped)] as StepId[];
    }
    return null;
  }, []);
  const isMissingMode = !!filteredSteps;
  const isHostUser = user?.role === 'host';
  const isHostProfessional = isHostUser && (user?.hostType === 'agent' || user?.hostType === 'company');
  const HOST_EXCLUDED_STEPS: StepId[] = isHostProfessional
    ? ['photos', 'moveBasics', 'budgetLocation', 'dealbreakers', 'houseRules', 'yourSetup', 'finalWords', 'lifestyle', 'interests', 'personality']
    : ['moveBasics', 'budgetLocation', 'dealbreakers', 'houseRules', 'yourSetup', 'finalWords', 'lifestyle'];
  const autoFilteredSteps = React.useMemo(() => {
    if (filteredSteps || isOnboarding) return null;
    let steps = allStepsForType.filter(s => !shouldSkipStep(s));
    if (isHostUser) {
      steps = steps.filter(s => !HOST_EXCLUDED_STEPS.includes(s));
    }
    if (steps.length === 0) {
      let fallback = [...allStepsForType];
      if (isHostUser) {
        fallback = fallback.filter(s => !HOST_EXCLUDED_STEPS.includes(s));
      }
      return fallback;
    }
    return steps;
  }, [allStepsForType, user, isHostUser]);
  const renterOnboarding = isOnboarding && user?.role === 'renter';
  const baseOnboardingSteps = isLiteOnboarding ? ONBOARDING_STEPS_LITE : isOnboarding ? ONBOARDING_STEPS : allStepsForType;
  const onboardingSteps = isHostProfessional
    ? baseOnboardingSteps.filter(s => !HOST_EXCLUDED_STEPS.includes(s))
    : (renterOnboarding || isHostUser)
      ? baseOnboardingSteps.filter(s => s !== 'budgetLocation' && s !== 'yourSetup')
      : baseOnboardingSteps;
  const stepsToShow = filteredSteps || autoFilteredSteps || onboardingSteps;
  const [currentFilteredIndex, setCurrentFilteredIndex] = useState(0);
  const useFilteredMapping = isMissingMode || isOnboarding || isPlaceSeekerUser || !!autoFilteredSteps;

  useEffect(() => {
    if (currentFilteredIndex >= stepsToShow.length && stepsToShow.length > 0) {
      setCurrentFilteredIndex(stepsToShow.length - 1);
    }
  }, [stepsToShow.length]);

  const currentStepId = stepsToShow[Math.min(currentFilteredIndex, stepsToShow.length - 1)];
  const [direction, setDirection] = useState<'forward' | 'back'>('forward');
  const [isSaving, setIsSaving] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [milestone, setMilestone] = useState<string | null>(null);

  useEffect(() => {
    const showSub = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboardVisible(false));
    return () => { showSub.remove(); hideSub.remove(); };
  }, []);

  const [photos, setPhotos] = useState<string[]>(user?.photos || (user?.profilePicture ? [user.profilePicture] : []));
  const [isPickingImage, setIsPickingImage] = useState(false);
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [licenseNumber, setLicenseNumber] = useState(user?.licenseNumber || '');
  const [agencyName, setAgencyName] = useState(user?.agencyName || '');
  const [companyName, setCompanyName] = useState(user?.companyName || '');
  const [licensePhoto, setLicensePhoto] = useState<string | null>(user?.licenseDocumentUrl || null);
  const [birthday, setBirthday] = useState(user?.birthday || '');
  const [brokerageLicense, setBrokerageLicense] = useState(user?.brokerageLicense || user?.profileData?.brokerageLicense || '');
  const [birthdayError, setBirthdayError] = useState('');
  const [showBirthdayPicker, setShowBirthdayPicker] = useState(false);
  const [bio, setBio] = useState(user?.profileData?.bio || '');
  const [budget, setBudget] = useState(user?.profileData?.budget?.toString() || '');
  const [lookingFor, setLookingFor] = useState<'room' | 'entire_apartment' | undefined>(user?.profileData?.lookingFor);
  const [location, setLocation] = useState(user?.profileData?.location || '');
  const [selectedState, setSelectedState] = useState(user?.profileData?.state || '');
  const [selectedCity, setSelectedCity] = useState(user?.profileData?.city || '');
  const [selectedNeighborhood, setSelectedNeighborhood] = useState(user?.profileData?.neighborhood || '');
  const [preferredNeighborhoods, setPreferredNeighborhoods] = useState<string[]>(
    user?.preferred_neighborhoods || []
  );
  const [neighborhoodDropdownOpen, setNeighborhoodDropdownOpen] = useState(false);
  const [expandedBoroughs, setExpandedBoroughs] = useState<string[]>([]);
  const [zipCode, setZipCode] = useState(user?.zip_code || '');
  const [occupation, setOccupation] = useState(user?.profileData?.occupation || '');
  // Optional field (constants/genderFieldCopy.ts): no default, nothing is inferred; a legacy value is normalized, anything else shows as skipped.
  const [gender, setGender] = useState<GenderFieldValue | undefined>(() => { const g = normalizeSelfGender(user?.profileData?.gender); return isGenderFieldValue(g) ? g : undefined; });
  const nonbinaryEnabled = useGenderNonbinaryFlag();
  const [sleepSchedule, setSleepSchedule] = useState<'early_sleeper' | 'late_sleeper' | 'flexible' | 'irregular' | undefined>(user?.profileData?.preferences?.sleepSchedule);
  const [cleanliness, setCleanliness] = useState<'very_tidy' | 'moderately_tidy' | 'relaxed' | undefined>(user?.profileData?.preferences?.cleanliness);
  const [guestPolicy, setGuestPolicy] = useState<'rarely' | 'occasionally' | 'frequently' | 'prefer_no_guests' | undefined>(user?.profileData?.preferences?.guestPolicy);
  const [noiseTolerance, setNoiseTolerance] = useState<'prefer_quiet' | 'normal_noise' | 'loud_environments' | undefined>(user?.profileData?.preferences?.noiseTolerance);
  const [smoking, setSmoking] = useState<'yes' | 'no' | 'only_outside' | undefined>(user?.profileData?.preferences?.smoking);
  const [workLocation, setWorkLocation] = useState<'wfh_fulltime' | 'hybrid' | 'office_fulltime' | 'irregular' | undefined>(user?.profileData?.preferences?.workLocation);
  const commute = useCommuteDraft();
  const [roommateRelationship, setRoommateRelationship] = useState<'respectful_coliving' | 'occasional_hangouts' | 'prefer_friends' | 'minimal_interaction' | undefined>(user?.profileData?.preferences?.roommateRelationship);
  const [pets, setPets] = useState<'have_pets' | 'open_to_pets' | 'no_pets' | undefined>(user?.profileData?.preferences?.pets);
  const [interests, setInterests] = useState<string[]>(
    Array.isArray(user?.profileData?.interests) ? user.profileData.interests : []
  );
  const [expenseUtilities, setExpenseUtilities] = useState<'split_equally' | 'usage_based' | 'included_in_rent' | undefined>(user?.profileData?.preferences?.sharedExpenses?.utilities);
  const [expenseGroceries, setExpenseGroceries] = useState<'split_equally' | 'buy_own' | 'shared_basics' | undefined>(user?.profileData?.preferences?.sharedExpenses?.groceries);
  const [expenseInternet, setExpenseInternet] = useState<'split_equally' | 'one_pays' | 'included_in_rent' | undefined>(user?.profileData?.preferences?.sharedExpenses?.internet);
  const [expenseCleaning, setExpenseCleaning] = useState<'split_equally' | 'take_turns' | 'hire_cleaner' | undefined>(user?.profileData?.preferences?.sharedExpenses?.cleaning);
  const [moveInDate, setMoveInDate] = useState(user?.profileData?.preferences?.moveInDate || '');
  // "Your move" step: loaded from the user's own profile row (lease_duration / lease_flexible / budget_no_limit are not in AuthContext).
  const [moveBasics, setMoveBasicsState] = useState<MoveBasicsForm>(() => moveBasicsFromRow({
    move_in_date: (user?.profileData as any)?.moveInDate, budget_max: user?.profileData?.budget, lease_duration: (user?.profileData as any)?.leaseDuration,
  }));
  const [savedMoveIn, setSavedMoveIn] = useState<string>('');
  const [moveTouched, setMoveTouched] = useState(false);
  useEffect(() => {
    if (user?.role !== 'renter') return;
    let alive = true;
    fetchMyProfileRow().then(({ data }) => {
      if (!alive || !data) return;
      const mb = moveBasicsFromRow(data);
      setMoveBasicsState(mb); setSavedMoveIn(mb.moveInDate);
    }).catch(() => null);
    return () => { alive = false; };
  }, [user?.id]);
  // Keep the older budget / move-in state in step so saveAll() never writes back a stale value over the "Your move" answers.
  const setMoveBasics = (v: MoveBasicsForm) => {
    setMoveBasicsState(v); setMoveTouched(true);
    if (v.moveInDate) setMoveInDate(v.moveInDate);
    if (v.noLimit) setBudget(String(MOVE_BUDGET_NO_LIMIT_VALUE)); else if (v.budgetMax) setBudget(String(v.budgetMax));
  };
  const [showMoveInPicker, setShowMoveInPicker] = useState(false);
  const [bedrooms, setBedrooms] = useState(user?.profileData?.preferences?.bedrooms?.toString() || '');
  const [bathrooms, setBathrooms] = useState(user?.profileData?.preferences?.bathrooms?.toString() || '');
  const [privateBathroom, setPrivateBathroom] = useState<boolean | undefined>(user?.profileData?.preferences?.privateBathroom);
  const [personalityAnswers, setPersonalityAnswers] = useState<Record<string, string>>(
    user?.profileData?.personalityAnswers || {}
  );
  const [dealbreakers, setDealbreakers] = useState<string[]>(
    user?.profileData?.dealbreakers || []
  );
  const [budgetMin, setBudgetMin] = useState(user?.profileData?.budgetMin?.toString() || '');
  const [profileNote, setProfileNote] = useState(user?.profileData?.profileNote || '');
  const profileNoteCharLimit = 500;
  const [idealRoommateText, setIdealRoommateText] = useState(user?.ideal_roommate_text || '');
  const idealRoommateTextRef = React.useRef(idealRoommateText);
  React.useEffect(() => { idealRoommateTextRef.current = idealRoommateText; }, [idealRoommateText]);
  const idealRoommateCharLimit = 500;
  const [desiredRoommateCount, setDesiredRoommateCount] = useState<number>(user?.desired_roommate_count ?? 0);
  const [desiredBedroomCount, setDesiredBedroomCount] = useState<number>(user?.desired_bedroom_count ?? 0);
  const [householdGenderPref, setHouseholdGenderPref] = useState<string>(user?.household_gender_preference || 'any');
  // Dec 24 2026: explicit opt-in toggle, ON only when the stored opt-in is true (OFF by default).
  const [genderOptIn, setGenderOptIn] = useState<boolean>((user as any)?.gender_filter_opt_in === true);
  const [piAutoMatchEnabled, setPiAutoMatchEnabled] = useState<boolean>(user?.pi_auto_match_enabled ?? true);

  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  useEffect(() => {
    if (currentStepId !== 'basicInfo') return;
    const interval = setInterval(() => {
      setPlaceholderIndex(prev => (prev + 1) % BIO_PLACEHOLDERS.length);
    }, 3000);
    return () => clearInterval(interval);
  }, [currentStepId]);

  useEffect(() => {
    if (user?.photos && user.photos.length > 0) {
      setPhotos(user.photos);
    } else if (user?.profilePicture) {
      setPhotos([user.profilePicture]);
    }
  }, [user?.photos, user?.profilePicture]);

  const pulse = useSharedValue(1);
  const isStepValid = React.useMemo(() => {
    switch (currentStepId) {
      case 'photos': return photos.length > 0;
      // Gender is optional (constants/genderFieldCopy.ts): it must never grey out Continue. Birthday stays required.
      case 'basicInfo': return name.trim().length > 0 && email.trim().length > 0 && bio.trim().length >= 20 && (isHostProfessional || birthday.trim().length > 0);
      case 'moveBasics': return (MATCHING_GAPS_ENABLED ? moveBasicsProblem(moveBasics, { savedMoveIn }) : moveInDateProblem(moveBasics.moveInDate, { savedMoveIn })) === null;
      case 'budgetLocation': return (!budget.trim() || parseInt(budget) >= 100 || parseInt(budget) >= BUDGET_NO_LIMIT) && !!selectedCity;
      case 'dealbreakers': return true;
      case 'houseRules': return !!sleepSchedule && !!cleanliness && !!smoking && !!pets;
      case 'lifestyle': return true;
      case 'yourSetup': return !!lookingFor && moveInDate.trim().length > 0;
      case 'interests': return interests.length >= 3;
      case 'personality': return Object.keys(personalityAnswers).length >= 5;
      case 'finalWords': return true;
      default: return true;
    }
  }, [currentStepId, photos, name, email, bio, birthday, gender, budget, selectedCity, sleepSchedule, cleanliness, smoking, pets, lookingFor, moveInDate, interests, personalityAnswers, isHostProfessional]);

  useEffect(() => {
    if (isStepValid) {
      pulse.value = withRepeat(
        withSequence(
          withSpring(1.02, { damping: 4, stiffness: 80 }),
          withSpring(1, { damping: 4, stiffness: 80 })
        ),
        2,
        false
      );
    } else {
      pulse.value = 1;
    }
  }, [isStepValid]);

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
  }));

  const validateBirthday = (dateString: string): { valid: boolean; error: string } => {
    if (!dateString.trim()) return { valid: false, error: 'Please enter your date of birth' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString)) return { valid: false, error: 'Please select your date of birth' };
    if (!isAtLeast18(dateString)) return { valid: false, error: 'You must be at least 18 years old' };
    return { valid: true, error: '' };
  };

  const pickImage = async () => {
    if (isPickingImage) return;
    if (photos.length >= 6) {
      await showAlert({ title: 'Maximum Reached', message: 'You can upload up to 6 photos', variant: 'warning' });
      return;
    }
    if (Platform.OS === 'web') {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.onchange = (e: any) => {
        const file = e.target.files?.[0];
        if (file) {
          if (file.size > 10 * 1024 * 1024) {
            showAlert({ title: 'File Too Large', message: 'Please select an image smaller than 10MB', variant: 'warning' });
            return;
          }
          const reader = new FileReader();
          reader.onload = (event) => {
            const imageUrl = event.target?.result as string;
            if (imageUrl) setPhotos(prev => [...prev, imageUrl]);
          };
          reader.readAsDataURL(file);
        }
      };
      input.click();
      return;
    }
    setIsPickingImage(true);
    try {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permissionResult.granted) {
        await showAlert({ title: 'Permission Required', message: 'Photo library access is required to add photos.', variant: 'warning' });
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [4, 5],
        quality: 0.7,
      });
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        // Phone check Dec 7 2026: photos picked here used to be saved as this phone's file:// path, which no one else can
        // load. Upload to the profile-photos bucket first and keep the public URL.
        const addUploaded = async (localUri: string) => {
          try {
            const url = await uploadProfilePhoto(user!.id, localUri, asset.fileName || `photo_${Date.now()}.jpg`);
            setPhotos(prev => [...prev, url]);
          } catch (upErr: any) {
            await showAlert({ title: 'Photo not uploaded', message: upErr?.message ? String(upErr.message) : 'Please try that photo again.', variant: 'warning' });
          }
        };
        const w = asset.width || 0;
        const h = asset.height || 0;
        const needsResize = w > 1200 || h > 1500;
        if (needsResize && Platform.OS !== 'web') {
          try {
            const resizeOp = w > 1200 ? { resize: { width: 1200 } as { width: number } } : { resize: { height: 1500 } as { height: number } };
            const manipulated = await ImageManipulator.manipulateAsync(
              asset.uri,
              [resizeOp],
              { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG }
            );
            await addUploaded(manipulated.uri);
          } catch {
            await addUploaded(asset.uri);
          }
        } else {
          await addUploaded(asset.uri);
        }
      }
    } catch {
      await showAlert({ title: 'Error', message: 'Failed to pick image. Please try again.', variant: 'warning' });
    } finally {
      setIsPickingImage(false);
    }
  };

  const validateCurrentStep = async (): Promise<boolean> => {
    switch (currentStepId) {
      case 'photos':
        if (isOnboarding ? photos.length < 2 : photos.length === 0) { await showAlert({ title: 'Required', message: isOnboarding ? 'Add at least 2 clear photos of yourself.' : 'Please add at least one photo', variant: 'warning' }); return false; }
        return true;
      case 'basicInfo': {
        if (!name.trim()) {
          const nameLabel = isHostProfessional ? (user?.hostType === 'company' ? 'company name' : 'agency name') : 'name';
          await showAlert({ title: 'Required', message: `Please enter your ${nameLabel}`, variant: 'warning' });
          return false;
        }
        if (!email.trim()) { await showAlert({ title: 'Required', message: 'Please enter your email', variant: 'warning' }); return false; }
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) { await showAlert({ title: 'Error', message: 'Please enter a valid email', variant: 'warning' }); return false; }
        if (!isHostProfessional) {
          if (!birthday.trim()) { await showAlert({ title: 'Required', message: 'Please enter your date of birth', variant: 'warning' }); return false; }
          const v = validateBirthday(birthday);
          if (!v.valid) { setBirthdayError(v.error); await showAlert({ title: 'Error', message: v.error, variant: 'warning' }); return false; }
        }
        const bioLabel = isHostProfessional ? 'about your company' : 'about yourself';
        if (bio.trim().length < 20) { await showAlert({ title: 'Required', message: `Please write at least 20 characters ${bioLabel}`, variant: 'warning' }); return false; }
        return true;
      }
      case 'budgetLocation': {
        const budgetMaxNum = parseInt(budget) || 0;
        const budgetMinNum = parseInt(budgetMin) || 0;
        // Empty Max (or the no-limit value 10001) means "no limit" on the budget slider: allowed.
        const maxIsNoLimit = !budget.trim() || budgetMaxNum >= BUDGET_NO_LIMIT;
        if (!maxIsNoLimit && budgetMaxNum < 100) {
          await showAlert({ title: 'Required', message: 'Please set a maximum budget of at least $100', variant: 'warning' });
          return false;
        }
        if (!maxIsNoLimit && budgetMinNum > budgetMaxNum) {
          await showAlert({ title: 'Budget Range', message: 'Minimum budget cannot be higher than maximum', variant: 'warning' });
          return false;
        }
        if (!selectedCity) {
          await showAlert({ title: 'Required', message: 'Please select a city', variant: 'warning' });
          return false;
        }
        return true;
      }
      case 'moveBasics': {
        const problem = MATCHING_GAPS_ENABLED ? moveBasicsProblem(moveBasics, { savedMoveIn }) : moveInDateProblem(moveBasics.moveInDate, { savedMoveIn });
        if (problem) { await showAlert({ title: 'Required', message: problem, variant: 'warning' }); return false; }
        return true;
      }
      case 'dealbreakers':
        return true;
      case 'houseRules':
        if (!sleepSchedule) { await showAlert({ title: 'Required', message: 'Please select your sleep schedule', variant: 'warning' }); return false; }
        if (!cleanliness) { await showAlert({ title: 'Required', message: 'Please select your cleanliness style', variant: 'warning' }); return false; }
        if (!smoking) { await showAlert({ title: 'Required', message: 'Please select your smoking preference', variant: 'warning' }); return false; }
        if (!pets) { await showAlert({ title: 'Required', message: 'Please select your pet preference', variant: 'warning' }); return false; }
        return true;
      case 'yourSetup':
        if (!lookingFor) { await showAlert({ title: 'Required', message: 'Please select what you are looking for', variant: 'warning' }); return false; }
        if (!moveInDate.trim()) { await showAlert({ title: 'Required', message: 'Please select your move-in date', variant: 'warning' }); return false; }
        return true;
      case 'interests': {
        const tagIdsByCategory: Record<string, string[]> = {};
        for (const [key, cat] of Object.entries(INTEREST_TAGS)) {
          tagIdsByCategory[key] = cat.tags.map(t => t.id);
        }
        const result = validateInterestTags(interests, tagIdsByCategory);
        if (!result.valid) { await showAlert({ title: 'Required', message: result.message, variant: 'warning' }); return false; }
        return true;
      }
      case 'personality':
        if (Object.keys(personalityAnswers).length < 5) {
          await showAlert({ title: 'Almost done', message: 'Please answer all 5 questions', variant: 'info' });
          return false;
        }
        return true;
      default:
        return true;
    }
  };

  // Profile save plus the optional private commute answers (own table, owner-only; never shown to others or sent to AI).
  const saveAll = async () => {
    await updateUser(buildProfileData());
    if (user?.id && user?.role === 'renter' && moveTouched && (MATCHING_GAPS_ENABLED ? moveBasicsProblem(moveBasics, { savedMoveIn }) : moveInDateProblem(moveBasics.moveInDate, { savedMoveIn })) === null) {
      await updateProfile(user.id, MATCHING_GAPS_ENABLED ? moveBasicsToSave(moveBasics) : moveInDateToSave(moveBasics.moveInDate));
      setSavedMoveIn(moveBasics.moveInDate);
    }
    await commute.saveCommute().catch(() => null);
    resetMyTransitCache();
      resetMyApartmentFitCache();
  };

  const buildProfileData = () => {
    const birthdayStorageFormat = birthday.trim() || user?.birthday;
    return {
      name: name.trim() || user?.name,
      // Keep the stored first and last name in step with the single Name field (native onboarding used to save the full name only,
      // leaving first_name blank). Company / agency names are business names, so they are not split into a person's name.
      ...(!isHostProfessional && (name.trim() || user?.name)
        ? (() => { const parts = splitFullName(name.trim() || user?.name || ''); return { firstName: parts.first, lastName: parts.last }; })()
        : {}),
      email: (email.trim() || user?.email || '').toLowerCase(),
      birthday: birthdayStorageFormat,
      photos: photos.length > 0 ? photos : user?.photos,
      profilePicture: photos[0] || user?.profilePicture,
      ...(isHostProfessional ? {
        licenseNumber: licenseNumber.trim() || undefined,
        agencyName: agencyName.trim() || undefined,
        licenseDocumentUrl: licensePhoto || undefined,
        brokerageLicense: brokerageLicense.trim() || undefined,
        companyName: companyName.trim() || undefined,
      } : {}),
      preferred_neighborhoods: preferredNeighborhoods.length > 0 ? preferredNeighborhoods : undefined,
      zip_code: zipCode.trim() || undefined,
      ideal_roommate_text: idealRoommateTextRef.current.trim() || undefined,
      desired_roommate_count: desiredRoommateCount,
      desired_bedroom_count: desiredBedroomCount,
      ...(GENDER_PREFERENCES_ENABLED ? genderOptInSavedFields({ optedIn: genderOptIn, preference: householdGenderPref }) as { household_gender_preference: any; gender_filter_opt_in: boolean } : {}),
      pi_auto_match_enabled: piAutoMatchEnabled,
      profileData: {
        ...user?.profileData,
        bio: bio.trim() || undefined,
        ...(isHostProfessional ? { brokerageLicense: brokerageLicense.trim() || undefined } : {}),
        budget: budget.trim() ? parseInt(budget) : undefined,
        budgetMin: budgetMin.trim() ? parseInt(budgetMin) : undefined,
        lookingFor,
        location: selectedNeighborhood || preferredNeighborhoods[0] || selectedCity || location.trim() || undefined,
        neighborhood: selectedNeighborhood || preferredNeighborhoods[0] || undefined,
        city: selectedCity || undefined,
        state: selectedState || undefined,
        coordinates: (selectedNeighborhood || preferredNeighborhoods[0]) ? getCoordinatesFromNeighborhood(selectedNeighborhood || preferredNeighborhoods[0]) || undefined : undefined,
        occupation: occupation.trim() || undefined,
        interests: interests.length > 0 ? interests : undefined,
        gender: (gender ?? null) as any, // null clears it; skipping is always allowed
        dealbreakers,
        personalityAnswers: Object.keys(personalityAnswers).length > 0 ? personalityAnswers : undefined,
        profileNote: profileNote.trim() || undefined,
        preferences: {
          sleepSchedule,
          cleanliness,
          guestPolicy,
          noiseTolerance,
          smoking,
          workLocation,
          roommateRelationship,
          pets,
          moveInDate: moveInDate.trim() || undefined,
          bedrooms: bedrooms.trim() ? parseInt(bedrooms) : undefined,
          bathrooms: bathrooms.trim() ? parseInt(bathrooms) : undefined,
          privateBathroom: lookingFor === 'entire_apartment' ? true : privateBathroom,
          sharedExpenses: {
            utilities: expenseUtilities,
            groceries: expenseGroceries,
            internet: expenseInternet,
            cleaning: expenseCleaning,
          },
        },
      },
    };
  };

  const showMilestone = (text: string) => {
    setMilestone(text);
    setTimeout(() => setMilestone(null), 2500);
  };

  const goNext = async () => {
    if (!(await validateCurrentStep())) return;
    if (currentFilteredIndex < stepsToShow.length - 1) {
      setDirection('forward');
      const nextIdx = currentFilteredIndex + 1;
      setCurrentFilteredIndex(nextIdx);
      try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}

      try {
        await saveAll();
      } catch (e) {
        console.warn('[ProfileQuestionnaire] Step save failed:', e);
      }

      try {
        if (user?.id) {
          updateProfile(user.id, {
            preferred_neighborhoods: preferredNeighborhoods.length > 0 ? preferredNeighborhoods : undefined,
            zip_code: zipCode.trim() || undefined,
            ideal_roommate_text: idealRoommateTextRef.current.trim() || undefined,
            desired_roommate_count: desiredRoommateCount,
            desired_bedroom_count: desiredBedroomCount,
            ...(GENDER_PREFERENCES_ENABLED ? genderOptInSavedFields({ optedIn: genderOptIn, preference: householdGenderPref }) as { household_gender_preference: any; gender_filter_opt_in: boolean } : {}),
            pi_auto_match_enabled: piAutoMatchEnabled,
            listing_type_preference: user?.profileData?.listing_type_preference,
            apartment_search_type: user?.profileData?.apartment_search_type,
          }).catch(err => console.warn('[ProfileQuestionnaire] Step sync failed:', err));
        }
      } catch (_) {}

      if (currentStepId === 'photos' && photos.length > 0) {
        showMilestone('Looking good! Let\'s keep going');
      } else if (currentStepId === 'budgetLocation') {
        showMilestone('Great \u2014 we\'ll find listings in your range');
      } else if (nextIdx === Math.floor(stepsToShow.length / 2)) {
        showMilestone('Halfway there! Your profile is taking shape');
      } else if (currentStepId === 'interests') {
        showMilestone('Your roommate profile is looking great!');
      }
    }
  };

  const goBack = async () => {
    if (currentFilteredIndex > 0) {
      setDirection('back');
      setCurrentFilteredIndex(currentFilteredIndex - 1);
    } else {
      if (user?.onboardingStep === 'profile') {
        const confirmed = await confirm({
          title: 'Go Back',
          message: 'This will return you to the login screen. Any progress will not be saved.',
          confirmText: 'Go Back',
          cancelText: 'Stay',
          variant: 'danger',
        });
        if (confirmed) abandonSignup();
      } else {
        navigation.goBack();
      }
    }
  };

  const handleSave = async () => {
    if (!(await validateCurrentStep())) return;
    setIsSaving(true);

    const safetyTimeout = setTimeout(() => {
      setIsSaving(false);
      showAlert({ title: 'Timed Out', message: 'Saving is taking too long. Please check your connection and try again.', variant: 'warning' });
    }, 30000);

    try {
      await saveAll();
    } catch (e) {
      console.warn('[ProfileQuestionnaire] updateUser failed:', e);
      clearTimeout(safetyTimeout);
      setIsSaving(false);
      await showAlert({ title: 'Error', message: 'Failed to save your profile. Please try again.', variant: 'warning' });
      return;
    }

    try {
      await updateProfile(user!.id, {
        preferred_neighborhoods: preferredNeighborhoods.length > 0 ? preferredNeighborhoods : undefined,
        zip_code: zipCode.trim() || undefined,
        ideal_roommate_text: idealRoommateTextRef.current.trim() || undefined,
        desired_roommate_count: desiredRoommateCount,
        desired_bedroom_count: desiredBedroomCount,
        ...(GENDER_PREFERENCES_ENABLED ? genderOptInSavedFields({ optedIn: genderOptIn, preference: householdGenderPref }) as { household_gender_preference: any; gender_filter_opt_in: boolean } : {}),
        pi_auto_match_enabled: piAutoMatchEnabled,
        listing_type_preference: user?.profileData?.listing_type_preference,
        apartment_search_type: user?.profileData?.apartment_search_type,
      });
    } catch (e) {
      console.warn('[ProfileQuestionnaire] Profile sync failed:', e);
    }

    clearTimeout(safetyTimeout);
    try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
    setIsSaving(false);
    if (user?.onboardingStep === 'profile') {
      if (user?.role === 'renter' && isWholeRenterProfile(user?.profileData)) { setWholePrefsStep(true); return; }
      await completeOnboardingStep(nextStepAfterProfile(user));
    } else {
      navigation.goBack();
    }
  };

  const isLastStep = currentFilteredIndex === stepsToShow.length - 1;

  const renderSectionLabel = (label: string) => (
    <View style={styles.sectionLabel}>
      <View style={styles.sectionBar} />
      <Text style={styles.sectionLabelText}>{label}</Text>
    </View>
  );

  const renderStepContent = () => {
    switch (currentStepId) {
      case 'photos':
        return (
          <View style={styles.stepInner}>
            <Wave2D3Shadow style={{ alignSelf: 'center', marginBottom: 16 }}><View style={styles.mainPhotoSlot}>
              {photos[0] ? (
                <Animated.View entering={ZoomIn.duration(300)} style={{ width: '100%', height: '100%' }}>
                  <Pressable onPress={pickImage} style={{ width: '100%', height: '100%' }}>
                    <Image source={{ uri: photos[0] }} style={{ width: '100%', height: '100%', borderRadius: 18 }} contentFit="cover" />
                    <View style={styles.mainRibbon}>
                      <Text style={styles.mainRibbonText}>Main</Text>
                    </View>
                  </Pressable>
                  <Pressable
                    style={styles.removeBtn}
                    onPress={(e) => { e.stopPropagation(); setPhotos(photos.filter((_, i) => i !== 0)); }}
                    hitSlop={8}
                  >
                    <Feather name="x" size={14} color={theme.text} />
                  </Pressable>
                </Animated.View>
              ) : (
                <Pressable onPress={pickImage} style={{ flex: 1 }}>
                  <View style={styles.mainPhotoEmpty}>
                    <Animated.View entering={BounceIn.delay(200)}>
                      <View style={styles.cameraIconWrap}>
                        <Feather name="camera" size={28} color="#C62F28" />
                      </View>
                    </Animated.View>
                    <Text style={styles.addPhotoLabel}>Tap to add your main photo</Text>
                  </View>
                </Pressable>
              )}
            </View></Wave2D3Shadow>

            <View style={styles.secondaryGrid}>
              {[1, 2, 3, 4, 5].map((idx) => (
                <Wave2D3Shadow key={idx} style={{}}><View style={styles.secondarySlot}>
                  {photos[idx] ? (
                    <View style={{ width: '100%', height: '100%' }}>
                      <Image source={{ uri: photos[idx] }} style={{ width: '100%', height: '100%', borderRadius: 12 }} contentFit="cover" />
                      <Pressable
                        style={[styles.removeBtn, { width: 22, height: 22, top: 4, right: 4 }]}
                        onPress={(e) => { e.stopPropagation(); setPhotos(photos.filter((_, i) => i !== idx)); }}
                        hitSlop={6}
                        disabled={isPickingImage}
                      >
                        <Feather name="x" size={11} color={theme.text} />
                      </Pressable>
                    </View>
                  ) : (
                    <Pressable onPress={pickImage} disabled={isPickingImage} style={{ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
                      {isPickingImage ? (
                        <ActivityIndicator size="small" color={theme.textFaint} />
                      ) : (
                        <Feather name="plus" size={18} color={theme.textSecondary} />
                      )}
                    </Pressable>
                  )}
                </View></Wave2D3Shadow>
              ))}
            </View>
            <Text style={styles.photoHint}>{isPickingImage ? 'Processing photo...' : `${photos.length}/6 photos added`}</Text>
          </View>
        );

      case 'basicInfo':
        return (
          <View style={styles.stepInner}>
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>{isHostProfessional ? (user?.hostType === 'company' ? 'Company Name *' : 'Name *') : 'Name *'}</Text>
              <TextInput
                style={styles.textInput}
                value={name}
                onChangeText={setName}
                placeholder="Your full name"
                placeholderTextColor="#65676B"
              />
            </View>
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Email *</Text>
              <TextInput
                style={styles.textInput}
                value={email}
                onChangeText={setEmail}
                placeholder="your@email.com"
                placeholderTextColor="#65676B"
                keyboardType="email-address"
                autoCapitalize="none"
              />
            </View>
            {!isHostProfessional ? (
              <>
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Date of Birth *</Text>
                  <Pressable
                    style={[styles.dateTrigger, birthdayError ? { borderColor: '#ef4444' } : null]}
                    onPress={() => setShowBirthdayPicker(true)}
                  >
                    <Feather name="calendar" size={18} color={theme.textFaint} style={{ marginRight: 12 }} />
                    <Text style={{ color: birthday ? theme.text : theme.textFaint, fontSize: 16, flex: 1 }}>
                      {birthday ? formatDate(birthday) : 'Select your birthday'}
                    </Text>
                    <Feather name="chevron-right" size={16} color={theme.textSecondary} />
                  </Pressable>
                  {birthdayError ? (
                    <Text style={{ color: '#B91C1C', fontSize: 14, marginTop: 4 }}>{birthdayError}</Text>
                  ) : null}
                  {birthday && !birthdayError ? (
                    <Animated.View entering={FadeIn.duration(300)} style={styles.ageReveal}>
                      <Text style={styles.ageRevealText}>
                        You're {new Date().getFullYear() - new Date(birthday).getFullYear()}!
                      </Text>
                    </Animated.View>
                  ) : null}
                  <DatePickerModal
                    visible={showBirthdayPicker}
                    onClose={() => setShowBirthdayPicker(false)}
                    onConfirm={(date) => { setBirthday(date); setBirthdayError(''); }}
                    mode="birthday"
                    title="Enter Your Birthday"
                    initialDate={birthday || undefined}
                  />
                </View>
                {renderSectionLabel(GENDER_FIELD.label)}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                  {getGenderFieldOptions(nonbinaryEnabled).map((o) => (
                    <Pressable
                      key={o.value}
                      testID={`gender-${o.value}`}
                      accessibilityRole="button"
                      accessibilityState={{ selected: gender === o.value }}
                      onPress={() => setGender(nextGenderValue(gender, o.value))}
                      style={[styles.optionCard, { width: '47%' }, gender === o.value ? { borderColor: tokens.primary, backgroundColor: 'rgba(255,90,74,0.12)' } : null]}
                    >
                      <Text style={[styles.optionCardLabel, gender === o.value ? { color: tokens.primaryText } : null]}>{o.label}</Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={{ color: theme.textMuted, fontSize: 14, marginTop: 8 }}>{GENDER_FIELD.help}</Text>
              </>
            ) : null}
            <View style={{ marginTop: 20 }}>
              <Text style={styles.inputLabel}>{user?.hostType === 'company' ? 'About Company *' : 'About You *'}</Text>
              <Text style={{ fontSize: 14, color: theme.textFaint, marginBottom: 8 }}>
                {user?.hostType === 'company' ? 'Write a short description (at least 20 characters)' : 'Write a short bio (at least 20 characters)'}
              </Text>
              <TextInput
                style={styles.bioInput}
                multiline
                numberOfLines={4}
                maxLength={500}
                value={bio}
                onChangeText={setBio}
                placeholder={BIO_PLACEHOLDERS[placeholderIndex]}
                placeholderTextColor="#65676B"
                textAlignVertical="top"
              />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
                {bio.trim().length < 20 ? (
                  <Text style={{ fontSize: 14, color: '#B91C1C' }}>
                    {20 - bio.trim().length} more chars needed
                  </Text>
                ) : <View />}
                <Text style={{ fontSize: 14, color: theme.textFaint }}>
                  {bio.length}/500
                </Text>
              </View>
            </View>
            {isHostProfessional ? (
              <>
                {renderSectionLabel(user?.hostType === 'company' ? 'Brokerage License Info' : 'Agent License Info')}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>{user?.hostType === 'company' ? 'Brokerage Name' : 'Agency / Brokerage Name'}</Text>
                  <TextInput style={styles.textInput} value={agencyName} onChangeText={setAgencyName} placeholder="e.g. Compass, Corcoran" placeholderTextColor="#65676B" />
                </View>
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>License Number</Text>
                  <TextInput style={styles.textInput} value={licenseNumber} onChangeText={setLicenseNumber} placeholder="e.g. 10401234567" placeholderTextColor="#65676B" autoCapitalize="characters" />
                </View>
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>License Photo</Text>
                  <Text style={{ fontSize: 14, color: theme.textFaint, marginBottom: 8 }}>
                    Upload a photo of your real estate license for verification
                  </Text>
                  {licensePhoto ? (
                    <View style={{ borderRadius: 12, overflow: 'hidden', borderWidth: 1}}>
                      <Image source={{ uri: licensePhoto }} style={{ width: '100%', height: 180, borderRadius: 12 }} contentFit="cover" />
                      <View style={{ flexDirection: 'row', gap: 10, marginTop: 10, marginBottom: 4 }}>
                        <Pressable
                          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: theme.card, borderRadius: 8, paddingVertical: 10, borderWidth: 1, borderColor: theme.borderLight }}
                          onPress={async () => {
                            const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 0.8 });
                            if (!result.canceled && result.assets[0]) { setLicensePhoto(result.assets[0].uri); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }
                          }}
                        >
                          <Feather name="refresh-cw" size={14} color={palette.amber} />
                          <Text style={{ fontSize: 14, color: '#7A4B00', fontWeight: '600' }}>Replace</Text>
                        </Pressable>
                        <Pressable
                          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: theme.card, borderRadius: 8, paddingVertical: 10, borderWidth: 1, borderColor: theme.borderLight }}
                          onPress={() => { setLicensePhoto(null); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                        >
                          <Feather name="trash-2" size={14} color={palette.coral} />
                          <Text style={{ fontSize: 14, color: '#C62F28', fontWeight: '600' }}>Remove</Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <Pressable
                      style={{ borderWidth: 1, borderColor: theme.borderLight, borderStyle: 'dashed', borderRadius: 12, paddingVertical: 30, alignItems: 'center', gap: 8, backgroundColor: theme.card }}
                      onPress={async () => {
                        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 0.8 });
                        if (!result.canceled && result.assets[0]) { setLicensePhoto(result.assets[0].uri); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }
                      }}
                    >
                      <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(255,176,0,0.15)', alignItems: 'center', justifyContent: 'center' }}>
                        <Feather name="upload" size={22} color={palette.amber} />
                      </View>
                      <Text style={{ fontSize: 14, color: '#7A4B00', fontWeight: '600' }}>Upload License Photo</Text>
                    </Pressable>
                  )}
                </View>
                {user?.hostType === 'company' ? (
                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>Company Name</Text>
                    <TextInput style={styles.textInput} value={companyName} onChangeText={setCompanyName} placeholder="e.g. Skyline Properties LLC" placeholderTextColor="#65676B" />
                  </View>
                ) : null}
              </>
            ) : null}
          </View>
        );

      case 'moveBasics':
        return (
          <View style={styles.stepInner}>
            <MoveBasicsFields
              value={moveBasics}
              onChange={setMoveBasics}
              savedMoveIn={savedMoveIn || null}
              dateOnly={!MATCHING_GAPS_ENABLED}
              colors={{
                ink: theme.text, muted: theme.textSecondary, primary: palette.coral, onPrimary: '#FFFFFF',
                line: isDark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.12)', bg: isDark ? 'rgba(255,255,255,0.04)' : '#FFFFFF',
              }}
            />
          </View>
        );

      case 'budgetLocation':
        return (
          <View style={styles.stepInner}>
            <Text style={styles.questionText}>Monthly rent budget</Text>
            <BudgetRangeSlider
              minValue={budgetMin.trim() ? parseInt(budgetMin.replace(/[^0-9]/g, ''), 10) || 0 : 0}
              maxValue={budget.trim() ? (parseInt(budget.replace(/[^0-9]/g, ''), 10) || BUDGET_NO_LIMIT) : BUDGET_NO_LIMIT}
              onMinChange={(v) => setBudgetMin(String(v))}
              onMaxChange={(v) => setBudget(v >= BUDGET_NO_LIMIT ? '' : String(v))}
            />

            <Text style={[styles.questionText, { marginTop: 24 }]}>Where are you looking?</Text>
            <LocationPicker
              selectedState={selectedState}
              selectedCity={selectedCity}
              selectedNeighborhood={selectedNeighborhood}
              onStateChange={setSelectedState}
              onCityChange={setSelectedCity}
              onNeighborhoodChange={(n) => {
                setSelectedNeighborhood(n);
                if (n && !preferredNeighborhoods.includes(n) && preferredNeighborhoods.length < 5) {
                  setPreferredNeighborhoods(prev => [...prev, n]);
                }
              }}
            />

            <Text style={[styles.questionText, { marginTop: 20, fontSize: 16 }]}>
              Preferred neighborhoods (pick up to 5)
            </Text>
            <Text style={{ fontSize: 14, color: theme.textFaint, marginBottom: 12 }}>
              {preferredNeighborhoods.length}/5 selected
            </Text>
            {preferredNeighborhoods.length > 0 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                {preferredNeighborhoods.map(hood => (
                  <View key={hood} style={styles.neighborhoodChip}>
                    <Text style={styles.neighborhoodChipText}>{hood}</Text>
                    <Pressable onPress={() => setPreferredNeighborhoods(prev => prev.filter(x => x !== hood))} hitSlop={8}>
                      <Feather name="x" size={12} color={palette.coral} />
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : null}
            {Object.entries(BOROUGH_NEIGHBORHOODS).map(([borough, hoods]) => {
              const isExpanded = expandedBoroughs.includes(borough);
              const selectedCount = hoods.filter(h => preferredNeighborhoods.includes(h)).length;
              return (
                <Wave2D3Shadow key={borough} style={{ marginBottom: 4 }}><View style={styles.boroughSection}>
                  <Pressable
                    onPress={() => setExpandedBoroughs(prev => prev.includes(borough) ? prev.filter(b => b !== borough) : [...prev, borough])}
                    style={styles.boroughHeader}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#C62F28' }}>{borough}</Text>
                      {selectedCount > 0 ? (
                        <View style={styles.boroughCount}>
                          <Text style={{ fontSize: 14, fontWeight: '700', color: '#C62F28' }}>{selectedCount}</Text>
                        </View>
                      ) : null}
                    </View>
                    <Feather name={isExpanded ? 'chevron-up' : 'chevron-down'} size={16} color={theme.textFaint} />
                  </Pressable>
                  {isExpanded ? (
                    <View style={styles.boroughHoods}>
                      {hoods.map(hood => {
                        const isSelected = preferredNeighborhoods.includes(hood);
                        const atMax = preferredNeighborhoods.length >= 3;
                        const disabled = !isSelected && atMax;
                        return (
                          <Pressable
                            key={hood}
                            disabled={disabled}
                            onPress={() => setPreferredNeighborhoods(prev => prev.includes(hood) ? prev.filter(x => x !== hood) : prev.length >= 3 ? prev : [...prev, hood])}
                            style={[styles.hoodChip, isSelected ? styles.hoodChipActive : null, disabled ? { opacity: 0.3 } : null]}
                          >
                            <Text style={{ fontSize: 14, color: isSelected ? '#C62F28' : '#4B5563' }}>{hood}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                </View></Wave2D3Shadow>
              );
            })}
            <View style={{ marginTop: 16 }}>
              <Text style={{ fontSize: 14, color: theme.textMuted, marginBottom: 6 }}>Zip code (optional)</Text>
              <TextInput
                style={styles.textInput}
                value={zipCode}
                onChangeText={(t) => setZipCode(t.replace(/[^0-9]/g, '').slice(0, 5))}
                placeholder="10001"
                placeholderTextColor={theme.textFaint}
                keyboardType="numeric"
                maxLength={5}
              />
            </View>
          </View>
        );

      case 'dealbreakers': {
        const toggleDealbreaker = (value: string) => {
          setDealbreakers(prev => prev.includes(value) ? prev.filter(d => d !== value) : [...prev, value]);
          try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
        };
        const dealbreakerOptions: { value: string; icon: keyof typeof Feather.glyphMap; label: string; desc: string }[] = [
          { value: 'no_smokers', icon: 'slash', label: 'No smokers', desc: 'Smoking is a hard no' },
          { value: 'no_cats', icon: 'x-circle', label: 'No cats', desc: "Can't live with cats" },
          { value: 'no_dogs', icon: 'x-circle', label: 'No dogs', desc: "Can't live with dogs" },
          { value: 'no_pets', icon: 'shield-off', label: 'No pets at all', desc: 'Zero pets in the home' },
          { value: 'private_bathroom', icon: 'lock', label: 'Private bathroom', desc: 'Not sharing a bathroom' },
          { value: 'no_overnight_guests', icon: 'moon', label: 'No overnight guests', desc: 'Keep the home private at night' },
          { value: 'quiet_hours', icon: 'volume-x', label: 'Strict quiet hours', desc: 'Silence after a set time' },
          ...(GENDER_PREFERENCES_ENABLED ? [
            { value: 'same_sex_only', icon: 'users' as const, label: 'Same-sex only', desc: 'Gender-matched household' },
            { value: 'no_opposite_gender', icon: 'user-x' as const, label: 'Opposite gender roommate', desc: 'Same gender preferred' },
          ] : []),
          { value: 'no_wfh_all_day', icon: 'home', label: 'WFH all day (I need privacy)', desc: 'Need alone time at home' },
        ];
        return (
          <View style={styles.stepInner}>
            <Text style={styles.dealbreakersHint}>
              These are hard filters. Leave blank if you're flexible.
            </Text>
            <View style={{ gap: 8 }}>
              {dealbreakerOptions.map(opt => (
                <SelectionCard
                  key={opt.value}
                  icon={opt.icon}
                  label={opt.label}
                  subtitle={opt.desc}
                  selected={dealbreakers.includes(opt.value)}
                  onPress={() => toggleDealbreaker(opt.value)}
                  danger
                />
              ))}
            </View>
            {dealbreakers.length > 0 ? (
              <Animated.View entering={FadeIn} style={styles.dealbreakerCount}>
                <Feather name="shield" size={14} color="#B91C1C" />
                <Text style={styles.dealbreakerCountText}>{dealbreakers.length} dealbreaker{dealbreakers.length > 1 ? 's' : ''} set</Text>
              </Animated.View>
            ) : null}
            <Text style={styles.dealbreakersFootnote}>You can update these anytime in your profile settings.</Text>
          </View>
        );
      }

      case 'houseRules':
        return (
          <View style={styles.stepInner}>
            {renderSectionLabel('Sleep Schedule')}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              <OptionCard icon="sunrise" label="Early Bird" subtitle="Bed by 10pm" selected={sleepSchedule === 'early_sleeper'} onPress={() => setSleepSchedule('early_sleeper')} accentColor="#FF5A4A" />
              <OptionCard icon="moon" label="Night Owl" subtitle="After midnight" selected={sleepSchedule === 'late_sleeper'} onPress={() => setSleepSchedule('late_sleeper')} accentColor="#FF5A4A" />
              <OptionCard icon="clock" label="Flexible" subtitle="Can adjust" selected={sleepSchedule === 'flexible'} onPress={() => setSleepSchedule('flexible')} accentColor="#FF5A4A" />
              <OptionCard icon="shuffle" label="Shift Worker" subtitle="Irregular hours" selected={sleepSchedule === 'irregular'} onPress={() => setSleepSchedule('irregular')} accentColor="#FF5A4A" />
            </View>

            <View style={{ height: 24 }} />
            {renderSectionLabel('Cleanliness Standard')}
            <ScaleSelector
              levels={[
                { value: 'relaxed', icon: 'coffee', label: 'Relaxed', desc: "Life's too short to stress about dishes" },
                { value: 'moderately_tidy', icon: 'check-circle', label: 'Moderate', desc: 'I clean up after myself' },
                { value: 'very_tidy', icon: 'star', label: 'Very Tidy', desc: 'Everything has a place' },
              ]}
              selected={cleanliness || ''}
              onSelect={(v) => setCleanliness(v as any)}
              accentColor="#FF5A4A"
            />

            <View style={{ height: 24 }} />
            {renderSectionLabel('Smoking')}
            <ScaleSelector
              levels={[
                { value: 'no', icon: 'slash', label: 'Non-Smoker', desc: "Don't smoke, prefer no smoking" },
                { value: 'only_outside', icon: 'wind', label: 'Outside Only', desc: 'I smoke but only outside' },
                { value: 'yes', icon: 'cloud', label: 'Smoker', desc: 'Roommate should be OK with it' },
              ]}
              selected={smoking || ''}
              onSelect={(v) => setSmoking(v as any)}
              accentColor="#FF5A4A"
            />

            <View style={{ height: 24 }} />
            {renderSectionLabel('Pets')}
            <ScaleSelector
              levels={[
                { value: 'no_pets', icon: 'x-circle', label: 'No Pets', desc: "I don't have or want pets" },
                { value: 'have_pets', icon: 'heart', label: 'I Have Pets', desc: 'My pet will live with us' },
                { value: 'open_to_pets', icon: 'smile', label: 'Open to Pets', desc: "Fine if roommate has pets" },
              ]}
              selected={pets || ''}
              onSelect={(v) => setPets(v as any)}
              accentColor="#FF5A4A"
            />
          </View>
        );

      case 'lifestyle':
        return (
          <View style={styles.stepInner}>
            {renderSectionLabel('Work Style')}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              <OptionCard icon="briefcase" label="At the Office" subtitle="Out all day" selected={workLocation === 'office_fulltime'} onPress={() => setWorkLocation('office_fulltime')} accentColor="#FF5A4A" />
              <OptionCard icon="monitor" label="Working from Home" subtitle="Home most days" selected={workLocation === 'wfh_fulltime'} onPress={() => setWorkLocation('wfh_fulltime')} accentColor="#FF5A4A" />
              <OptionCard icon="repeat" label="Hybrid" subtitle="Mix of both" selected={workLocation === 'hybrid'} onPress={() => setWorkLocation('hybrid')} accentColor="#FF5A4A" />
              <OptionCard icon="clock" label="It Varies" subtitle="Shift work / varies" selected={workLocation === 'irregular'} onPress={() => setWorkLocation('irregular')} accentColor="#FF5A4A" />
            </View>

            {workLocation && workLocation !== 'wfh_fulltime' ? (
              <>
                <View style={{ height: 16 }} />
                <View style={{ backgroundColor: theme.borderFaint, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: theme.surface2 }}>
                  <TransitInputs lines={[]} onLines={() => {}} hideLines draft={commute}
                    theme={{ ink: theme.text, ink2: theme.textFaint, line: theme.surface3, primary: palette.coral, primaryLight: theme.surface2, bg: theme.surface2 }} />
                </View>
              </>
            ) : null}

            <View style={{ height: 24 }} />
            {renderSectionLabel('Guests at Home')}
            <ScaleSelector
              levels={[
                { value: 'prefer_no_guests', icon: 'lock', label: 'No Guests', desc: 'Keep the home private' },
                { value: 'rarely', icon: 'user', label: 'Rarely', desc: 'Guests maybe once a month' },
                { value: 'occasionally', icon: 'users', label: 'Occasionally', desc: 'Weekends sometimes' },
                { value: 'frequently', icon: 'user-plus', label: 'Often', desc: 'Friends over regularly' },
              ]}
              selected={guestPolicy || ''}
              onSelect={(v) => setGuestPolicy(v as any)}
              accentColor="#FF5A4A"
            />

            <View style={{ height: 24 }} />
            {renderSectionLabel('Noise Level')}
            <ScaleSelector
              levels={[
                { value: 'prefer_quiet', icon: 'volume', label: 'Very Quiet', desc: 'I need near-silence to relax' },
                { value: 'normal_noise', icon: 'volume-1', label: 'Moderate', desc: 'Normal household sounds' },
                { value: 'loud_environments', icon: 'volume-2', label: 'Lively', desc: 'Love an active, buzzy home' },
              ]}
              selected={noiseTolerance || ''}
              onSelect={(v) => setNoiseTolerance(v as any)}
              accentColor="#FF5A4A"
            />
          </View>
        );

      case 'yourSetup':
        return (
          <View style={styles.stepInner}>
            {renderSectionLabel('Looking For')}
            <View style={{ flexDirection: 'row', gap: 14 }}>
              <Pressable
                onPress={() => setLookingFor('room')}
                style={[styles.bigCard, lookingFor === 'room' ? styles.bigCardActive : null]}
              >
                <View style={[styles.bigCardIcon, { backgroundColor: 'rgba(255,90,74,0.12)' }]}>
                  <Feather name="layout" size={28} color={lookingFor === 'room' ? palette.coral : theme.textFaint} />
                </View>
                <Text style={[styles.bigCardLabel, lookingFor === 'room' ? { color: '#C62F28' } : null]}>A Room</Text>
                <Text style={styles.bigCardDesc}>In a shared place</Text>
              </Pressable>
              <Pressable
                onPress={() => setLookingFor('entire_apartment')}
                style={[styles.bigCard, lookingFor === 'entire_apartment' ? styles.bigCardActive : null]}
              >
                <View style={[styles.bigCardIcon, { backgroundColor: 'rgba(62,207,142,0.12)' }]}>
                  <Feather name="home" size={28} color={lookingFor === 'entire_apartment' ? '#166534' : theme.textFaint} />
                </View>
                <Text style={[styles.bigCardLabel, lookingFor === 'entire_apartment' ? { color: '#166534' } : null]}>Full Apartment</Text>
                <Text style={styles.bigCardDesc}>An entire place</Text>
              </Pressable>
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { marginTop: 20 }]}>Move-in Date</Text>
              <Pressable style={styles.dateTrigger} onPress={() => setShowMoveInPicker(true)}>
                <Feather name="calendar" size={18} color={theme.textFaint} style={{ marginRight: 12 }} />
                <Text style={{ color: moveInDate ? theme.text : theme.textFaint, fontSize: 16, flex: 1 }}>
                  {moveInDate ? formatDate(moveInDate) : 'Select move-in date'}
                </Text>
                <Feather name="chevron-right" size={16} color={theme.textSecondary} />
              </Pressable>
              <DatePickerModal
                visible={showMoveInPicker}
                onClose={() => setShowMoveInPicker(false)}
                onConfirm={(date) => setMoveInDate(date)}
                mode="moveIn"
                title="Select Move-In Date"
                initialDate={moveInDate || undefined}
                tierLimit={getTierLimit((user?.subscription?.plan as 'basic' | 'plus' | 'elite') || 'basic')}
                userPlan={(user?.subscription?.plan as 'basic' | 'plus' | 'elite') || 'basic'}
              />
            </View>

            {lookingFor !== 'entire_apartment' ? (
              <>
                {renderSectionLabel('Private Bathroom')}
                <View style={{ flexDirection: 'row', gap: 14 }}>
                  <OptionCard icon="lock" label="Private" selected={privateBathroom === true} onPress={() => setPrivateBathroom(true)} wide={false} accentColor="#FF5A4A" />
                  <OptionCard icon="users" label="Shared is fine" selected={privateBathroom === false} onPress={() => setPrivateBathroom(false)} wide={false} accentColor="#FF5A4A" />
                </View>
              </>
            ) : null}

            <View style={{ height: 20 }} />
            {renderSectionLabel('How many roommates?')}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {[
                { v: 0, icon: 'star' as const, label: 'No Preference' },
                { v: 1, icon: 'user' as const, label: '1 Roommate' },
                { v: 2, icon: 'users' as const, label: '2 Roommates' },
                { v: 3, icon: 'users' as const, label: '3 Roommates' },
                { v: 4, icon: 'home' as const, label: '4+' },
              ].map(opt => (
                <OptionCard
                  key={opt.v}
                  icon={opt.icon}
                  label={opt.label}
                  selected={desiredRoommateCount === opt.v}
                  onPress={() => setDesiredRoommateCount(opt.v)}
                  accentColor="#FF5A4A"
                />
              ))}
            </View>

            {GENDER_PREFERENCES_ENABLED ? (
            <>
            <View style={{ height: 20 }} />
            <RoommateGenderOptIn
              value={{ optedIn: genderOptIn, preference: householdGenderPref }}
              onChange={(next) => { setGenderOptIn(next.optedIn); setHouseholdGenderPref(next.preference); }}
              userId={user?.id}
              ask={(o) => confirm(o)}
              colors={{ ink: theme.text, muted: theme.textMuted, primary: tokens.primary }}
            />
            </>
            ) : null}

            <View style={{ height: 20 }} />
            <Pressable
              onPress={() => setPiAutoMatchEnabled(!piAutoMatchEnabled)}
              style={[styles.piAutoCard, piAutoMatchEnabled ? styles.piAutoCardActive : null]}
            >
              <View style={styles.piAutoIcon}>
                <Feather name="cpu" size={22} color="#C62F28" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.piAutoLabel, piAutoMatchEnabled ? { color: '#C62F28' } : null]}>
                  Let Pi find your perfect group
                </Text>
                <Text style={styles.piAutoDesc}>
                  Pi automatically matches you with compatible roommates
                </Text>
              </View>
              <View style={[styles.piAutoToggle, piAutoMatchEnabled ? styles.piAutoToggleOn : null]}>
                <View style={[styles.piAutoToggleDot, piAutoMatchEnabled ? styles.piAutoToggleDotOn : null]} />
              </View>
            </Pressable>
          </View>
        );

      case 'interests':
        return (
          <View style={styles.stepInner}>
            <InterestCategoryBars selectedTags={interests} onChange={setInterests} maxTags={10} />
            {interests.length >= 3 ? (
              <Animated.View entering={FadeInDown.duration(300)} style={styles.vibeSummary}>
                <Feather name="zap" size={14} color={palette.amber} />
                <Text style={styles.vibeSummaryText}>{generateVibeSummary(interests)}</Text>
              </Animated.View>
            ) : null}
          </View>
        );

      case 'personality': {
        const PERSONALITY_QUESTIONS = [
          {
            id: 'q1',
            question: 'When you get home after a long day:',
            options: [
              { value: 'alone', icon: 'book' as const, label: 'Decompress alone quietly' },
              { value: 'music', icon: 'music' as const, label: 'Put on music and unwind' },
              { value: 'social', icon: 'phone' as const, label: 'Call friends or catch up' },
              { value: 'kitchen', icon: 'coffee' as const, label: 'Cook and relax in the kitchen' },
            ],
          },
          {
            id: 'q2',
            question: 'How do you handle issues with a roommate?',
            options: [
              { value: 'text', icon: 'message-circle' as const, label: 'Text \u2014 keeps things low pressure' },
              { value: 'direct', icon: 'message-square' as const, label: 'Face to face, direct and clear' },
              { value: 'meeting', icon: 'clipboard' as const, label: 'Sit down together and talk it out' },
              { value: 'flow', icon: 'smile' as const, label: 'Go with the flow, no drama' },
            ],
          },
          {
            id: 'q3',
            question: 'The kitchen after cooking:',
            options: [
              { value: 'immediate', icon: 'zap' as const, label: 'Cleaned up immediately' },
              { value: 'sameday', icon: 'clock' as const, label: 'Before end of day' },
              { value: 'nextday', icon: 'moon' as const, label: 'Next morning is fine' },
              { value: 'flexible', icon: 'meh' as const, label: "Doesn't bother me" },
            ],
          },
          {
            id: 'q4',
            question: 'What kind of roommate relationship?',
            options: [
              { value: 'friends', icon: 'heart' as const, label: 'Actual friends \u2014 hang out' },
              { value: 'friendly', icon: 'smile' as const, label: 'Friendly but independent' },
              { value: 'respectful', icon: 'home' as const, label: 'Respectful co-living' },
              { value: 'parallel', icon: 'arrow-right' as const, label: 'Ships passing \u2014 rarely see each other' },
            ],
          },
          {
            id: 'q5',
            question: 'How far can you commute?',
            options: [
              { value: 'under_20', icon: 'navigation' as const, label: 'Under 20 minutes' },
              { value: 'under_40', icon: 'map' as const, label: 'Up to 40 minutes' },
              { value: 'under_60', icon: 'clock' as const, label: 'Up to an hour' },
              { value: 'flexible', icon: 'globe' as const, label: 'Flexible \u2014 remote or any' },
            ],
          },
        ];

        return (
          <View style={styles.stepInner}>
            {PERSONALITY_QUESTIONS.map((q, qIdx) => (
              <Animated.View key={q.id} entering={FadeInDown.delay(qIdx * 50).duration(300)} style={styles.personalityBlock}>
                <Text style={styles.personalityQuestion}>{q.question}</Text>
                <View style={{ gap: 6 }}>
                  {q.options.map((opt) => {
                    const active = personalityAnswers[q.id] === opt.value;
                    return (
                      <Pressable
                        key={opt.value}
                        onPress={() => setPersonalityAnswers(prev => ({ ...prev, [q.id]: opt.value }))}
                        style={[styles.personalityOption, active ? styles.personalityOptionActive : null]}
                      >
                        <View style={[styles.personalityOptIcon, active ? { backgroundColor: 'rgba(255,90,74,0.15)' } : null]}>
                          <Feather name={opt.icon} size={16} color={active ? palette.coral : theme.textFaint} />
                        </View>
                        <Text style={[styles.personalityOptLabel, active ? { color: '#C62F28' } : null]}>{opt.label}</Text>
                        {active ? <Feather name="check" size={14} color={palette.coral} /> : null}
                      </Pressable>
                    );
                  })}
                </View>
              </Animated.View>
            ))}
          </View>
        );
      }

      case 'finalWords':
        return (
          <View style={styles.stepInner}>
            {renderSectionLabel('In your own words')}
            <Text style={{ color: theme.textMuted, fontSize: 14, marginBottom: 12, lineHeight: 18 }}>
              Write anything you want potential roommates to know about you.
            </Text>
            <View style={styles.snippetRow}>
              {PROFILE_NOTE_SNIPPETS.map((s, i) => (
                <Pressable key={i} onPress={() => setProfileNote(s.text)} style={styles.snippetChip}>
                  <Text style={styles.snippetChipText}>{s.label}</Text>
                </Pressable>
              ))}
            </View>
            <View style={[styles.letterInput, profileNote.length > 0 ? { borderColor: palette.coral } : null]}>
              <TextInput
                style={styles.letterTextInput}
                value={profileNote}
                onChangeText={(text) => setProfileNote(text.slice(0, profileNoteCharLimit))}
                placeholder="e.g. I work from home so I'm around a lot during the day, but I wear headphones and stay in my room..."
                placeholderTextColor="#65676B"
                multiline
                maxLength={profileNoteCharLimit}
              />
              <Text style={[styles.charCount, profileNote.length > profileNoteCharLimit * 0.9 ? { color: '#B91C1C' } : null]}>
                {profileNote.length}/{profileNoteCharLimit}
              </Text>
            </View>
            <View style={styles.piHint}>
              <Feather name="zap" size={14} color={palette.coral} />
              <Text style={styles.piHintText}>Pi reads this when roommates ask about you</Text>
            </View>

            <View style={{ height: 28 }} />
            {renderSectionLabel('Describe your dream roommate')}
            <Text style={{ color: theme.textMuted, fontSize: 14, marginBottom: 12, lineHeight: 18 }}>
              Tell Pi exactly what you're looking for. The more specific, the better your matches.
            </Text>
            <View style={styles.snippetRow}>
              {IDEAL_SNIPPETS.map((s, i) => (
                <Pressable key={i} onPress={() => setIdealRoommateText(s.text)} style={styles.snippetChip}>
                  <Text style={styles.snippetChipText}>{s.label}</Text>
                </Pressable>
              ))}
            </View>
            <View style={[styles.letterInput, idealRoommateText.length > 0 ? { borderColor: palette.amber } : null]}>
              <TextInput
                style={styles.letterTextInput}
                value={idealRoommateText}
                onChangeText={(text) => setIdealRoommateText(text.slice(0, idealRoommateCharLimit))}
                placeholder="e.g. Someone who's clean but not uptight. Ideally on a similar schedule..."
                placeholderTextColor="#65676B"
                multiline
                maxLength={idealRoommateCharLimit}
              />
              <Text style={[styles.charCount, idealRoommateText.length > idealRoommateCharLimit * 0.9 ? { color: '#B91C1C' } : null]}>
                {idealRoommateText.length}/{idealRoommateCharLimit}
              </Text>
            </View>
            <View style={[styles.piHint, { backgroundColor: 'rgba(255,90,74,0.08)' }]}>
              <Feather name="cpu" size={14} color="#C62F28" />
              <Text style={styles.piHintText}>Pi reads this to find people who actually fit</Text>
            </View>
            <TouchableOpacity onPress={() => isLastStep ? handleSave() : goNext()} style={{ alignItems: 'center', marginTop: 16 }}>
              <Text style={{ color: theme.textMuted, fontSize: 14 }}>Skip for now</Text>
            </TouchableOpacity>
          </View>
        );

      default:
        return null;
    }
  };

  if (wholePrefsStep && user?.id) {
    const finishWhole = async () => { await completeOnboardingStep(nextStepAfterProfile(user)); };
    return (
      <View style={{ flex: 1, backgroundColor: theme.background, paddingTop: insets.top + 10 }}>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
          <Text style={{ fontSize: 22, fontWeight: '800', color: theme.text, marginBottom: 4 }}>Your apartment search</Text>
          <Text style={{ fontSize: 14, color: theme.textMuted, marginBottom: 16 }}>A few quick answers so we can show the apartments that fit</Text>
          <WholeApartmentPrefsForm userId={user.id} p={isDark ? WA_DARK : WA_LIGHT} stepped onSaved={finishWhole} onSkip={finishWhole} />
        </ScrollView>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={0}
    >
      <View style={{ paddingTop: insets.top + 10, backgroundColor: theme.background }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 10, gap: 10 }}>
          <Pressable
            onPress={() => {
              const parent = navigation.getParent?.();
              if (user?.role === 'renter') {
                if (parent) parent.navigate('Explore');
                else { try { (navigation as any).navigate('Explore'); } catch {} }
              } else {
                if (parent) parent.navigate('Dashboard', { screen: 'DashboardMain' });
                else { try { (navigation as any).navigate('DashboardMain'); } catch {} }
              }
            }}
            hitSlop={8}
          >
            <RhomeLogo variant="icon-only" size="sm" />
          </Pressable>
          <TouchableOpacity onPress={goBack} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
            <Feather name="arrow-left" size={22} color={theme.text} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: theme.text }} numberOfLines={1}>
              {isMissingMode ? `${currentFilteredIndex + 1} of ${stepsToShow.length}` : (isOnboarding ? 'Create Profile' : 'Edit Profile')}
            </Text>
          </View>
          {isMissingMode ? (
            <Pressable onPress={() => navigation.goBack()} style={styles.navButton}>
              <Feather name="x" size={24} color={theme.textMuted} />
            </Pressable>
          ) : !isLastStep && !isOnboarding ? (
            // CTO-60: onboarding is short (2-3 steps) and required, so there is no Skip while onboarding.
            <Pressable
              onPress={async () => {
                setDirection('forward');
                setCurrentFilteredIndex(prev => Math.min(prev + 1, stepsToShow.length - 1));
                try {
                  await saveAll();
                } catch (e) {
                  console.warn('[ProfileQuestionnaire] Skip save failed:', e);
                }
              }}
              hitSlop={8}
              style={{ paddingHorizontal: 4, paddingVertical: 4 }}
            >
              <Text style={{ color: theme.textMuted, fontSize: 14 }}>Skip</Text>
            </Pressable>
          ) : null}
        </View>
        {!isOnboarding && !isMissingMode && isWholeRenterProfile(user?.profileData) ? (
          <Pressable
            onPress={() => (navigation as any).navigate('ApartmentPreferences')}
            style={{ marginHorizontal: 16, marginBottom: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.border, flexDirection: 'row', alignItems: 'center', gap: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Apartment preferences"
          >
            <Feather name="home" size={16} color={theme.text} />
            <Text style={{ flex: 1, color: theme.text, fontWeight: '600' }}>Apartment preferences</Text>
            <Feather name="chevron-right" size={18} color={theme.textMuted} />
          </Pressable>
        ) : null}
        <View style={styles.progressWrap}>
          <ProgressBar currentStep={currentFilteredIndex} totalSteps={stepsToShow.length} />
        </View>
      </View>

      <ScrollView
        key={currentStepId}
        style={styles.scrollContent}
        contentContainerStyle={styles.scrollContentContainer}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <LinearGradient
          colors={STEP_ACCENT_COLORS[currentStepId] || ['transparent', 'transparent']}
          style={styles.backgroundOrb}
        />

        {milestone ? <MilestoneToast text={milestone} /> : null}

        <Animated.View
          key={currentStepId}
          entering={direction === 'forward' ? FadeInRight.duration(280).springify() : FadeInLeft.duration(280).springify()}
        >
          <View style={styles.stepHeader}>
            <View style={styles.stepIconWrap}>
              <Feather name={STEP_ICONS[currentStepId]} size={28} color={palette.coral} />
            </View>
            <Text style={styles.stepTitle}>
              {isPlaceSeekerUser ? (PLACE_SEEKER_TITLES[currentStepId] || STEP_TITLES[currentStepId]) : STEP_TITLES[currentStepId]}
            </Text>
            <Text style={styles.stepSubtitle}>
              {isPlaceSeekerUser ? (PLACE_SEEKER_SUBTITLES[currentStepId] || STEP_SUBTITLES[currentStepId]) : STEP_SUBTITLES[currentStepId]}
            </Text>
          </View>
          {renderStepContent()}
        </Animated.View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: keyboardVisible ? 8 : Math.max(insets.bottom, 16) + 80 }]}>
        {isLastStep ? (
          <Animated.View style={pulseStyle}>
            <Pressable
              style={{ overflow: 'hidden', borderRadius: 16, opacity: isSaving ? 0.7 : 1 }}
              onPress={handleSave}
              disabled={isSaving}
            >
              <LinearGradient
                colors={isStepValid ? [palette.coral, palette.coral] : [theme.borderLight, theme.border]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.nextButton}
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color={theme.text} />
                ) : (
                  <>
                    <Text style={styles.nextButtonText}>Let's Go!</Text>
                    <Feather name="check" size={20} color={theme.text} />
                  </>
                )}
              </LinearGradient>
            </Pressable>
          </Animated.View>
        ) : (
          <Animated.View style={pulseStyle}>
            <Pressable
              style={{ overflow: 'hidden', borderRadius: 16 }}
              onPress={goNext}
            >
              <LinearGradient
                colors={isStepValid ? [palette.coral, palette.coral] : [theme.borderLight, theme.border]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.nextButton}
              >
                <Text style={styles.nextButtonText}>Continue</Text>
                <Feather name="arrow-right" size={20} color={theme.text} />
              </LinearGradient>
            </Pressable>
          </Animated.View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: WAVE2_D3.canvas,
  },
  navButton: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  progressWrap: {
    paddingHorizontal: 24,
    paddingTop: 6,
    paddingBottom: 2,
  },
  scrollContent: {
    flex: 1,
  },
  scrollContentContainer: {
    paddingBottom: 32,
  },
  backgroundOrb: {
    position: 'absolute',
    top: -100,
    left: -50,
    width: SCREEN_WIDTH + 100,
    height: 400,
    borderRadius: 200,
  },
  stepHeader: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 24,
    paddingHorizontal: 24,
  },
  stepIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: 'rgba(255,90,74,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,90,74,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  stepBadge: {
    backgroundColor: theme.borderSubtle,
    borderWidth: 1,
    borderColor: theme.surface3,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginBottom: 10,
  },
  stepBadgeText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textMuted,
  },
  stepTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: theme.text,
    textAlign: 'center',
    letterSpacing: -0.5,
    marginBottom: 8,
  },
  stepSubtitle: {
    fontSize: 14,
    color: theme.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  stepInner: {
    paddingHorizontal: 24,
    paddingBottom: 32,
  },
  stepContainer: {
    paddingHorizontal: 24,
    paddingBottom: 32,
  },

  mainPhotoSlot: { borderRadius: 16,
    width: SCREEN_WIDTH * 0.55,
    height: SCREEN_WIDTH * 0.7,
    borderWidth: 2,
    borderColor: 'rgba(255,90,74,0.4)',
    borderStyle: 'dashed',
    overflow: 'hidden',
  },
  mainPhotoEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  cameraIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(255,90,74,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addPhotoLabel: {
    fontSize: 14,
    color: theme.textFaint,
  },
  mainRibbon: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(255,90,74,0.9)',
    paddingVertical: 6,
    alignItems: 'center',
  },
  mainRibbonText: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  secondaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
  },
  secondarySlot: { borderRadius: 16,
    width: (SCREEN_WIDTH - 80) / 3,
    height: (SCREEN_WIDTH - 80) / 3,
    borderWidth: 1.5,
    borderColor: theme.surface2,
    borderStyle: 'dashed',
    backgroundColor: theme.card,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  removeBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,59,48,0.9)',
    zIndex: 10,
  },
  photoHint: {
    fontSize: 14,
    color: theme.textFaint,
    textAlign: 'center',
    marginTop: 14,
  },

  inputGroup: {
    marginBottom: 18,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textMuted,
    marginBottom: 8,
  },
  textInput: {
    height: 52,
    backgroundColor: theme.background,
    borderWidth: 1.5, borderColor: theme.border,
    borderRadius: 14,
    paddingHorizontal: 18,
    fontSize: 16,
    color: theme.text,
  },
  bioInput: {
    height: 140,
    backgroundColor: theme.background,
    borderWidth: 1.5, borderColor: theme.border,
    borderRadius: 14,
    paddingTop: 16,
    paddingBottom: 16,
    paddingHorizontal: 18,
    fontSize: 16,
    lineHeight: 22,
    color: theme.text,
    textAlignVertical: 'top',
  },
  dateTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.background,
    borderWidth: 1.5, borderColor: theme.border,
    borderRadius: 14,
    height: 52,
    paddingHorizontal: 18,
  },
  ageReveal: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
  },
  ageRevealText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#166534',
  },
  zodiacBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,176,0,0.12)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,176,0,0.25)',
  },
  zodiacText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#7A4B00',
  },

  sectionLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
    marginTop: 8,
  },
  sectionBar: {
    width: 3,
    height: 16,
    borderRadius: 2,
    backgroundColor: palette.coral,
  },
  sectionLabelText: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.text,
  },
  questionText: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.text,
    marginBottom: 14,
    marginTop: 4,
  },

  selectionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.card,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1.5, borderColor: 'rgba(17,17,17,0.08)',
    gap: 12,
  },
  selectionCardIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectionCardLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.text,
  },
  selectionCardSubtitle: {
    fontSize: 14,
    color: theme.textFaint,
    marginTop: 2,
  },

  optionCard: {
    backgroundColor: theme.card,
    borderWidth: 2, borderColor: theme.border,
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 12,
    alignItems: 'center',
    gap: 8,
  },
  optionCardIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionCardLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.text,
    textAlign: 'center',
  },
  optionCardSubtitle: {
    fontSize: 14,
    color: theme.textFaint,
    textAlign: 'center',
  },

  scaleItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.card,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1.5, borderColor: theme.border,
    gap: 12,
  },
  scaleIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scaleLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.text,
  },
  scaleDesc: {
    fontSize: 14,
    color: theme.textFaint,
    marginTop: 2,
  },

  budgetBar: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 16,
  },
  budgetGradient: {
    flex: 1,
    borderRadius: 3,
  },
  budgetRangeRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 12,
    marginBottom: 8,
  },
  budgetRangeLabel: {
    fontSize: 14,
    color: '#4B5563',
    marginBottom: 4,
  },
  budgetInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.background,
    borderWidth: 1,
    borderColor: theme.surface2,
    borderRadius: 12,
    height: 52,
    paddingHorizontal: 18,
  },
  budgetPrefix: {
    fontSize: 18,
    color: theme.textFaint,
    marginRight: 8,
  },
  budgetRangeInput: {
    flex: 1,
    fontSize: 16,
    color: theme.text,
  },
  budgetRangeSeparator: {
    color: '#4B5563',
    marginBottom: 16,
  },
  budgetZoneLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textMuted,
    textAlign: 'center',
    marginBottom: 8,
  },
  neighborhoodChip: { minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,90,74,0.15)',
    borderRadius: 10,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: palette.coral,
  },
  neighborhoodChipText: {
    fontSize: 14,
    color: '#C62F28',
    marginRight: 6,
  },
  boroughSection: { borderRadius: 16,
    backgroundColor: theme.card,
    borderWidth: 1, borderColor: theme.border,
    overflow: 'hidden',
  },
  boroughHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  boroughCount: {
    backgroundColor: 'rgba(255,90,74,0.2)',
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 1,
  },
  boroughHoods: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingHorizontal: 12,
    paddingBottom: 12,
  },
  hoodChip: { minHeight: 44, justifyContent: 'center',
    backgroundColor: theme.card,
    borderRadius: 10,
    paddingVertical: 7,
    paddingHorizontal: 11,
    borderWidth: 1.5, borderColor: theme.border,
  },
  hoodChipActive: {
    backgroundColor: 'rgba(255,90,74,0.15)',
    borderColor: palette.coral,
  },

  dealbreakersHint: {
    fontSize: 14,
    color: '#4B5563',
    lineHeight: 20,
    marginBottom: 16,
  },
  dealbreakersFootnote: {
    fontSize: 14,
    color: theme.textSecondary,
    textAlign: 'center',
    marginTop: 16,
  },
  dealbreakerCount: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    justifyContent: 'center',
    marginTop: 16,
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: 'rgba(231,76,60,0.08)',
    borderRadius: 10,
    alignSelf: 'center',
  },
  dealbreakerCountText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#B91C1C',
  },

  bigCard: {
    flex: 1,
    backgroundColor: theme.card,
    borderWidth: 2, borderColor: theme.border,
    borderRadius: 16,
    paddingVertical: 24,
    alignItems: 'center',
    gap: 10,
  },
  bigCardActive: {
    borderColor: palette.coral,
    backgroundColor: 'rgba(255,90,74,0.08)',
  },
  bigCardIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bigCardLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.text,
  },
  bigCardDesc: {
    fontSize: 14,
    color: theme.textFaint,
  },

  piAutoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    backgroundColor: theme.card,
    borderWidth: 2, borderColor: theme.border,
    borderRadius: 16,
    gap: 14,
  },
  piAutoCardActive: {
    borderColor: '#FF5A4A',
    backgroundColor: 'rgba(255,90,74,0.08)',
  },
  piAutoIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(255,90,74,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  piAutoLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
  },
  piAutoDesc: {
    fontSize: 14,
    color: theme.textFaint,
    marginTop: 2,
  },
  piAutoToggle: {
    width: 44,
    height: 24,
    borderRadius: 12,
    backgroundColor: theme.borderLight,
    padding: 2,
    justifyContent: 'center',
  },
  piAutoToggleOn: {
    backgroundColor: '#C62F28',
  },
  piAutoToggleDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#666',
  },
  piAutoToggleDotOn: {
    backgroundColor: theme.card,
    alignSelf: 'flex-end',
  },

  vibeSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 16,
    padding: 14,
    backgroundColor: 'rgba(255,176,0,0.08)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,176,0,0.2)',
  },
  vibeSummaryText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#7A4B00',
    flex: 1,
  },

  personalityBlock: {
    marginBottom: 24,
  },
  personalityQuestion: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.text,
    marginBottom: 10,
  },
  personalityOption: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.card,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1.5, borderColor: theme.border,
    gap: 10,
  },
  personalityOptionActive: {
    borderColor: palette.coral,
    backgroundColor: 'rgba(255,90,74,0.08)',
    borderLeftWidth: 4,
    borderLeftColor: palette.coral,
  },
  personalityOptIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: theme.borderFaint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  personalityOptLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    color: '#4B5563',
  },

  letterInput: {
    backgroundColor: theme.background,
    borderRadius: 16,
    borderWidth: 2, borderColor: theme.border,
    padding: 16,
  },
  letterTextInput: {
    color: theme.text,
    fontSize: 16,
    lineHeight: 22,
    minHeight: 100,
    textAlignVertical: 'top',
  },
  charCount: {
    color: theme.textFaint,
    fontSize: 14,
    textAlign: 'right',
    marginTop: 8,
  },
  snippetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  snippetChip: { minHeight: 44, justifyContent: 'center',
    backgroundColor: theme.surface2,
    borderRadius: 10,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: theme.surface3,
  },
  snippetChipText: {
    fontSize: 14,
    color: theme.textMuted,
  },
  piHint: {
    flexDirection: 'row',
    gap: 10,
    padding: 14,
    backgroundColor: 'rgba(255,90,74,0.08)',
    borderRadius: 14,
    marginTop: 12,
    alignItems: 'center',
  },
  piHintText: {
    color: theme.textMuted,
    fontSize: 14,
    flex: 1,
    lineHeight: 18,
  },

  milestoneToast: {
    marginHorizontal: 24,
    marginBottom: 16,
    borderRadius: 14,
    overflow: 'hidden',
  },
  milestoneGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 14,
  },
  milestoneText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.text,
    flex: 1,
  },

  footer: {
    paddingHorizontal: 24,
    paddingTop: 12,
  },
  nextButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 56,
    borderRadius: 16,
    gap: 8,
  },
  nextButtonText: {
    fontSize: 17,
    fontWeight: '700',
    color: theme.text,
  },
});

export const ProfileQuestionnaireScreen = () => <NativeProfileEntry />;
