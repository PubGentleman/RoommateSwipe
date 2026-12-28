import { WAVE2_D3 } from '../../theme/wave2D3';
import { TransitInputs, useCommuteDraft } from '../../components/TransitInputs';
import { resetMyTransitCache } from '../../hooks/useMyTransit';
import { resetMyApartmentFitCache } from '../../hooks/useMyApartmentFit';
import React, { useState, useCallback } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  ScrollView,
  Platform,
  TextInput,
  KeyboardAvoidingView,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import Animated, { FadeInDown, SlideInRight, SlideOutLeft } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText } from '../../components/ThemedText';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { Spacing, BorderRadius, Typography } from '../../constants/theme';
import { ProgressBar } from '../../components/questionnaire/ProgressBar';
import { ApartmentPreferences } from '../../types/models';
import { StorageService } from '../../utils/storage';
import { updateProfile } from '../../services/profileService';
import WholeApartmentPrefsForm from '../../components/wholeApartment/WholeApartmentPrefsForm';
import { LIGHT as WA_LIGHT, DARK as WA_DARK } from '../../components/wholeApartment/ui';
import { isWholeRenterProfile } from '../../utils/wholeApartment';
import { AppHeader } from '../../components/AppHeader';
import {
  SUBWAY_LINES,
  OTHER_TRANSIT,
  SUBWAY_LINE_COLORS,
  BOROUGH_NEIGHBORHOODS,
} from '../../constants/transitData';
import { BudgetRangeSlider } from '../../components/BudgetRangeSlider';

import { palette } from '../../constants/tokens';
const TOTAL_STEPS = 7;
const CORAL = palette.coral;
const BEDROOM_OPTIONS = [
  { label: 'Studio', value: 0, hint: 'Just you' },
  { label: '1BR', value: 1, hint: 'Just you or 1 roommate' },
  { label: '2BR', value: 2, hint: '1 roommate' },
  { label: '3BR', value: 3, hint: '2 roommates' },
  { label: '4BR+', value: 4, hint: '3 roommates' },
];


import { getRenterPreferenceAmenities } from '../../constants/amenities';

function RoomApartmentPreferencesScreen() {
  const navigation = useNavigation();
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const { user } = useAuth();
  const insets = useSafeAreaInsets();

  const pd = user?.profileData || {};
  const prefs = pd.preferences || {};

  const [step, setStep] = useState(0);
  const [bedrooms, setBedrooms] = useState<number | null>(
    user?.preferredBedrooms ?? prefs.bedrooms ?? null
  );
  const [budgetMin, setBudgetMin] = useState<number>(
    pd.budgetMin ?? 1000
  );
  const [budgetMax, setBudgetMax] = useState<number>(
    pd.budgetMax ?? pd.budget ?? 2000
  );
  const [selectedTrains, setSelectedTrains] = useState<string[]>([]);
  const commute = useCommuteDraft();
  const [hasCar, setHasCar] = useState(false);
  const [isWfh, setIsWfh] = useState(
    prefs.workLocation === 'wfh_fulltime'
  );
  const [moveInFlexible, setMoveInFlexible] = useState(
    user?.moveInTimeline === 'flexible'
  );
  const [moveInDate, setMoveInDate] = useState(
    prefs.moveInDate || user?.moveInTimeline || ''
  );
  const [amenities, setAmenities] = useState<string[]>(
    user?.amenityPreferences || []
  );
  const [neighborhoods, setNeighborhoods] = useState<string[]>(
    user?.preferred_neighborhoods || pd.preferred_neighborhoods || []
  );
  const [zipCode, setZipCode] = useState(pd.zip_code || user?.zip_code || '');
  const [piIdealText, setPiIdealText] = useState(pd.ideal_roommate_text || '');
  const [saving, setSaving] = useState(false);

  const canProceed = useCallback(() => {
    switch (step) {
      case 0: return bedrooms !== null;
      case 1: return true;
      case 2: return selectedTrains.length > 0 || hasCar || isWfh;
      case 3: return moveInFlexible || moveInDate.length > 0;
      case 4: return true;
      case 5: return true;
      case 6: return true;
      default: return false;
    }
  }, [step, bedrooms, budgetMin, budgetMax, selectedTrains, hasCar, isWfh, moveInFlexible, moveInDate, amenities]);

  const handleNext = useCallback(async () => {
    if (!canProceed()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    if (step < TOTAL_STEPS - 1) {
      setStep(step + 1);
    } else {
      await handleSave();
    }
  }, [step, canProceed]);

  const handleBack = useCallback(() => {
    if (step > 0) {
      setStep(step - 1);
    } else {
      navigation.goBack();
    }
  }, [step, navigation]);

  const handleSave = async () => {
    if (!user || bedrooms === null) return;
    setSaving(true);
    const prefs: ApartmentPreferences = {
      desiredBedrooms: bedrooms,
      budgetPerPersonMin: budgetMin,
      budgetPerPersonMax: budgetMax,
      preferredTrains: selectedTrains,
      preferredNeighborhoods: neighborhoods,
      amenityMustHaves: amenities,
      moveInDate: moveInFlexible ? '' : moveInDate,
      locationFlexible: hasCar,
      wfh: isWfh,
      apartmentPrefsComplete: true,
    };

    await StorageService.setApartmentPreferences(user.id, prefs);

    try {
      await updateProfile(user!.id, {
        desired_bedrooms: bedrooms,
        budget_per_person_min: budgetMin,
        budget_per_person_max: budgetMax,
        preferred_trains: selectedTrains,
        preferred_neighborhoods: neighborhoods,
        amenity_must_haves: amenities,
        location_flexible: hasCar,
        wfh: isWfh,
        apartment_prefs_complete: true,
        zip_code: zipCode || undefined,
        ...(piIdealText.trim().length > 0 ? { ideal_roommate_text: piIdealText.trim() } : {}),
      } as Record<string, unknown>);
      // Optional private commute answers (work/study place, max commute, max walk). Never shown to others or sent to AI.
      const commuteErr = await commute.saveCommute().catch(() => null);
      resetMyTransitCache();
      resetMyApartmentFitCache();
      if (commuteErr) Alert.alert('Commute not saved', commuteErr);
    } catch (e) {
      console.warn('[ApartmentPrefs] Supabase sync failed:', e);
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setSaving(false);
    navigation.goBack();
  };

  const toggleTrain = (line: string) => {
    setSelectedTrains(prev =>
      prev.includes(line) ? prev.filter(t => t !== line) : [...prev, line]
    );
  };

  const toggleAmenity = (a: string) => {
    setAmenities(prev => {
      if (prev.includes(a)) return prev.filter(x => x !== a);
      if (prev.length >= 3) return prev;
      return [...prev, a];
    });
  };

  const toggleNeighborhood = (n: string) => {
    setNeighborhoods(prev => {
      if (prev.includes(n)) return prev.filter(x => x !== n);
      if (prev.length >= 3) return prev;
      return [...prev, n];
    });
  };

  const getMinDate = () => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().split('T')[0];
  };

  const renderBedroomStep = () => (
    <Animated.View entering={FadeInDown.duration(300)} key="bedrooms">
      <ThemedText style={styles.stepTitle}>
        How many bedrooms are you looking for?
      </ThemedText>
      <ThemedText style={styles.stepHint}>
        This tells us how many roommates you need
      </ThemedText>
      <View style={styles.optionGrid}>
        {BEDROOM_OPTIONS.map((opt, i) => (
          <Pressable
            key={opt.value}
            style={[
              styles.bedroomChip,
              bedrooms === opt.value && styles.chipSelected,
            ]}
            onPress={() => setBedrooms(opt.value)}
          >
            <ThemedText style={[
              styles.chipLabel,
              bedrooms === opt.value && styles.chipLabelSelected,
            ]}>
              {opt.label}
            </ThemedText>
            <ThemedText style={[
              styles.chipHint,
              bedrooms === opt.value && { color: '#C62F28' },
            ]}>
              {opt.hint}
            </ThemedText>
          </Pressable>
        ))}
      </View>
    </Animated.View>
  );

  const renderBudgetStep = () => (
    <Animated.View entering={FadeInDown.duration(300)} key="budget">
      <ThemedText style={styles.stepTitle}>
        What's your budget per person per month?
      </ThemedText>
      <ThemedText style={styles.stepHint}>
        This is your share, not the total rent
      </ThemedText>
      <BudgetRangeSlider
        minValue={budgetMin}
        maxValue={budgetMax}
        onMinChange={setBudgetMin}
        onMaxChange={setBudgetMax}
        height={160}
      />
    </Animated.View>
  );

  const renderTrainStep = () => (
    <Animated.View entering={FadeInDown.duration(300)} key="trains">
      <ThemedText style={styles.stepTitle}>
        What train do you take to work or use most?
      </ThemedText>
      <ThemedText style={styles.stepHint}>Select all that apply</ThemedText>

      <ThemedText style={styles.sectionLabel}>Subway lines</ThemedText>
      <View style={styles.trainGrid}>
        {SUBWAY_LINES.map(line => {
          const isSelected = selectedTrains.includes(line);
          const bgColor = SUBWAY_LINE_COLORS[line] ?? '#666';
          return (
            <Pressable
              key={line}
              style={[
                styles.trainChip,
                { backgroundColor: isSelected ? bgColor : theme.card },
                isSelected && { borderColor: bgColor },
              ]}
              onPress={() => toggleTrain(line)}
            >
              <ThemedText style={[
                styles.trainLabel,
                isSelected && { color: theme.text, fontWeight: '700' },
              ]}>
                {line === 'S' ? 'S (Shuttle)' : line}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      <ThemedText style={[styles.sectionLabel, { marginTop: Spacing.lg }]}>
        Other transit
      </ThemedText>
      <View style={styles.trainGrid}>
        {OTHER_TRANSIT.map(line => {
          const isSelected = selectedTrains.includes(line);
          const bgColor = SUBWAY_LINE_COLORS[line] ?? '#555';
          return (
            <Pressable
              key={line}
              style={[
                styles.trainChip,
                styles.wideChip,
                { backgroundColor: isSelected ? bgColor : theme.card },
                isSelected && { borderColor: bgColor },
              ]}
              onPress={() => toggleTrain(line)}
            >
              <ThemedText style={[
                styles.trainLabel,
                isSelected && { color: theme.text, fontWeight: '700' },
              ]}>
                {line}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      <View style={{ marginTop: Spacing.lg }}>
        <TransitInputs lines={selectedTrains} onLines={setSelectedTrains} hideLines draft={commute}
          theme={{ ink: theme.text, ink2: theme.textSecondary, line: (theme as any).border || '#DDD', primary: CORAL, primaryLight: theme.card, bg: (theme as any).background || theme.card }} />
      </View>

      <View style={{ marginTop: Spacing.lg }}>
        <Pressable
          style={[styles.flexOption, hasCar && styles.chipSelected]}
          onPress={() => { setHasCar(!hasCar); }}
        >
          <Feather name="truck" size={18} color={hasCar ? CORAL : '#4B5563'} />
          <ThemedText style={[styles.flexLabel, hasCar && { color: '#C62F28' }]}>
            I have a car — location flexible
          </ThemedText>
        </Pressable>
        <Pressable
          style={[styles.flexOption, isWfh && styles.chipSelected]}
          onPress={() => { setIsWfh(!isWfh); }}
        >
          <Feather name="home" size={18} color={isWfh ? CORAL : '#4B5563'} />
          <ThemedText style={[styles.flexLabel, isWfh && { color: '#C62F28' }]}>
            I work from home — location flexible
          </ThemedText>
        </Pressable>
      </View>
    </Animated.View>
  );

  const renderMoveInStep = () => (
    <Animated.View entering={FadeInDown.duration(300)} key="movein">
      <ThemedText style={styles.stepTitle}>
        When do you want to move in?
      </ThemedText>

      <Pressable
        style={[styles.flexOption, moveInFlexible && styles.chipSelected]}
        onPress={() => {
          setMoveInFlexible(!moveInFlexible);
          if (!moveInFlexible) setMoveInDate('');
        }}
      >
        <Feather name="calendar" size={18} color={moveInFlexible ? CORAL : '#4B5563'} />
        <ThemedText style={[styles.flexLabel, moveInFlexible && { color: '#C62F28' }]}>
          I'm flexible — within 60 days
        </ThemedText>
      </Pressable>

      {!moveInFlexible ? (
        <View style={styles.dateInputWrapper}>
          <ThemedText style={styles.dateLabel}>Select a date</ThemedText>
          <ThemedText style={styles.dateHint}>
            Minimum 2 weeks from today
          </ThemedText>
          <View style={styles.dateChips}>
            {[14, 30, 45, 60].map(days => {
              const d = new Date();
              d.setDate(d.getDate() + days);
              const iso = d.toISOString().split('T')[0];
              const isSelected = moveInDate === iso;
              const label = days === 14 ? '2 weeks' : days === 30 ? '1 month' : days === 45 ? '6 weeks' : '2 months';
              return (
                <Pressable
                  key={days}
                  style={[styles.dateChip, isSelected && styles.chipSelected]}
                  onPress={() => setMoveInDate(iso)}
                >
                  <ThemedText style={[
                    styles.dateChipLabel,
                    isSelected && styles.chipLabelSelected,
                  ]}>
                    {label}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
    </Animated.View>
  );

  const renderAmenitiesStep = () => (
    <Animated.View entering={FadeInDown.duration(300)} key="amenities">
      <ThemedText style={styles.stepTitle}>
        What are your must-haves?
      </ThemedText>
      <ThemedText style={styles.stepHint}>
        Pick up to 3
      </ThemedText>
      <View style={styles.amenityGrid}>
        {getRenterPreferenceAmenities().map(item => {
          const isSelected = amenities.includes(item.id);
          return (
            <Pressable
              key={item.id}
              style={[
                styles.amenityChip,
                isSelected && styles.chipSelected,
                amenities.length >= 3 && !isSelected && { opacity: 0.4 },
              ]}
              onPress={() => toggleAmenity(item.id)}
            >
              <ThemedText style={[
                styles.amenityLabel,
                isSelected && styles.chipLabelSelected,
              ]}>
                {item.label}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>
    </Animated.View>
  );

  const renderNeighborhoodStep = () => (
    <Animated.View entering={FadeInDown.duration(300)} key="neighborhoods">
      <ThemedText style={styles.stepTitle}>
        Pick up to 3 neighborhoods you'd live in
      </ThemedText>
      <ThemedText style={styles.stepHint}>
        {neighborhoods.length}/3 selected. We'll factor in your train line automatically.
      </ThemedText>

      <View style={{ marginBottom: 16 }}>
        <ThemedText style={styles.zipLabel}>Zip code (optional)</ThemedText>
        <TextInput
          style={styles.zipInput}
          value={zipCode}
          onChangeText={(t) => setZipCode(t.replace(/[^0-9]/g, '').slice(0, 5))}
          placeholder="10001"
          placeholderTextColor={theme.textFaint}
          keyboardType="numeric"
          maxLength={5}
        />
      </View>

      <ScrollView style={{ maxHeight: 340 }} showsVerticalScrollIndicator={false}>
        {Object.entries(BOROUGH_NEIGHBORHOODS).map(([borough, hoods]) => (
          <View key={borough} style={styles.boroughSection}>
            <ThemedText style={styles.boroughTitle}>{borough}</ThemedText>
            <View style={styles.hoodGrid}>
              {hoods.map(hood => {
                const isSelected = neighborhoods.includes(hood);
                return (
                  <Pressable
                    key={hood}
                    style={[styles.hoodChip, isSelected && styles.chipSelected]}
                    onPress={() => toggleNeighborhood(hood)}
                  >
                    <ThemedText style={[
                      styles.hoodLabel,
                      isSelected && styles.chipLabelSelected,
                    ]}>
                      {hood}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      </ScrollView>
    </Animated.View>
  );

  const renderPiIdealStep = () => (
    <Animated.View entering={SlideInRight.duration(300)} exiting={SlideOutLeft.duration(200)}>
      <ThemedText style={styles.stepTitle}>Tell Pi anything else</ThemedText>
      <ThemedText style={styles.stepSubtitle}>
        Describe your ideal living situation in your own words. Pi uses this to find better matches.
      </ThemedText>
      <View style={{
        backgroundColor: 'rgba(255,176,0,0.06)',
        borderRadius: 14,
        borderLeftWidth: 3,
        borderLeftColor: palette.amber,
        padding: 14,
        marginTop: 16,
      }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
          <Feather name="cpu" size={12} color={palette.amber} />
          <ThemedText style={{ color: '#7A4B00', fontSize: 14, fontWeight: '700' }}>Pi reads this</ThemedText>
        </View>
        <TextInput
          style={{
            color: theme.text,
            fontSize: 16,
            lineHeight: 22,
            minHeight: 100,
            textAlignVertical: 'top',
          }}
          placeholder="e.g. I'm looking for a quiet, clean place near the L train. I work from home 3 days a week and love cooking..."
          placeholderTextColor={theme.textFaint}
          value={piIdealText}
          onChangeText={(t) => setPiIdealText(t.slice(0, 500))}
          multiline
          maxLength={500}
        />
        <ThemedText style={{ color: theme.textFaint, fontSize: 14, textAlign: 'right', marginTop: 4 }}>
          {piIdealText.length}/500
        </ThemedText>
      </View>
    </Animated.View>
  );

  const renderStep = () => {
    switch (step) {
      case 0: return renderBedroomStep();
      case 1: return renderBudgetStep();
      case 2: return renderTrainStep();
      case 3: return renderMoveInStep();
      case 4: return renderAmenitiesStep();
      case 5: return renderNeighborhoodStep();
      case 6: return renderPiIdealStep();
      default: return null;
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><View style={[styles.container, { paddingTop: insets.top + 10 }]}>
      <View style={styles.header}>
        <Pressable onPress={handleBack} style={styles.backBtn}>
          <Feather name="arrow-left" size={22} color={theme.text} />
        </Pressable>
        <ThemedText style={styles.headerTitle}>Edit Preferences</ThemedText>
        <View style={{ width: 40 }} />
      </View>

      <ProgressBar currentStep={step} totalSteps={TOTAL_STEPS} />

      <ScrollView
        style={styles.content}
        contentContainerStyle={{ paddingBottom: 120 }}
        showsVerticalScrollIndicator={false}
      >
        {renderStep()}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + Spacing.md }]}>
        <Pressable
          style={[
            styles.nextBtn,
            !canProceed() && styles.nextBtnDisabled,
          ]}
          onPress={handleNext}
          disabled={!canProceed() || saving}
        >
          <ThemedText style={styles.nextBtnText}>
            {saving ? 'Saving...' : step === TOTAL_STEPS - 1 ? 'Done' : 'Continue'}
          </ThemedText>
          {step < TOTAL_STEPS - 1 ? (
            <Feather name="arrow-right" size={18} color={theme.text} />
          ) : null}
        </Pressable>
        {step === 4 || step === 5 || step === 6 ? (
          <Pressable onPress={handleNext} style={styles.skipBtn}>
            <ThemedText style={styles.skipText}>Skip</ThemedText>
          </Pressable>
        ) : null}
      </View>
    </View></KeyboardAvoidingView>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: WAVE2_D3.canvas },
  header: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.sm,
  },
  backBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: theme.card, justifyContent: 'center', alignItems: 'center',
  },
  headerTitle: { fontSize: 17, fontWeight: '700', color: theme.text },
  content: { flex: 1, paddingHorizontal: Spacing.xl },
  stepTitle: {
    fontSize: 22, fontWeight: '700', color: theme.text,
    marginBottom: Spacing.xs, marginTop: Spacing.md,
  },
  stepSubtitle: {
    fontSize: 14, color: theme.textMuted,
    marginBottom: Spacing.md, lineHeight: 20,
  },
  stepHint: {
    fontSize: 14, color: theme.textMuted,
    marginBottom: Spacing.lg,
  },
  sectionLabel: {
    fontSize: 14, fontWeight: '600', color: theme.textMuted,
    marginBottom: Spacing.sm, textTransform: 'uppercase', letterSpacing: 1,
  },
  optionGrid: { gap: 10 },
  bedroomChip: { minHeight: 44, justifyContent: 'center',
    backgroundColor: theme.card, borderRadius: 14, paddingVertical: 16,
    paddingHorizontal: 18, borderWidth: 1.5, borderColor: theme.border,
  },
  chipSelected: {
    backgroundColor: 'rgba(255,90,74,0.1)', borderColor: CORAL,
  },
  chipLabel: { fontSize: 16, fontWeight: '600', color: theme.text },
  chipLabelSelected: { color: '#C62F28' },
  chipHint: { fontSize: 14, color: theme.textFaint, marginTop: 2 },
  trainGrid: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 8,
  },
  trainChip: {
    width: 48, height: 48, borderRadius: 12,
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 1.5, borderColor: theme.border,
  },
  wideChip: { width: 'auto', paddingHorizontal: 16 },
  trainLabel: { fontSize: 16, fontWeight: '600', color: '#4B5563' },
  flexOption: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: theme.card, borderRadius: 14, paddingVertical: 14,
    paddingHorizontal: 16, borderWidth: 1.5, borderColor: theme.border,
    marginBottom: 8,
  },
  flexLabel: { fontSize: 15, color: '#4B5563' },
  dateInputWrapper: { marginTop: Spacing.lg },
  dateLabel: { fontSize: 16, fontWeight: '600', color: theme.text, marginBottom: 4 },
  dateHint: { fontSize: 14, color: theme.textFaint, marginBottom: Spacing.md },
  dateChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  dateChip: { minHeight: 44, justifyContent: 'center',
    backgroundColor: theme.card, borderRadius: 12, paddingVertical: 12,
    paddingHorizontal: 20, borderWidth: 1.5, borderColor: theme.border,
  },
  dateChipLabel: { fontSize: 14, fontWeight: '600', color: '#4B5563' },
  amenityGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  amenityChip: { minHeight: 44, justifyContent: 'center',
    backgroundColor: theme.card, borderRadius: 12, paddingVertical: 10,
    paddingHorizontal: 14, borderWidth: 1.5, borderColor: theme.border,
  },
  amenityLabel: { fontSize: 14, color: '#4B5563' },
  boroughSection: { marginBottom: Spacing.lg },
  boroughTitle: {
    fontSize: 15, fontWeight: '700', color: '#C62F28',
    marginBottom: Spacing.sm,
  },
  hoodGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hoodChip: { minHeight: 44, justifyContent: 'center',
    backgroundColor: theme.card, borderRadius: 10, paddingVertical: 8,
    paddingHorizontal: 12, borderWidth: 1.5, borderColor: theme.border,
  },
  hoodLabel: { fontSize: 14, color: '#4B5563' },
  zipLabel: {
    fontSize: 14, fontWeight: '600', color: theme.textMuted,
    marginBottom: 6,
  },
  zipInput: {
    backgroundColor: theme.card, borderRadius: 12, borderWidth: 1.5, borderColor: theme.border, paddingVertical: 12, paddingHorizontal: 14,
    fontSize: 16, color: theme.text,
  },
  footer: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    paddingHorizontal: Spacing.xl, paddingTop: Spacing.md,
    backgroundColor: theme.background,
  },
  nextBtn: { minHeight: 44,
    backgroundColor: CORAL, borderRadius: 14, paddingVertical: 16,
    flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8,
  },
  nextBtnDisabled: { opacity: 0.4 },
  nextBtnText: { fontSize: 16, fontWeight: '700', color: theme.text },
  skipBtn: { minHeight: 44, justifyContent: 'center', alignSelf: 'center', paddingVertical: 12 },
  skipText: { fontSize: 14, color: theme.textMuted },
});

/** Wave 1 (CTO-55): whole-apartment renters edit their search with the whole-apartment form; everyone else keeps the room flow. */
export default function ApartmentPreferencesScreen() {
  const { user } = useAuth();
  if (user?.id && isWholeRenterProfile(user?.profileData)) return <WholeApartmentPrefsScreen userId={user.id} />;
  return <RoomApartmentPreferencesScreen />;
}

function WholeApartmentPrefsScreen({ userId }: { userId: string }) {
  const navigation = useNavigation();
  const { theme, isDark } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <AppHeader mode="back" title="Apartment preferences" hideSeparator />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        <WholeApartmentPrefsForm userId={userId} p={isDark ? WA_DARK : WA_LIGHT} onSaved={() => navigation.goBack()} />
      </ScrollView>
    </View>
  );
}
