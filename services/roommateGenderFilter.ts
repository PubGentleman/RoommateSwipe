/**
 * Server-side roommate gender filter (draft 52). ROOMMATE matching only: the roommate deck and group suggestions.
 * It is never used for listings, host decks, host Browse renters or host matching (tests/genderGuardrails.test.ts enforces that).
 *
 * The app cannot read other people's gender (draft 37), so the filter runs in the database (public.filter_roommate_candidates, SECURITY DEFINER)
 * and returns only the ids that pass. No gender value, count or reason comes back. The caller is always the signed-in user.
 */
import { supabase } from '../lib/supabase';
import { GENDER_PREFERENCES_ENABLED } from '../supabase/functions/_shared/featureFlags.ts';

const MAX_IDS_PER_CALL = 200;

export type RoommateGenderFilterResult = { ok: true; allowed: Set<string> } | { ok: false };

/**
 * Returns the ids that pass both sides' opt-in preferences. `viewerPref` is this request's choice (deck chip) and is never stored.
 * `groupId` makes the rules apply against every active member of that group (the caller must be a member).
 * On any error the result is { ok: false } and the caller must fail closed (show nothing it cannot prove is allowed).
 */
export async function filterRoommateCandidateIds(
  ids: string[],
  opts: { groupId?: string | null; viewerPref?: string | null } = {},
): Promise<RoommateGenderFilterResult> {
  if (!GENDER_PREFERENCES_ENABLED) return { ok: true, allowed: new Set(ids) };
  const unique = [...new Set(ids)];
  const allowed = new Set<string>();
  for (let i = 0; i < unique.length; i += MAX_IDS_PER_CALL) {
    const chunk = unique.slice(i, i + MAX_IDS_PER_CALL);
    const { data, error } = await supabase.rpc('filter_roommate_candidates', {
      p_candidate_ids: chunk,
      p_group_id: opts.groupId ?? null,
      p_viewer_pref: opts.viewerPref ?? null,
    });
    if (error || !Array.isArray(data)) return { ok: false };
    for (const row of data as unknown[]) {
      const id = typeof row === 'string' ? row : (row as { filter_roommate_candidates?: string } | null)?.filter_roommate_candidates;
      if (id) allowed.add(id);
    }
  }
  return { ok: true, allowed };
}
