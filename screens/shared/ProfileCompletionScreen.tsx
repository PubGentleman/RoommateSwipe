import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  Platform,
  Dimensions,
  Keyboard,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '../../components/VectorIcons';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import Animated, {
  FadeInRight,
  FadeInLeft,
  FadeOutLeft,
  FadeOutRight,
  FadeIn,
} from 'react-native-reanimated';
import { useAuth } from '../../contexts/AuthContext';
import { OccupationBarSelector } from '../../components/OccupationBarSelector';
import { INTEREST_TAGS } from '../../constants/interestTags';
import {
  PricePickerPair,
  STANDARD_MIN_OPTIONS,
  STANDARD_MAX_OPTIONS,
  STANDARD_MAX_VALUE,
  formatPriceDisplay,
  normalizeToOption,
} from '../../components/PricePicker';

const ACCENT = '#ff6b5b';
const BG = '#0d0d0d';
const CARD_BG = '#1a1a1a';
const BORDER = 'rgba(255,255,255,0.08)';
const BIO_MAX = 150;
const SCREEN_WIDTH = Dimensions.get('window').width;

type HostStepId = 'photo' | 'bio' | 'occupation' | 'lifestyle' | 'interests' | 'budget';

const ALL_STEPS: HostStepId[] = ['photo', 'bio', 'occupation', 'lifestyle', 'interests', 'budget'];
const SIMPLE_STEPS: HostStepId[] = ['photo', 'bio'];

const STEP_TITLES: Record<HostStepId, string> = {
  photo: 'Show yourself',
  bio: 'Introduce yourself',
  occupation: 'What do you do?',
  lifestyle: 'Your living style',
  interests: 'What are you into?',
  budget: 'Your budget range',
};

const STEP_SUBTITLES: Record<HostStepId, string> = {
  photo: 'Tenants want to know who they\'re living with. Add a profile photo.',
  bio: 'A quick intro helps tenants feel comfortable reaching out.',
  occupation: 'Knowing your work life helps find compatible roommates.',
  lifestyle: 'Select the tags that describe how you live at home.',
  interests: 'Pick what resonates. This helps renters see if you\'d vibe.',
  budget: 'Set your ideal price range for the space.',
};

const STEP_ICONS: Record<HostStepId, string> = {
  photo: 'camera',
  bio: 'edit-3',
  occupation: 'briefcase',
  lifestyle: 'sun',
  interests: 'star',
  budget: 'dollar-sign',
};

const STEP_ACCENT_COLORS: Record<HostStepId, string[]> = {
  photo: ['rgba(255,107,91,0.10)', 'rgba(255,107,91,0)'],
  bio: ['rgba(108,92,231,0.10)', 'rgba(108,92,231,0)'],
  occupation: ['rgba(39,174,96,0.10)', 'rgba(39,174,96,0)'],
  lifestyle: ['rgba(168,85,247,0.10)', 'rgba(168,85,247,0)'],
  interests: ['rgba(241,196,15,0.10)', 'rgba(241,196,15,0)'],
  budget: ['rgba(52,152,219,0.10)', 'rgba(52,152,219,0)'],
};

const LIFESTYLE_OPTIONS = [
  { id: 'early_bird', label: 'Early Bird', icon: 'sunrise' },
  { id: 'night_owl', label: 'Night Owl', icon: 'moon' },
  { id: 'quiet', label: 'Quiet', icon: 'volume-x' },
  { id: 'social', label: 'Social', icon: 'users' },
  { id: 'pet_friendly', label: 'Pet-Friendly', icon: 'heart' },
  { id: 'no_pets', label: 'No Pets', icon: 'x-circle' },
  { id: 'non_smoker', label: 'Non-Smoker', icon: 'wind' },
  { id: 'clean_freak', label: 'Clean Freak', icon: 'check-circle' },
  { id: 'relaxed', label: 'Relaxed', icon: 'coffee' },
  { id: 'fitness', label: 'Fitness', icon: 'activity' },
  { id: 'remote_work', label: 'Remote Work', icon: 'monitor' },
  { id: 'student', label: 'Student', icon: 'book' },
];

export const ProfileCompletionScreen = () => {
  const { user, updateUser } = useAuth();
  const navigation = useNavigation();
  const route = useRoute();
  const insets = useSafeAreaInsets();

  const isAgent = user?.hostType === 'agent';
  const isCompany = user?.hostType === 'company';
  const isHostProfessional = isAgent || isCompany;
  const hasRoomListings = (route.params as any)?.hasRoomListings === true;
  const hostLivesInListing = hasRoomListings;
  const isHostEntireOnly = user?.role === 'host' && !isHostProfessional && !hostLivesInListing;

  const searchType = user?.profileData?.apartment_search_type;
  const isPlaceSeeker = !!searchType && searchType !== 'with_roommates';
  const skipRoommateFields = isHostProfessional || isPlaceSeeker || isHostEntireOnly;

  const steps = useMemo(() => {
    if (skipRoommateFields) return SIMPLE_STEPS;
    return ALL_STEPS;
  }, [skipRoommateFields]);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [direction, setDirection] = useState<'forward' | 'back'>('forward');
  const [saving, setSaving] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => setKeyboardVisible(true),
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setKeyboardVisible(false),
    );
    return () => { showSub.remove(); hideSub.remove(); };
  }, []);

  const currentStep = steps[Math.min(currentIndex, steps.length - 1)];
  const isFirst = currentIndex === 0;
  const isLast = currentIndex === steps.length - 1;
  const progress = ((currentIndex + 1) / steps.length) * 100;

  const [photo, setPhoto] = useState<string | null>(
    user?.profilePicture || (user?.photos?.length ? user.photos[0] : null),
  );
  const [bio, setBio] = useState(user?.profileData?.bio || '');
  const [occupation, setOccupation] = useState(
    user?.profileData?.occupation || (isAgent ? 'Real Estate Agent' : ''),
  );
  const [lifestyleTags, setLifestyleTags] = useState<string[]>(() => {
    const prefs = user?.profileData?.preferences;
    const tags: string[] = [];
    if (prefs?.sleepSchedule === 'early') tags.push('early_bird');
    if (prefs?.sleepSchedule === 'late') tags.push('night_owl');
    if (prefs?.noiseTolerance === 'quiet') tags.push('quiet');
    if (prefs?.noiseTolerance === 'social' || prefs?.guestPolicy === 'anytime') tags.push('social');
    if (prefs?.pets === 'have' || prefs?.pets === 'ok') tags.push('pet_friendly');
    if (prefs?.smoking === 'no') tags.push('non_smoker');
    if (prefs?.cleanliness === 'very_clean') tags.push('clean_freak');
    return tags;
  });
  const [interestTags, setInterestTags] = useState<string[]>(user?.profileData?.interests || []);
  const [budgetMin, setBudgetMin] = useState<number>(() => {
    const b = user?.profileData?.budget;
    if (!b) return 1000;
    const str = String(b);
    const nums = str.match(/[\d,]+/g);
    if (nums && nums.length > 0) {
      const val = parseInt(nums[0].replace(/,/g, ''), 10);
      if (!isNaN(val)) return normalizeToOption(val, STANDARD_MIN_OPTIONS);
    }
    return 1000;
  });
  const [budgetMax, setBudgetMax] = useState<number>(() => {
    const b = user?.profileData?.budget;
    if (!b) return 2000;
    const str = String(b);
    const nums = str.match(/[\d,]+/g);
    if (nums && nums.length >= 2) {
      const val = parseInt(nums[1].replace(/,/g, ''), 10);
      if (!isNaN(val)) return normalizeToOption(val, STANDARD_MAX_OPTIONS);
    }
    if (str.includes('+')) return STANDARD_MAX_VALUE;
    return 2000;
  });
  const [budgetTouched, setBudgetTouched] = useState<boolean>(() => !!user?.profileData?.budget);

  const isStepValid = useMemo(() => {
    switch (currentStep) {
      case 'photo':
        return !!photo;
      case 'bio':
        return bio.trim().length >= 20;
      case 'occupation':
        return !!occupation;
      case 'lifestyle':
        return lifestyleTags.length >= 2;
      case 'interests':
        return interestTags.length >= 3;
      case 'budget':
        return true;
      default:
        return true;
    }
  }, [currentStep, photo, bio, occupation, lifestyleTags, interestTags]);

  const handlePickPhoto = useCallback(async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (!result.canceled && result.assets[0]) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setPhoto(result.assets[0].uri);
    }
  }, []);

  const toggleLifestyle = useCallback((id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setLifestyleTags(prev => prev.includes(id) ? prev.filter(t => t !== id) : [...prev, id]);
  }, []);

  const toggleInterest = useCallback((id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setInterestTags(prev => prev.includes(id) ? prev.filter(t => t !== id) : [...prev, id]);
  }, []);

  const handleNext = useCallback(() => {
    Keyboard.dismiss();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setDirection('forward');
    setCurrentIndex(prev => Math.min(prev + 1, steps.length - 1));
  }, [steps.length]);

  const handleBack = useCallback(() => {
    Keyboard.dismiss();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setDirection('back');
    setCurrentIndex(prev => Math.max(prev - 1, 0));
  }, []);

  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      const sleepSchedule = lifestyleTags.includes('early_bird')
        ? 'early'
        : lifestyleTags.includes('night_owl')
          ? 'late'
          : 'flexible';
      const cleanliness = lifestyleTags.includes('clean_freak')
        ? 'very_clean'
        : lifestyleTags.includes('relaxed')
          ? 'relaxed'
          : 'average';
      const noiseTolerance = lifestyleTags.includes('quiet')
        ? 'quiet'
        : lifestyleTags.includes('social')
          ? 'social'
          : 'moderate';
      const guestPolicy = lifestyleTags.includes('social') ? 'anytime' : 'sometimes';
      const pets = lifestyleTags.includes('pet_friendly')
        ? 'ok'
        : lifestyleTags.includes('no_pets')
          ? 'no'
          : undefined;
      const smoking = lifestyleTags.includes('non_smoker') ? 'no' : undefined;

      const budgetStr = budgetTouched
        ? `${formatPriceDisplay(budgetMin)}–${formatPriceDisplay(budgetMax)}/mo`
        : user?.profileData?.budget || undefined;

      const updates: any = {
        profilePicture: photo || user?.profilePicture,
        photos: photo
          ? [photo, ...(user?.photos || []).filter((p: string) => p !== photo)]
          : user?.photos,
        profileData: {
          ...user?.profileData,
          bio: bio.trim(),
          occupation: isAgent ? 'Real Estate Agent' : occupation,
          budget: budgetStr,
          interests: interestTags,
          preferences: {
            ...user?.profileData?.preferences,
            sleepSchedule,
            cleanliness,
            noiseTolerance,
            guestPolicy,
            ...(pets ? { pets } : {}),
            ...(smoking ? { smoking } : {}),
          },
        },
      };
      await updateUser(updates);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      navigation.goBack();
    } catch {
      if (Platform.OS === 'web') {
        window.alert('Failed to save. Please try again.');
      }
    } finally {
      setSaving(false);
    }
  }, [
    lifestyleTags, budgetTouched, budgetMin, budgetMax, photo, bio, occupation,
    isAgent, interestTags, user, updateUser, navigation,
  ]);

  const enterAnim = direction === 'forward' ? FadeInRight.duration(280) : FadeInLeft.duration(280);
  const exitAnim = direction === 'forward' ? FadeOutLeft.duration(200) : FadeOutRight.duration(200);

  const renderStepContent = () => {
    switch (currentStep) {
      case 'photo':
        return (
          <View style={s.stepBody}>
            <Pressable style={s.photoCard} onPress={handlePickPhoto}>
              {photo ? (
                <Image source={{ uri: photo }} style={s.photoPrev} contentFit="cover" />
              ) : (
                <View style={s.photoPlaceholder}>
                  <View style={s.photoIconCircle}>
                    <Feather name="camera" size={32} color="rgba(255,255,255,0.4)" />
                  </View>
                  <Text style={s.photoPlaceholderText}>Tap to add photo</Text>
                </View>
              )}
            </Pressable>
            {photo ? (
              <Pressable style={s.changePhotoBtn} onPress={handlePickPhoto}>
                <Feather name="refresh-cw" size={14} color={ACCENT} />
                <Text style={s.changePhotoText}>Change photo</Text>
              </Pressable>
            ) : null}
            <Text style={s.photoHint}>Profiles with photos get 8x more matches</Text>
          </View>
        );

      case 'bio':
        return (
          <View style={s.stepBody}>
            <View style={s.inputCard}>
              <TextInput
                style={s.bioInput}
                value={bio}
                onChangeText={t => setBio(t.slice(0, BIO_MAX))}
                placeholder={
                  isAgent
                    ? 'Tell renters about your experience and specialties...'
                    : isCompany
                      ? 'Describe your company and the properties you manage...'
                      : 'Tell people about yourself — work, hobbies, what you\'re like at home...'
                }
                placeholderTextColor="rgba(255,255,255,0.25)"
                multiline
                maxLength={BIO_MAX}
                textAlignVertical="top"
              />
              <Text
                style={[
                  s.charCount,
                  bio.trim().length < 20 ? { color: ACCENT } : null,
                ]}
              >
                {bio.trim().length < 20
                  ? `${20 - bio.trim().length} more chars needed`
                  : `${bio.length}/${BIO_MAX}`}
              </Text>
            </View>
          </View>
        );

      case 'occupation':
        return (
          <View style={s.stepBody}>
            <OccupationBarSelector selectedOccupation={occupation} onChange={setOccupation} />
          </View>
        );

      case 'lifestyle':
        return (
          <View style={s.stepBody}>
            <Text style={s.tagHint}>Select at least 2</Text>
            <View style={s.tagGrid}>
              {LIFESTYLE_OPTIONS.map(opt => {
                const selected = lifestyleTags.includes(opt.id);
                return (
                  <Pressable
                    key={opt.id}
                    style={[s.tag, selected ? s.tagSelected : null]}
                    onPress={() => toggleLifestyle(opt.id)}
                  >
                    <Feather
                      name={opt.icon as any}
                      size={15}
                      color={selected ? ACCENT : 'rgba(255,255,255,0.45)'}
                    />
                    <Text style={[s.tagText, selected ? s.tagTextSelected : null]}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        );

      case 'interests':
        return (
          <View style={s.stepBody}>
            <Text style={s.tagHint}>Select at least 3</Text>
            {Object.entries(INTEREST_TAGS).map(([key, category]) => (
              <View key={key} style={s.tagCategory}>
                <Text style={s.tagCatLabel}>{category.label}</Text>
                <View style={s.tagGrid}>
                  {category.tags.map(tag => {
                    const selected = interestTags.includes(tag.id);
                    return (
                      <Pressable
                        key={tag.id}
                        style={[s.tag, selected ? s.tagSelected : null]}
                        onPress={() => toggleInterest(tag.id)}
                      >
                        <Text style={[s.tagText, selected ? s.tagTextSelected : null]}>
                          {tag.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </View>
        );

      case 'budget':
        return (
          <View style={s.stepBody}>
            <PricePickerPair
              minValue={budgetMin}
              maxValue={budgetMax}
              onMinChange={val => { setBudgetMin(val); setBudgetTouched(true); }}
              onMaxChange={val => { setBudgetMax(val); setBudgetTouched(true); }}
              height={140}
            />
          </View>
        );

      default:
        return null;
    }
  };

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <Pressable
          onPress={() => {
            if (isFirst) {
              navigation.goBack();
            } else {
              handleBack();
            }
          }}
          style={s.headerBtn}
          hitSlop={12}
        >
          <Feather name="chevron-left" size={24} color="rgba(255,255,255,0.7)" />
        </Pressable>

        <View style={s.progressRow}>
          {steps.map((_, i) => (
            <View
              key={i}
              style={[
                s.progressDot,
                i <= currentIndex ? s.progressDotActive : null,
                i === currentIndex ? s.progressDotCurrent : null,
              ]}
            />
          ))}
        </View>

        <View style={s.headerBtn}>
          <Text style={s.stepCounter}>
            {currentIndex + 1}/{steps.length}
          </Text>
        </View>
      </View>

      <View style={s.progressBar}>
        <LinearGradient
          colors={[ACCENT, '#e83a2a']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[s.progressFill, { width: `${Math.max(progress, 5)}%` }]}
        />
      </View>

      <ScrollView
        style={s.scroll}
        contentContainerStyle={[s.scrollContent, { paddingBottom: insets.bottom + 120 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Animated.View key={currentStep} entering={enterAnim} exiting={exitAnim}>
          <LinearGradient
            colors={STEP_ACCENT_COLORS[currentStep]}
            style={s.stepHeaderGradient}
          >
            <View style={s.stepIconCircle}>
              <Feather name={STEP_ICONS[currentStep] as any} size={22} color={ACCENT} />
            </View>
            <Text style={s.stepTitle}>{STEP_TITLES[currentStep]}</Text>
            <Text style={s.stepSubtitle}>{STEP_SUBTITLES[currentStep]}</Text>
          </LinearGradient>

          {renderStepContent()}
        </Animated.View>
      </ScrollView>

      {!keyboardVisible ? (
        <Animated.View
          entering={FadeIn.duration(200)}
          style={[s.footer, { paddingBottom: insets.bottom + 16 }]}
        >
          {isLast ? (
            <Pressable
              onPress={handleSave}
              disabled={saving || !isStepValid}
              style={{ width: '100%', opacity: saving || !isStepValid ? 0.5 : 1 }}
            >
              <LinearGradient
                colors={['#ff6b5b', '#e83a2a']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={s.nextBtn}
              >
                <Text style={s.nextBtnText}>{saving ? 'Saving...' : 'Save Profile'}</Text>
                <Feather name="check" size={18} color="#FFF" />
              </LinearGradient>
            </Pressable>
          ) : (
            <Pressable
              onPress={handleNext}
              disabled={!isStepValid}
              style={{ width: '100%', opacity: isStepValid ? 1 : 0.5 }}
            >
              <LinearGradient
                colors={['#ff6b5b', '#e83a2a']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={s.nextBtn}
              >
                <Text style={s.nextBtnText}>Continue</Text>
                <Feather name="arrow-right" size={18} color="#FFF" />
              </LinearGradient>
            </Pressable>
          )}

          {!isFirst ? (
            <Text style={s.skipHint}>
              {isStepValid ? '' : 'Complete this step to continue'}
            </Text>
          ) : null}
        </Animated.View>
      ) : null}
    </View>
  );
};

const s = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: BG,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  headerBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    justifyContent: 'center',
  },
  progressDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  progressDotActive: {
    backgroundColor: 'rgba(255,107,91,0.4)',
  },
  progressDotCurrent: {
    backgroundColor: ACCENT,
    width: 24,
    borderRadius: 4,
  },
  stepCounter: {
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.4)',
  },
  progressBar: {
    height: 3,
    backgroundColor: 'rgba(255,255,255,0.06)',
    marginHorizontal: 20,
    borderRadius: 2,
    overflow: 'hidden',
    marginBottom: 8,
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  stepHeaderGradient: {
    borderRadius: 20,
    padding: 24,
    marginBottom: 24,
  },
  stepIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255,107,91,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  stepTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: '#FFFFFF',
    marginBottom: 8,
    letterSpacing: -0.5,
  },
  stepSubtitle: {
    fontSize: 15,
    color: 'rgba(255,255,255,0.55)',
    lineHeight: 22,
  },
  stepBody: {
    gap: 16,
  },
  photoCard: {
    alignSelf: 'center',
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
  },
  photoPrev: {
    width: SCREEN_WIDTH - 80,
    height: SCREEN_WIDTH - 80,
    maxWidth: 300,
    maxHeight: 300,
    borderRadius: 24,
  },
  photoPlaceholder: {
    width: SCREEN_WIDTH - 80,
    height: SCREEN_WIDTH - 80,
    maxWidth: 300,
    maxHeight: 300,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  photoIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.1)',
    borderStyle: 'dashed',
  },
  photoPlaceholderText: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.35)',
    fontWeight: '500',
  },
  changePhotoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
  },
  changePhotoText: {
    fontSize: 14,
    fontWeight: '600',
    color: ACCENT,
  },
  photoHint: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.3)',
    textAlign: 'center',
  },
  inputCard: {
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 16,
    padding: 16,
  },
  bioInput: {
    fontSize: 15,
    color: '#FFFFFF',
    minHeight: 100,
    lineHeight: 22,
  },
  charCount: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.3)',
    textAlign: 'right',
    marginTop: 6,
  },
  tagHint: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.4)',
    marginBottom: 4,
  },
  tagGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  tagSelected: {
    backgroundColor: 'rgba(255,107,91,0.12)',
    borderColor: 'rgba(255,107,91,0.35)',
  },
  tagText: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.55)',
    fontWeight: '500',
  },
  tagTextSelected: {
    color: ACCENT,
    fontWeight: '600',
  },
  tagCategory: {
    marginBottom: 18,
  },
  tagCatLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.35)',
    letterSpacing: 0.5,
    marginBottom: 10,
    textTransform: 'uppercase',
  },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 20,
    paddingTop: 14,
    backgroundColor: BG,
    borderTopWidth: 1,
    borderTopColor: BORDER,
  },
  nextBtn: {
    height: 54,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  nextBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  skipHint: {
    textAlign: 'center',
    fontSize: 12,
    color: 'rgba(255,255,255,0.3)',
    marginTop: 8,
  },
});
