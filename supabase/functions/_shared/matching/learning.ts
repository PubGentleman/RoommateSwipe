import { CATEGORIES, type Category, LEARNING } from './config.ts';
import type { MatchProfile } from './profile.ts';
import type { WeightMultipliers } from './scoring.ts';

export type SignalType = 'like' | 'super_like' | 'pass' | 'match' | 'reply' | 'multi_message' | 'moved_in' | 'stated_success' | 'unmatch' | 'block';

export interface LearningSignal {
  target_user_id: string;
  signal_type: SignalType;
  /** Category similarity vector captured at swipe time (lifestyle categories only). */
  features?: Partial<Record<Category, number>> | null;
  created_at?: string;
}

export interface PreferenceModel {
  /** Per-category multiplier, always within [MIN_MULTIPLIER, MAX_MULTIPLIER]. */
  adjustments: Record<Category, number>;
  signalCount: number;
  version: string;
}

const clampMult = (x: number) => Math.max(LEARNING.MIN_MULTIPLIER, Math.min(LEARNING.MAX_MULTIPLIER, x));

/** Quiz-based seeding: the user's stated top priority starts slightly heavier. */
export const PRIORITY_TO_CATEGORY: Record<NonNullable<MatchProfile['priority']>, Category> = {
  cleanliness: 'cleanliness',
  quiet: 'noise',
  compatible_schedule: 'sleep',
  good_vibe: 'habits',
};

export function seedAdjustments(priority?: MatchProfile['priority']): Record<Category, number> {
  const out = {} as Record<Category, number>;
  for (const c of CATEGORIES) out[c] = 1;
  if (priority) out[PRIORITY_TO_CATEGORY[priority]] = clampMult(LEARNING.PRIORITY_SEED);
  return out;
}

/**
 * Outcome signals (match/reply/multi_message/unmatch/block) usually carry no
 * features; they inherit the vector from the user's swipe on the same target.
 */
function attachFeatures(signals: LearningSignal[]): LearningSignal[] {
  const byTarget = new Map<string, Partial<Record<Category, number>>>();
  for (const s of signals) {
    if (s.features && Object.keys(s.features).length && (s.signal_type === 'like' || s.signal_type === 'super_like' || s.signal_type === 'pass')) {
      if (!byTarget.has(s.target_user_id)) byTarget.set(s.target_user_id, s.features);
    }
  }
  return signals.map((s) => (s.features && Object.keys(s.features).length ? s : { ...s, features: byTarget.get(s.target_user_id) ?? null }));
}

/**
 * Lightweight learned weight adjustment per category, bounded to ±20%.
 * diff_c = weighted mean similarity on positive outcomes − on negative outcomes.
 * adj_c  = clamp(seed_c + LR · diff_c · n/(n+K), 0.8, 1.2)
 * Only lifestyle category similarities are used; no profile attributes.
 */
export function learnPreferenceModel(signals: LearningSignal[], priority?: MatchProfile['priority']): PreferenceModel {
  const seeded = seedAdjustments(priority);
  const withF = attachFeatures(signals).filter((s) => s.features && LEARNING.SIGNAL_WEIGHTS[s.signal_type] !== undefined);
  const n = withF.length;
  if (n < LEARNING.MIN_SIGNALS) return { adjustments: seeded, signalCount: n, version: 'smart-v1' };
  const shrink = n / (n + LEARNING.SHRINK_K);
  const adjustments = {} as Record<Category, number>;
  for (const c of CATEGORIES) {
    let pw = 0, ps = 0, nw = 0, ns = 0;
    for (const s of withF) {
      const v = s.features?.[c];
      if (typeof v !== 'number') continue;
      const w = LEARNING.SIGNAL_WEIGHTS[s.signal_type];
      if (w > 0) { pw += w; ps += w * v; } else { nw += -w; ns += -w * v; }
    }
    const diff = pw > 0 && nw > 0 ? ps / pw - ns / nw : 0;
    adjustments[c] = Math.round(clampMult(seeded[c] + LEARNING.LEARNING_RATE * diff * shrink) * 1000) / 1000;
  }
  return { adjustments, signalCount: n, version: 'smart-v1' };
}

/** Existing slider UI (match_weight_profiles.weight_*, default 5) → category multipliers. */
export function sliderMultipliers(w?: Partial<Record<string, number>> | null): WeightMultipliers {
  if (!w) return {};
  const m = (v?: number) => (typeof v === 'number' && v > 0 ? Math.max(0.2, Math.min(2, v / 5)) : 1);
  return {
    location: m(w.weight_location),
    budget: m(w.weight_budget),
    sleep: m(w.weight_sleep),
    cleanliness: m(w.weight_cleanliness),
    smoking: m(w.weight_smoking),
    pets: m(w.weight_pets),
    interests: m(w.weight_lifestyle),
    habits: m(w.weight_lifestyle),
    guests: m(w.weight_social),
    noise: m(w.weight_social),
  };
}

/** Combine user sliders with the (bounded) learned model. */
export function combineMultipliers(sliders: WeightMultipliers, model?: PreferenceModel | null): WeightMultipliers {
  const out: WeightMultipliers = {};
  for (const c of CATEGORIES) out[c] = (sliders[c] ?? 1) * (model?.adjustments[c] ?? 1);
  return out;
}
