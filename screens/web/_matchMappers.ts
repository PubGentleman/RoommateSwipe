import { RoommateProfile, User } from '../../types/models';
import { displayNameOf } from '../../utils/displayName';

function toBool(v: any, truthyValues: string[] = ['yes', 'have_pets', 'ok_with_pets']): boolean {
  if (v == null) return false;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v > 0;
  if (typeof v === 'string') return truthyValues.includes(v.toLowerCase());
  return false;
}

function toNumber(v: any, fallback = 5): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const map: Record<string, number> = { low: 3, medium: 5, high: 8, very_high: 10, very_low: 1 };
    if (map[v.toLowerCase()] != null) return map[v.toLowerCase()];
    const n = parseInt(v, 10);
    if (!isNaN(n)) return n;
  }
  return fallback;
}

function workScheduleFrom(profile: any): string {
  return profile?.work_schedule || profile?.work_location || profile?.workSchedule || 'Flexible';
}

/**
 * Map a Supabase {user, profile} pair into the canonical RoommateProfile
 * shape consumed by `calculateWeightedCompatibility` /
 * `calculateDetailedCompatibility` / `getRoommateBreakdown`.
 *
 * Smoking/pets are normalized to booleans (the algorithm checks them as such).
 * Cleanliness/social/noise are normalized to 1-10 numbers.
 */
export function buildRoommateProfile(user: any, profile: any): RoommateProfile {
  const smokingRaw = profile?.smoking ?? user?.smoking;
  const petsRaw = profile?.pets ?? user?.pets;

  const lifestyle: any = {
    cleanliness: toNumber(profile?.cleanliness, 5),
    socialLevel: toNumber(profile?.social_level ?? profile?.socialLevel, 5),
    workSchedule: workScheduleFrom(profile),
    pets: toBool(petsRaw, ['yes', 'have_pets', 'ok_with_pets', 'cats', 'dogs']),
    smoking: toBool(smokingRaw, ['yes', 'occasionally', 'sometimes', 'social']),
  };

  const preferences: any = {
    location: profile?.preferred_location || profile?.city || user?.city,
    moveInDate: profile?.move_in_date,
    bedrooms: profile?.bedrooms,
    bathrooms: profile?.bathrooms,
    privateBathroom: profile?.private_bathroom,
    sharedExpenses: profile?.shared_expenses,
    guestPolicy: profile?.guests,
    noiseTolerance: profile?.noise_tolerance,
    sleepSchedule: profile?.sleep_schedule,
    smoking: profile?.smoking,
    pets: profile?.pets,
    hasPets: profile?.has_pets, petKinds: profile?.pet_kinds, petsOkay: profile?.pets_okay,
    petAllergy: profile?.pet_allergy, serviceAnimal: profile?.has_service_animal ?? profile?.service_animal,
  };

  return {
    id: user?.id,
    name: displayNameOf(user, '') || user?.name || 'Member',
    age: user?.age,
    zodiacSign: user?.zodiac_sign || user?.zodiacSign,
    gender: user?.gender,
    bio: profile?.about_me || profile?.bio || user?.bio,
    occupation: user?.occupation,
    budget: profile?.budget_max || profile?.budget_min,
    budget_max: profile?.budget_max,
    budget_min: profile?.budget_min,
    photos: profile?.photos || [],
    preferred_neighborhoods: profile?.preferred_neighborhoods || [],
    zip_code: profile?.zip_code || user?.zip_code,
    lifestyle,
    preferences,
    personalityAnswers: profile?.personality_answers || profile?.personalityAnswers,
    pi_parsed_preferences: profile?.pi_parsed_preferences,
    profileData: {
      ...profile,
      bio: profile?.about_me || profile?.bio,
      budget: profile?.budget_max || profile?.budget_min,
      budget_max: profile?.budget_max,
      petType: profile?.pet_type,
      interests: profile?.interests || profile?.lifestyle_tags || [],
      preferences: {
        sleepSchedule: profile?.sleep_schedule,
        cleanliness: profile?.cleanliness,
        smoking: profile?.smoking,
        pets: profile?.pets,
        hasPets: profile?.has_pets, petKinds: profile?.pet_kinds, petsOkay: profile?.pets_okay,
        petAllergy: profile?.pet_allergy, serviceAnimal: profile?.has_service_animal ?? profile?.service_animal,
        guestPolicy: profile?.guests,
        noiseTolerance: profile?.noise_tolerance,
      },
    },
  } as RoommateProfile;
}

/**
 * Build a User-shaped object suitable for use as the `currentUser` argument
 * of the matching algorithm when starting from raw Supabase {user, profile}.
 * Use this only when `useAuth().user` is not available (e.g. for the
 * "left side" of a pairwise comparison in the matrix).
 */
export function buildUserForMatch(user: any, profile: any): User {
  const rp = buildRoommateProfile(user, profile);
  return {
    id: user?.id,
    name: rp.name,
    age: rp.age,
    zodiacSign: rp.zodiacSign,
    gender: rp.gender,
    photos: rp.photos,
    preferred_neighborhoods: rp.preferred_neighborhoods,
    zip_code: rp.zip_code,
    profileData: rp.profileData,
    personalityAnswers: rp.personalityAnswers,
    pi_parsed_preferences: rp.pi_parsed_preferences,
  } as unknown as User;
}

/**
 * Convert a CompatibilityBreakdown into the `Record<string, number>` shape
 * expected by `recordSwipeWithScores` so that learned-weight training picks
 * up swipe outcomes from web actions too.
 */
export function breakdownToScoreMap(breakdown: { categories: { key: string; score: number }[] } | null | undefined): Record<string, number> | undefined {
  if (!breakdown?.categories?.length) return undefined;
  const map: Record<string, number> = {};
  breakdown.categories.forEach((c) => { map[c.key] = c.score; });
  return map;
}
