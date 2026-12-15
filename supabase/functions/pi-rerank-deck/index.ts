import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  serializeFullContext, serializeCompactContext,
  CORS_HEADERS, errorResponse, jsonResponse,
  PI_RERANK_PERSONA, PI_SONNET_MODEL, PiRefRegistry, logPiPayload,
} from '../_shared/pi-utils.ts';
import { validatePiOutput } from '../_shared/matching/index.ts';

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY')!;
import { renterPiDailyLimit } from '../_shared/pricing.ts';
import { isRestrictedUser } from '../_shared/restricted.ts';
import { eliteIdsAmong } from '../_shared/renterPaywallServer.ts';
import { promotePriority } from '../_shared/renterPaywall.ts';
import { gateRenterFeature } from '../_shared/renterPaywallServer.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

// Renter daily Pi caps: ../_shared/pricing.ts renterPiDailyLimit (one copy instead of four).

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.replace('Bearer ', '');
    const { data: { user } } = await supabase.auth.getUser(token);
    if (!user) return errorResponse('Unauthorized', 401);
    if (await isRestrictedUser(supabase, user.id)) return errorResponse('This account is paused.', 403);   // residual 3
    // Paid renter plans (RENTER_PAYWALL_ENABLED, server switch app_config.renter_paywall_enabled; OFF = no-op).
    const renterGate = await gateRenterFeature(supabase, user.id, 'pi', CORS_HEADERS);
    if (renterGate.blocked) return renterGate.blocked;

    const body = await req.json();
    const rawCandidateIds: string[] = body.candidate_ids || [];
    const candidates: any[] = body.candidates || rawCandidateIds.map((id: string) => ({ user_id: id, score: 0 }));
    if (!candidates || candidates.length === 0) {
      return errorResponse('candidate_ids or candidates array is required', 400);
    }

    const top30 = candidates.slice(0, 30);
    const resolvedCandidateIds = top30.map((c: any) => c.userId || c.user_id || c.id);
    const candidateCountForCache = resolvedCandidateIds.length;

    const { data: cached } = await supabase
      .from('pi_deck_rankings')
      .select('*')
      .eq('user_id', user.id)
      .eq('candidate_count', candidateCountForCache)
      .gte('created_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (cached) {
      const cachedSet = new Set(cached.ranked_user_ids || []);
      const overlap = resolvedCandidateIds.filter((id: string) => cachedSet.has(id)).length;
      if (overlap / resolvedCandidateIds.length >= 0.8) {
        return jsonResponse({
          ranked_ids: cached.ranked_user_ids,
          adjustments: cached.adjustments,
          cached: true,
        });
      }
    }

    const { data: sub } = await supabase
      .from('subscriptions')
      .select('plan')
      .eq('user_id', user.id)
      .eq('status', 'active')
      .maybeSingle();

    const plan = sub?.plan || 'free';
    const dailyLimit = renterGate.piDailyLimit ?? renterPiDailyLimit(plan);

    const today = new Date().toISOString().split('T')[0];
    const { count } = await supabase
      .from('pi_usage_log')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('feature', 'deck_rerank')
      .gte('created_at', `${today}T00:00:00Z`);

    if ((count ?? 0) >= dailyLimit) {
      return errorResponse('Daily Pi rerank limit reached.', 429);
    }

    const [userDataResult, userProfileResult, candidateUsersResult, candidateProfilesResult] = await Promise.all([
      supabase.from('users').select('*').eq('id', user.id).single(),
      supabase.from('profiles').select('*').eq('user_id', user.id).single(),
      supabase.from('users').select('*').in('id', resolvedCandidateIds).not('account_restricted', 'is', true),   // paused candidates are dropped
      supabase.from('profiles').select('*').in('user_id', resolvedCandidateIds),
    ]);

    const userData = userDataResult.data;
    const userProfile = userProfileResult.data;
    if (!userData) return errorResponse('User profile not found', 404);

    const candidateUsers = new Map((candidateUsersResult.data || []).map((u: any) => [u.id, u]));
    const candidateProfiles = new Map((candidateProfilesResult.data || []).filter((p: any) => candidateUsers.has(p.user_id)).map((p: any) => [p.user_id, p]));

    const reg = new PiRefRegistry('c');
    const userContext = serializeFullContext(userData, userProfile, 'YOUR PROFILE (the person swiping)', new PiRefRegistry('me'));

    const candidateContexts = top30.map((c: any) => {
      const id = c.userId || c.user_id || c.id;
      const score = c.score || c.totalScore || 0;
      return serializeCompactContext(id, candidateUsers.get(id), candidateProfiles.get(id), score, reg);
    }).join('\n\n');

    const prompt = `${userContext}

CANDIDATES (sorted by deterministic score, highest first):
${candidateContexts}

Re-rank these candidates using ONLY the lifestyle fields shown:
1. Household-habit quiz alignment (social energy, conflict style, kitchen habits, roommate relationship, schedule)
2. Work hours, work-from-home days and time at home during the day
3. Commute window and neighborhood overlap
4. Shared-expense style, guests, noise and quiet-hours fit
5. The scrubbed "ideal roommate" text

Respond with ONLY this JSON:
{
  "ranked_ids": ["ref1", "ref2", "ref3", ...],
  "adjustments": [
    {"user_id": "ref", "reason": "Moved up: both work from home 3+ days and prefer quiet weekday afternoons", "direction": "up"},
    {"user_id": "ref", "reason": "Moved down: frequent overnight guests conflict with your rarely-guests preference", "direction": "down"}
  ]
}

Use the ref ids exactly as given (c1, c2, …).
Return ALL candidate IDs in ranked_ids. Only include the top 5 most significant moves in adjustments. Keep reasons specific and concrete — reference actual profile data.`;

    logPiPayload('deck_rerank', prompt);
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: PI_SONNET_MODEL,
        max_tokens: 1536,
        system: PI_RERANK_PERSONA,
        messages: [{ role: 'user', content: prompt }],
      }),
    });

    if (!response.ok) {
      console.error('Claude API error:', response.status, await response.text());
      return jsonResponse({ ranked_ids: resolvedCandidateIds, adjustments: [], fallback: true });
    }

    const claudeData = await response.json();
    const rawText = claudeData.content?.[0]?.text ?? '';
    const tokensUsed = (claudeData.usage?.input_tokens ?? 0) + (claudeData.usage?.output_tokens ?? 0);

    let result: any = null;
    try {
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (jsonMatch) result = JSON.parse(jsonMatch[0]);
    } catch {}

    // Schema + protected-term validation; map pseudonymous refs back to real ids.
    if (result && Array.isArray(result.ranked_ids)) {
      result.ranked_ids = result.ranked_ids
        .map((ref: unknown) => reg.resolve(ref))
        .filter((id: string | undefined): id is string => !!id);
      result.adjustments = (Array.isArray(result.adjustments) ? result.adjustments : [])
        .map((adj: unknown) => validatePiOutput<{ user_id: string; reason: string; direction: string }>(adj, { user_id: 'string', reason: 'string', direction: 'string' }, 300))
        .filter((adj: any) => adj && reg.has(adj.user_id) && (adj.direction === 'up' || adj.direction === 'down'))
        .map((adj: any) => ({ ...adj, user_id: reg.resolve(adj.user_id) }));
    }

    // Paid renter plans: Elite profiles get priority placement (moved up a few places; empty set while the switch is OFF).
    const eliteIds = await eliteIdsAmong(supabase, resolvedCandidateIds);
    const withPriority = (ids: string[]) => (eliteIds.size ? promotePriority(ids, (id: string) => eliteIds.has(id)) : ids);

    if (!result?.ranked_ids || !Array.isArray(result.ranked_ids)) {
      return jsonResponse({
        ranked_ids: withPriority(resolvedCandidateIds),
        adjustments: [],
        fallback: true,
      });
    }

    const validIds = new Set(resolvedCandidateIds);
    result.ranked_ids = result.ranked_ids.filter((id: string) => validIds.has(id));
    const missingIds = resolvedCandidateIds.filter((id: string) => !result.ranked_ids.includes(id));
    result.ranked_ids = [...result.ranked_ids, ...missingIds];
    result.adjustments = (result.adjustments || []).slice(0, 5);
    result.ranked_ids = withPriority(result.ranked_ids);

    await Promise.all([
      supabase.from('pi_deck_rankings').insert({
        user_id: user.id,
        ranked_user_ids: result.ranked_ids,
        adjustments: result.adjustments,
        candidate_count: resolvedCandidateIds.length,
        model_used: PI_SONNET_MODEL,
      }),
      supabase.from('pi_usage_log').insert({
        user_id: user.id,
        feature: 'deck_rerank',
        tokens_used: tokensUsed,
        model_used: PI_SONNET_MODEL,
      }),
    ]);

    return jsonResponse({
      ranked_ids: result.ranked_ids,
      adjustments: result.adjustments,
      cached: false,
    });
  } catch (err: any) {
    console.error('pi-rerank-deck error:', err);
    return errorResponse('Reranking failed — try again shortly', 500);
  }
});


