import { GENDER_PREFERENCES_ENABLED } from '../constants/featureFlags';
import React from 'react';
import { View, StyleSheet, Pressable, Text } from 'react-native';
import Animated, {
  useAnimatedStyle,
  withDelay,
  withSpring,
  useSharedValue,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from './VectorIcons';
import type { User } from '../types/models';
import { useTheme } from '@/hooks/useTheme';

import { palette } from '../constants/tokens';
interface ProfileField {
  key: string;
  label: string;
  icon: keyof typeof Feather.glyphMap;
  tip: string;
  boostText?: string;
  weight: number;
  check: (user: User) => boolean;
}

const ROOMMATE_SEEKER_FIELDS: ProfileField[] = [
  {
    key: 'photo',
    label: 'Add a Profile Photo',
    icon: 'camera',
    tip: 'with a photo',
    boostText: 'Helps others get to know you',
    weight: 10,
    check: (u) => !!(u.photos?.length || u.profilePicture),
  },
  {
    key: 'bio',
    label: 'Write a Bio',
    icon: 'edit-2',
    tip: 'with a bio',
    boostText: 'Gives people more to go on',
    weight: 10,
    check: (u) => !!(u.profileData?.bio && u.profileData.bio.trim().length >= 20),
  },
  {
    key: 'birthday',
    label: 'Set Your Birthday',
    icon: 'calendar',
    tip: 'Age auto-updates from your birthday',
    boostText: 'Zodiac compatibility',
    weight: 10,
    check: (u) => !!u.birthday,
  },
  {
    key: 'occupation',
    label: 'Add Occupation',
    icon: 'briefcase',
    tip: 'Build trust with potential matches',
    weight: 10,
    check: (u) => !!(u.profileData?.occupation && u.profileData.occupation.trim().length > 0),
  },
  {
    key: 'interests',
    label: 'Add Interests',
    icon: 'heart',
    tip: 'Connect over shared hobbies',
    weight: 15,
    check: (u) => {
      const interests = u.profileData?.interests;
      return Array.isArray(interests) && interests.length >= 3;
    },
  },
  {
    key: 'cleanliness',
    label: 'Cleanliness & Noise',
    icon: 'droplet',
    tip: 'Avoid 40% of roommate conflicts',
    weight: 10,
    check: (u) => !!(u.profileData?.preferences?.cleanliness && u.profileData?.preferences?.noiseTolerance),
  },
  {
    key: 'sleepSchedule',
    label: 'Sleep Schedule',
    icon: 'moon',
    tip: 'Lifestyle compatibility matching',
    weight: 5,
    check: (u) => !!u.profileData?.preferences?.sleepSchedule,
  },
  {
    key: 'smoking',
    label: 'Smoking Preference',
    icon: 'wind',
    tip: 'Deal-breaker matching',
    weight: 5,
    check: (u) => !!u.profileData?.preferences?.smoking,
  },
  {
    key: 'pets',
    label: 'Pet Preferences',
    icon: 'github',
    tip: 'Important for compatibility',
    weight: 5,
    check: (u) => !!u.profileData?.preferences?.pets,
  },
  {
    key: 'maxRoommates',
    label: 'Roommate Count Preference',
    icon: 'hash',
    tip: 'Better match accuracy',
    weight: 5,
    check: (u) => u.profileData?.max_roommates != null || u.max_roommates != null,
  },
  ...(GENDER_PREFERENCES_ENABLED ? [{
    key: 'genderPreference',
    label: 'Household Gender Preference',
    icon: 'users',
    tip: 'Filter by gender compatibility',
    weight: 5,
    check: (u: any) => !!u.household_gender_preference,
  } as ProfileField] : []),
  {
    key: 'work',
    label: 'Work Info',
    icon: 'briefcase',
    tip: 'Match with similar schedules',
    weight: 10,
    check: (u) => !!(u.profileData?.preferences?.workLocation || u.profileData?.preferences?.workSchedule),
  },
  {
    key: 'moveInDate',
    label: 'Move-in Date',
    icon: 'calendar',
    tip: 'Find roommates on your timeline',
    weight: 10,
    check: (u) => !!(u.profileData?.preferences?.moveInDate || u.profileData?.moveInDate),
  },
];

const PLACE_SEEKER_FIELDS: ProfileField[] = [
  {
    key: 'photo',
    label: 'Add a Profile Photo',
    icon: 'camera',
    tip: 'with a photo',
    boostText: 'Makes your profile more complete',
    weight: 35,
    check: (u) => !!(u.photos?.length || u.profilePicture),
  },
  {
    key: 'bio',
    label: 'Write a Bio',
    icon: 'edit-2',
    tip: 'Tell others about yourself',
    boostText: 'Stand out',
    weight: 35,
    check: (u) => !!(u.profileData?.bio && u.profileData.bio.trim().length >= 20),
  },
  {
    key: 'birthday',
    label: 'Set Your Birthday',
    icon: 'calendar',
    tip: 'auto-updates from your birthday',
    boostText: 'Age verification',
    weight: 30,
    check: (u) => !!u.birthday,
  },
];

const PROFILE_FIELDS = ROOMMATE_SEEKER_FIELDS;
const TOTAL_WEIGHT = PROFILE_FIELDS.reduce((sum, f) => sum + f.weight, 0);

type SearchType = 'solo' | 'with_partner' | 'with_roommates' | 'have_group' | null | undefined;

function getFieldsForType(searchType: SearchType): ProfileField[] {
  if (searchType && searchType !== 'with_roommates') {
    return PLACE_SEEKER_FIELDS;
  }
  return ROOMMATE_SEEKER_FIELDS;
}

function getCompletionData(user: User, searchType?: SearchType) {
  const fields = getFieldsForType(searchType);
  const totalWeight = fields.reduce((sum, f) => sum + f.weight, 0);
  let completedWeight = 0;
  const missing: ProfileField[] = [];
  const completed: ProfileField[] = [];

  for (const field of fields) {
    if (field.check(user)) {
      completedWeight += field.weight;
      completed.push(field);
    } else {
      missing.push(field);
    }
  }

  const percentage = Math.min(Math.round((completedWeight / totalWeight) * 100), 100);
  return { percentage, missing, completed, total: fields.length, completedCount: completed.length };
}

function getFieldToStep(searchType?: string | null): Record<string, string> {
  const isPlaceSeeker = !!searchType && searchType !== 'with_roommates';

  if (isPlaceSeeker) {
    return {
      photo: 'photos',
      bio: 'basicInfo',
      birthday: 'basicInfo',
    };
  }

  return {
    photo: 'photos',
    bio: 'basicInfo',
    birthday: 'basicInfo',
    budget: 'budgetLocation',
    location: 'budgetLocation',
    occupation: 'budgetLocation',
    interests: 'interests',
    sleepSchedule: 'sleepCleanliness',
    cleanliness: 'sleepCleanliness',
    smoking: 'smokingPets',
    pets: 'smokingPets',
    maxRoommates: 'lifestyle',
    genderPreference: 'lifestyle',
    work: 'lifestyle',
    moveInDate: 'housing',
  };
}

interface ProfileCompletionCardProps {
  user: User;
  searchType?: SearchType;
  onEditProfile: (missingSteps?: string[]) => void;
}

export const ProfileCompletionCard = ({ user, searchType, onEditProfile }: ProfileCompletionCardProps) => {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const { percentage, missing, completedCount, total } = getCompletionData(user, searchType);

  const progressWidth = useSharedValue(0);

  React.useEffect(() => {
    progressWidth.value = withDelay(300, withSpring(percentage, { damping: 15, stiffness: 80 }));
  }, [percentage]);

  const progressBarStyle = useAnimatedStyle(() => ({
    width: `${progressWidth.value}%`,
  }));

  if (percentage === 100) {
    return (
      <View style={styles.card}>
        <View style={styles.topBar} />
        <View style={styles.cardContent}>
          <View style={styles.completeRow}>
            <View style={styles.checkCircle}>
              <Feather name="check" size={16} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.completeTitle}>Profile Complete</Text>
              <Text style={styles.completeSubtitle}>You are getting the best possible matches</Text>
            </View>
          </View>
        </View>
      </View>
    );
  }

  const topMissing = missing.slice(0, 3);

  return (
    <View style={styles.card}>
      <LinearGradient colors={['#E8444A', '#ff8a6e']} style={styles.topBar} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} />
      <View style={styles.cardContent}>
        <View style={styles.strengthTop}>
          <View style={styles.strengthLeft}>
            <Text style={styles.strengthTitle}>Profile Completion</Text>
            <Text style={styles.strengthSubtitle}>{completedCount} of {total} fields completed</Text>
          </View>
          <Text style={styles.strengthPct}>{percentage}%</Text>
        </View>

        <View style={styles.progressTrack}>
          <Animated.View style={progressBarStyle}>
            <LinearGradient colors={['#E8444A', '#ff8a6e']} style={styles.progressFill} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} />
          </Animated.View>
        </View>

        <Text style={styles.progressHint}>
          {searchType && searchType !== 'with_roommates'
            ? 'Complete your profile to stand out to hosts'
            : 'Complete your profile to unlock better matches'}
        </Text>

        {topMissing.map((field) => {
          const fieldToStep = getFieldToStep(searchType);
          const tappedStep = fieldToStep[field.key];
          return (
            <Pressable key={field.key} style={styles.completionItem} onPress={() => onEditProfile(tappedStep ? [tappedStep] : undefined)}>
              <View style={styles.completionIcon}>
                <Feather name={field.icon} size={17} color="#E8444A" />
              </View>
              <View style={styles.completionText}>
                <Text style={styles.completionTitle}>{field.label}</Text>
                <Text style={styles.completionSubtitle}>
                  {field.boostText ? (
                    <><Text style={styles.boostText}>{field.boostText}</Text> {field.tip}</>
                  ) : field.tip}
                </Text>
              </View>
              <Feather name="chevron-right" size={14} color={theme.textSecondary} />
            </Pressable>
          );
        })}

        {missing.length > 3 ? (
          <Pressable style={styles.moreLink} onPress={() => {
            const fieldToStep = getFieldToStep(searchType);
            const allMissingSteps = [...new Set(
              missing.map(f => fieldToStep[f.key]).filter(Boolean)
            )];
            onEditProfile(allMissingSteps.length > 0 ? allMissingSteps : undefined);
          }}>
            <Text style={styles.moreLinkText}>+{missing.length - 3} more to complete</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
};

export { getCompletionData, PROFILE_FIELDS, TOTAL_WEIGHT, PLACE_SEEKER_FIELDS, ROOMMATE_SEEKER_FIELDS, getFieldsForType };

const createStyles = (theme: any) => StyleSheet.create({
  card: {
    backgroundColor: 'rgba(232, 68, 74, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(232, 68, 74, 0.35)',
    borderRadius: 20,
    overflow: 'hidden',
    position: 'relative',
  },
  topBar: {
    height: 3,
    width: '100%',
  },
  cardContent: {
    padding: 18,
  },
  strengthTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  strengthLeft: {
    flex: 1,
  },
  strengthTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
    marginBottom: 2,
  },
  strengthSubtitle: {
    fontSize: 11.5,
    color: theme.textSecondary,
  },
  strengthPct: {
    fontSize: 26,
    fontWeight: '900',
    color: '#E8444A',
    letterSpacing: -1,
  },
  progressTrack: {
    height: 6,
    backgroundColor: theme.backgroundTertiary,
    borderRadius: 3,
    marginBottom: 6,
    overflow: 'hidden',
  },
  progressFill: {
    height: 6,
    borderRadius: 3,
  },
  progressHint: {
    fontSize: 11,
    color: theme.textSecondary,
    marginBottom: 14,
    fontStyle: 'italic',
  },
  completionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
    paddingHorizontal: 12,
    backgroundColor: theme.backgroundSecondary,
    borderWidth: 1,
    borderColor: theme.borderLight,
    borderRadius: 14,
    marginBottom: 8,
  },
  completionIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: 'rgba(255,107,91,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  completionText: {
    flex: 1,
  },
  completionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.text,
    marginBottom: 2,
  },
  completionSubtitle: {
    fontSize: 11,
    color: theme.textSecondary,
  },
  boostText: {
    color: palette.coral,
    fontWeight: '600',
  },
  moreLink: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 2,
  },
  moreLinkText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: palette.coral,
  },
  completeRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  checkCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#3ECF8E',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  completeTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.text,
  },
  completeSubtitle: {
    fontSize: 11,
    color: theme.textSecondary,
  },
});
