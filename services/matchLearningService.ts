/**
 * Learning-from-behavior signals (client side).
 * Writes go to `match_learning_signals` (RLS: a user can insert/select only
 * rows where user_id = auth.uid()). Match / reply / multi-message signals are
 * written by DB triggers (see supabase/migrations/20261130_smart_matching.sql).
 */
import { supabase } from '../lib/supabase';
import {
  learnPreferenceModel,
  type LearningSignal,
  type PreferenceModel,
  type SignalType,
  type Category,
  MATCHING_MODEL_VERSION,
} from '../utils/matchingCore';

export async function logMatchSignal(
  userId: string,
  targetUserId: string,
  signalType: SignalType,
  features?: Partial<Record<Category, number>>,
  extra?: { score?: number; confidence?: number; explore?: boolean },
): Promise<void> {
  if (!userId || !targetUserId) return;
  const { error } = await supabase.from('match_learning_signals').insert({
    user_id: userId,
    target_user_id: targetUserId,
    signal_type: signalType,
    features: features ?? null,
    score: extra?.score ?? null,
    confidence: extra?.confidence ?? null,
    explore: extra?.explore ?? false,
    model_version: MATCHING_MODEL_VERSION,
  });
  if (error) console.warn('[matchLearning] signal insert failed:', error.message);
}

export async function fetchSignals(userId: string, limit = 300): Promise<LearningSignal[]> {
  const { data, error } = await supabase
    .from('match_learning_signals')
    .select('target_user_id, signal_type, features, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return data as LearningSignal[];
}

/** Recompute and store the bounded per-category model. Fails soft (returns seeded model). */
export async function refreshPreferenceModel(userId: string, priority?: Parameters<typeof learnPreferenceModel>[1]): Promise<PreferenceModel> {
  const signals = await fetchSignals(userId);
  const model = learnPreferenceModel(signals, priority);
  const { error } = await supabase.from('match_preference_models').upsert(
    {
      user_id: userId,
      adjustments: model.adjustments,
      signal_count: model.signalCount,
      model_version: model.version,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error) console.warn('[matchLearning] model upsert failed:', error.message);
  return model;
}

export async function getPreferenceModel(userId: string): Promise<PreferenceModel | null> {
  const { data, error } = await supabase
    .from('match_preference_models')
    .select('adjustments, signal_count, model_version')
    .eq('user_id', userId)
    .maybeSingle();
  if (error || !data) return null;
  return { adjustments: data.adjustments, signalCount: data.signal_count ?? 0, version: data.model_version ?? MATCHING_MODEL_VERSION };
}
