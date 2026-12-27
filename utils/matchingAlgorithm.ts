import { groupScoreWithCommute } from './groupCommuteFit';
import { User, RoommateProfile, PiParsedPreferences } from '../types/models';
import { getClosestNeighborhoodDistance, getZipCodeDistance } from './locationData';
import type { MatchWeightProfile } from '../services/matchWeightService';
import { GENDER_PREFERENCES_ENABLED } from '../supabase/functions/_shared/featureFlags.ts';
import {
  type MatchResult,
  type WeightMultipliers,
  type Category,
  fromClientUser,
  fromClientRoommate,
  scoreMatch,
  whyYouMatch,
  sliderMultipliers,
  combineMultipliers,
  BASE_WEIGHTS,
  filterHardNos,
  type PreferenceModel,
  type GeoHelpers,
  findDealbreaker,
  normalizeGenderPreference,
  normalizeSelfGender,
  genderPreferenceAllows,
  PET_CONFLICT_CAP,
  PET_CONFLICT_GROUP_LABEL,
} from './matchingCore';

/**
 * Format location for display with privacy in mind
 * Shows neighborhood and city instead of full street address
 * @param location - Object containing neighborhood, city, state, and address
 * @returns Formatted location string (e.g., "Williamsburg, New York")
 */
export const formatLocation = (location: {
  neighborhood?: string;
  city?: string;
  state?: string;
  address?: string;
}, revealed: boolean = false): string => {
  if (revealed && location.address) {
    return `${location.address}${location.city ? ', ' + location.city : ''}${location.state ? ', ' + location.state : ''}`;
  }

  if (location.neighborhood && location.city) {
    return `${location.neighborhood}, ${location.city}`;
  }
  
  if (location.neighborhood) {
    return location.neighborhood;
  }
  
  if (location.city && location.state) {
    return `${location.city}, ${location.state}`;
  }
  
  if (location.city) {
    return location.city;
  }
  
  return location.address || 'Location not specified';
};

/**
 * Roommate compatibility — smart-v1.
 *
 * All scoring lives in the shared module
 * `supabase/functions/_shared/matching` (also used by the
 * calculate-match-scores Edge Function), so client and server cannot drift.
 *
 * - Dealbreakers are mutual hard filters (canonical ids + legacy aliases).
 * - Preferences: 13 lifestyle categories, each similarity normalized 0..1,
 *   weighted (base weights sum to 100) and renormalized over the categories
 *   both people answered. `confidence` = share of weight that had data.
 * - Age, birthday, zodiac, gender, occupation and the cultural/religious
 *   question are not inputs (Legal memo, Nov 30 2026).
 */

export interface MatchScore {
  totalScore: number;
  /** Points per legacy factor key; sums to totalScore. Age and zodiac were removed (Legal, Nov 30 2026). */
  breakdown: {
    location: number;
    budget: number;
    sleepSchedule: number;
    cleanliness: number;
    smoking: number;
    moveInTimeline: number;
    workLocation: number;
    guestPolicy: number;
    noiseTolerance: number;
    pets: number;
    roommateRelationship: number;
    sharedExpenses: number;
    lifestyle: number;
    personality: number;
    piPreference: number;
    /** Shared train lines / commute (Dec 7 2026). */
    transit: number;
    commuteArea: number;
  };
  reasons: {
    strengths: string[];
    concerns: string[];
    notes: string[];
  };
  /** 0..1 share of the weight that had data on both sides. */
  confidence?: number;
  /** Full shared-module result (categories, dealbreaker, rankScore). */
  details?: MatchResult;
  /** Hard pet conflict ("Pet conflict"): the total is capped at 35. Never names anyone. */
  petConflict?: { label: string; detail?: string } | null;
  /** Information only (pet allergy listed, service/support animal). */
  petNotes?: string[];
}

/** New category → legacy breakdown key (consumers such as CompatibilityBreakdownSheet read these). */
export const CATEGORY_TO_LEGACY_KEY: Record<Category, keyof MatchScore['breakdown']> = {
  location: 'location',
  budget: 'budget',
  sleep: 'sleepSchedule',
  cleanliness: 'cleanliness',
  smoking: 'smoking',
  guests: 'guestPolicy',
  noise: 'noiseTolerance',
  moveIn: 'moveInTimeline',
  pets: 'pets',
  habits: 'personality',
  work: 'workLocation',
  expenses: 'sharedExpenses',
  interests: 'lifestyle',
  transit: 'transit',
  commuteArea: 'commuteArea',
};

const clientGeo: GeoHelpers = {
  neighborhoodDistanceMiles: (a, b) => getClosestNeighborhoodDistance(a, b)?.distance ?? null,
  zipDistanceMiles: (a, b) => getZipCodeDistance(a, b),
};

function toMatchScore(result: MatchResult): MatchScore {
  const breakdown: MatchScore['breakdown'] = {
    location: 0, budget: 0, sleepSchedule: 0, cleanliness: 0, smoking: 0,
    moveInTimeline: 0, workLocation: 0, guestPolicy: 0, noiseTolerance: 0, pets: 0,
    roommateRelationship: 0, sharedExpenses: 0, lifestyle: 0, personality: 0, piPreference: 0, transit: 0, commuteArea: 0,
  };
  for (const c of result.categories) breakdown[CATEGORY_TO_LEGACY_KEY[c.category]] = c.points;
  const why = whyYouMatch(result);
  const notes: string[] = [];
  if (why.confidenceNote) notes.push(why.confidenceNote);
  if (result.confidence === 0) notes.push('Limited profile data — complete your profile for accurate matching');
  return {
    totalScore: Math.round(result.score),
    breakdown,
    reasons: {
      strengths: result.dealbreaker ? [] : why.reasons.filter((r) => !r.startsWith('Not enough')),
      concerns: why.concern ? [why.concern] : [],
      notes,
    },
    confidence: result.confidence,
    details: result,
    petConflict: result.petConflict ?? null,
    petNotes: result.petNotes,
  };
}

/** Score using the viewer's slider weights + learned model (optional). */
export function scoreRoommate(
  currentUser: User,
  roommateProfile: RoommateProfile,
  weights?: { weightProfile?: MatchWeightProfile | null; model?: PreferenceModel | null },
): MatchResult {
  let multipliers: WeightMultipliers | undefined;
  if (weights?.weightProfile || weights?.model) {
    multipliers = combineMultipliers(sliderMultipliers(weights.weightProfile as unknown as Record<string, number>), weights.model);
  }
  return scoreMatch(fromClientUser(currentUser), fromClientRoommate(roommateProfile), { multipliers, geo: clientGeo });
}

/**
 * Calculate compatibility score between current user and a roommate profile
 */
export const calculateCompatibility = (
  currentUser: User,
  roommateProfile: RoommateProfile
): number => {
  const score = calculateDetailedCompatibility(currentUser, roommateProfile);
  return Math.round(score.totalScore);
};

export interface WeightedMatchResult {
  total: number;
  breakdown: Record<string, { raw: number; weighted: number; maxRaw: number }>;
  reasons: { strengths: string[]; concerns: string[]; notes: string[] };
  confidence?: number;
}

export function calculateWeightedCompatibility(
  currentUser: User,
  roommateProfile: RoommateProfile,
  weightProfile?: MatchWeightProfile,
  model?: PreferenceModel | null,
): WeightedMatchResult {
  const base = scoreRoommate(currentUser, roommateProfile);
  const weighted = weightProfile || model ? scoreRoommate(currentUser, roommateProfile, { weightProfile, model }) : base;
  const breakdown: WeightedMatchResult['breakdown'] = {};
  for (const c of weighted.categories) {
    if (c.similarity === null) continue; // unknown categories are not shown as 0
    const legacy = CATEGORY_TO_LEGACY_KEY[c.category];
    const baseCat = base.categories.find((b) => b.category === c.category)!;
    breakdown[legacy] = {
      raw: Math.round(c.similarity * BASE_WEIGHTS[c.category] * 10) / 10,
      weighted: Math.round(c.points * 10) / 10,
      maxRaw: BASE_WEIGHTS[c.category],
    };
    void baseCat;
  }
  const ms = toMatchScore(weighted);
  return { total: ms.totalScore, breakdown, reasons: ms.reasons, confidence: weighted.confidence };
}

export const calculateDetailedCompatibility = (
  currentUser: User,
  roommateProfile: RoommateProfile
): MatchScore => toMatchScore(scoreRoommate(currentUser, roommateProfile));


// ========================================
// HELPER FUNCTIONS
// ========================================

/**
 * Parse a move-in date string (supports MM/DD/YYYY and YYYY-MM-DD)
 */
const parseMoveInDate = (dateStr: string): Date | null => {
  if (!dateStr) return null;
  if (dateStr.includes('/')) {
    const parts = dateStr.split('/');
    if (parts.length === 3) {
      const month = parseInt(parts[0], 10) - 1;
      const day = parseInt(parts[1], 10);
      const year = parseInt(parts[2], 10);
      const d = new Date(year, month, day);
      if (!isNaN(d.getTime())) return d;
    }
  }
  if (dateStr.includes('-')) {
    const d = new Date(dateStr);
    if (!isNaN(d.getTime())) return d;
  }
  return null;
};

/**
 * Get match quality label
 */
export const getMatchQualityLabel = (score: number): string => {
  if (score >= 90) return 'Excellent Match';
  if (score >= 80) return 'Great Match';
  if (score >= 70) return 'Good Match';
  if (score >= 60) return 'Fair Match';
  return 'Low Match';
};

/**
 * Get match quality color
 */
export const getMatchQualityColor = (score: number): string => {
  if (score >= 80) return '#10B981'; // Green
  if (score >= 70) return '#3B82F6'; // Blue
  if (score >= 60) return '#F59E0B'; // Orange
  return '#EF4444'; // Red
};

/**
 * Convert numeric cleanliness value to descriptive text
 * Scale: 1-5 where 5 = Very Clean, 1 = Very Relaxed
 */
export const getCleanlinessLabel = (value: number): string => {
  if (value >= 4.5) return 'Very Clean';
  if (value >= 3.5) return 'Clean';
  if (value >= 2.5) return 'Moderate';
  if (value >= 1.5) return 'Relaxed';
  return 'Very Relaxed';
};

/**
 * Convert numeric social level value to descriptive text
 * Scale: 1-5 where 5 = Very Social, 1 = Very Quiet
 */
export const getSocialLevelLabel = (value: number): string => {
  if (value >= 4.5) return 'Very Social';
  if (value >= 3.5) return 'Social';
  if (value >= 2.5) return 'Moderate';
  if (value >= 1.5) return 'Quiet';
  return 'Very Quiet';
};

/**
 * Format work schedule for display
 */
export const getWorkScheduleLabel = (schedule?: string | null): string => {
  if (!schedule) return 'Not specified';
  const map: Record<string, string> = {
    'wfh': 'Work from Home',
    'wfh_fulltime': 'Remote',
    'office': 'Office',
    'office_fulltime': 'Office',
    'hybrid': 'Hybrid',
    'irregular': 'Irregular',
    'night_shift': 'Night Shift',
    'flexible': 'Flexible',
    'remote': 'Remote',
    'shifts': 'Shifts',
    'freelance': 'Freelance',
    'student': 'Student',
  };
  return map[schedule.toLowerCase()] || schedule;
};

export function getWorkStyleTag(workLocation?: string): string | null {
  if (!workLocation) return null;
  const map: Record<string, string> = {
    wfh_fulltime: 'Remote',
    hybrid: 'Hybrid',
    office_fulltime: 'Office',
    irregular: 'Flexible',
  };
  return map[workLocation] ?? null;
}

export const validateProfileDataConsistency = (profile: { id: string; name?: string; bio?: string; profileData?: { preferences?: { workLocation?: string } } }) => {
  const workStyle = profile.profileData?.preferences?.workLocation;
  const bio = profile.bio?.toLowerCase() || '';
  if (!workStyle || !bio) return;

  const tag = getWorkStyleTag(workStyle);
  if (tag === 'Remote' && (bio.includes('office') && !bio.includes('home office'))) {
    console.warn(`PROFILE DATA CONFLICT: workStyle tag contradicts bio text for user ${profile.id} (${profile.name || 'unknown'}). Tag: Remote, bio mentions "office".`);
  }
  if (tag === 'Office' && (bio.includes('work from home') || bio.includes('remote') || bio.includes('wfh'))) {
    console.warn(`PROFILE DATA CONFLICT: workStyle tag contradicts bio text for user ${profile.id} (${profile.name || 'unknown'}). Tag: Office, bio mentions remote/WFH.`);
  }
};

/**
 * Format move-in date for display
 */
export const formatMoveInDate = (dateString: string): string => {
  if (!dateString) return 'Flexible';
  
  let date: Date;
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(dateString)) {
    const [month, day, year] = dateString.split('/').map(Number);
    date = new Date(year, month - 1, day);
  } else if (/^\d{4}-\d{2}-\d{2}/.test(dateString.trim())) {
    // Date-only values are UTC midnight in `new Date(...)`, which is the day before in US time zones.
    const [y, m, d] = dateString.trim().slice(0, 10).split('-').map(Number);
    date = new Date(y, m - 1, d);
  } else {
    date = new Date(dateString);
  }

  if (isNaN(date.getTime())) return 'Flexible';

  const today = new Date();
  const diffTime = date.getTime() - today.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  
  if (diffDays < 0) return 'ASAP';
  if (diffDays <= 7) return 'This Week';
  if (diffDays <= 14) return 'Next Week';
  if (diffDays <= 30) return 'This Month';
  
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${mm}/${dd}/${yyyy}`;
};

/**
 * Convert string cleanliness preference to numeric value (1-10 scale)
 * Used to normalize User.profileData preferences for matching algorithm
 */
export const cleanlinessToNumber = (cleanliness: 'very_tidy' | 'moderately_tidy' | 'relaxed' | undefined): number => {
  const map: Record<string, number> = {
    very_tidy: 9,
    moderately_tidy: 6,
    relaxed: 3,
  };
  return cleanliness ? map[cleanliness] : 5;
};

/**
 * Convert numeric cleanliness value to string preference
 */
export const numberToCleanliness = (value: number): 'very_tidy' | 'moderately_tidy' | 'relaxed' => {
  if (value >= 7) return 'very_tidy';
  if (value >= 4) return 'moderately_tidy';
  return 'relaxed';
};

/**
 * Get gender symbol for display
 * Returns unicode symbols: ♂ (male), ♀ (female), ⚧ (non-binary/other)
 */
export const getGenderSymbol = (gender: 'male' | 'female' | 'other' | undefined): string => {
  if (!gender) return '';
  const symbols: Record<string, string> = {
    male: '♂',
    female: '♀',
    other: '⚧',
  };
  return symbols[gender] || '';
};

const VIBE_CLUSTERS: Record<string, string[]> = {
  chill: ['chill', 'relaxed', 'easygoing', 'laid-back', 'calm', 'mellow', 'low-key', 'casual'],
  social: ['social', 'outgoing', 'extroverted', 'lively', 'fun', 'energetic', 'party', 'adventurous'],
  quiet: ['quiet', 'introverted', 'reserved', 'private', 'solitary', 'homebody', 'peaceful'],
  focused: ['focused', 'studious', 'professional', 'driven', 'organized', 'motivated', 'ambitious'],
  creative: ['creative', 'artistic', 'musical', 'bohemian', 'expressive', 'free-spirited'],
};

const SOCIAL_CLUSTERS: Record<string, string[]> = {
  independent: ['independent', 'solo', 'alone', 'space', 'privacy', 'introvert', 'minimal'],
  balanced: ['balanced', 'friendly', 'occasional', 'sometimes', 'moderate', 'flexible'],
  social: ['social', 'together', 'hangout', 'friends', 'group', 'communal', 'extrovert'],
};

function getCluster(value: string, clusters: Record<string, string[]>): string | null {
  const lower = value.toLowerCase();
  for (const [cluster, keywords] of Object.entries(clusters)) {
    if (keywords.some(k => lower.includes(k))) return cluster;
  }
  return null;
}

/**
 * Pi free-text "hard nos" checked against canonical lifestyle fields only
 * (occupation removed; protected-class hard nos such as "no kids" are dropped
 * by filterHardNos before they can affect anything).
 */
export function checkHardNoConflicts(prefs: PiParsedPreferences, profile: User | RoommateProfile | Record<string, any>): boolean {
  const hardNos = filterHardNos(prefs?.hard_nos);
  if (hardNos.length === 0) return false;
  const p = (profile as any)?.lifestyle || (profile as any)?.preferences?.location !== undefined
    ? fromClientRoommate(profile as any)
    : fromClientUser(profile as any);
  for (const hardNo of hardNos) {
    const n = hardNo.toLowerCase();
    if (n.includes('smok') && p.smoking === 'yes') return true;
    if (n.includes('pet') && p.petsOwn === true) return true;
    if (n.includes('party') && p.guests === 3) return true;
    if (n.includes('loud') && (p.noise ?? 0) >= 5) return true;
    if (n.includes('messy') && (p.cleanliness ?? 5) <= 1) return true;
    if (n.includes('early') && p.sleep === 'early') return true;
    if ((n.includes('late') || n.includes('night owl')) && p.sleep === 'late') return true;
    if (n.includes('drug') && p.drugsInHome === true) return true;
  }
  return false;
}

export function vibeAligns(prefs1: PiParsedPreferences, prefs2: PiParsedPreferences): boolean {
  if (!prefs1.vibe || !prefs2.vibe) return false;
  const cluster1 = getCluster(prefs1.vibe, VIBE_CLUSTERS);
  const cluster2 = getCluster(prefs2.vibe, VIBE_CLUSTERS);
  if (!cluster1 || !cluster2) return false;
  return cluster1 === cluster2;
}

export function socialStyleAligns(prefs1: PiParsedPreferences, prefs2: PiParsedPreferences): boolean {
  if (!prefs1.social_style || !prefs2.social_style) return false;
  const cluster1 = getCluster(prefs1.social_style, SOCIAL_CLUSTERS);
  const cluster2 = getCluster(prefs2.social_style, SOCIAL_CLUSTERS);
  if (!cluster1 || !cluster2) return false;
  return cluster1 === cluster2;
}

export function countSoftPreferenceOverlap(prefs1: PiParsedPreferences, prefs2: PiParsedPreferences): number {
  if (!prefs1.soft_preferences?.length || !prefs2.soft_preferences?.length) return 0;
  const set1 = new Set(prefs1.soft_preferences.map(s => s.toLowerCase()));
  const set2 = new Set(prefs2.soft_preferences.map(s => s.toLowerCase()));
  let overlap = 0;
  for (const item of set1) {
    for (const item2 of set2) {
      if (item === item2 || item.includes(item2) || item2.includes(item)) {
        overlap++;
        break;
      }
    }
  }
  return overlap >= 1 ? 1 : 0;
}

export interface GroupCompatibilityResult {
  averagePairwiseScore: number;
  /** The group number: pair average, plus commute-area overlap (10 of 100) when 2+ members set a commute (fix-everything item 7). */
  groupScore: number;
  commuteSimilarity: number | null;
  commuteWarning?: string;
  minPairwiseScore: number;
  genderCompliant: boolean;
  neighborhoodOverlapBonus: number;
  budgetAligned: boolean;
  moveInAligned: boolean;
  dealbreakerConflicts: string[];
  memberScores: Array<{ userId1: string; userId2: string; score: number }>;
  passesMinPairwiseThreshold: boolean;
  /** A member's pet doesn't work with another member (new-field answers). The score is capped; the reason names nobody. */
  petConflict?: boolean;
  petConflictReason?: string;
}

function getMemberName(m: User | RoommateProfile): string {
  const user = m as User;
  const profile = m as RoommateProfile;
  return user.name || profile.name || m.id;
}

function getMemberGender(m: User | RoommateProfile): string | undefined {
  const user = m as User;
  const profile = m as RoommateProfile;
  return user.profileData?.gender || profile.profileData?.gender || profile.gender;
}

function getMemberGenderPreference(m: User | RoommateProfile): string | undefined {
  const user = m as User;
  const profile = m as RoommateProfile;
  return user.household_gender_preference ||
    profile.household_gender_preference;
}

function getMemberBudget(m: User | RoommateProfile): number | undefined {
  const user = m as User;
  const profile = m as RoommateProfile;
  return user.profileData?.budget || profile.budget;
}

function getMemberMoveInDate(m: User | RoommateProfile): string | undefined {
  const user = m as User;
  const profile = m as RoommateProfile;
  return user.profileData?.preferences?.moveInDate || profile.preferences?.moveInDate;
}

function getMemberNeighborhoods(m: User | RoommateProfile): Set<string> {
  const user = m as User;
  const profile = m as RoommateProfile;
  return new Set<string>([
    ...(user.preferred_neighborhoods || []),
    ...(profile.preferred_neighborhoods || []),
    ...(user.profileData?.neighborhood ? [user.profileData.neighborhood] : []),
  ].filter(Boolean).map((n: string) => n.toLowerCase()));
}

/** Group members can be either client shape; pick the adapter by shape. */
function memberToMatchProfile(m: User | RoommateProfile) {
  const anyM = m as any;
  return anyM.lifestyle || anyM.preferences?.location !== undefined ? fromClientRoommate(anyM) : fromClientUser(anyM);
}

export function calculateGroupCompatibility(
  members: Array<User | RoommateProfile>,
  /** Optional shared commute area of the group (group_commute_overlap, counts only). Adds commute-area overlap to groupScore. */
  commute?: { membersWithCommute: number; sharedCount: number; minAreaCount?: number | null } | null,
): GroupCompatibilityResult {
  const pairScores: Array<{ userId1: string; userId2: string; score: number }> = [];
  const dealbreakerConflicts: string[] = [];
  let petConflict = false;
  const profiles = members.map(memberToMatchProfile);

  for (let i = 0; i < members.length; i++) {
    for (let j = i + 1; j < members.length; j++) {
      const a = members[i];
      const b = members[j];
      // Base weights only, so the pair score is symmetric.
      const r = scoreMatch(profiles[i], profiles[j], { geo: clientGeo });
      const pairScore = Math.round(r.score);
      pairScores.push({ userId1: a.id, userId2: b.id, score: pairScore });
      if (r.petConflict) petConflict = true;

      if (r.dealbreaker) {
        const why = whyYouMatch(r);
        dealbreakerConflicts.push(
          `${getMemberName(a)} & ${getMemberName(b)}: ${why.concern || 'dealbreaker conflict'}`
        );
      }
    }
  }

  const scores = pairScores.map(p => p.score);
  const avg = scores.length > 0 ? scores.reduce((s, v) => s + v, 0) / scores.length : 0;
  const min = scores.length > 0 ? Math.min(...scores) : 0;

  const withCommute = groupScoreWithCommute(avg, commute);
  return {
    averagePairwiseScore: Math.round(avg),
    groupScore: scores.length > 0 ? (petConflict ? Math.min(withCommute.score, PET_CONFLICT_CAP) : withCommute.score) : 0,
    commuteSimilarity: withCommute.commuteSimilarity,
    commuteWarning: withCommute.warning,
    minPairwiseScore: Math.round(min),
    genderCompliant: checkGenderCompliance(members),
    neighborhoodOverlapBonus: calculateNeighborhoodOverlap(members),
    budgetAligned: checkBudgetAlignment(members),
    moveInAligned: checkMoveInAlignment(members),
    dealbreakerConflicts,
    memberScores: pairScores,
    passesMinPairwiseThreshold: min > 50,
    petConflict,
    petConflictReason: petConflict ? PET_CONFLICT_GROUP_LABEL : undefined,
  };
}

/**
 * Roommate gender preference for groups (deterministic code only; never sent to Pi).
 * Per Legal memo item 6: a member's preference applies only if they opted in;
 * self-identified gender (other → nonbinary); unknown gender no longer silently
 * passes a member who opted into a filter.
 */
function memberOptedIntoGenderFilter(m: User | RoommateProfile): boolean {
  if (!GENDER_PREFERENCES_ENABLED) return false; // switched off: stored preferences are ignored, not changed
  const anyM = m as any;
  const explicit = anyM.gender_filter_opt_in ?? anyM.profileData?.gender_filter_opt_in;
  if (typeof explicit === 'boolean') return explicit;
  return normalizeGenderPreference(getMemberGenderPreference(m)) !== 'any';
}

export function checkGenderCompliance(
  members: Array<User | RoommateProfile>
): boolean {
  for (const member of members) {
    if (!memberOptedIntoGenderFilter(member)) continue;
    const pref = normalizeGenderPreference(getMemberGenderPreference(member));
    if (pref === 'any') continue;
    const memberGender = normalizeSelfGender(getMemberGender(member));

    for (const other of members) {
      if (other.id === member.id) continue;
      const allowed = genderPreferenceAllows(pref, memberGender, normalizeSelfGender(getMemberGender(other)));
      if (allowed !== true) return false;
    }
  }
  return true;
}

export function checkGroupDealbreakers(
  members: Array<User | RoommateProfile>
): string[] {
  const conflicts: string[] = [];
  const profiles = members.map(memberToMatchProfile);
  for (let i = 0; i < members.length; i++) {
    for (let j = i + 1; j < members.length; j++) {
      if (findDealbreaker(profiles[i], profiles[j])) {
        conflicts.push(
          `${getMemberName(members[i])} & ${getMemberName(members[j])}: dealbreaker conflict`
        );
      }
    }
  }
  return conflicts;
}

export function calculateNeighborhoodOverlap(
  members: Array<User | RoommateProfile>
): number {
  const memberNeighborhoods = members.map(m => getMemberNeighborhoods(m));

  if (memberNeighborhoods.some(s => s.size === 0)) return 0;

  let commonCount = 0;
  const first = memberNeighborhoods[0];
  for (const hood of first) {
    if (memberNeighborhoods.every(s => s.has(hood))) commonCount++;
  }

  return commonCount >= 2 ? 10 : commonCount === 1 ? 5 : 0;
}

export function checkBudgetAlignment(
  members: Array<User | RoommateProfile>
): boolean {
  const budgets = members
    .map(m => getMemberBudget(m))
    .filter((b): b is number => typeof b === 'number' && b > 0);

  if (budgets.length < 2) return true;

  const max = Math.max(...budgets);
  const min = Math.min(...budgets);
  const spread = (max - min) / max;
  return spread <= 0.35;
}

export function checkMoveInAlignment(
  members: Array<User | RoommateProfile>
): boolean {
  const dates = members
    .map(m => {
      const dateStr = getMemberMoveInDate(m);
      return dateStr ? parseMoveInDate(dateStr) : null;
    })
    .filter((d): d is Date => d !== null);

  if (dates.length < 2) return true;

  const timestamps = dates.map(d => d.getTime());
  const maxTs = Math.max(...timestamps);
  const minTs = Math.min(...timestamps);
  const daysDiff = Math.round((maxTs - minTs) / (1000 * 60 * 60 * 24));
  return daysDiff <= 30;
}

function matchesProfileVibe(vibe: string, profile: User | RoommateProfile): boolean {
  const vibeCluster = getCluster(vibe, VIBE_CLUSTERS);
  if (!vibeCluster) return false;
  const socialLevel = (profile as RoommateProfile).lifestyle?.socialLevel ?? 5;
  if (vibeCluster === 'social' && socialLevel >= 7) return true;
  if (vibeCluster === 'quiet' && socialLevel <= 4) return true;
  if (vibeCluster === 'chill' && socialLevel >= 3 && socialLevel <= 7) return true;
  return false;
}

function matchesProfileSocialStyle(style: string, profile: User | RoommateProfile): boolean {
  const styleCluster = getCluster(style, SOCIAL_CLUSTERS);
  if (!styleCluster) return false;
  const socialLevel = (profile as RoommateProfile).lifestyle?.socialLevel ?? 5;
  if (styleCluster === 'social' && socialLevel >= 7) return true;
  if (styleCluster === 'independent' && socialLevel <= 4) return true;
  if (styleCluster === 'balanced' && socialLevel >= 4 && socialLevel <= 7) return true;
  return false;
}
