import { skipUserAIMemoryWrite } from '../../../lib/aiMemoryWrites';
import { WAVE2_D3 } from '../../../theme/wave2D3';
import { GENDER_PREFERENCES_ENABLED } from '../../../constants/featureFlags';
import { RoommateGenderOptIn, genderOptInSavedFields } from '../../../components/RoommateGenderOptIn';
import { gateGenderPreferenceChange } from '../../../utils/genderPreferenceConfirm';
import { genderPreferenceConfirmStore } from '../../../utils/genderPreferenceConfirmStore';
import { D3OnboardingProgress } from '../../../components/d3/batch2Tokens';
import React, { useState, useEffect } from 'react';
import {
  View, Text, Pressable, ScrollView, StyleSheet, TextInput, ActivityIndicator, KeyboardAvoidingView, Platform,
} from 'react-native';
import { a11yState } from '../../../utils/a11y';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown, FadeIn, useReducedMotion } from 'react-native-reanimated';
import { palette, MIN_TAP } from '../../../constants/tokens';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../../contexts/AuthContext';
import { useConfirm } from '../../../contexts/ConfirmContext';
import { useTheme } from '../../../hooks/useTheme';
import { supabase } from '../../../lib/supabase';
import { validateAndSanitize } from '../../../utils/inputValidation';
import OnboardingHeader from '../../../components/OnboardingHeader';
import { BudgetRangeSlider } from '../../../components/BudgetRangeSlider';
import {
  MatchingExtrasOptIn, EMPTY_MATCHING_EXTRAS, matchingExtrasToProfileUpdates, type MatchingExtrasValue,
} from '../../../components/MatchingExtrasOptIn';
import { MATCHING_FLAGS } from '../../../utils/matchingCore';

import { saveOwnProfileRow } from '../../../lib/publicColumns';
// Step 6 (optional age range / zodiac) exists only while matching.ageZodiacOptIn is on.
const GENDER_PREF_STEP = 5;
const EXTRAS_STEP = MATCHING_FLAGS.ageZodiacOptIn ? 6 : -1;
const TOTAL_STEPS = MATCHING_FLAGS.ageZodiacOptIn ? 7 : 6;

type GenderPref = 'any' | 'female_only' | 'male_only' | 'same_gender' | 'women_and_nonbinary';

const GENDER_PREF_OPTIONS: { value: GenderPref; icon: keyof typeof Feather.glyphMap; label: string; desc: string }[] = [
  { value: 'any', icon: 'users', label: 'Anyone', desc: 'Open to all' },
  { value: 'female_only', icon: 'user', label: 'Women only', desc: 'Female household' },
  { value: 'male_only', icon: 'user', label: 'Men only', desc: 'Male household' },
  { value: 'women_and_nonbinary', icon: 'user', label: 'Women & Non-binary', desc: 'Women and Non-binary people' },
  { value: 'same_gender', icon: 'repeat', label: 'Same gender', desc: 'Match my gender' },
];

const ROOM_TYPES: { id: string; icon: keyof typeof Feather.glyphMap; label: string; desc: string }[] = [
  { id: 'private', icon: 'lock', label: 'Private Room', desc: 'Your own space with shared common areas' },
  { id: 'shared', icon: 'users', label: 'Shared Room', desc: 'Share a bedroom to save on rent' },
  { id: 'apartment', icon: 'home', label: 'Full Apartment', desc: 'An entire place to yourself' },
];

type DealbreakerId = 'smoking' | 'pets' | 'overnight_guests' | 'drinking' | 'loud_music' | 'drugs';

const DEALBREAKER_OPTIONS: { id: DealbreakerId; label: string; icon: keyof typeof Feather.glyphMap }[] = [
  { id: 'smoking', label: 'Smoking indoors', icon: 'wind' },
  { id: 'pets', label: 'Pets', icon: 'heart' },
  { id: 'overnight_guests', label: 'Overnight guests', icon: 'moon' },
  { id: 'drinking', label: 'Heavy drinking', icon: 'coffee' },
  { id: 'loud_music', label: 'Loud music', icon: 'volume-2' },
  { id: 'drugs', label: 'Drug use', icon: 'alert-triangle' },
];

type SleepSchedule = 'early_sleeper' | 'late_sleeper' | 'flexible' | 'irregular';
type Cleanliness = 'very_tidy' | 'moderately_tidy' | 'relaxed';
type NoiseTolerance = 'prefer_quiet' | 'normal_noise' | 'loud_environments';

const SLEEP_OPTIONS: { value: SleepSchedule; label: string; icon: keyof typeof Feather.glyphMap; desc: string }[] = [
  { value: 'early_sleeper', label: 'Early Bird', icon: 'sunrise', desc: 'Bed by 10pm' },
  { value: 'late_sleeper', label: 'Night Owl', icon: 'moon', desc: 'After midnight' },
  { value: 'flexible', label: 'Flexible', icon: 'clock', desc: 'Can adjust' },
  { value: 'irregular', label: 'Shift Worker', icon: 'shuffle', desc: 'Irregular hours' },
];

const CLEANLINESS_OPTIONS: { value: Cleanliness; label: string; icon: keyof typeof Feather.glyphMap; desc: string }[] = [
  { value: 'very_tidy', label: 'Very Tidy', icon: 'star', desc: 'Everything has a place' },
  { value: 'moderately_tidy', label: 'Moderate', icon: 'check-circle', desc: 'I clean up after myself' },
  { value: 'relaxed', label: 'Relaxed', icon: 'coffee', desc: 'Life is too short to stress' },
];

const NOISE_OPTIONS: { value: NoiseTolerance; label: string; icon: keyof typeof Feather.glyphMap; desc: string }[] = [
  { value: 'prefer_quiet', label: 'Very Quiet', icon: 'volume', desc: 'Need near-silence' },
  { value: 'normal_noise', label: 'Moderate', icon: 'volume-1', desc: 'Normal sounds fine' },
  { value: 'loud_environments', label: 'Lively', icon: 'volume-2', desc: 'Love an active home' },
];

const IDEAL_SNIPPETS = [
  { label: 'Clean and quiet', text: "Someone who's clean but not uptight about it. Keeps shared spaces tidy." },
  { label: 'Social and outgoing', text: "A social person who loves going out. Someone who's down for weekend plans." },
  { label: 'Remote worker', text: "Another remote worker on a similar schedule. WFH buddies who respect focus time." },
  { label: 'Chill vibes', text: "Someone laid back and easygoing. Low drama, good energy." },
];

function SelectionCard({
  icon,
  label,
  subtitle,
  selected,
  onPress,
  accentColor = palette.coral,
  danger = false,
  role = 'checkbox',
}: {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  subtitle?: string;
  selected: boolean;
  onPress: () => void;
  accentColor?: string;
  danger?: boolean;
  role?: 'checkbox' | 'radio';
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
    <Pressable onPress={onPress} style={[styles.selectionCard, { borderColor, backgroundColor: bgColor }]}
      accessibilityRole={role} accessibilityLabel={danger ? `Dealbreaker: ${label}` : label} accessibilityHint={subtitle}
      {...a11yState({ checked: selected, selected })}>
      <View style={[styles.selectionCardIcon, { backgroundColor: danger && selected ? '#E74C3C15' : '#FFE9E6' }]}>
        <Feather name={icon} size={20} color={danger && selected ? '#B91C1C' : (selected ? '#C62F28' : '#4B5563')} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.selectionCardLabel, selected ? { color: danger ? '#B91C1C' : '#111111' } : null]}>{label}</Text>
        {subtitle ? <Text style={styles.selectionCardSubtitle}>{subtitle}</Text> : null}
      </View>
      {selected ? <Feather name={danger ? 'x-circle' : 'check-circle'} size={18} color={danger ? '#B91C1C' : '#C62F28'} /> : null}
    </Pressable>
  );
}

function OptionCard({
  icon, label, subtitle, selected, onPress, accentColor = palette.coral,
}: {
  icon: keyof typeof Feather.glyphMap; label: string; subtitle?: string; selected: boolean; onPress: () => void; accentColor?: string;
}) {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  return (
    <Pressable onPress={onPress} style={[styles.optionCard, selected ? { borderColor: accentColor, backgroundColor: '#FFE9E6' } : null]}
      accessibilityRole="radio" accessibilityLabel={label} accessibilityHint={subtitle} {...a11yState({ checked: selected, selected })}>
      <View style={[styles.optionCardIconWrap, { backgroundColor: '#FFE9E6' }]}>
        <Feather name={icon} size={22} color={selected ? '#C62F28' : '#4B5563'} />
      </View>
      <Text style={[styles.optionCardLabel, selected ? { color: '#111111' } : null]}>{label}</Text>
      {subtitle ? <Text style={styles.optionCardSubtitle}>{subtitle}</Text> : null}
    </Pressable>
  );
}

function ScaleSelector({
  levels, selected, onSelect, accentColor = palette.coral,
}: {
  levels: { value: string; icon: keyof typeof Feather.glyphMap; label: string; desc?: string }[];
  selected: string; onSelect: (v: string) => void; accentColor?: string;
}) {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  return (
    <View style={{ gap: 8 }}>
      {levels.map((level) => {
        const active = selected === level.value;
        return (
          <Pressable key={level.value} onPress={() => onSelect(level.value)} style={[styles.scaleItem, active ? { borderColor: accentColor, backgroundColor: '#FFE9E6' } : null]}
            accessibilityRole="radio" accessibilityLabel={level.label} accessibilityHint={level.desc} {...a11yState({ checked: active, selected: active })}>
            <View style={[styles.scaleIcon, { backgroundColor: '#FFE9E6' }]}>
              <Feather name={level.icon} size={18} color={active ? '#C62F28' : '#4B5563'} />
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

function SectionLabel({ text }: { text: string }) {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  return (
    <View style={styles.sectionLabelRow}>
      <View style={styles.sectionBar} />
      <Text style={styles.sectionLabelText}>{text}</Text>
    </View>
  );
}

export default function RoommateOnboardingScreen() {
  const reduceMotion = useReducedMotion(); // M2: respect Reduce Motion
  const { user, updateUser } = useAuth();
  const { confirm, alert: showAlert } = useConfirm();
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(1);
  const [dealbreakers, setDealbreakers] = useState<DealbreakerId[]>([]);
  const [sleepSchedule, setSleepSchedule] = useState<SleepSchedule | null>(null);
  const [cleanliness, setCleanliness] = useState<Cleanliness | null>(null);
  const [noiseTolerance, setNoiseTolerance] = useState<NoiseTolerance | null>(null);
  const [idealRoommate, setIdealRoommate] = useState('');
  const [budgetMin, setBudgetMin] = useState<number>(1000);
  const [budgetMax, setBudgetMax] = useState<number>(2500);
  const listingPref = user?.profileData?.listing_type_preference;
  const roomTypeKnown = listingPref === 'entire_apartment' || listingPref === 'room';
  const [roomTypes, setRoomTypes] = useState<string[]>(
    listingPref === 'entire_apartment' ? ['apartment'] :
    listingPref === 'room' ? ['private'] : []
  );
  const [maxRoommates, setMaxRoommates] = useState(2);
  const [genderPreference, setGenderPreference] = useState<GenderPref | null>(null);
  // Dec 24 2026: explicit opt-in toggle, OFF by default.
  const [genderOptIn, setGenderOptIn] = useState<boolean>(false);
  // Optional matching extras: everything off/unselected until the user turns it on. Skip = off.
  const [matchingExtras, setMatchingExtras] = useState<MatchingExtrasValue>(EMPTY_MATCHING_EXTRAS);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (roomTypeKnown && roomTypes.length === 0) {
      setRoomTypes(listingPref === 'entire_apartment' ? ['apartment'] : ['private']);
    }
  }, [listingPref]);

  const toggleDealbreaker = (id: DealbreakerId) => {
    setDealbreakers(prev => prev.includes(id) ? prev.filter(d => d !== id) : [...prev, id]);
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
  };

  const toggleRoomType = (id: string) => {
    setRoomTypes(prev => prev.includes(id) ? prev.filter(t => t !== id) : [...prev, id]);
  };

  const STEP_TITLES = [
    "What's your budget?",
    'How many roommates?',
    'Any dealbreakers?',
    'Your lifestyle',
    'Optional: roommate gender preference',
    ...(MATCHING_FLAGS.ageZodiacOptIn ? ['Optional: age range & zodiac'] : []),
    'Your ideal roommate',
  ];

  const STEP_SUBTITLES = [
    'Set your range and room type preferences',
    'This helps us find the right matches',
    'These are hard filters \u2014 we\'ll remove incompatible matches',
    'Sleep, cleanliness, and noise \u2014 the make-or-break stuff',
    'Optional and off unless you turn it on. It only affects roommate matching. Skip it to leave it off; change it later in Settings.',
    ...(MATCHING_FLAGS.ageZodiacOptIn ? ['Both are optional and off unless you turn them on. Skip this to leave them off; change them later in Settings.'] : []),
    'Tell Pi what you\'re looking for in your own words',
  ];

  const STEP_ICONS: (keyof typeof Feather.glyphMap)[] = [
    'dollar-sign', 'users', 'shield', 'home', 'heart',
    ...(MATCHING_FLAGS.ageZodiacOptIn ? (['sliders'] as (keyof typeof Feather.glyphMap)[]) : []),
    'edit-3',
  ];

  const renderBudgetStep = () => (
    <View>
      <SectionLabel text="Monthly Budget" />
      <BudgetRangeSlider
        minValue={budgetMin}
        maxValue={budgetMax}
        onMinChange={setBudgetMin}
        onMaxChange={setBudgetMax}
        height={160}
      />
      {!roomTypeKnown ? (
        <>
          <View style={{ height: 20 }} />
          <SectionLabel text="Room Type" />
          <View style={{ gap: 8 }}>
            {ROOM_TYPES.map(rt => (
              <SelectionCard
                key={rt.id}
                icon={rt.icon}
                label={rt.label}
                subtitle={rt.desc}
                selected={roomTypes.includes(rt.id)}
                onPress={() => toggleRoomType(rt.id)}
                accentColor={palette.coral}
              />
            ))}
          </View>
        </>
      ) : null}
    </View>
  );

  const renderRoommateCountStep = () => (
    <View>
      <View style={styles.stepperContainer}
        accessible accessibilityRole="adjustable" accessibilityLabel="Maximum roommates"
        accessibilityValue={{ min: 1, max: 4, now: maxRoommates, text: maxRoommates === 4 ? '4 or more roommates' : `${maxRoommates} ${maxRoommates === 1 ? 'roommate' : 'roommates'}` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => setMaxRoommates(prev => e.nativeEvent.actionName === 'increment' ? Math.min(4, prev + 1) : Math.max(1, prev - 1))}
      >
        <Pressable
          accessibilityRole="button" accessibilityLabel="Fewer roommates" {...a11yState({ disabled: maxRoommates <= 1 })}
          style={[styles.stepperButton, maxRoommates <= 1 && styles.stepperButtonDisabled]}
          onPress={() => { setMaxRoommates(prev => Math.max(1, prev - 1)); try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {} }}
          disabled={maxRoommates <= 1}
        >
          <Feather name="minus" size={24} color={maxRoommates <= 1 ? '#4B5563' : theme.text} />
        </Pressable>
        <View style={styles.stepperValueWrap} accessibilityLiveRegion="polite">
          <Text style={styles.stepperValue}>{maxRoommates === 4 ? '4+' : maxRoommates}</Text>
          <Text style={styles.stepperLabel}>{maxRoommates === 1 ? 'roommate' : 'roommates'}</Text>
        </View>
        <Pressable
          accessibilityRole="button" accessibilityLabel="More roommates" {...a11yState({ disabled: maxRoommates >= 4 })}
          style={[styles.stepperButton, maxRoommates >= 4 && styles.stepperButtonDisabled]}
          onPress={() => { setMaxRoommates(prev => Math.min(4, prev + 1)); try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {} }}
          disabled={maxRoommates >= 4}
        >
          <Feather name="plus" size={24} color={maxRoommates >= 4 ? '#4B5563' : theme.text} />
        </Pressable>
      </View>
    </View>
  );

  const renderDealbreakerStep = () => (
    <View>
      <View style={{ gap: 8 }}>
        {DEALBREAKER_OPTIONS.map(item => (
          <SelectionCard
            key={item.id}
            icon={item.icon}
            label={item.label}
            selected={dealbreakers.includes(item.id)}
            onPress={() => toggleDealbreaker(item.id)}
            danger
          />
        ))}
      </View>
      {dealbreakers.length > 0 ? (
        <Animated.View entering={reduceMotion ? undefined : FadeIn} style={styles.dealbreakerCount}>
          <Feather name="shield" size={14} color={theme.error} />
          <Text style={styles.dealbreakerCountText}>{dealbreakers.length} dealbreaker{dealbreakers.length > 1 ? 's' : ''} set</Text>
        </Animated.View>
      ) : (
        <Text style={styles.chipHint}>None selected \u2014 all good!</Text>
      )}
    </View>
  );

  const renderLifestyleStep = () => (
    <View>
      <SectionLabel text="Sleep schedule" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {SLEEP_OPTIONS.map(opt => (
          <OptionCard key={opt.value} icon={opt.icon} label={opt.label} subtitle={opt.desc} selected={sleepSchedule === opt.value} onPress={() => setSleepSchedule(opt.value)} accentColor="#FF5A4A" />
        ))}
      </View>

      <View style={{ height: 20 }} />
      <SectionLabel text="Cleanliness" />
      <ScaleSelector
        levels={CLEANLINESS_OPTIONS}
        selected={cleanliness || ''}
        onSelect={(v) => setCleanliness(v as Cleanliness)}
        accentColor="#FF5A4A"
      />

      <View style={{ height: 20 }} />
      <SectionLabel text="Noise tolerance" />
      <ScaleSelector
        levels={NOISE_OPTIONS}
        selected={noiseTolerance || ''}
        onSelect={(v) => setNoiseTolerance(v as NoiseTolerance)}
        accentColor="#FF5A4A"
      />
    </View>
  );

  const renderGenderPrefStep = () => (
    <View>
      <RoommateGenderOptIn
        value={{ optedIn: genderOptIn, preference: genderPreference ?? 'any' }}
        onChange={(next) => { setGenderOptIn(next.optedIn); setGenderPreference(next.preference as GenderPref); }}
        userId={user?.id}
        ask={(o) => confirm(o)}
        colors={{ ink: theme.text, muted: theme.textSecondary, primary: theme.primary, border: theme.border }}
      />
    </View>
  );

  const renderIdealStep = () => (
    <View>
      <View style={styles.snippetRow}>
        {IDEAL_SNIPPETS.map((s, i) => (
          <Pressable key={i} onPress={() => setIdealRoommate(s.text)} style={styles.snippetChip}
            accessibilityRole="button" accessibilityLabel={`Use suggestion: ${s.label}`} hitSlop={6}>
            <Text style={styles.snippetChipText}>{s.label}</Text>
          </Pressable>
        ))}
      </View>
      <View style={[styles.letterInput, idealRoommate.length > 0 ? { borderColor: palette.amber } : null]}>
        <TextInput
          style={styles.letterTextInput}
          placeholder="e.g. Someone who's tidy, respectful of quiet hours, and enjoys cooking together occasionally..."
          placeholderTextColor="#65676B"
          multiline
          numberOfLines={6}
          textAlignVertical="top"
          value={idealRoommate}
          onChangeText={setIdealRoommate}
          maxLength={500}
        />
        <Text style={styles.charCount}>{idealRoommate.length}/500</Text>
      </View>
      <View style={styles.piHint}>
        <Feather name="cpu" size={14} color={theme.pi} />
        <Text style={styles.piHintText}>Pi reads this to find people who actually fit your vibe</Text>
      </View>
    </View>
  );

  const mapCleanlinessToInt = (val: Cleanliness | null): number | null => {
    if (!val) return null;
    const map: Record<Cleanliness, number> = { very_tidy: 5, moderately_tidy: 3, relaxed: 1 };
    return map[val] ?? null;
  };

  const mapNoiseToInt = (val: NoiseTolerance | null): number | null => {
    if (!val) return null;
    const map: Record<NoiseTolerance, number> = { prefer_quiet: 1, normal_noise: 3, loud_environments: 5 };
    return map[val] ?? null;
  };

  const handleComplete = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const { error: userError } = await supabase
        .from('users')
        .update({ type_onboarding_complete: true })
        .eq('id', user.id);
      if (userError) throw userError;

      const profileFields: Record<string, any> = {};
      if (budgetMin) profileFields.budget_min = budgetMin;
      if (budgetMax) profileFields.budget_max = budgetMax;
      if (sleepSchedule) profileFields.sleep_schedule = sleepSchedule;
      if (cleanliness) profileFields.cleanliness = mapCleanlinessToInt(cleanliness);
      if (noiseTolerance) profileFields.noise_tolerance = mapNoiseToInt(noiseTolerance);
      if (idealRoommate.trim()) profileFields.ideal_roommate_text = idealRoommate.trim();
      if (dealbreakers.length > 0) {
        profileFields.smoking = dealbreakers.includes('smoking') ? 'no' : undefined;
        profileFields.dealbreakers = dealbreakers;
      }
      if (dealbreakers.includes('pets')) profileFields.pets = 'no_pets';
      profileFields.max_roommates = maxRoommates;
      // Gender preferences are switched off (GENDER_PREFERENCES_ENABLED): nothing is written, so values already stored are never overwritten.
      if (GENDER_PREFERENCES_ENABLED) {
        // Dec 24 2026: the explicit toggle decides the opt-in; OFF saves 'any' + false.
        Object.assign(profileFields, genderOptInSavedFields({ optedIn: genderOptIn, preference: genderPreference ?? 'any' }));
      }
      if (MATCHING_FLAGS.ageZodiacOptIn) Object.assign(profileFields, matchingExtrasToProfileUpdates(matchingExtras));
      const roomTypeVal = roomTypes.join(',') || (listingPref === 'entire_apartment' ? 'apartment' : listingPref === 'room' ? 'private' : undefined);
      if (roomTypeVal) profileFields.room_type = roomTypeVal;

      if (Object.keys(profileFields).length > 0) {
        const cleanFields = Object.fromEntries(
          Object.entries(profileFields).filter(([_, v]) => v !== undefined)
        );
        const ALLOWED_PROFILE_FIELDS = [
          'budget_min', 'budget_max', 'sleep_schedule', 'cleanliness', 'noise_tolerance',
          'ideal_roommate_text', 'smoking', 'dealbreakers', 'pets', 'max_roommates',
          'household_gender_preference', 'room_type', 'gender_filter_opt_in',
          'age_range_opt_in', 'preferred_age_min', 'preferred_age_max',
          'zodiac_sign_selected', 'zodiac_show_opt_in', 'zodiac_count_opt_in',
        ];
        const PROFILE_RULES: Record<string, { maxLength?: number }> = {
          ideal_roommate_text: { maxLength: 1000 },
        };
        const sanitizedFields = validateAndSanitize(cleanFields as Record<string, unknown>, ALLOWED_PROFILE_FIELDS, PROFILE_RULES);
        const { error: profileError } = await saveOwnProfileRow({ user_id: user.id, ...sanitizedFields });
        if (profileError) console.error('Error saving profile preferences:', profileError);
      }

      const userUpdates: Record<string, any> = {
        typeOnboardingComplete: true,
        profileData: {
          ...user.profileData,
          budget: budgetMax,
          budgetMin: budgetMin,
          budgetMax: budgetMax,
          roomType: roomTypes.join(',') || (listingPref === 'entire_apartment' ? 'apartment' : listingPref === 'room' ? 'private' : undefined),
          lookingFor: roomTypes.includes('apartment') ? 'entire_apartment' : (roomTypes.length > 0 ? 'room' : (listingPref === 'entire_apartment' ? 'entire_apartment' : listingPref === 'room' ? 'room' : undefined)),
          dealbreakers: dealbreakers,
          preferences: {
            ...user.profileData?.preferences,
            ...(sleepSchedule ? { sleepSchedule } : {}),
            ...(cleanliness ? { cleanliness } : {}),
            ...(noiseTolerance ? { noiseTolerance } : {}),
            ...(dealbreakers.includes('smoking') ? { smoking: 'no' } : {}),
            ...(dealbreakers.includes('pets') ? { pets: 'no_pets' } : dealbreakers.length > 0 ? { pets: 'open_to_pets' } : {}),
          },
        },
      };
      userUpdates.max_roommates = maxRoommates;
      userUpdates.profileData.max_roommates = maxRoommates;
      if (GENDER_PREFERENCES_ENABLED) {
        const savedGender = genderOptInSavedFields({ optedIn: genderOptIn, preference: genderPreference ?? 'any' });
        userUpdates.household_gender_preference = savedGender.household_gender_preference;
        userUpdates.profileData.household_gender_preference = savedGender.household_gender_preference;
      }
      if (idealRoommate.trim()) {
        userUpdates.ideal_roommate_text = idealRoommate.trim();
        userUpdates.profileData.ideal_roommate_text = idealRoommate.trim();
      }
      await updateUser(userUpdates);

      await skipUserAIMemoryWrite();
    } catch (err) {
      console.error('Error saving roommate preferences:', err);
      const ok = await confirm({
        title: 'Save Failed',
        message: 'We couldn\'t save your preferences. Please check your connection and try again.',
        confirmText: 'Try Again',
        cancelText: 'Skip for Now',
      });
      if (ok) {
        handleComplete();
      } else {
        handleSkip();
      }
      return;
    } finally {
      setLoading(false);
    }
  };

  const handleSkip = async () => {
    if (!user) return;
    setLoading(true);
    try {
      await supabase.from('users').update({ type_onboarding_complete: true }).eq('id', user.id);
      await updateUser({ typeOnboardingComplete: true });
    } catch (err) {
      console.error('Error skipping:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleBack = async () => {
    if (step > 1) {
      setStep(s => (s - 1 === GENDER_PREF_STEP && !GENDER_PREFERENCES_ENABLED ? s - 2 : s - 1));
    } else {
      if (user?.id) {
        await supabase.from('users').update({ apartment_search_type: null }).eq('id', user.id);
        await updateUser({ profileData: { ...user.profileData, apartment_search_type: undefined } });
      }
    }
  };

  const renderCurrentStep = () => {
    switch (step) {
      case 1: return renderBudgetStep();
      case 2: return renderRoommateCountStep();
      case 3: return renderDealbreakerStep();
      case 4: return renderLifestyleStep();
      case 5: return renderGenderPrefStep();
      case EXTRAS_STEP: return (
        <MatchingExtrasOptIn value={matchingExtras} onChange={setMatchingExtras} />
      );
      case TOTAL_STEPS: return renderIdealStep();
      default: return null;
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><View style={styles.container}>
      <OnboardingHeader
        showBack
        onBack={handleBack}
        step={step}
        totalSteps={TOTAL_STEPS}
        rightAction={
          step === 1 ? (
            <Pressable onPress={handleSkip} disabled={loading} hitSlop={12} accessibilityRole="button" accessibilityLabel="Skip this step">
              <Text style={{ color: theme.textSecondary, fontSize: 14 }}>Skip</Text>
            </Pressable>
          ) : step === 5 ? (
            <Pressable onPress={() => { setGenderOptIn(false); setGenderPreference('any'); setStep(s => s + 1); }} hitSlop={12} accessibilityRole="button" accessibilityLabel="Skip this step">
              <Text style={{ color: theme.textSecondary, fontSize: 14 }}>Skip</Text>
            </Pressable>
          ) : step === EXTRAS_STEP ? (
            <Pressable testID="optin-skip" onPress={() => { setMatchingExtras(EMPTY_MATCHING_EXTRAS); setStep(s => s + 1); }} hitSlop={12} accessibilityRole="button" accessibilityLabel="Skip this step">
              <Text style={{ color: theme.textSecondary, fontSize: 14 }}>Skip</Text>
            </Pressable>
          ) : undefined
        }
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <Animated.View entering={reduceMotion ? undefined : FadeInDown.duration(250)} key={step}>
          <View style={{ marginBottom: 14 }}>
            <D3OnboardingProgress currentStep={3} totalSteps={6} stepName="Lifestyle" skippable onSkip={() => handleComplete()} testID="batch2-native-step3-progress" />
          </View>
          <View style={styles.stepHeader}>
            <View style={styles.stepIconWrap}>
              <Feather name={STEP_ICONS[step - 1]} size={24} color={theme.primary} />
            </View>
            <Text style={styles.stepTitle}>{STEP_TITLES[step - 1]}</Text>
            <Text style={styles.stepSubtitle}>{STEP_SUBTITLES[step - 1]}</Text>
          </View>
          {renderCurrentStep()}
        </Animated.View>
      </ScrollView>

      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 8 }]}>
        {step > 1 ? (
          <Pressable style={styles.backButton} onPress={() => setStep(s => s - 1)} accessibilityRole="button" accessibilityLabel="Back">
            <Feather name="arrow-left" size={18} color={theme.textMuted} />
            <Text style={styles.backButtonText}>Back</Text>
          </Pressable>
        ) : (
          <View style={{ width: 80 }} />
        )}

        <Pressable
          style={{ borderRadius: 14, overflow: 'hidden', opacity: loading ? 0.6 : 1, minHeight: MIN_TAP }}
          accessibilityRole="button"
          accessibilityLabel={step === TOTAL_STEPS ? "Finish: let's go" : 'Continue'}
          {...a11yState({ disabled: loading, busy: loading })}
          testID="onboarding-continue"
          onPress={async () => {
            if (step < TOTAL_STEPS) {
              if (step === 1 && budgetMax <= 0) {
                await showAlert({ title: 'Budget Required', message: 'Please set your maximum budget so we can match you with compatible roommates.' });
                return;
              }
              if (step === 1 && budgetMin > budgetMax) {
                await showAlert({ title: 'Budget Range', message: 'Your minimum budget cannot be higher than your maximum.' });
                return;
              }
              if (step === 5 && !genderPreference) setGenderPreference('any');
              setStep(s => (s + 1 === GENDER_PREF_STEP && !GENDER_PREFERENCES_ENABLED ? s + 2 : s + 1)); // the gender-preference step is skipped while it is switched off
              try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
            } else {
              handleComplete();
            }
          }}
          disabled={loading}
        >
          <LinearGradient
            colors={[palette.coral, palette.coral]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.nextButton}
          >
            {loading ? (
              <ActivityIndicator color={theme.text} size="small" />
            ) : (
              <>
                <Text style={styles.nextButtonText}>{step === TOTAL_STEPS ? "Let's Go" : 'Continue'}</Text>
                <Feather name={step === TOTAL_STEPS ? 'check' : 'arrow-right'} size={18} color={theme.text} />
              </>
            )}
          </LinearGradient>
        </Pressable>
      </View>
    </View></KeyboardAvoidingView>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: WAVE2_D3.canvas,
  },
  scrollContent: {
    padding: 24,
    paddingBottom: 120,
  },
  stepHeader: {
    alignItems: 'center',
    marginBottom: 24,
  },
  stepIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: 'rgba(255,90,74,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,90,74,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  stepTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: theme.text,
    textAlign: 'center',
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  stepSubtitle: {
    fontSize: 14,
    color: theme.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  sectionLabelRow: {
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
  chipHint: {
    fontSize: 14,
    marginTop: 16,
    textAlign: 'center',
    color: theme.textSecondary,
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
    color: theme.textSecondary,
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
    width: '47%',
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
    color: theme.textSecondary,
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
    color: theme.textSecondary,
    marginTop: 2,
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
    color: theme.error,
  },
  stepperContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 32,
    marginTop: 48,
    marginBottom: 24,
  },
  stepperButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.surface2,
    borderWidth: 1.5,
    borderColor: theme.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperButtonDisabled: {
    opacity: 0.4,
    borderColor: theme.surface2,
  },
  stepperValueWrap: {
    alignItems: 'center',
    minWidth: 80,
  },
  stepperValue: {
    fontSize: 64,
    fontWeight: '700',
    color: theme.primary,
  },
  stepperLabel: {
    fontSize: 14,
    fontWeight: '500',
    marginTop: -4,
    color: theme.textSecondary,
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
    minHeight: 120,
    textAlignVertical: 'top',
  },
  charCount: {
    color: theme.textSecondary,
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
    color: theme.textSecondary,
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
    color: theme.textSecondary,
    fontSize: 14,
    flex: 1,
    lineHeight: 18,
  },
  bottomBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.surface2,
  },
  backButton: { minWidth: 44, minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  backButtonText: {
    fontSize: 15,
    fontWeight: '500',
    color: theme.textMuted,
  },
  nextButton: { minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 28,
    gap: 8,
  },
  nextButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
  },
});


