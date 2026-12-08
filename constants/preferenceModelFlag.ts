/**
 * Swipe-learned preference model (match_preference_models via matchLearningService.getPreferenceModel) applied to the roommate
 * deck score and order. Default OFF (Dec 7 2026, fix-everything item 3): the table has 0 rows today, so OFF keeps the order
 * exactly as it is now, and the deck cannot start re-weighting itself when rows appear. Turn on only with
 * EXPO_PUBLIC_PREFERENCE_MODEL_ENABLED=true after the learned-matcher fairness checks (Legal L4/L9) are done.
 * The user's own slider weights (match_weight_profiles) are not part of this flag and still apply.
 */
export function preferenceModelFlag(raw: string | undefined | null): boolean {
  return String(raw ?? '').trim().toLowerCase() === 'true';
}
export const PREFERENCE_MODEL_ENABLED: boolean = preferenceModelFlag(process.env.EXPO_PUBLIC_PREFERENCE_MODEL_ENABLED);
