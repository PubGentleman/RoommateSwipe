import { SONNET_MODEL } from '../_shared/models.ts';
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  serializeFullContext, CORS_HEADERS, errorResponse, jsonResponse,
  PI_AUTO_ASSEMBLE_PERSONA, stripName, verifyCronAuth, PI_SONNET_MODEL, PiRefRegistry, logPiPayload,
} from '../_shared/pi-utils.ts';
import {
  fromDbRow, scoreMatch, findDealbreaker, normalizeSelfGender, normalizeGenderPreference,
  genderPreferenceAllows, validatePiOutput, type SelfGender,
} from '../_shared/matching/index.ts';
import { restrictedIdSet } from '../_shared/restricted.ts';
import { unpaidRenterIdSet } from '../_shared/renterPaywallServer.ts';
import { GENDER_PREFERENCES_ENABLED, HOST_ROOMMATE_PROFILE_ENABLED } from '../_shared/featureFlags.ts';
import { applyRoommateCandidateRoles, hostRoommateServerEnabled } from '../_shared/hostRoommate.ts';
// Renters plus hosts who turned on "Show my roommate profile" (draft 191). Deploy only after draft 191 is applied.
// Dec 23 2026 (Errol approved via CTO): HOST_ROOMMATE_PROFILE_ENABLED enabled for this function; rollback: redeploy v23 backup in /workspace/flag-rollout-1223/pi-auto-assemble-v23
const HOST_RM_ON = true || hostRoommateServerEnabled(HOST_ROOMMATE_PROFILE_ENABLED, (globalThis as any).Deno?.env?.get('HOST_ROOMMATE_PROFILE_ENABLED'));
import { displayNameOf, firstNameOf } from '../_shared/displayName.ts';

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY')!;
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const MIN_PAIRWISE_SCORE = 51;
const ELIGIBLE_ACTIVE_DAYS = 30;

interface CandidateProfile {
  user_id: string;
  display_name: string;
  /** Self-identified gender, normalized; undefined when blank (never defaulted). Used only
   *  for members' own opt-in household preference, never scored or sent to the model. */
  gender: SelfGender | undefined;
  /** True only when the member explicitly opted into a household gender preference. */
  gender_filter_opt_in: boolean;
  city: string;
  budget: number;
  desired_roommate_count: number;
  max_roommates: number;
  household_gender_preference: string;
  move_in_date: string | null;
  userData: Record<string, any>;
  profileData: Record<string, any>;
}

function checkDealbreakers(profileA: Record<string, any>, profileB: Record<string, any>): boolean {
  // Shared canonical dealbreakers (aliases like smoking/no_smokers handled centrally).
  return !!findDealbreaker(fromDbRow({ id: 'a' }, profileA), fromDbRow({ id: 'b' }, profileB));
}

/**
 * Pairwise score = the shared smart-v1 lifestyle score (no age term — the old
 * 15-point age-gap factor is removed per R2 / Addendum A6 item 4).
 */
function calculatePairwiseScore(a: CandidateProfile, b: CandidateProfile): number {
  const r = scoreMatch(fromDbRow(a.userData, a.profileData), fromDbRow(b.userData, b.profileData));
  return r.dealbreaker ? 0 : Math.round(r.rankScore);
}

/** R6: preferences apply only for members who opted in; blank gender never passes silently. */
function checkGenderCompatibility(members: CandidateProfile[]): boolean {
  if (!GENDER_PREFERENCES_ENABLED) return true;
  for (const m of members) {
    const pref = normalizeGenderPreference(m.household_gender_preference);
    if (!m.gender_filter_opt_in || pref === 'any') continue;
    for (const o of members) {
      if (o.user_id === m.user_id) continue;
      if (genderPreferenceAllows(pref, m.gender, o.gender) !== true) return false;
    }
  }
  return true;
}

function getGenderPoolKey(pref: string, gender: SelfGender | undefined, optedIn: boolean): string {
  const p = normalizeGenderPreference(pref);
  if (!optedIn || p === 'any') return 'any';
  if (p === 'same_gender') return `same_${gender ?? 'unknown'}`;
  return p;
}

function checkBudgetAlignment(members: CandidateProfile[]): boolean {
  const budgets = members.map(m => m.budget).filter(b => b > 0);
  if (budgets.length < 2) return true;
  const max = Math.max(...budgets);
  const min = Math.min(...budgets);
  return (max - min) / max <= 0.35;
}

function checkMoveInAlignment(members: CandidateProfile[]): boolean {
  const dates = members
    .map(m => m.move_in_date ? new Date(m.move_in_date).getTime() : null)
    .filter((d): d is number => d !== null && !isNaN(d));
  if (dates.length < 2) return true;
  const daysDiff = Math.round((Math.max(...dates) - Math.min(...dates)) / (1000 * 60 * 60 * 24));
  return daysDiff <= 30;
}

function calculateNeighborhoodBonus(members: CandidateProfile[]): number {
  const sets = members.map(m => {
    const hoods = (m.profileData?.preferred_neighborhoods || []).map((n: string) => n.toLowerCase());
    return new Set<string>(hoods);
  });
  if (sets.some(s => s.size === 0)) return 0;
  let common = 0;
  for (const hood of sets[0]) {
    if (sets.every(s => s.has(hood))) common++;
  }
  return common >= 2 ? 10 : common === 1 ? 5 : 0;
}

function greedyAssemble(
  pool: CandidateProfile[],
  targetSize: number,
  globalReserved: Set<string>
): CandidateProfile[][] {
  const groups: CandidateProfile[][] = [];
  const localUsed = new Set<string>();

  const candidates = pool.filter(c => !globalReserved.has(c.user_id));

  while (candidates.filter(c => !localUsed.has(c.user_id)).length >= targetSize) {
    const available = candidates.filter(c => !localUsed.has(c.user_id));

    let bestPair: [CandidateProfile, CandidateProfile] | null = null;
    let bestPairScore = -1;

    for (let i = 0; i < Math.min(available.length, 50); i++) {
      for (let j = i + 1; j < Math.min(available.length, 50); j++) {
        const score = calculatePairwiseScore(available[i], available[j]);
        if (score >= MIN_PAIRWISE_SCORE && score > bestPairScore &&
            checkGenderCompatibility([available[i], available[j]]) &&
            checkBudgetAlignment([available[i], available[j]]) &&
            checkMoveInAlignment([available[i], available[j]])) {
          bestPairScore = score;
          bestPair = [available[i], available[j]];
        }
      }
    }

    if (!bestPair || bestPairScore < MIN_PAIRWISE_SCORE) break;

    const group = [...bestPair];
    localUsed.add(bestPair[0].user_id);
    localUsed.add(bestPair[1].user_id);

    while (group.length < targetSize) {
      const remaining = available.filter(c => !localUsed.has(c.user_id));
      if (remaining.length === 0) break;

      let bestCandidate: CandidateProfile | null = null;
      let bestAvgScore = -1;

      for (const candidate of remaining.slice(0, 30)) {
        const scores = group.map(m => calculatePairwiseScore(m, candidate));
        const minScore = Math.min(...scores);
        if (minScore < MIN_PAIRWISE_SCORE) continue;

        const testGroup = [...group, candidate];
        if (!checkGenderCompatibility(testGroup)) continue;
        if (!checkBudgetAlignment(testGroup)) continue;
        if (!checkMoveInAlignment(testGroup)) continue;

        const avg = scores.reduce((s, v) => s + v, 0) / scores.length;
        const hoodBonus = calculateNeighborhoodBonus(testGroup);
        const adjustedAvg = avg + hoodBonus;
        if (adjustedAvg > bestAvgScore) {
          bestAvgScore = adjustedAvg;
          bestCandidate = candidate;
        }
      }

      if (!bestCandidate) break;
      group.push(bestCandidate);
      localUsed.add(bestCandidate.user_id);
    }

    if (group.length >= 2) {
      for (const m of group) globalReserved.add(m.user_id);
      groups.push(group);
    }
  }

  return groups;
}

function findReplacements(
  pool: CandidateProfile[],
  existingMembers: CandidateProfile[],
  spotsNeeded: number,
  globalReserved: Set<string>
): CandidateProfile[] {
  const candidates = pool.filter(c => !globalReserved.has(c.user_id));
  const replacements: CandidateProfile[] = [];

  for (const candidate of candidates) {
    if (replacements.length >= spotsNeeded) break;

    const scores = existingMembers.map(m => calculatePairwiseScore(m, candidate));
    const minScore = Math.min(...scores);
    if (minScore < MIN_PAIRWISE_SCORE) continue;

    const testGroup = [...existingMembers, ...replacements, candidate];
    if (!checkGenderCompatibility(testGroup)) continue;

    replacements.push(candidate);
    globalReserved.add(candidate.user_id);
  }

  return replacements;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });

  if (!verifyCronAuth(req)) {
    return errorResponse('Unauthorized: service-role or cron secret required', 401);
  }

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
    const body = await req.json().catch(() => ({}));
    const filterCity: string | undefined = body.city;
    const filterUserId: string | undefined = body.user_id;
    const dryRun: boolean = body.dry_run ?? false;
    const replacementForGroup: string | undefined = body.replacement_for_group;
    const spotsNeeded: number = body.spots_needed ?? 0;
    const excludeUsers: string[] = body.exclude_users ?? [];

    const cutoffDate = new Date(Date.now() - ELIGIBLE_ACTIVE_DAYS * 24 * 60 * 60 * 1000).toISOString();

    const matchCooloff = new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString();

    // Dec 23 2026 bug-fix batch (qa14): profiles has no last_active_at, city or budget column, so this query always failed with
    // 500 "Profile query failed". Live equivalents: users.last_active_at and users.city (embedded via profiles_user_id_fkey),
    // and a budget answer = budget_max / budget_per_person_max set, or budget_no_limit. The cron/service-role guard is unchanged.
    // Rollback: redeploy the v24 backup in /workspace/flag-fixes-1223/pi-auto-assemble-v24
    let profileQuery = supabase
      .from('profiles')
      .select('*, auto_user:users!profiles_user_id_fkey!inner(city, last_active_at)')
      .eq('pi_auto_match_enabled', true)
      .gte('auto_user.last_active_at', cutoffDate)
      .not('auto_user.city', 'is', null)
      .or('budget_max.not.is.null,budget_per_person_max.not.is.null,budget_no_limit.eq.true')
      .or(`pi_last_match_attempt.is.null,pi_last_match_attempt.lt.${matchCooloff}`);

    if (filterCity) profileQuery = profileQuery.eq('auto_user.city', filterCity);
    if (filterUserId) profileQuery = profileQuery.eq('user_id', filterUserId);

    const { data: rawProfileRows, error: profileError } = await profileQuery;
    if (profileError) return errorResponse(`Profile query failed: ${profileError.message}`, 500);
    const rawProfiles = (rawProfileRows || []).map((row: any) => {
      const au = Array.isArray(row.auto_user) ? row.auto_user[0] : row.auto_user;
      const { auto_user: _au, ...p } = row;
      return { ...p, city: au?.city ?? null, last_active_at: au?.last_active_at ?? null };
    });
    if (!rawProfiles || rawProfiles.length === 0) return jsonResponse({ groups_created: 0, message: 'No eligible renters found' });

    const profiles = rawProfiles.filter((p: any) => {
      const searchType = p.apartment_search_type;
      if (searchType === 'solo' || searchType === 'with_partner' || searchType === 'have_group') return false;
      return true;
    });
    if (profiles.length === 0) return jsonResponse({ groups_created: 0, message: 'No eligible renters after intent filter' });

    const profileUserIds = profiles.map((p: any) => p.user_id);

    const { data: existingMembers } = await supabase
      .from('pi_auto_group_members')
      .select('user_id')
      .in('user_id', profileUserIds)
      .in('status', ['pending', 'accepted']);

    const inGroupSet = new Set((existingMembers || []).map((m: any) => m.user_id));

    const { data: users } = await applyRoommateCandidateRoles(supabase
      .from('users')
      .select('*')
      .in('id', profileUserIds), HOST_RM_ON);

    const userMap = new Map<string, any>((users || []).map((u: any) => [u.id, u]));

    const { data: photoCheck } = await supabase
      .from('profiles')   // photos live on profiles (users has no photos column; the old query always errored)
      .select('user_id, photos')
      .in('user_id', profileUserIds);

    const hasPhotoSet = new Set(
      (photoCheck || [])
        .filter((u: any) => u.photos && Array.isArray(u.photos) && u.photos.length > 0)
        .map((u: any) => u.user_id)
    );

    const { data: pendingJoinRequests } = await supabase
      .from('group_join_requests')
      .select('requester_id')
      .in('requester_id', profileUserIds)
      .eq('status', 'pending');

    const pendingJoinSet = new Set((pendingJoinRequests || []).map((r: any) => r.requester_id));

    // Paused (restricted) renters are never pooled into an auto-assembled group (residual 3; draft 17 gap 3).
    const pausedSet = await restrictedIdSet(supabase, profileUserIds);
    // Paid renter plans: while RENTER_PAYWALL_ENABLED is ON, only Plus/Elite renters (and staff) are pooled (Pi matching is paid).
    const unpaidSet = await unpaidRenterIdSet(supabase, profileUserIds);
    const excludeSet = new Set([...excludeUsers, ...pausedSet, ...unpaidSet]);

    const eligible: CandidateProfile[] = profiles
      .filter((p: any) =>
        !inGroupSet.has(p.user_id) &&
        !excludeSet.has(p.user_id) &&
        !pendingJoinSet.has(p.user_id) &&
        userMap.has(p.user_id) &&
        hasPhotoSet.has(p.user_id)
      )
      .map((p: any) => {
        const u = userMap.get(p.user_id)!;
        return {
          user_id: p.user_id,
          display_name: displayNameOf(u, 'User'),   // "First L." only
          gender: normalizeSelfGender(u.gender ?? p.gender),
          gender_filter_opt_in: GENDER_PREFERENCES_ENABLED && (typeof p.gender_filter_opt_in === 'boolean' ? p.gender_filter_opt_in : normalizeGenderPreference(p.household_gender_preference) !== 'any'),
          city: p.city || '',
          // "No limit" counts as 0 here, and checkBudgetAlignment ignores 0 budgets (never fails a no-limit renter).
          budget: p.budget_no_limit === true ? 0 : (Number(p.budget_max ?? p.budget_per_person_max) || 0),
          desired_roommate_count: p.desired_roommate_count ?? 0,
          max_roommates: p.max_roommates ?? 0,
          household_gender_preference: p.household_gender_preference || 'any',
          move_in_date: p.preferences?.moveInDate || p.move_in_date || null,
          userData: u,
          profileData: p,
        };
      });

    if (eligible.length < 1) {
      return jsonResponse({ groups_created: 0, message: 'Not enough eligible renters' });
    }

    if (replacementForGroup && spotsNeeded > 0) {
      return await handleReplacementFlow(supabase, eligible, replacementForGroup, spotsNeeded, dryRun);
    }

    if (eligible.length < 2) {
      return jsonResponse({ groups_created: 0, message: 'Not enough eligible renters' });
    }

    const cityPools = new Map<string, CandidateProfile[]>();
    for (const c of eligible) {
      const city = c.city.toLowerCase();
      if (!cityPools.has(city)) cityPools.set(city, []);
      cityPools.get(city)!.push(c);
    }

    const globalReserved = new Set<string>();
    const allCandidateGroups: CandidateProfile[][] = [];

    for (const [, pool] of cityPools) {
      if (pool.length < 2) continue;

      const genderPrefPools = new Map<string, CandidateProfile[]>();
      for (const c of pool) {
        const key = getGenderPoolKey(c.household_gender_preference, c.gender, c.gender_filter_opt_in);
        if (!genderPrefPools.has(key)) genderPrefPools.set(key, []);
        genderPrefPools.get(key)!.push(c);
      }

      const anyPool = genderPrefPools.get('any') || [];

      for (const [genderKey, genderPool] of genderPrefPools) {
        if (genderKey === 'any') continue;

        const combinedPool = [...genderPool, ...anyPool.filter(c => !genderPool.includes(c))];

        const sizePools = new Map<number, CandidateProfile[]>();
        for (const c of combinedPool) {
          const roommateCount = c.desired_roommate_count > 0
            ? c.desired_roommate_count
            : (c.max_roommates > 0 ? c.max_roommates : 0);
          const target = roommateCount > 0 ? roommateCount + 1 : 2;
          if (!sizePools.has(target)) sizePools.set(target, []);
          sizePools.get(target)!.push(c);
        }

        const noPreference = combinedPool.filter(c => c.desired_roommate_count === 0 && c.max_roommates === 0);

        for (const [size, sizePool] of sizePools) {
          const combined = [...sizePool, ...noPreference.filter(c => !sizePool.includes(c))];
          if (combined.length < size) continue;
          const assembled = greedyAssemble(combined, Math.min(size, 5), globalReserved);
          allCandidateGroups.push(...assembled);
        }
      }

      if (anyPool.length >= 2) {
        const remainingAny = anyPool.filter(c => !globalReserved.has(c.user_id));
        if (remainingAny.length >= 2) {
          const sizePools = new Map<number, CandidateProfile[]>();
          for (const c of remainingAny) {
            const roommateCount = c.desired_roommate_count > 0
              ? c.desired_roommate_count
              : (c.max_roommates > 0 ? c.max_roommates : 0);
            const target = roommateCount > 0 ? roommateCount + 1 : 2;
            if (!sizePools.has(target)) sizePools.set(target, []);
            sizePools.get(target)!.push(c);
          }

          const noPreference = remainingAny.filter(c => c.desired_roommate_count === 0 && c.max_roommates === 0);

          for (const [size, sizePool] of sizePools) {
            const combined = [...sizePool, ...noPreference.filter(c => !sizePool.includes(c))];
            if (combined.length < size) continue;
            const assembled = greedyAssemble(combined, Math.min(size, 5), globalReserved);
            allCandidateGroups.push(...assembled);
          }
        }
      }
    }

    if (allCandidateGroups.length === 0) {
      return jsonResponse({ groups_created: 0, message: 'No viable groups assembled' });
    }

    let groupsCreated = 0;
    const results: any[] = [];

    for (const group of allCandidateGroups.slice(0, 10)) {
      // R4: allowlist serializer, per-request refs (c1, c2, …), no names/ages/gender.
      const reg = new PiRefRegistry('c');
      const memberContexts = group.map(m =>
        serializeFullContext({ id: m.user_id }, m.profileData, 'MEMBER', reg)
      ).join('\n\n');

      const scores = [];
      for (let i = 0; i < group.length; i++) {
        for (let j = i + 1; j < group.length; j++) {
          scores.push({
            pair: `${reg.ref(group[i].user_id)} & ${reg.ref(group[j].user_id)}`,
            score: calculatePairwiseScore(group[i], group[j]),
          });
        }
      }
      const avgScore = Math.round(scores.reduce((s, v) => s + v.score, 0) / scores.length);
      const minScore = Math.min(...scores.map(s => s.score));

      const prompt = `${memberContexts}

PAIRWISE SCORES:
${scores.map(s => `- ${s.pair}: ${s.score}%`).join('\n')}
Average: ${avgScore}% | Minimum: ${minScore}%

Validate this candidate roommate group. Consider:
1. Would these people actually enjoy living together?
2. Are there household-habit clashes (guests, noise, cleaning, schedules) the algorithm might have missed?
3. Does the lifestyle rhythm work (sleep, work, socializing)?
4. Any red flags or concerns?

Respond with ONLY this JSON:
{
  "approved": true/false,
  "confidence": 0.0-1.0,
  "summary": "2-3 sentences in Pi's voice explaining why this group works (or doesn't)",
  "member_insights": [
    {"user_id": "c1", "role_in_group": "e.g. the early riser, the home cook", "note": "one-sentence insight about habits only"}
  ],
  "risks": ["0-3 specific risks or concerns"]
}`;

      try {
        logPiPayload('auto_assemble', prompt);
        const response = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'x-api-key': ANTHROPIC_API_KEY,
            'anthropic-version': '2023-06-01',
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            model: PI_SONNET_MODEL,
            max_tokens: 1024,
            system: PI_AUTO_ASSEMBLE_PERSONA,
            messages: [{ role: 'user', content: prompt }],
          }),
        });

        if (!response.ok) {
          console.error('Claude API error:', response.status);
          continue;
        }

        const claudeData = await response.json();
        const rawText = claudeData.content?.[0]?.text ?? '';
        let result: any = null;
        try {
          const jsonMatch = rawText.match(/\{[\s\S]*\}/);
          if (jsonMatch) result = JSON.parse(jsonMatch[0]);
        } catch {}

        result = validatePiOutput(result, { approved: 'boolean', confidence: 'number', summary: 'string', risks: 'string[]' }) && result;
        if (!result) continue;
        result.member_insights = (Array.isArray(result.member_insights) ? result.member_insights : [])
          .filter((mi: any) => validatePiOutput(mi, { user_id: 'string', role_in_group: 'string', note: 'string' }, 200) && reg.has(mi.user_id))
          .map((mi: any) => ({ ...mi, user_id: reg.resolve(mi.user_id) }));

        results.push({
          members: group.map(m => ({ user_id: m.user_id, name: stripName(m.display_name) })),
          avgScore,
          minScore,
          validation: result,
        });

        if (!result.approved) continue;
        if (dryRun) { groupsCreated++; continue; }

        const anchorUser = group[0];

        const { data: newGroup, error: groupError } = await supabase
          .from('pi_auto_groups')
          .insert({
            anchor_user_id: anchorUser.user_id,
            city: anchorUser.city,
            max_members: group.length,
            status: 'forming',
            pi_summary: result.summary,
            pi_confidence: result.confidence,
            pi_risks: result.risks || [],
            avg_compatibility_score: avgScore,
          })
          .select('id')
          .single();

        if (groupError || !newGroup) {
          console.error('Group insert error:', groupError);
          continue;
        }

        const memberInserts = group.map((m, idx) => ({
          group_id: newGroup.id,
          user_id: m.user_id,
          status: 'pending',
          invited_at: new Date().toISOString(),
          role_in_group: result.member_insights?.[idx]?.role_in_group || null,
        }));

        const { error: memberError } = await supabase
          .from('pi_auto_group_members')
          .insert(memberInserts);

        if (memberError) {
          console.error('Member insert error:', memberError);
          await supabase.from('pi_auto_groups').delete().eq('id', newGroup.id);
          continue;
        }

        groupsCreated++;

        await supabase.from('pi_usage_log').insert({
          user_id: anchorUser.user_id,
          feature: 'auto_assemble',
          tokens_used: (claudeData.usage?.input_tokens ?? 0) + (claudeData.usage?.output_tokens ?? 0),
          model_used: SONNET_MODEL,
        });
      } catch (err) {
        console.error('Group validation error:', err);
        continue;
      }
    }

    if (!dryRun && eligible.length > 0) {
      const processedIds = eligible.map(c => c.user_id);
      await supabase
        .from('profiles')
        .update({ pi_last_match_attempt: new Date().toISOString() })
        .in('user_id', processedIds);
    }

    return jsonResponse({
      groups_created: groupsCreated,
      candidates_evaluated: allCandidateGroups.length,
      eligible_renters: eligible.length,
      results: dryRun ? results : undefined,
    });
  } catch (err: any) {
    console.error('pi-auto-assemble error:', err);
    return errorResponse('Auto-assemble pipeline failed', 500);
  }
});

async function handleReplacementFlow(
  supabase: any,
  eligible: CandidateProfile[],
  groupId: string,
  spotsNeeded: number,
  dryRun: boolean
): Promise<Response> {
  const { data: group, error: groupError } = await supabase
    .from('pi_auto_groups')
    .select('*')
    .eq('id', groupId)
    .single();

  if (groupError || !group) return errorResponse('Group not found for replacement', 404);

  const { data: currentMembers } = await supabase
    .from('pi_auto_group_members')
    .select('*')
    .eq('group_id', groupId)
    .eq('status', 'accepted');

  if (!currentMembers || currentMembers.length === 0) {
    return errorResponse('No accepted members in group', 400);
  }

  const currentUserIds = currentMembers.map((m: any) => m.user_id);
  const { data: currentUsers } = await supabase
    .from('users')
    .select('*')
    .in('id', currentUserIds);

  const currentUserMap = new Map<string, any>((currentUsers || []).map((u: any) => [u.id, u]));
  // The preference and its opt-in live on profiles, not users: read them there so existing members' choices are applied too.
  const { data: currentProfiles } = await supabase
    .from('profiles')
    .select('user_id, household_gender_preference, gender_filter_opt_in')
    .in('user_id', currentUserIds);
  const currentProfileMap = new Map<string, any>((currentProfiles || []).map((p: any) => [p.user_id, p]));

  const existingProfiles: CandidateProfile[] = currentMembers.map((m: any) => {
    const u = currentUserMap.get(m.user_id) || ({} as Record<string, any>);
    const cp = currentProfileMap.get(m.user_id) || ({} as Record<string, any>);
    return {
      user_id: m.user_id,
      display_name: displayNameOf(u, 'User'),   // "First L." only
      gender: normalizeSelfGender(u.gender),
      gender_filter_opt_in: GENDER_PREFERENCES_ENABLED && (typeof cp.gender_filter_opt_in === 'boolean' ? cp.gender_filter_opt_in : normalizeGenderPreference(cp.household_gender_preference) !== 'any'),
      city: group.city || '',
      budget: u.budget || 0,
      desired_roommate_count: 0,
      max_roommates: 0,
      household_gender_preference: cp.household_gender_preference || 'any',
      move_in_date: null,
      userData: u,
      profileData: {},
    };
  });

  const globalReserved = new Set<string>(currentUserIds);
  const replacements = findReplacements(eligible, existingProfiles, spotsNeeded, globalReserved);

  if (replacements.length === 0) {
    return jsonResponse({
      replacements_found: 0,
      message: 'No compatible replacements found',
      group_id: groupId,
    });
  }

  if (!dryRun) {
    const memberInserts = replacements.map(r => ({
      group_id: groupId,
      user_id: r.user_id,
      status: 'pending',
      invited_at: new Date().toISOString(),
      is_replacement: true,
    }));

    const { error: insertError } = await supabase
      .from('pi_auto_group_members')
      .insert(memberInserts);

    if (insertError) return errorResponse(`Replacement insert failed: ${insertError.message}`, 500);

    const newDeadline = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();
    await supabase
      .from('pi_auto_groups')
      .update({
        status: 'awaiting_replacement_vote',
        acceptance_deadline: newDeadline,
      })
      .eq('id', groupId);
  }

  return jsonResponse({
    replacements_found: replacements.length,
    group_id: groupId,
    replacements: replacements.map(r => ({
      user_id: r.user_id,
      name: stripName(r.display_name),
    })),
  });
}


