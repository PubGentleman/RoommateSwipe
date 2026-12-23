import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { fromDbRow, scoreMatch, featureVector, MATCHING_MODEL_VERSION } from '../_shared/matching/index.ts';
import { excludeRestricted, isRestrictedUser } from '../_shared/restricted.ts';
import { HOST_ROOMMATE_PROFILE_ENABLED } from '../_shared/featureFlags.ts';
import { applyRoommateCandidateRoles, hostRoommateServerEnabled } from '../_shared/hostRoommate.ts';
// Renters plus hosts who turned on "Show my roommate profile" (draft 191). Deploy only after draft 191 is applied.
// Dec 23 2026 (Errol approved via CTO): HOST_ROOMMATE_PROFILE_ENABLED enabled for this function; rollback: redeploy v20 backup in /workspace/flag-rollout-1223/calculate-match-scores-v20
const HOST_RM_ON = true || hostRoommateServerEnabled(HOST_ROOMMATE_PROFILE_ENABLED, (globalThis as any).Deno?.env?.get('HOST_ROOMMATE_PROFILE_ENABLED'));

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Scoring lives in ../_shared/matching (same module as the Expo client).
// Only lifestyle columns are selected: no age, birthday, gender, zodiac or occupation.
const PROFILE_COLUMNS = `
  user_id, budget_max, budget_min, sleep_schedule, cleanliness, smoking, pets, pet_type,
  move_in_date, room_type, work_hours, wfh_days, home_during_day,
  guest_policy, noise_tolerance, preferred_neighborhoods, interests,
  apartment_search_type, dealbreakers,
  drinking, drugs_in_home,
  has_pets, pet_kinds, pets_okay, pet_allergy, has_service_animal, pets_needs_review
`;
// ^ Pets bug fix (matching gaps, Dec 15 2026): only the legacy `pets` / `pet_type` text was selected, so every answer given in the
//   draft-170 pet fields was invisible to server scoring and a hard "Pet conflict" pair could be stored as a high match.
//   Allergy / service-animal are read server-side only (stored score, never shown), same as roommate_pet_flags (draft 172).
// Dec 23 2026 bug-fix batch (qa14): removed dropped profiles columns work_schedule, personality_answers, roommate_relationship,
//   shared_expenses (the select failed with 400, so every call returned "No profile found"). work_hours / wfh_days / home_during_day
//   are the live replacement for work_schedule; the quiz and shared-expenses answers have no live column, so fromDbRow treats
//   them as unset (scoreMatch skips unanswered factors). Rollback: redeploy /workspace/flag-fixes-1223/calculate-match-scores-v21

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing authorization' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

    const token = authHeader.replace('Bearer ', '');

    let userId: string;

    if (token === supabaseServiceKey) {
      const body = await req.json();
      if (!body.userId) {
        return new Response(JSON.stringify({ error: 'userId required' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      userId = body.userId;
    } else {
      const supabaseAuth = createClient(supabaseUrl, supabaseAnonKey);
      const { data: { user }, error: authError } = await supabaseAuth.auth.getUser(token);

      if (authError || !user) {
        return new Response(JSON.stringify({ error: 'Invalid or expired token' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      userId = user.id;
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const { data: currentUser } = await supabase
      .from('users')
      .select('id, city')
      .eq('id', userId)
      .single();

    // A paused (restricted) account is neither scored nor used as a candidate (residual 3).
    if (currentUser && await isRestrictedUser(supabase, userId)) {
      return new Response(JSON.stringify({ calculated: 0, reason: 'restricted' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!currentUser) {
      return new Response(JSON.stringify({ error: 'User not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: currentProfile } = await supabase
      .from('profiles')
      .select(PROFILE_COLUMNS)
      .eq('user_id', userId)
      .single();

    if (!currentProfile) {
      return new Response(JSON.stringify({ calculated: 0, reason: 'No profile found' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const { data: recentlyScored } = await supabase
      .from('match_scores')
      .select('user_id, target_id')
      .or(`user_id.eq.${userId},target_id.eq.${userId}`)
      .gte('calculated_at', oneDayAgo);

    const recentPartnerIds = (recentlyScored || []).map((r: any) =>
      r.user_id === userId ? r.target_id : r.user_id
    );
    const safeExcludeIds = [userId, ...recentPartnerIds].filter((id) => UUID_REGEX.test(id));

    let candidateQuery = excludeRestricted(applyRoommateCandidateRoles(supabase
      .from('users')
      .select(`id, city, profile:profiles(${PROFILE_COLUMNS})`), HOST_RM_ON)
      .eq('onboarding_step', 'complete'));

    if (safeExcludeIds.length > 0) {
      candidateQuery = candidateQuery.not('id', 'in', `(${safeExcludeIds.join(',')})`);
    }

    const { data: candidates } = await candidateQuery.limit(50);

    if (!candidates || candidates.length === 0) {
      return new Response(JSON.stringify({ calculated: 0 }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const viewer = fromDbRow(currentUser, currentProfile);
    const scores: Array<{ user_id: string; target_id: string; score: number; breakdown: any; calculated_at: string }> = [];
    const now = new Date().toISOString();

    for (const candidate of candidates) {
      const profile = Array.isArray(candidate.profile) ? candidate.profile[0] : candidate.profile;
      if (!profile) continue;

      const [uid1, uid2] = userId < candidate.id ? [userId, candidate.id] : [candidate.id, userId];
      // Base weights only → symmetric pair score, stored once per sorted pair.
      const result = scoreMatch(viewer, fromDbRow(candidate, profile));
      scores.push({
        user_id: uid1,
        target_id: uid2,
        score: Math.round(result.score),
        breakdown: {
          model_version: MATCHING_MODEL_VERSION,
          dealbreaker: result.dealbreaker ? result.dealbreaker.id : null,
          confidence: result.confidence,
          categories: featureVector(result),
        },
        calculated_at: now,
      });
    }

    if (scores.length > 0) {
      await supabase
        .from('match_scores')
        .upsert(scores, { onConflict: 'user_id,target_id' });
    }

    supabase.functions.invoke('generate-group-suggestions', { body: { userId } }).catch(() => {});

    const highScores = scores.filter(s => s.score > 60 && (s.breakdown?.confidence ?? 0) >= 0.5);
    for (const hs of highScores) {
      const targetId = hs.user_id === userId ? hs.target_id : hs.user_id;
      supabase.functions.invoke('pi-match-insight', {
        body: { user_id: userId, target_user_id: targetId, match_score: hs.score },
      }).catch(() => {});
    }

    return new Response(JSON.stringify({ calculated: scores.length, piTriggered: highScores.length }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});


