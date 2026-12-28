/**
 * Rhome matching configuration — single source of truth shared by the
 * Expo client (utils/matchingAlgorithm.ts) and Supabase Edge Functions
 * (calculate-match-scores, pi-*). This folder must stay runtime-agnostic:
 * no Deno globals, no React Native imports, relative imports with `.ts`.
 */

export const MATCHING_MODEL_VERSION = 'smart-v1';

/** Preference categories. Every category similarity is normalized to 0..1. */
export const CATEGORIES = [
  'location',
  'budget',
  'sleep',
  'cleanliness',
  'smoking',
  'guests',
  'noise',
  'moveIn',
  'pets',
  'habits',
  'work',
  'expenses',
  'interests',
  'transit',
  'commuteArea',
] as const;
export type Category = (typeof CATEGORIES)[number];

/** Base weights. MUST sum to 100 (enforced by a unit test). */
/**
 * Weighting balance (Errol, Dec 28 2026):
 * - Practical logistics (~46%): location (15) + budget (11) + moveIn (5) + commuteArea (10) + transit (5) = 46
 * - Core 8 household dealbreakers (~35%): sleep (7) + cleanliness (7) + smoking (6) + guests (5) + noise (5) + pets (5) = 35
 * - Capped daily-habit refinement bucket (~19%, <= 20%): habits (13, covers chores/socialVibe + 16 daily-habit questions) + work (3) + expenses (2) + interests (1) = 19
 * Unanswered questions remain neutral (never penalizing users who haven't answered all 24).
 */
export const BASE_WEIGHTS: Record<Category, number> = {
  location: 15,
  budget: 11,
  sleep: 7,
  cleanliness: 7,
  smoking: 6,
  guests: 5,
  noise: 5,
  moveIn: 5,
  pets: 5,
  habits: 13,
  work: 3,
  expenses: 2,
  interests: 1,
  // Commute (Errol, Dec 7 2026: "transportation should be a big part of the matching"): 15 of 100 in total.
  // Each part counts only when BOTH people answered it; unanswered is neutral (the other categories rescale over what is known).
  commuteArea: 10, // neighborhoods that work for both commutes (overlap of the station sets within each person's max commute)
  transit: 5,      // shared preferred train lines
};

/**
 * FAIR HOUSING (per Legal memo legal-fair-housing.md §4, Nov 30 2026):
 * - Age and zodiac are removed from scoring entirely (no flag, no code path).
 * - Occupation is never scored; work hours / WFH days replace it.
 * - The cultural/religious background question is deleted.
 * - Gender preference is NOT part of the score. On the peer swipe deck it is
 *   an opt-in filter only (default 'any'); see deckFilters.ts.
 */

/** Learning: per-category multiplier bounds (±20%). */
export const LEARNING = {
  MIN_MULTIPLIER: 0.8,
  MAX_MULTIPLIER: 1.2,
  /** Signals needed before learned adjustments start to apply. */
  MIN_SIGNALS: 10,
  /** Shrinkage constant: effective strength = n / (n + K). */
  SHRINK_K: 20,
  /** Max raw step before clamping. */
  LEARNING_RATE: 0.5,
  /** Prior bump for the category the user named as their top priority. */
  PRIORITY_SEED: 1.15,
  SIGNAL_WEIGHTS: {
    like: 1,
    super_like: 1.5,
    match: 2,
    reply: 3,
    multi_message: 4,
    moved_in: 5,
    stated_success: 5,
    pass: -1,
    unmatch: -2,
    block: -3,
  } as Record<string, number>,
} as const;

/** Deck: swipe-history and exploration settings. */
export const DECK = {
  /** Passed profiles can come back only after this many days. Likes/matches never repeat. */
  PASS_COOLDOWN_DAYS: 14,
  /** "Look again at people you passed on": minimum days since the latest pass. */
  RECYCLE_MIN_DAYS: 14,
  /** Minimum confidence-shrunk score to appear in any deck (never pad with weaker matches). */
  MIN_SCORE: 40,
  /** Exploration share once the user has enough signals. */
  EPSILON: 0.1,
  /** Exploration share during cold start. */
  EPSILON_COLD: 0.2,
  /** Cold start applies until the user has this many signals. */
  COLD_START_SIGNALS: 10,
  /** Score assumed for unknown categories when shrinking low-confidence scores for ranking. */
  PRIOR_SCORE: 50,
} as const;
