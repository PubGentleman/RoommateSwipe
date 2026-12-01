/**
 * Layer 2 — learned ranker (explainable logistic regression) + cosine cold start.
 *
 * Inputs are ONLY allow-listed lifestyle data from MatchProfile (no age, zodiac,
 * gender, religion, ethnicity, national origin, disability, occupation).
 * The model is trained OFFLINE from Supabase event exports (files) by
 * scripts/train-ranker.ts and shipped as JSON; nothing trains live.
 *
 * Outcome ladder (graded label, higher = stronger evidence of a good match):
 *   pass/unmatch/block 0 < right swipe 1 < mutual match 2 < sustained chat 3 < move-in / stated success 4
 * Training uses soft targets y = level / 4 with weighted cross-entropy.
 */
import { CATEGORIES, type Category } from './config.ts';
import type { MatchProfile } from './profile.ts';
import { scoreMatch, type MatchResult, type ScoreOptions } from './scoring.ts';

// ---------------------------------------------------------------------------
// Lifestyle embedding (fixed-length, allow-listed). Each dim in [-1, 1]; NaN = unknown.
// ---------------------------------------------------------------------------
export const LIFESTYLE_DIMS = [
  'sleep_early', 'sleep_late', 'sleep_flexible', 'sleep_irregular',
  'cleanliness', 'noise', 'guests', 'smoking', 'pets_own', 'pets_accept',
  'wfh_days', 'work_day', 'work_evening', 'work_night', 'work_variable', 'home_during_day',
  'budget', 'drinking',
  'q3_kitchen', 'q4_relationship', 'q5_schedule',
] as const;
export type LifestyleDim = (typeof LIFESTYLE_DIMS)[number];

// Same ordinal scales as scoring.ts QUIZ_ORDINAL, mapped to [-1, 1].
const ORD_LISTS: Record<'q3' | 'q4' | 'q5', string[]> = {
  q3: ['immediate', 'sameday', 'nextday', 'flexible'],
  q4: ['friends', 'friendly', 'respectful', 'parallel'],
  q5: ['under_20', 'under_40', 'under_60', 'flexible'],
};
const ORD: Record<string, Record<string, number>> = Object.fromEntries(
  Object.entries(ORD_LISTS).map(([k, list]) => [k, Object.fromEntries(list.map((v, i) => [v, (i / (list.length - 1)) * 2 - 1]))]),
);
const scale = (v: number | undefined, lo: number, hi: number) => (v === undefined ? NaN : ((v - lo) / (hi - lo)) * 2 - 1);
const oneHot = (v: string | undefined, k: string) => (v === undefined ? NaN : v === k ? 1 : -1);
const bool = (v: boolean | undefined) => (v === undefined ? NaN : v ? 1 : -1);

export function lifestyleVector(p: MatchProfile): number[] {
  const budget = p.budget ? Math.max(-1, Math.min(1, Math.log(p.budget / 1500) / Math.log(3))) : NaN;
  const ordinal = (k: 'q3' | 'q4' | 'q5') => {
    const v = p.quiz[k];
    return v === undefined ? NaN : ORD[k][v] ?? NaN;
  };
  return [
    oneHot(p.sleep, 'early'), oneHot(p.sleep, 'late'), oneHot(p.sleep, 'flexible'), oneHot(p.sleep, 'irregular'),
    scale(p.cleanliness, 1, 5), scale(p.noise, 1, 5), scale(p.guests, 0, 3),
    p.smoking === undefined ? NaN : p.smoking === 'no' ? -1 : p.smoking === 'outside' ? 0 : 1,
    bool(p.petsOwn), bool(p.petsAccept),
    scale(p.wfhDays, 0, 5),
    oneHot(p.workHours, 'day'), oneHot(p.workHours, 'evening'), oneHot(p.workHours, 'night'), oneHot(p.workHours, 'variable'),
    bool(p.homeDuringDay),
    budget,
    p.drinking === undefined ? NaN : p.drinking === 'none' ? -1 : p.drinking === 'social' ? 0 : 1,
    ordinal('q3'), ordinal('q4'), ordinal('q5'),
  ];
}

/** Cosine similarity over dims known on both sides, mapped to 0..1. Null if < 3 shared dims. */
export function cosineSimilarity(a: number[], b: number[]): number | null {
  let dot = 0, na = 0, nb = 0, n = 0;
  for (let i = 0; i < a.length; i++) {
    if (Number.isNaN(a[i]) || Number.isNaN(b[i])) continue;
    dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; n++;
  }
  if (n < 3 || na === 0 || nb === 0) return null;
  return Math.round(((dot / Math.sqrt(na * nb) + 1) / 2) * 1000) / 1000;
}

// ---------------------------------------------------------------------------
// Pair features + logistic regression
// ---------------------------------------------------------------------------
export const PAIR_FEATURES = [...CATEGORIES.map((c) => `sim_${c}`), 'cosine', 'confidence'] as const;
export type PairFeature = (typeof PAIR_FEATURES)[number];

export interface RankerModel {
  kind: 'logistic_regression';
  version: string;
  features: readonly string[];
  weights: number[];
  bias: number;
  /** Provenance: 'synthetic' models must never be used in production. */
  trainedOn: 'synthetic' | 'export';
  trainedAt: string;
  /** Learned, capped weight (0..1) for the opt-in mutual-age boost. */
  ageBoostWeight?: number;
  metrics?: Record<string, number>;
}

/** Feature vector for a pair; unknown category similarity is imputed at 0.5 (neutral). */
export function pairFeatures(a: MatchProfile, b: MatchProfile, match?: MatchResult, opts?: ScoreOptions): number[] {
  const m = match ?? scoreMatch(a, b, opts);
  const byCat = new Map(m.categories.map((c) => [c.category, c.similarity]));
  const cos = cosineSimilarity(lifestyleVector(a), lifestyleVector(b));
  return [
    ...CATEGORIES.map((c) => { const s = byCat.get(c as Category); return s === null || s === undefined ? 0.5 : s; }),
    cos ?? 0.5,
    m.confidence,
  ];
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

export function predict(model: RankerModel, x: number[]): number {
  let z = model.bias;
  for (let i = 0; i < model.weights.length; i++) z += model.weights[i] * (x[i] ?? 0);
  return sigmoid(z);
}

/** Per-feature contribution (w·x) for explanations and audits. */
export function explainPrediction(model: RankerModel, x: number[]): Array<{ feature: string; contribution: number }> {
  return model.features
    .map((f, i) => ({ feature: f, contribution: Math.round(model.weights[i] * (x[i] ?? 0) * 1000) / 1000 }))
    .sort((p, q) => Math.abs(q.contribution) - Math.abs(p.contribution));
}

export interface TrainingExample { x: number[]; level: number; weight?: number }

/**
 * Graded outcome level for one (viewer, target) pair from its exported signal types.
 * pass/unmatch/block → 0, like/super_like → 1, match → 2, reply/multi_message (sustained chat) → 3,
 * moved_in/stated_success → 4. Negative outcomes after a positive (unmatch/block) win → 0.
 */
export function outcomeLevel(signalTypes: string[]): number {
  const t = new Set(signalTypes);
  if (t.has('block') || t.has('unmatch')) return 0;
  if (t.has('moved_in') || t.has('stated_success')) return 4;
  if (t.has('multi_message') || t.has('reply')) return 3;
  if (t.has('match')) return 2;
  if (t.has('like') || t.has('super_like')) return 1;
  return 0;
}

/** Batch gradient descent with L2; deterministic. Used by scripts/train-ranker.ts only. */
export function trainLogisticRegression(
  examples: TrainingExample[],
  opts: { epochs?: number; lr?: number; l2?: number; trainedOn: 'synthetic' | 'export'; version?: string; now?: Date },
): RankerModel {
  const d = PAIR_FEATURES.length;
  const w = new Array(d).fill(0);
  let bias = 0;
  const epochs = opts.epochs ?? 400, lr = opts.lr ?? 0.5, l2 = opts.l2 ?? 1e-3;
  const n = examples.length || 1;
  for (let e = 0; e < epochs; e++) {
    const g = new Array(d).fill(0);
    let gb = 0;
    for (const ex of examples) {
      const y = Math.max(0, Math.min(1, ex.level / 4));
      const sw = ex.weight ?? 1;
      let z = bias;
      for (let i = 0; i < d; i++) z += w[i] * ex.x[i];
      const err = (sigmoid(z) - y) * sw;
      for (let i = 0; i < d; i++) g[i] += err * ex.x[i];
      gb += err;
    }
    for (let i = 0; i < d; i++) w[i] -= lr * (g[i] / n + l2 * w[i]);
    bias -= lr * (gb / n);
  }
  return {
    kind: 'logistic_regression',
    version: opts.version ?? 'ranker-v1',
    features: PAIR_FEATURES,
    weights: w.map((v) => Math.round(v * 10000) / 10000),
    bias: Math.round(bias * 10000) / 10000,
    trainedOn: opts.trainedOn,
    trainedAt: (opts.now ?? new Date()).toISOString(),
  };
}

/**
 * Blend the deterministic score with the learned/cosine layer into a 0..100 base.
 * - With a usable model (trained on exports, not synthetic, unless allowSynthetic):
 *   50% rule rankScore + 50% model probability.
 * - Cold start (no model): 75% rule rankScore + 25% cosine.
 */
export function learnedBase(
  a: MatchProfile, b: MatchProfile, match: MatchResult,
  model?: RankerModel | null, opts?: { allowSynthetic?: boolean },
): { base: number; source: 'model' | 'cosine' | 'rules'; probability?: number; cosine?: number } {
  const usable = model && (model.trainedOn === 'export' || opts?.allowSynthetic);
  if (usable) {
    const p = predict(model!, pairFeatures(a, b, match));
    return { base: Math.round((0.5 * match.rankScore + 50 * p) * 10) / 10, source: 'model', probability: p };
  }
  const cos = cosineSimilarity(lifestyleVector(a), lifestyleVector(b));
  if (cos === null) return { base: match.rankScore, source: 'rules' };
  return { base: Math.round((0.75 * match.rankScore + 25 * cos) * 10) / 10, source: 'cosine', cosine: cos };
}
