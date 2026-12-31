import SignupMarketingOptIns, { signupSmsPhoneProblem } from '../../components/announcements/SignupMarketingOptIns';
import { InviteCodeField } from '../../components/boost/InviteCodeField';
import React, { useState, useRef, useCallback, useEffect } from 'react';
import { getAuthUser } from '../../lib/authUser';
import { saveSignupChoices, saveSignupPhoto } from '../../services/signupPhotoService';
import { View, Text, TextInput, StyleSheet, Pressable, Animated, PanResponder, Easing, Dimensions, Platform, ActivityIndicator, ScrollView, Linking, Keyboard, KeyboardAvoidingView, AccessibilityInfo } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import Svg, { Path } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { BEDROOM_CHOICES, WHOLE_APARTMENT_GROUP_CHOICES, wholeApartmentIntent, type BedroomChoice, type WholeApartmentGroupChoice } from '../../utils/wholeApartment';
import { isHostTypeSelectable } from '../../utils/roleAccess';
import { SIGNUP_TOP_LEVEL_ROLES } from '../../utils/signupHostRoles';
import { useConfirm } from '../../contexts/ConfirmContext';
import { EXISTING_SIGNUP_MESSAGE, isExistingSignupError } from '../../utils/authRecoveryGuidance';
import { ExistingAccountNotice } from '../../components/auth/ExistingAccountNotice';
import { savePendingSocialSignup } from '../../utils/pendingSocialSignup';
import { Feather } from '../../components/VectorIcons';
import { LinearGradient } from 'expo-linear-gradient';
import { RhomeLogo } from '../../components/RhomeLogo';
import * as ImagePicker from 'expo-image-picker';
import { LocationStep } from './components/LocationStep';
import { PreferencesStep } from './components/PreferencesStep';
import OnboardingHeader from '../../components/OnboardingHeader';
import { getStateNameFromCode } from '../../utils/locationData';
import { saveReferralCode } from '../../services/affiliateService';
import { AFFILIATE_PROGRAM_ENABLED } from '../../constants/noLicenseFlags';
import { withTimeout } from '../../utils/asyncHelpers';
import { SocialIconRow } from '../../components/auth/SocialIconRow';
import { useTheme } from '@/hooks/useTheme';
import {
  PROFILE_PHOTOS_BUCKET, LICENSE_DOCUMENTS_BUCKET, PROFILE_PHOTO_MAX_BYTES, PROFILE_PHOTO_MIME_TYPES,
  LICENSE_DOC_MIME_TYPES, resolveUploadType,
} from '../../lib/storageBuckets';

import { palette } from '../../constants/tokens';
const { width: SCREEN_WIDTH } = Dimensions.get('window');
const SWIPE_THRESHOLD = 80;

type AccountType = 'renter' | 'individual' | 'agent' | 'company';

interface SignUpState {
  accountType: AccountType | null;
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  city: string;
  locationState: string;
  locationBorough: string;
  locationNeighborhood: string;
  locationLat: number;
  locationLng: number;
  licenseNumber: string;
  licensePhoto: string | null;
  licensePhotoValidation: 'none' | 'scanning' | 'valid' | 'expired' | 'unreadable';
  licenseExpirationDate: string | null;
  agencyName: string;
  companyName: string;
  propertyCount: string;
  budgetMin: number;
  budgetMax: number;
  roomType: string;
  propertyType: string;
  profilePhoto: string | null;
  referralCode: string;
  renterIntent: 'with_roommates' | 'solo' | 'entire_apartment' | 'have_group' | null;
  renterBedrooms?: number | null;
  renterListingPref: 'room' | 'entire_apartment' | null;
}

const PROPERTY_TYPES = [
  { id: 'apartment', icon: 'home', label: 'Apartment' },
  { id: 'house', icon: 'home', label: 'House' },
  { id: 'condo', icon: 'grid', label: 'Condo' },
  { id: 'townhouse', icon: 'layers', label: 'Townhouse' },
  { id: 'studio', icon: 'square', label: 'Studio' },
];

// Dec 27 2026 (Errol): two top-level choices only, same shared metadata as web signup.
// Host roles are picked once during host onboarding (HostTypeSelectScreen).
const ACCOUNT_TYPES: { id: AccountType; icon: string; label: string; description: string; color: string }[] = [
  { id: 'renter', icon: 'search', label: SIGNUP_TOP_LEVEL_ROLES[0].title, description: SIGNUP_TOP_LEVEL_ROLES[0].description, color: '#C62F28' },
  { id: 'individual', icon: 'home', label: SIGNUP_TOP_LEVEL_ROLES[1].title, description: SIGNUP_TOP_LEVEL_ROLES[1].description, color: '#C62F28' },
];


const PROPERTY_COUNTS = ['1-10', '11-50', '51-200', '200+'];

import WebSignUpScreen from '../web/WebSignUpScreen';
export const SignUpFlow = ({ onBackToLogin, onExistingAccount }: {
  onBackToLogin: () => void;
  onExistingAccount?: (email: string, destination: 'login' | 'forgot') => void;
}) => {
  // Native sign-up uses the same Batch 2 single-page form as web (Designer screen 1).
  return <WebSignUpScreen onBackToLogin={onBackToLogin} />;
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const licenseStyles = createLicenseStyles(theme);
  const { register, login } = useAuth();
  const { alert: showAlert } = useConfirm();
  const insets = useSafeAreaInsets();

  const [currentStep, setCurrentStep] = useState(0);
  const [showExistingAccountHelp, setShowExistingAccountHelp] = useState(false);
  const [existingAccountOccurrence, setExistingAccountOccurrence] = useState(0);
  const completeScrollRef = useRef<ScrollView>(null);
  const completeBoxLayout = useRef<{ y: number; height: number } | null>(null);
  const completeViewportHeight = useRef(0);
  const [state, setState] = useState<SignUpState>({
    accountType: null,
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    city: '',
    locationState: '',
    locationBorough: '',
    locationNeighborhood: '',
    locationLat: 0,
    locationLng: 0,
    licenseNumber: '',
    licensePhoto: null,
    licensePhotoValidation: 'none',
    licenseExpirationDate: null,
    agencyName: '',
    companyName: '',
    propertyCount: '',
    budgetMin: 800,
    budgetMax: 2000,
    roomType: '',
    propertyType: '',
    profilePhoto: null,
    referralCode: '',
    renterIntent: null,
    renterListingPref: null,
  });

  type StepId = 'accountType' | 'intent' | 'credentials' | 'location' | 'details' | 'complete';

  const getSteps = (): StepId[] => {
    if (state.accountType === 'renter') {
      return ['accountType', 'intent', 'credentials', 'location', 'complete'];
    }
    return ['accountType', 'credentials', 'location', 'details', 'complete'];
  };

  const steps = getSteps();
  const currentStepId = steps[currentStep] || 'accountType';
  const totalProgressSteps = steps.length - 1;
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agentNotice, setAgentNotice] = useState(false);
  const [selectedCard, setSelectedCard] = useState<string | null>(null);
  const [signupBedrooms, setSignupBedrooms] = useState<BedroomChoice | null>(null);
  const [signupGroupChoice, setSignupGroupChoice] = useState<WholeApartmentGroupChoice>('on_my_own');

  const [autoCompleting, setAutoCompleting] = useState(false);

  useEffect(() => {
    if (currentStepId === 'complete' && state.accountType === 'renter' && !isLoading && !autoCompleting && state.renterIntent) {
      setAutoCompleting(true);
      handleComplete().catch(() => {
        setAutoCompleting(false);
      });
    }
  }, [currentStepId]);

  const revealExistingAccountBox = () => {
    const box = completeBoxLayout.current;
    const viewport = completeViewportHeight.current;
    if (!box || !completeScrollRef.current) return;
    // Show the whole box: align its bottom with the viewport, or its top if the box is taller.
    const y = box.height > viewport && viewport > 0
      ? box.y
      : viewport > 0 ? Math.min(box.y, Math.max(0, box.y + box.height + 16 - viewport)) : box.y;
    completeScrollRef.current.scrollTo({ y: Math.max(0, y), animated: true });
  };

  useEffect(() => {
    if (!showExistingAccountHelp || Platform.OS === 'web') return;
    const timer = setTimeout(() => {
      revealExistingAccountBox();
      // Works on both iOS (VoiceOver) and Android (TalkBack).
      AccessibilityInfo.announceForAccessibility(EXISTING_SIGNUP_MESSAGE);
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showExistingAccountHelp, existingAccountOccurrence]);

  const slideAnim = useRef(new Animated.Value(0)).current;
  const dragAnim = useRef(new Animated.Value(0)).current;

  const goForward = useCallback(() => {
    Keyboard.dismiss();
    const nextStep = currentStep + 1;
    Animated.timing(slideAnim, {
      toValue: -SCREEN_WIDTH,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      setCurrentStep(nextStep);
      slideAnim.setValue(SCREEN_WIDTH);
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    });
  }, [currentStep, slideAnim]);

  const goBack = useCallback(() => {
    if (currentStep <= 0) return;
    const prevStep = currentStep - 1;
    dragAnim.setValue(0);
    Animated.timing(slideAnim, {
      toValue: SCREEN_WIDTH,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      setCurrentStep(prevStep);
      slideAnim.setValue(-SCREEN_WIDTH);
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    });
  }, [currentStep, slideAnim, dragAnim]);

  const currentStepRef = useRef(currentStep);
  currentStepRef.current = currentStep;
  const goBackRef = useRef(goBack);
  goBackRef.current = goBack;

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gs) => gs.dx > 10 && Math.abs(gs.dy) < 20,
      onPanResponderMove: (_, gs) => {
        if (gs.dx > 0) dragAnim.setValue(gs.dx);
      },
      onPanResponderRelease: (_, gs) => {
        if (gs.dx > SWIPE_THRESHOLD && currentStepRef.current > 0) {
          goBackRef.current();
        } else {
          Animated.spring(dragAnim, {
            toValue: 0,
            tension: 120,
            friction: 10,
            useNativeDriver: true,
          }).start();
        }
      },
    })
  ).current;

  const updateState = (updates: Partial<SignUpState>) => {
    setState(prev => ({ ...prev, ...updates }));
    if (('email' in updates && updates.email !== state.email) || ('password' in updates && updates.password !== state.password)) {
      setShowExistingAccountHelp(false);
    }
  };

  const handleAccountTypeSelect = (type: AccountType) => {
    setSelectedCard(type);
    const updates: Partial<SignUpState> = { accountType: type };
    if (type !== 'renter') {
      updates.renterIntent = null;
      updates.renterListingPref = null;
    }
    updateState(updates);
    if (type === 'agent' || type === 'company') {
      setAgentNotice(true);
      setTimeout(() => {
        setAgentNotice(false);
        goForward();
      }, 600);
    } else {
      setTimeout(() => {
        setSelectedCard(null);
        goForward();
      }, 150);
    }
  };

  const handleCredentialsSubmit = async () => {
    {
      const smsProblem = signupSmsPhoneProblem();
      if (smsProblem) { setError(smsProblem); return; }
    }
    Keyboard.dismiss();
    setError('');
    if (!state.firstName.trim()) { setError('Please enter your first name'); return; }
    if (!state.lastName.trim()) { setError('Please enter your last name'); return; }
    if (state.accountType === 'company' && !state.companyName.trim()) { setError('Please enter your company name'); return; }
    if (!state.email.trim()) { setError('Please enter your email'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(state.email.trim())) { setError('Please enter a valid email'); return; }
    if (!state.password || state.password.length < 6) { setError('Password must be at least 6 characters'); return; }

    goForward();
  };

  const handleLocationSelect = async (location: { state: string; city: string; borough?: string; neighborhood?: string; lat?: number; lng?: number }) => {
    const city = location.city || '';
    const stateVal = location.state || '';
    const displayCity = stateVal ? `${city}, ${stateVal}` : city;

    if (!city.trim()) {
      await showAlert({ title: 'Location required', message: 'Please enter a valid city or neighborhood.' });
      return;
    }

    updateState({
      city: displayCity,
      locationState: stateVal,
      locationBorough: location.borough || '',
      locationNeighborhood: location.neighborhood || '',
      locationLat: location.lat || 0,
      locationLng: location.lng || 0,
    });
    setTimeout(goForward, 150);
  };

  const handlePreferencesSubmit = (prefs: { budgetMin: number; budgetMax: number; roomTypes: string[] }) => {
    updateState({ budgetMin: prefs.budgetMin, budgetMax: prefs.budgetMax, roomType: prefs.roomTypes.join(',') });
    goForward();
  };

  const handleLicensePhotoUpload = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.8,
      });
      if (!result.canceled && result.assets?.[0]) {
        const uri = result.assets[0].uri;
        updateState({ licensePhoto: uri, licensePhotoValidation: 'scanning', licenseExpirationDate: null });
        try {
          const scanResult = await scanLicenseExpiration(uri);
          updateState({
            licensePhotoValidation: scanResult.status,
            licenseExpirationDate: scanResult.expirationDate,
          });
        } catch {
          updateState({ licensePhotoValidation: 'unreadable' });
        }
      }
    } catch {
      await showAlert({ title: 'Error', message: 'Could not open photo library', variant: 'warning' });
    }
  };

  const handleRemoveLicensePhoto = () => {
    updateState({ licensePhoto: null, licensePhotoValidation: 'none', licenseExpirationDate: null });
  };

  const handleComplete = async () => {
    setIsLoading(true);
    try {
      const role = state.accountType === 'renter' ? 'renter' : 'host';
      const hostType = state.accountType === 'renter' ? null : (state.accountType as 'individual' | 'agent' | 'company');
      const companyName = state.accountType === 'company' && state.companyName.trim() ? state.companyName.trim() : undefined;
      const fullName = `${state.firstName.trim()} ${state.lastName.trim()}`;
      const regResult = await register(state.email.trim().toLowerCase(), state.password, fullName, role as any, hostType, companyName, state.firstName.trim(), state.lastName.trim());
      setShowExistingAccountHelp(false);
      if (regResult?.needsEmailConfirmation) {
        await showAlert({
          title: 'Check your email',
          message: `We sent a confirmation link to ${regResult.email}. Please confirm your email, then sign in.`,
          variant: 'info',
        });
        onBackToLogin();
        return;
      }
      try {
        const { supabase: sb } = await import('../../lib/supabase');
        const { data: { user: authUser } } = await getAuthUser();
        if (authUser) {
          const saveErr = await saveSignupChoices(authUser.id, state as any);
          if (saveErr) console.warn('[SignUp] Saving location/search choices failed:', saveErr);
          if (state.accountType === 'renter' && typeof state.renterBedrooms === 'number' && state.renterBedrooms >= 1) {
            // Best effort: bedrooms needed lives on profiles only and must never block the intent save.
            try {
              await sb.from('profiles').update({ desired_bedrooms: state.renterBedrooms }).eq('user_id', authUser.id);
            } catch (_br) {}
          }
          if (state.accountType === 'renter' && state.renterIntent) {
            try {
              await AsyncStorage.setItem('@rhome/renter_intent', JSON.stringify({
                apartment_search_type: state.renterIntent,
                listing_type_preference: state.renterListingPref,
              }));
            } catch (_intentStorage) {}
          }
        }
      } catch (_) {}
      if (state.profilePhoto) {
        try {
          const { supabase, isSupabaseConfigured } = await import('../../lib/supabase');
          const { data: { user: authUser } } = await getAuthUser();
          if (authUser && isSupabaseConfigured) {
            const response = await fetch(state.profilePhoto);
            const blob = await response.blob();
            const type = resolveUploadType(blob.type, state.profilePhoto, PROFILE_PHOTO_MIME_TYPES);
            if (!type || blob.size > PROFILE_PHOTO_MAX_BYTES) throw new Error('Unsupported or oversized photo');
            const filePath = `${authUser.id}/profile.${type.ext}`;
            const { error: uploadErr } = await supabase.storage
              .from(PROFILE_PHOTOS_BUCKET)
              .upload(filePath, blob, {
                contentType: type.contentType,
                upsert: true,
              });
            if (!uploadErr) {
              const { data: urlData } = supabase.storage.from(PROFILE_PHOTOS_BUCKET).getPublicUrl(filePath);
              if (urlData?.publicUrl) {
                // Cache-bust: re-uploading to the same path must not show the old CDN copy.
                const photoUrl = `${urlData.publicUrl}?v=${Date.now()}`;
                const photoErr = await saveSignupPhoto(authUser.id, photoUrl, state.accountType === 'renter');
                if (photoErr) console.warn('[SignUp] Saving profile photo failed:', photoErr);
              }
            } else {
              console.warn('[SignUp] Profile photo upload failed:', uploadErr.message);
              showAlert({
                title: 'Photo Upload Issue',
                message: 'Your profile photo couldn\'t be uploaded. You can add it later in your profile settings.',
              });
            }
          }
        } catch (photoErr) {
          console.warn('[SignUp] Profile photo save failed:', photoErr);
        }
      }
      if (state.accountType === 'agent' && state.licensePhoto) {
        try {
          const { supabase, isSupabaseConfigured } = await import('../../lib/supabase');
          const { data: { user: authUser } } = await getAuthUser();
          if (authUser && isSupabaseConfigured) {
            const response = await fetch(state.licensePhoto);
            const blob = await response.blob();
            const type = resolveUploadType(blob.type, state.licensePhoto, LICENSE_DOC_MIME_TYPES);
            if (!type || blob.size > PROFILE_PHOTO_MAX_BYTES) throw new Error('Unsupported or oversized document');
            const filePath = `${authUser.id}/license.${type.ext}`;
            const { error: uploadErr } = await supabase.storage
              .from(LICENSE_DOCUMENTS_BUCKET)
              .upload(filePath, blob, {
                contentType: type.contentType,
                upsert: true,
              });
            if (!uploadErr) {
              await supabase.from('users').update({ license_document_url: filePath }).eq('id', authUser.id);
            }
          }
        } catch (_) {}
      }
      if (AFFILIATE_PROGRAM_ENABLED && state.referralCode.trim()) {
        try {
          const { supabase } = await import('../../lib/supabase');
          const { data: { user: authUser } } = await getAuthUser();
          if (authUser) {
            await saveReferralCode(authUser.id, state.referralCode.trim());
          }
        } catch (_) {}
      }
    } catch (err: any) {
      const msg = err?.message || '';
      if (isExistingSignupError(err)) {
        try {
          await login(state.email.trim().toLowerCase(), state.password);
          setShowExistingAccountHelp(false);
        } catch {
          // The existing-account box is the only message for this error.
          setShowExistingAccountHelp(true);
          setExistingAccountOccurrence(n => n + 1);
        }
      } else {
        setShowExistingAccountHelp(false);
        await showAlert({ title: 'Error', message: msg || 'Failed to create account. Please try again.', variant: 'warning' });
      }
    } finally {
      setIsLoading(false);
      setAutoCompleting(false);
    }
  };


  const renderStep = () => {
    switch (currentStepId) {
      case 'accountType': return renderAccountType();
      case 'intent': return renderIntent();
      case 'credentials': return renderCredentials();
      case 'location': return renderLocation();
      case 'details': return renderDetails();
      case 'complete': return renderComplete();
      default: return null;
    }
  };

  const INTENT_OPTIONS = [
    {
      id: 'roommates',
      icon: 'users' as const,
      label: 'Find roommates',
      description: 'Find compatible people to share a place with',
      color: palette.coral,
      searchType: 'with_roommates' as const,
      listingPref: 'room' as const,
    },
    {
      id: 'solo',
      icon: 'home' as const,
      label: 'Find a room',
      description: 'Browse private rooms and studios with direct host messaging',
      color: '#C62F28',
      searchType: 'solo' as const,
      listingPref: 'room' as const,
    },
    {
      id: 'entire_apartment',
      icon: 'home' as const,
      label: 'Find a whole apartment',
      description: 'Get a whole apartment for yourself or your group',
      color: '#C62F28',
      searchType: 'entire_apartment' as const,
      listingPref: 'entire_apartment' as const,
    },
  ];

  const advanceAfterIntent = () => {
    setTimeout(() => {
      setSelectedCard(null);
      goForward();
    }, 150);
  };

  const handleIntentSelect = (option: typeof INTENT_OPTIONS[0]) => {
    setSelectedCard(option.id);
    updateState({ renterIntent: option.searchType, renterListingPref: option.listingPref, renterBedrooms: null });
    // CTO-159: whole apartment asks bedrooms needed + optional group choice before moving on.
    if (option.id === 'entire_apartment') return;
    advanceAfterIntent();
  };

  const confirmWholeApartment = () => {
    if (signupBedrooms == null) return;
    const intent = wholeApartmentIntent(signupBedrooms, signupGroupChoice);
    updateState({ renterIntent: intent.apartment_search_type, renterListingPref: 'entire_apartment', renterBedrooms: signupBedrooms });
    advanceAfterIntent();
  };

  const renderIntent = () => (
    <View style={styles.stepContainer}>
      <OnboardingHeader
        showBack={currentStep > 0}
        onBack={goBack}
        step={currentStep}
        totalSteps={totalProgressSteps}
      />
      <View style={styles.stepContent}>
        <Text style={styles.headline}>What are you looking for?</Text>
        <Text style={styles.subheadline}>This helps us personalize your experience</Text>
        <View style={styles.typeGrid}>
          {INTENT_OPTIONS.map((option) => {
            const isSelected = selectedCard === option.id;
            return (
              <Pressable
                key={option.id}
                style={[
                  styles.typeCard,
                  isSelected ? { borderColor: option.color, backgroundColor: `${option.color}15` } : null,
                ]}
                onPress={() => handleIntentSelect(option)}
              >
                <View style={[styles.typeIconWrap, { backgroundColor: `${option.color}20` }]}>
                  <Feather name={option.icon} size={22} color={option.color} />
                </View>
                <Text style={styles.typeLabel}>{option.label}</Text>
                <Text style={styles.typeDesc}>{option.description}</Text>
              </Pressable>
            );
          })}
        </View>
        {selectedCard === 'entire_apartment' ? (
          <View style={{ marginTop: 16 }} testID="signup-whole-followup">
            <Text style={styles.subheadline}>Bedrooms needed</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {BEDROOM_CHOICES.map((h) => {
                const on = signupBedrooms === h.value;
                return (
                  <Pressable
                    key={h.value}
                    onPress={() => setSignupBedrooms(h.value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    testID={'signup-bedrooms-' + h.value}
                    style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, borderWidth: 1, borderColor: palette.coral, backgroundColor: on ? palette.coral : 'transparent' }}
                  >
                    <Text style={[styles.typeLabel, on ? { color: '#FFFFFF' } : null]}>{h.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={[styles.subheadline, { marginTop: 14 }]}>Applying with a group on Rhome?</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {WHOLE_APARTMENT_GROUP_CHOICES.map((g) => {
                const on = signupGroupChoice === g.value;
                return (
                  <Pressable
                    key={g.value}
                    onPress={() => setSignupGroupChoice(g.value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    testID={'signup-group-choice-' + g.value}
                    style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, borderWidth: 1, borderColor: palette.coral, backgroundColor: on ? palette.coral : 'transparent' }}
                  >
                    <Text style={[styles.typeLabel, on ? { color: '#FFFFFF' } : null]}>{g.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable
              onPress={confirmWholeApartment}
              disabled={signupBedrooms == null}
              accessibilityRole="button"
              testID="signup-whole-continue"
              style={{ marginTop: 16, alignSelf: 'flex-start', paddingHorizontal: 22, paddingVertical: 12, borderRadius: 999, backgroundColor: palette.coral, opacity: signupBedrooms == null ? 0.5 : 1 }}
            >
              <Text style={{ fontSize: 15, fontWeight: '800', color: '#FFFFFF' }}>Continue</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );

  const renderAccountType = () => (
    <View style={styles.stepContainer}>
      <View style={styles.stepHeader}>
        <RhomeLogo variant="horizontal" size="sm" />
      </View>
      <View style={styles.stepContent}>
        <Text style={styles.headline}>What brings you to Rhome?</Text>
        <Text style={styles.subheadline}>Pick one to get started</Text>
        <View style={styles.typeGrid}>
          {ACCOUNT_TYPES.filter((type) => isHostTypeSelectable(type.id)).map((type) => {
            const isSelected = selectedCard === type.id;
            return (
              <Pressable
                key={type.id}
                style={[
                  styles.typeCard,
                  isSelected ? { borderColor: type.color, backgroundColor: `${type.color}15` } : null,
                ]}
                onPress={() => handleAccountTypeSelect(type.id)}
              >
                <View style={[styles.typeIconWrap, { backgroundColor: `${type.color}20` }]}>
                  <Feather name={type.icon as any} size={22} color={type.color} />
                </View>
                <Text style={styles.typeLabel}>{type.label}</Text>
                <Text style={styles.typeDesc}>{type.description}</Text>
              </Pressable>
            );
          })}
        </View>
        {agentNotice ? (
          <View style={styles.agentNotice}>
            <Feather name="info" size={14} color="#F59E0B" />
            <Text style={styles.agentNoticeText}>
              This creates a host-only account. You cannot switch to renter later.
            </Text>
          </View>
        ) : null}
      </View>
      <View style={styles.stepFooter}>
        <Pressable onPress={onBackToLogin} hitSlop={8}>
          <Text style={styles.switchLink}>Already have an account? <Text style={styles.switchLinkBold}>Sign In</Text></Text>
        </Pressable>
      </View>
    </View>
  );

  const renderCredentials = () => {
    const headlines: Record<AccountType, string> = {
      renter: 'Set up your profile',
      individual: 'Set up your host account',
      agent: 'Set up your agent account',
      company: 'Set up your company account',
    };
    return (
      <KeyboardAvoidingView style={styles.stepContainer} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 10 : 0}>
        <OnboardingHeader
          showBack={currentStep > 0}
          onBack={goBack}
          step={currentStep}
          totalSteps={totalProgressSteps}
        />
        <ScrollView
          style={styles.scrollArea}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          keyboardDismissMode="interactive"
        >
          <Text style={styles.headline}>{headlines[state.accountType!]}</Text>
          <View style={styles.formFields}>
            <View style={styles.nameRow}>
              <View style={[styles.field, { flex: 1, marginRight: 6 }]}>
                <Text style={styles.fieldLabel}>FIRST NAME</Text>
                <View style={styles.inputWrap}>
                  <TextInput
                    style={styles.input}
                    placeholder="First name"
                    placeholderTextColor={theme.textFaint}
                    value={state.firstName}
                    onChangeText={(v) => updateState({ firstName: v })}
                    autoCapitalize="words"
                    autoCorrect={false}
                    spellCheck={false}
                    textContentType="none"
                  />
                  <View style={styles.inputIconLeft} pointerEvents="none">
                    <Feather name="user" size={16} color={theme.textFaint} />
                  </View>
                </View>
              </View>
              <View style={[styles.field, { flex: 1, marginLeft: 6 }]}>
                <Text style={styles.fieldLabel}>LAST NAME</Text>
                <View style={styles.inputWrap}>
                  <TextInput
                    style={styles.input}
                    placeholder="Last name"
                    placeholderTextColor={theme.textFaint}
                    value={state.lastName}
                    onChangeText={(v) => updateState({ lastName: v })}
                    autoCapitalize="words"
                    autoCorrect={false}
                    spellCheck={false}
                    textContentType="none"
                  />
                  <View style={styles.inputIconLeft} pointerEvents="none">
                    <Feather name="user" size={16} color={theme.textFaint} />
                  </View>
                </View>
              </View>
            </View>
            {state.accountType === 'company' ? (
              <View style={styles.field}>
                <Text style={styles.fieldLabel}>COMPANY NAME</Text>
                <View style={styles.inputWrap}>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g. Skyline Property Group"
                    placeholderTextColor={theme.textFaint}
                    value={state.companyName}
                    onChangeText={(v) => updateState({ companyName: v })}
                    autoCapitalize="words"
                    autoCorrect={false}
                    spellCheck={false}
                    textContentType="none"
                  />
                  <View style={styles.inputIconLeft} pointerEvents="none">
                    <Feather name="briefcase" size={16} color={theme.textFaint} />
                  </View>
                </View>
              </View>
            ) : null}
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>EMAIL</Text>
              <View style={styles.inputWrap}>
                <TextInput
                  style={styles.input}
                  placeholder="you@example.com"
                  placeholderTextColor={theme.textFaint}
                  value={state.email}
                  onChangeText={(v) => updateState({ email: v })}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  spellCheck={false}
                  textContentType="none"
                />
                <View style={styles.inputIconLeft} pointerEvents="none">
                  <Feather name="mail" size={16} color={theme.textFaint} />
                </View>
              </View>
            </View>
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>PASSWORD</Text>
              <View style={styles.inputWrap}>
                <TextInput
                  style={[styles.input, { paddingRight: 44 }]}
                  placeholder="Create a password"
                  placeholderTextColor={theme.textFaint}
                  value={state.password}
                  onChangeText={(v) => updateState({ password: v })}
                  secureTextEntry={!showPassword}
                  textContentType="oneTimeCode"
                  autoComplete="off"
                  autoCorrect={false}
                  spellCheck={false}
                  returnKeyType="done"
                  onSubmitEditing={handleCredentialsSubmit}
                />
                <View style={styles.inputIconLeft} pointerEvents="none">
                  <Feather name="lock" size={16} color={theme.textFaint} />
                </View>
                <Pressable onPress={() => setShowPassword(!showPassword)} style={styles.inputIconRight} hitSlop={8}>
                  <Feather name={showPassword ? 'eye-off' : 'eye'} size={16} color={theme.textFaint} />
                </Pressable>
              </View>
            </View>
            {AFFILIATE_PROGRAM_ENABLED ? (
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>REFERRAL CODE (OPTIONAL)</Text>
              <View style={styles.inputWrap}>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. RHOME-X7K2"
                  placeholderTextColor={theme.textFaint}
                  value={state.referralCode}
                  onChangeText={(v) => updateState({ referralCode: v.toUpperCase() })}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  spellCheck={false}
                  textContentType="none"
                />
                <View style={styles.inputIconLeft} pointerEvents="none">
                  <Feather name="gift" size={16} color={theme.textFaint} />
                </View>
              </View>
            </View>
            ) : null}
            {/* CTO-66: user invite code (separate from the affiliate field above, which stays independent). */}
            <InviteCodeField />
            <SignupMarketingOptIns />
          </View>
          {error ? (
            <View style={styles.errorBox}>
              <Feather name="alert-circle" size={14} color={palette.coral} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}
              <Pressable onPress={handleCredentialsSubmit}>
                <LinearGradient
                  colors={[palette.coral, '#e83a2a']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.continueBtn}
                >
                  <Text style={styles.continueBtnText}>Continue</Text>
                  <Feather name="arrow-right" size={16} color={theme.buttonText} />
                </LinearGradient>
              </Pressable>
              {/* Designer, Dec 30 2026: hosts ("Listing a Place") don't get social sign-up here; keep 24px where it was. */}
              {state.accountType === 'renter'
                ? <SocialIconRow
                    failTitle="Sign Up Failed"
                    mode="signup"
                    dividerPosition="bottom"
                    beforeSignIn={() => savePendingSocialSignup({
                      role: state.accountType === 'renter' ? 'renter' : 'host',
                      renterIntent: state.renterIntent,
                      renterListingPref: state.renterListingPref,
                      renterBedrooms: state.renterBedrooms,
                    })}
                  />
                : <View style={{ height: 24 }} testID="signup-social-spacer" />}
              <Pressable onPress={onBackToLogin} hitSlop={8} style={styles.switchRowCenter}>
                <Text style={styles.switchLink}>Already have an account? <Text style={styles.switchLinkBold}>Sign In</Text></Text>
              </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  };

  const renderLocation = () => (
    <View style={styles.stepContainer}>
      <OnboardingHeader
        showBack={currentStep > 0}
        onBack={goBack}
        step={currentStep}
        totalSteps={totalProgressSteps}
      />
      <LocationStep
        accountType={state.accountType!}
        onLocationSelect={handleLocationSelect}
      />
    </View>
  );

  const handleDetailsSubmit = () => {
    setError('');
    if (state.accountType === 'agent' && !state.licenseNumber.trim()) {
      setError('License number is required');
      return;
    }
    if (state.accountType === 'agent' && !state.agencyName.trim()) {
      setError('Agency name is required');
      return;
    }
    if (state.accountType === 'agent' && !state.licensePhoto) {
      setError('Please upload a photo of your license ID');
      return;
    }
    if (state.accountType === 'agent' && state.licensePhotoValidation === 'scanning') {
      setError('Please wait while Pi verifies your license');
      return;
    }
    if (state.accountType === 'agent' && state.licensePhotoValidation === 'expired') {
      setError('Your license appears to be expired. Please upload a current license.');
      return;
    }
    goForward();
  };

  const renderDetails = () => {
    const headlines: Record<AccountType, string> = {
      renter: 'Your preferences',
      individual: 'Your property',
      agent: 'Your license details',
      company: 'Your company details',
    };


    const renderIndividualDetails = () => (
      <View style={styles.field}>
        <Text style={styles.fieldLabel}>PROPERTY TYPE</Text>
        <View style={styles.optionsList}>
          {PROPERTY_TYPES.map((pt) => (
            <Pressable
              key={pt.id}
              style={[styles.optionCard, state.propertyType === pt.id ? styles.optionCardActive : null]}
              onPress={() => updateState({ propertyType: pt.id })}
            >
              <View style={styles.optionIconWrap}>
                <Feather name={pt.icon as any} size={20} color={state.propertyType === pt.id ? palette.coral : theme.textMuted} />
              </View>
              <Text style={[styles.optionLabel, state.propertyType === pt.id ? styles.optionLabelActive : null]}>{pt.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    );

    const renderAgentDetails = () => (
      <>
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>LICENSE NUMBER</Text>
          <View style={styles.inputWrap}>
            <TextInput
              style={styles.input}
              placeholder="Required"
              placeholderTextColor={theme.textFaint}
              value={state.licenseNumber}
              onChangeText={(v) => updateState({ licenseNumber: v })}
              autoCapitalize="characters"
              autoCorrect={false}
              spellCheck={false}
              textContentType="none"
            />
            <View style={styles.inputIconLeft} pointerEvents="none">
              <Feather name="hash" size={16} color={theme.textFaint} />
            </View>
          </View>
        </View>
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>AGENCY NAME</Text>
          <View style={styles.inputWrap}>
            <TextInput
              style={styles.input}
              placeholder="Required"
              placeholderTextColor={theme.textFaint}
              value={state.agencyName}
              onChangeText={(v) => updateState({ agencyName: v })}
              autoCorrect={false}
              spellCheck={false}
              textContentType="none"
            />
            <View style={styles.inputIconLeft} pointerEvents="none">
              <Feather name="briefcase" size={16} color={theme.textFaint} />
            </View>
          </View>
        </View>
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>LICENSE ID PHOTO</Text>
          <Text style={licenseStyles.fieldHint}>Upload a photo of your real estate license. Pi will verify it.</Text>
          {state.licensePhoto ? (
            <View style={licenseStyles.photoContainer}>
              <Image source={{ uri: state.licensePhoto }} style={licenseStyles.photoPreview} resizeMode="cover" />
              <Pressable style={licenseStyles.removeBtn} onPress={handleRemoveLicensePhoto}>
                <Feather name="x" size={16} color={theme.buttonText} />
              </Pressable>
              {state.licensePhotoValidation === 'scanning' ? (
                <View style={licenseStyles.statusBadge}>
                  <ActivityIndicator size="small" color={palette.coral} />
                  <Text style={licenseStyles.statusText}>Pi is scanning your license...</Text>
                </View>
              ) : state.licensePhotoValidation === 'valid' ? (
                <View style={[licenseStyles.statusBadge, licenseStyles.statusValid]}>
                  <Feather name="check-circle" size={14} color="#22C55E" />
                  <Text style={[licenseStyles.statusText, { color: '#22C55E' }]}>
                    Valid{state.licenseExpirationDate ? ` — Expires ${state.licenseExpirationDate}` : ''}
                  </Text>
                </View>
              ) : state.licensePhotoValidation === 'expired' ? (
                <View style={[licenseStyles.statusBadge, licenseStyles.statusExpired]}>
                  <Feather name="alert-circle" size={14} color="#EF4444" />
                  <Text style={[licenseStyles.statusText, { color: '#EF4444' }]}>
                    License expired{state.licenseExpirationDate ? ` on ${state.licenseExpirationDate}` : ''}
                  </Text>
                </View>
              ) : state.licensePhotoValidation === 'unreadable' ? (
                <View style={[licenseStyles.statusBadge, licenseStyles.statusWarning]}>
                  <Feather name="alert-triangle" size={14} color="#F59E0B" />
                  <Text style={[licenseStyles.statusText, { color: '#F59E0B' }]}>Could not read expiration date. You may continue.</Text>
                </View>
              ) : null}
            </View>
          ) : (
            <Pressable style={licenseStyles.uploadBtn} onPress={handleLicensePhotoUpload}>
              <View style={licenseStyles.uploadIconWrap}>
                <Feather name="camera" size={24} color={theme.textMuted} />
              </View>
              <Text style={licenseStyles.uploadText}>Tap to upload license photo</Text>
            </Pressable>
          )}
        </View>
      </>
    );

    const renderCompanyDetails = () => (
      <View style={styles.field}>
        <Text style={styles.fieldLabel}>NUMBER OF PROPERTIES (OPTIONAL)</Text>
        <View style={styles.countChipRow}>
          {PROPERTY_COUNTS.map((count) => (
            <Pressable
              key={count}
              style={[styles.countChip, state.propertyCount === count ? styles.countChipActive : null]}
              onPress={() => updateState({ propertyCount: count })}
            >
              <Text style={[styles.countChipText, state.propertyCount === count ? styles.countChipTextActive : null]}>{count}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    );

    return (
      <View style={styles.stepContainer}>
        <OnboardingHeader
          showBack={currentStep > 0}
          onBack={goBack}
          step={currentStep}
          totalSteps={totalProgressSteps}
        />
        {state.accountType === 'renter' ? (
          <PreferencesStep onSubmit={handlePreferencesSubmit} />
        ) : (
          <ScrollView
            style={styles.scrollArea}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.headline}>{headlines[state.accountType!]}</Text>
            <View style={styles.formFields}>
              {state.accountType === 'individual' ? renderIndividualDetails() : null}
              {state.accountType === 'agent' ? renderAgentDetails() : null}
              {state.accountType === 'company' ? renderCompanyDetails() : null}
            </View>
            {error ? (
              <View style={styles.errorBox}>
                <Feather name="alert-circle" size={14} color={palette.coral} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}
            <Pressable onPress={handleDetailsSubmit}>
              <LinearGradient
                colors={[palette.coral, '#e83a2a']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.continueBtn}
              >
                <Text style={styles.continueBtnText}>Continue</Text>
                <Feather name="arrow-right" size={16} color={theme.buttonText} />
              </LinearGradient>
            </Pressable>
          </ScrollView>
        )}
      </View>
    );
  };

  const renderComplete = () => {
    const renterSubheadline = state.renterIntent === 'entire_apartment'
      ? 'Start browsing apartments'
      : 'Start finding your roommates';
    const subheadlines: Record<AccountType, string> = {
      renter: renterSubheadline,
      individual: "Let's set up your first listing",
      agent: 'Your professional dashboard is ready',
      company: 'Manage your portfolio with ease',
    };
    const completeContent = (
      <>
          {showExistingAccountHelp ? null : (
            <>
              <View style={styles.checkCircle}>
                <Feather name="check" size={48} color="#22C55E" />
              </View>
              <Text style={styles.headline}>You're all set!</Text>
              <Text style={styles.subheadline}>{subheadlines[state.accountType!]}</Text>
            </>
          )}
          <View style={styles.summaryCard}>
            <View style={styles.summaryRow}>
              <Feather name="user" size={14} color={theme.textMuted} />
              <Text style={styles.summaryLabel}>Account</Text>
              <Text style={styles.summaryValue}>{ACCOUNT_TYPES.find(t => t.id === state.accountType)?.label}</Text>
            </View>
            {state.accountType === 'renter' && state.renterIntent ? (
              <View style={styles.summaryRow}>
                <Feather name={state.renterIntent === 'with_roommates' ? 'users' : 'home'} size={14} color={theme.textMuted} />
                <Text style={styles.summaryLabel}>Looking for</Text>
                <Text style={styles.summaryValue}>{state.renterIntent === 'with_roommates' ? 'Roommates' : 'Entire Apartment'}</Text>
              </View>
            ) : null}
            <View style={styles.summaryRow}>
              <Feather name="map-pin" size={14} color={theme.textMuted} />
              <Text style={styles.summaryLabel}>Location</Text>
              <Text style={styles.summaryValue}>{state.city || 'Not set'}</Text>
            </View>
            <View style={styles.summaryRow}>
              <Feather name="mail" size={14} color={theme.textMuted} />
              <Text style={styles.summaryLabel}>Email</Text>
              <Text style={styles.summaryValue}>{state.email}</Text>
            </View>
          </View>
          {showExistingAccountHelp ? (
            <ExistingAccountNotice
              onLayout={(e) => {
                completeBoxLayout.current = { y: e.nativeEvent.layout.y, height: e.nativeEvent.layout.height };
                revealExistingAccountBox();
              }}
              onLogIn={() => onExistingAccount ? onExistingAccount(state.email.trim().toLowerCase(), 'login') : onBackToLogin()}
              onResetPassword={() => onExistingAccount ? onExistingAccount(state.email.trim().toLowerCase(), 'forgot') : onBackToLogin()}
            />
          ) : null}
          <Pressable onPress={handleComplete} disabled={isLoading} style={{ width: '100%', opacity: isLoading ? 0.5 : 1 }}>
            <LinearGradient
              colors={[palette.coral, '#e83a2a']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[styles.continueBtn, { marginTop: 32 }]}
            >
              {isLoading ? (
                <ActivityIndicator color={theme.buttonText} />
              ) : (
                <>
                  <Text style={styles.continueBtnText}>Let's Go</Text>
                  <Feather name="arrow-right" size={16} color={theme.buttonText} />
                </>
              )}
            </LinearGradient>
          </Pressable>
      </>
    );

    return (
      <View style={styles.stepContainer}>
        <OnboardingHeader
          showBack={false}
          step={currentStep}
          totalSteps={totalProgressSteps}
        />
        {showExistingAccountHelp ? (
          <ScrollView
            testID="signup-existing-account-scroll"
            ref={completeScrollRef}
            style={styles.scrollArea}
            contentContainerStyle={{
              flexGrow: 1,
              paddingHorizontal: 24,
              paddingTop: 8,
              paddingBottom: 32,
              justifyContent: 'center',
              alignItems: 'center',
            }}
            showsVerticalScrollIndicator={false}
            onLayout={(e) => {
              completeViewportHeight.current = e.nativeEvent.layout.height;
              revealExistingAccountBox();
            }}
          >
            {completeContent}
          </ScrollView>
        ) : (
          <View style={[styles.stepContent, styles.stepContentCenter]}>
            {completeContent}
          </View>
        )}
      </View>
    );
  };

  const combinedTransform = Animated.add(slideAnim, dragAnim);

  return (
    <View
      style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
    >
      <Animated.View
        style={[styles.animatedWrap, { transform: [{ translateX: currentStep > 0 ? combinedTransform : slideAnim }] }]}
        {...(currentStep > 0 ? panResponder.panHandlers : {})}
      >
        {renderStep()}
      </Animated.View>
    </View>
  );
};

async function scanLicenseExpiration(
  imageUri: string
): Promise<{ status: 'valid' | 'expired' | 'unreadable'; expirationDate: string | null }> {
  try {
    const { isSupabaseConfigured } = await import('../../lib/supabase');
    if (isSupabaseConfigured) {
      const { supabase } = await import('../../lib/supabase');

      let base64Data: string | null = null;
      try {
        const response = await fetch(imageUri);
        const blob = await response.blob();
        base64Data = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve((reader.result as string).split(',')[1] || '');
          reader.readAsDataURL(blob);
        });
      } catch {}

      const { data, error } = await withTimeout(
    supabase.functions.invoke('scan-license-expiration', {
        body: { imageBase64: base64Data },
      }),
    30000,
    'scan-license-expiration'
  );
      if (!error && data?.expirationDate) {
        const expDate = new Date(data.expirationDate);
        const now = new Date();
        return {
          status: expDate > now ? 'valid' : 'expired',
          expirationDate: data.expirationDate,
        };
      }
      if (!error && data?.status === 'unreadable') {
        return { status: 'unreadable', expirationDate: null };
      }
    }
  } catch {}

  const isDev = __DEV__;
  if (isDev) {
    await new Promise(r => setTimeout(r, 1500));
    return { status: 'unreadable', expirationDate: null };
  }

  return { status: 'unreadable', expirationDate: null };
}

const createLicenseStyles = (theme: any) => StyleSheet.create({
  fieldHint: {
    fontSize: 14,
    color: theme.textFaint,
    marginBottom: 12,
    lineHeight: 18,
  },
  uploadBtn: {
    borderWidth: 1.5,
    borderColor: theme.surface3,
    borderStyle: 'dashed',
    borderRadius: 14,
    paddingVertical: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.surface1,
  },
  uploadIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: theme.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  uploadText: {
    fontSize: 14,
    color: theme.textMuted,
  },
  photoContainer: {
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: theme.surface2,
  },
  photoPreview: {
    width: '100%',
    height: 180,
    borderRadius: 14,
  },
  removeBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: 'rgba(255,107,91,0.08)',
  },
  statusValid: {
    backgroundColor: 'rgba(34,197,94,0.08)',
  },
  statusExpired: {
    backgroundColor: 'rgba(239,68,68,0.08)',
  },
  statusWarning: {
    backgroundColor: 'rgba(245,158,11,0.08)',
  },
  statusText: {
    fontSize: 14,
    color: theme.text,
    flex: 1,
  },
});

const createStyles = (theme: any) => StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.background,
  },
  animatedWrap: {
    flex: 1,
  },
  stepContainer: {
    flex: 1,
  },
  stepHeader: {
    alignItems: 'center',
    paddingTop: 24,
    paddingBottom: 8,
  },
  stepContent: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 8,
  },
  stepContentCenter: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepFooter: {
    alignItems: 'center',
    paddingBottom: 24,
  },
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingBottom: 32,
  },
  headline: {
    fontSize: 26,
    fontWeight: '800',
    color: theme.text,
    letterSpacing: -0.5,
    marginBottom: 8,
    textAlign: 'center',
  },
  subheadline: {
    fontSize: 14,
    color: theme.textMuted,
    lineHeight: 21,
    textAlign: 'center',
    marginBottom: 24,
  },
  typeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 16,
  },
  typeCard: {
    width: '47%',
    backgroundColor: theme.surface2,
    borderWidth: 1.5,
    borderColor: theme.surface2,
    borderRadius: 18,
    paddingVertical: 20,
    paddingHorizontal: 16,
    alignItems: 'center',
    gap: 8,
  },
  typeIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  typeLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
  },
  typeDesc: {
    fontSize: 14,
    color: theme.textFaint,
    textAlign: 'center',
    lineHeight: 16,
  },
  agentNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: 'rgba(245,158,11,0.1)',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginTop: 16,
  },
  agentNoticeText: {
    fontSize: 14,
    color: '#F59E0B',
    flex: 1,
    lineHeight: 17,
  },
  formFields: {
    gap: 14,
    marginBottom: 18,
    marginTop: 8,
  },
  nameRow: {
    flexDirection: 'row' as const,
    gap: 0,
  },
  field: {
    gap: 7,
  },
  fieldLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textMuted,
    letterSpacing: 0.6,
  },
  inputWrap: {
    position: 'relative' as const,
    borderWidth: 1,
    borderColor: theme.surface3,
    borderRadius: 14,
    overflow: 'hidden' as const,
  },
  input: {
    width: '100%' as const,
    paddingVertical: 14,
    paddingLeft: 40,
    paddingRight: 12,
    fontSize: 14,
    color: theme.text,
    backgroundColor: theme.surface2,
    borderRadius: 14,
  },
  inputIconLeft: {
    position: 'absolute' as const,
    left: 14,
    top: 0,
    bottom: 0,
    justifyContent: 'center' as const,
  },
  inputIconRight: {
    position: 'absolute' as const,
    right: 12,
    top: 0,
    bottom: 0,
    justifyContent: 'center' as const,
    padding: 4,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,107,91,0.1)',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  errorText: {
    fontSize: 14,
    fontWeight: '500',
    color: palette.coral,
    flex: 1,
  },
  continueBtn: {
    height: 54,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  continueBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
    letterSpacing: 0.2,
  },
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 16,
  },
  orLine: {
    flex: 1,
    height: 1,
    backgroundColor: theme.surface2,
  },
  orText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textFaint,
    letterSpacing: 0.6,
  },
  socialRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 16,
    marginBottom: 26,
  },
  socialIconBtn: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: theme.surface2,
    borderWidth: 1,
    borderColor: theme.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleIcon: {
    width: 24,
    height: 24,
  },
  switchLink: {
    fontSize: 14,
    color: theme.textMuted,
  },
  switchLinkBold: {
    fontWeight: '700',
    color: palette.coral,
  },
  switchRowCenter: {
    alignItems: 'center',
    marginTop: 4,
  },
  optionsList: {
    gap: 12,
    marginTop: 16,
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: theme.surface2,
    borderWidth: 1,
    borderColor: theme.surface2,
    borderRadius: 16,
    paddingVertical: 18,
    paddingHorizontal: 18,
  },
  optionCardActive: {
    backgroundColor: 'rgba(255,107,91,0.15)',
    borderColor: palette.coral,
  },
  optionIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: theme.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionLabel: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    color: theme.text,
  },
  optionLabelActive: {
    color: theme.text,
  },
  countChipRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  countChip: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: theme.surface2,
    borderWidth: 1,
    borderColor: theme.surface3,
    alignItems: 'center',
  },
  countChipActive: {
    backgroundColor: 'rgba(255,107,91,0.2)',
    borderColor: palette.coral,
  },
  countChipText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textMuted,
  },
  countChipTextActive: {
    color: theme.text,
  },
  skipLink: {
    alignSelf: 'center',
    paddingVertical: 8,
  },
  skipLinkText: {
    fontSize: 14,
    color: theme.textFaint,
  },
  checkCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: 'rgba(34,197,94,0.12)',
    borderWidth: 2,
    borderColor: 'rgba(34,197,94,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  summaryCard: {
    width: '100%',
    backgroundColor: theme.surface2,
    borderWidth: 1,
    borderColor: theme.surface2,
    borderRadius: 16,
    padding: 16,
    gap: 12,
    marginBottom: 8,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  summaryLabel: {
    fontSize: 14,
    color: theme.textFaint,
    width: 70,
  },
  summaryValue: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: theme.text,
  },
  blockedEmailCard: {
    backgroundColor: theme.surface1,
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.2)',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    marginTop: 8,
  },
  blockedEmailIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(255,107,91,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  blockedEmailTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.text,
    marginBottom: 10,
    textAlign: 'center',
  },
  blockedEmailDesc: {
    fontSize: 14,
    color: theme.textMuted,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 6,
  },
  blockedEmailSubtext: {
    fontSize: 14,
    color: theme.textFaint,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
  },
  blockedEmailSupportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: palette.coral,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    width: '100%',
    marginBottom: 12,
  },
  blockedEmailSupportTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.text,
  },
  blockedEmailSupportSub: {
    fontSize: 14,
    color: theme.text,
    marginTop: 2,
  },
  blockedEmailBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
  },
  blockedEmailBackText: {
    fontSize: 14,
    color: theme.textMuted,
  },
});
