import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  serializeCompactContext, stripName, sanitizeValue,
  CORS_HEADERS, errorResponse, jsonResponse,
  PI_HOST_PERSONA, PI_SONNET_MODEL, PiRefRegistry, logPiPayload,
} from '../_shared/pi-utils.ts';
import {
  effectiveTenantGenderPreference, genderPreferenceAllows, normalizeSelfGender,
  scrubFreeText, validatePiOutput,
} from '../_shared/matching/index.ts';
import { PLANS, resolveAccountPlan } from '../_shared/pricing.ts';
// Rooms for rent (draft 195, env ROOMS_FOR_RENT_ENABLED, default off).
import { roomsForRentEnabledFromEnv, normalizeRoom, roomsBudgetBand, roomsPromptLines, effectiveOpenRooms, type ListingRoom } from '../_shared/roomsForRent.ts';
import { dropRestricted, isRestrictedUser, restrictedIdSet } from '../_shared/restricted.ts';
import { displayNameOf, firstNameOf } from '../_shared/displayName.ts';
import { scoreRenterForListing, renterFactsFromRow, hostListingFactsFromRow, renterFactsLine, listingLeaseTerms } from '../_shared/matching/listingFit.ts';
import { idealRenterSummary } from '../_shared/matching/idealRenter.ts';
import { PET_POLICY_LABEL, normalizePetPolicy } from '../_shared/matching/pets.ts';
import { MATCHING_GAPS_ENABLED, flagFromEnv } from '../_shared/matchingGapsFlags.ts';

const GAPS_ON = flagFromEnv(Deno.env.get('MATCHING_GAPS_ENABLED'), MATCHING_GAPS_ENABLED);

/**
 * Candidate pool for the Pi host matchmaker (matching gaps, Dec 15 2026). The old query (budget_max >= floor AND budget_min <= ceiling)
 * dropped every renter with no budget_min, every "No limit" renter and every renter who tapped "I'm Interested" on this listing.
 * Now: renters who reached out about this listing are always in; others pass a budget check where "No limit" and "not answered"
 * are kept (ranked by fit, never filtered on missing data). Pets are a hard rule (the shared pets check), then the shared
 * host-side fit (move-in closeness, budget, lease terms, pets, ideal-renter preferences, area) ranks them before the model sees them.
 */
function budgetPasses(p: any, floor: number): boolean {
  if (p?.budget_no_limit === true) return true;
  const max = Number(p?.budget_per_person_max ?? p?.budget_max);
  if (!Number.isFinite(max) || max <= 0) return true; // not answered: keep, the fit score decides
  if (max >= 10001) return true;
  return max >= floor;
}

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY')!;
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

// Monthly Pi limits come from ../_shared/pricing.ts (one source of truth); the three local
// HOST/AGENT/COMPANY_MONTHLY_LIMITS tables were removed (they disagreed with the client).

async function getHostPlanAndLimit(supabase: any, userId: string): Promise<{ plan: string; limit: number }> {
  const { data: userData } = await supabase
    .from('users')
    .select('host_type, agent_plan')
    .eq('id', userId)
    .single();

  if (userData?.host_type === 'agent') {
        const id = resolveAccountPlan({ hostType: 'agent', agentPlan: userData.agent_plan });
    return { plan: id, limit: PLANS[id].piCallsPerMonth };
  }

  if (userData?.host_type === 'company') {
    const { data: sub } = await supabase
      .from('subscriptions')
      .select('plan')
      .eq('user_id', userId)
      .eq('status', 'active')
      .maybeSingle();
    const rawPlan = sub?.plan || 'starter';
        const id = resolveAccountPlan({ hostType: 'company', subscriptionPlan: rawPlan });
    return { plan: id, limit: PLANS[id].piCallsPerMonth };
  }

  const { data: sub } = await supabase
    .from('subscriptions')
    .select('plan')
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle();
  const plan = sub?.plan || 'free';
  const id = resolveAccountPlan({ hostType: 'individual', subscriptionPlan: plan });
  return { plan: id, limit: PLANS[id].piCallsPerMonth };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.replace('Bearer ', '');
    const { data: { user } } = await supabase.auth.getUser(token);
    if (!user) return errorResponse('Unauthorized', 401);
    if (await isRestrictedUser(supabase, user.id)) return errorResponse('This account is paused.', 403);   // residual 3

    const body = await req.json();
    const listingId = body.listing_id || body.listingId;
    if (!listingId) return errorResponse('listing_id is required', 400);

    const { data: listing } = await supabase
      .from('listings')
      .select('*')
      .eq('id', listingId)
      .eq('host_id', user.id)
      .single();

    if (!listing) return errorResponse('Listing not found or not owned by you', 404);

    const { data: cached } = await supabase
      .from('pi_host_recommendations')
      .select('*')
      .eq('host_id', user.id)
      .eq('listing_id', listingId)
      .gte('created_at', new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString())
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (cached) {
      return jsonResponse({
        recommendations: cached.recommendations,
        market_insight: cached.market_insight,
        cached: true,
      });
    }

    const { plan, limit } = await getHostPlanAndLimit(supabase, user.id);

    if ((PLANS[plan as keyof typeof PLANS]?.monthlyCents ?? 0) > 0) {
      const { data: activeSub } = await supabase
        .from('subscriptions')
        .select('status')
        .eq('user_id', user.id)
        .in('status', ['active', 'trialing'])
        .limit(1)
        .maybeSingle();
      if (!activeSub) {
        return errorResponse('Subscription expired or inactive. Please renew to use AI matching.', 403);
      }
    }

    if (limit !== -1) {
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);

      const { count } = await supabase
        .from('pi_usage_log')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('feature', 'host_matchmaker')
        .gte('created_at', monthStart.toISOString());

      if ((count ?? 0) >= limit) {
        return errorResponse(`Monthly Pi matchmaker limit reached (${limit}). Upgrade your plan for more.`, 429);
      }
    }

    const listingRent = listing.rent || listing.price || 0;
    const listingBedrooms = listing.bedrooms || 1;
    // Rooms for rent: with room rows, candidates are renters whose budget fits ANY open room (cheapest .. priciest),
    // not the whole-unit average. Without rows (or flag off) this is unchanged.
    let listingRooms: ListingRoom[] = [];
    if (roomsForRentEnabledFromEnv()) {
      const { data: roomRows, error: roomErr } = await supabase.from('listing_rooms').select('*').eq('listing_id', listingId);
      if (!roomErr) listingRooms = (roomRows ?? []).map(normalizeRoom).filter((r: ListingRoom | null): r is ListingRoom => !!r);
    }
    const roomBand = roomsBudgetBand(listingRooms);
    const openRoomCount = effectiveOpenRooms(listing, listingRooms) ?? (listing.rooms_available || listingBedrooms);
    const sharePerPerson = roomBand ? Math.round(listingRooms.filter((r) => r.status === 'open').reduce((s, r) => s + r.rent, 0) / Math.max(1, listingRooms.filter((r) => r.status === 'open').length)) : listingRent / Math.max(1, listing.rooms_available || listingBedrooms);

    const budgetFloor = roomBand ? roomBand.min * 0.6 : sharePerPerson * 0.6;
    const budgetCeiling = roomBand ? roomBand.max * 1.8 : sharePerPerson * 1.8;

    void budgetCeiling;
    // Renters who already reached out about THIS listing ("I'm Interested" / message: matches.listing_id).
    const { data: interestRows } = await supabase
      .from('matches')
      .select('user_id_1, user_id_2')
      .eq('listing_id', listingId)
      .or(`user_id_1.eq.${user.id},user_id_2.eq.${user.id}`)
      .limit(100);
    const interestedIds = new Set<string>((interestRows || []).map((m: any) => (m.user_id_1 === user.id ? m.user_id_2 : m.user_id_1)).filter(Boolean));

    const { data: browsableProfiles } = await supabase
      .from('profiles')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(200);
    const { data: interestedProfiles } = interestedIds.size
      ? await supabase.from('profiles').select('*').in('user_id', [...interestedIds])
      : { data: [] as any[] };
    const byId = new Map<string, any>();
    for (const p of [...(interestedProfiles || []), ...(browsableProfiles || [])]) if (p?.user_id && !byId.has(p.user_id)) byId.set(p.user_id, p);
    const renterCandidates = [...byId.values()].filter((p: any) => interestedIds.has(p.user_id) || budgetPasses(p, budgetFloor));
    if (!GAPS_ON) for (const p of renterCandidates) { delete p.budget_no_limit; delete p.lease_flexible; }

    const candidateUserIds = (renterCandidates || []).map((r: any) => r.user_id).filter((id: string) => id !== user.id);

    // Only what's needed to filter/display; never age, birthday, gender (except for the
    // gated listing preference check below, server-side only), occupation or zodiac.
    const { data: candidateUsers } = await supabase
      .from('users')
      .select('id, display_name, first_name, host_type, company_name, gender, role, onboarding_step')
      .in('id', candidateUserIds)
      .eq('role', 'renter')
      .eq('onboarding_step', 'complete')
      .not('account_restricted', 'is', true);   // paused renters are never recommended

    // R1: honor the listing's tenant-gender preference only when the listing passes the
    // live-in gate (room/shared room, host lives in, individual host, attested). Gender is
    // used here deterministically and is never sent to the model.
    const { data: hostRow } = await supabase.from('users').select('host_type').eq('id', user.id).maybeSingle();
    // PRODUCT RULE: gender never filters or ranks host-side matching. The roommate-preference switch does not reach this function.
    const tenantPref: 'any' | 'female_only' | 'male_only' = 'any';
    void hostRow;
    const eligibleUsers = (candidateUsers || []).filter((u: any) =>
      tenantPref === 'any' || genderPreferenceAllows(tenantPref, undefined, normalizeSelfGender(u.gender)) === true);
    const validUserIds = new Set(eligibleUsers.map((u: any) => u.id));
    // Shared host-side fit for every candidate; a pet the listing doesn't allow (or "prefers no pets" vs pets living there) is out.
    const listingFacts = hostListingFactsFromRow(GAPS_ON ? listing : { ...listing, lease_terms_offered: null, ideal_renter_prefs: null });
    const fitById = new Map<string, ReturnType<typeof scoreRenterForListing>>();
    const factsById = new Map<string, ReturnType<typeof renterFactsFromRow>>();
    for (const r of renterCandidates) {
      const facts = renterFactsFromRow(r);
      factsById.set(r.user_id, facts);
      fitById.set(r.user_id, scoreRenterForListing(facts, listingFacts));
    }
    const filteredCandidates = (renterCandidates || [])
      .filter((r: any) => validUserIds.has(r.user_id) && fitById.get(r.user_id)?.status === 'ok')
      .sort((a: any, b: any) => (fitById.get(b.user_id)!.score - fitById.get(a.user_id)!.score)
        || (Number(interestedIds.has(b.user_id)) - Number(interestedIds.has(a.user_id))));

    const { data: groupCandidatesRaw } = await supabase
      .from('groups')
      .select('id, name, member_count, budget_min, budget_max, preferred_neighborhoods, move_in_date, created_by')
      .gte('budget_max', budgetFloor)
      .gte('member_count', 2)
      .limit(10);
    // groups created by a paused account are not recommended (created_by is used only for this filter, never sent to the model)
    const pausedCreators = await restrictedIdSet(supabase, (groupCandidatesRaw || []).map((g: any) => g.created_by));
    const groupCandidates = dropRestricted(groupCandidatesRaw, pausedCreators, (g: any) => g.created_by);

    const userMap = new Map<string, any>(eligibleUsers.map((u: any) => [u.id, u]));
    const reg = new PiRefRegistry('c');
    const groupReg = new PiRefRegistry('g');

    const listingContext = `LISTING:
- Title: ${sanitizeValue(listing.title || 'Untitled')}
${roomBand
  ? `- Rooms for rent (each room has its own price; ${openRoomCount} open):\n${roomsPromptLines(listingRooms).map((l) => '  - ' + sanitizeValue(l)).join('\n')}`
  : `- Rent: $${listingRent}/month (${listing.rooms_available || listingBedrooms} rooms available, ~$${sharePerPerson.toFixed(0)}/person)`}
- Bedrooms: ${listingBedrooms} | Bathrooms: ${listing.bathrooms || '?'}
- Neighborhood: ${sanitizeValue(listing.neighborhood || '?')} | City: ${sanitizeValue(listing.city || '?')}
- Available: ${listing.available_date || 'now'}
- Amenities: ${(listing.amenities || []).join(', ') || 'standard'}
- Type: ${listing.type || 'apartment'}
- Host lives in: ${listing.host_lives_in ? 'yes' : 'no'}
- Existing roommates: ${listing.existing_roommates_count || 0}
- Transit nearby: ${(listing.nearby_transit || []).join(', ') || 'not specified'}
- Pet policy: ${(() => { const p = normalizePetPolicy(listing.pet_policy, listing.amenities); return p ? PET_POLICY_LABEL[p] : 'not specified'; })()}
- Pets living in the home: ${Array.isArray(listing.home_pet_kinds) ? (listing.home_pet_kinds.length ? listing.home_pet_kinds.join(', ') : 'none') : 'not specified'}
- Lease terms offered: ${listingLeaseTerms(listingFacts).map((t) => t.replace('_', ' ')).join(', ') || 'not specified'}
- Ideal renter (host's lifestyle preferences, never a protected trait): ${listing.host_lives_in ? 'n/a (host lives in)' : (idealRenterSummary(listingFacts.idealRenterPrefs) || 'none set')}
- Description: ${scrubFreeText(listing.description, 400) ?? 'not provided'}`;

    const renterSummaries = filteredCandidates.slice(0, 20).map((p: any) => {
      // Allowlist serializer only (R4): lifestyle fields, per-request ref c1, c2, …
      const fit = fitById.get(p.user_id);
      const facts = factsById.get(p.user_id)!;
      const fitLine = fit && fit.status === 'ok' ? `\n  Listing fit: ${fit.score}% (${fit.reason || 'no details'})` : '';
      return serializeCompactContext(p.user_id, { id: p.user_id }, { ...p, ideal_roommate_text: undefined }, 0, reg).replace(/ \| Score: 0/, '')
        + `\n  ${renterFactsLine(facts)}${interestedIds.has(p.user_id) ? ' | Interested in this listing: yes' : ''}${fitLine}`;
    }).join('\n\n');

    const groupSummaries = (groupCandidates || []).map((g: any) => {
      return `[${groupReg.ref(g.id)}] group of ${g.member_count}
  Budget: $${g.budget_min || '?'}-$${g.budget_max || '?'}
  Move-in: ${g.move_in_date || '?'}
  Neighborhoods: ${(g.preferred_neighborhoods || []).join(',') || '-'}`;
    }).join('\n\n');

    const candidateSection = [
      renterSummaries ? `INDIVIDUAL RENTERS:\n${renterSummaries}` : '',
      groupSummaries ? `GROUPS:\n${groupSummaries}` : '',
    ].filter(Boolean).join('\n\n');

    if (!candidateSection) {
      return jsonResponse({
        recommendations: [],
        market_insight: 'No candidates currently match this listing\'s price range. Consider adjusting the rent or waiting for new sign-ups.',
        cached: false,
      });
    }

    const prompt = `${listingContext}

${candidateSection}

Recommend up to 5 best-fit candidates (renters or groups) for this listing. Renters are listed best "Listing fit" first; that score
already combines budget ("no limit" counts as affordable), move-in date closeness, lease terms, pets and the host's ideal-renter
preferences. Every renter shown is already allowed by the pet policy. Consider:
1. Budget fit — can they actually afford it?
2. Move-in timing — how close is their move-in date to the available date?
3. Lease — does a lease length the listing offers work for them (or are they flexible)?
4. Neighborhood/transit alignment — is this area practical for them?
5. Lifestyle against the host's ideal-renter preferences (quiet, WFH, non-smoker, guests, tidiness, schedule) when set
6. Renters marked "Interested in this listing" already reached out; prefer them when the fit is close
7. If the host lives in or there are existing roommates, compatibility with them

Also provide a brief market insight: how competitive is this listing, any pricing observations, or suggestions.

Respond with ONLY this JSON:
{
  "recommendations": [
    {
      "type": "renter",
      "target_id": "c1",
      "match_strength": "strong" | "good" | "moderate",
      "reason": "2-3 sentences explaining why this person is a great fit for THIS specific listing",
      "suggested_action": "suggested next step for the host (e.g., 'Send a message about their move-in timeline', 'Invite to a showing')"
    }
  ],
  "market_insight": "1-2 sentences about the listing's market position and any suggestions"
}

For groups, use "type": "group" and "target_id" is the group ref (g1, g2, …). Use refs exactly as given. Keep recommendations to 5 max. Be specific in reasons — reference actual data from both the listing and candidate profiles.`;

    logPiPayload('host_matchmaker', prompt);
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
        system: PI_HOST_PERSONA,
        messages: [{ role: 'user', content: prompt }],
      }),
    });

    if (!response.ok) {
      console.error('Claude API error:', response.status, await response.text());
      return jsonResponse({
        recommendations: [],
        market_insight: 'AI analysis temporarily unavailable. Try again shortly.',
        cached: false, error: true,
      });
    }

    const claudeData = await response.json();
    const rawText = claudeData.content?.[0]?.text ?? '';
    const tokensUsed = (claudeData.usage?.input_tokens ?? 0) + (claudeData.usage?.output_tokens ?? 0);

    let result: any = null;
    try {
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (jsonMatch) result = JSON.parse(jsonMatch[0]);
    } catch {}

    if (!result?.recommendations) {
      return jsonResponse({
        recommendations: [],
        market_insight: 'I couldn\'t analyze candidates right now. Try again shortly.',
        cached: false,
        error: true,
      });
    }

    const validRenterIds = new Set(filteredCandidates.map((r: any) => r.user_id));
    const validGroupIds = new Set((groupCandidates || []).map((g: any) => g.id));
    const resolveTarget = (r: any): string | undefined => {
      const ref = r?.target_id ?? r?.id;
      return r?.type === 'group' ? groupReg.resolve(ref) : reg.resolve(ref);
    };

    const validStrengths = ['strong', 'good', 'moderate'];
    result.recommendations = (result.recommendations || [])
      // Schema + protected-term validation; drop anything that fails (R4).
      .map((r: any) => validPiRec(r) ? { ...r, _real: resolveTarget(r) } : null)
      .filter((r: any) => {
        if (!r?._real) return false;
        if (r.type === 'renter') return validRenterIds.has(r._real);
        if (r.type === 'group') return validGroupIds.has(r._real);
        return false;
      })
      .slice(0, 5)
      .map((r: any) => ({
        type: r.type || 'renter',
        target_id: r._real,
        // Display name is looked up server-side; the model never saw it.
        name: r.type === 'renter'
          ? firstNameOf(userMap.get(r._real), 'User')
          : sanitizeValue((groupCandidates || []).find((g: any) => g.id === r._real)?.name),
        match_strength: validStrengths.includes(r.match_strength) ? r.match_strength : 'moderate',
        // Deterministic listing fit (0-100) next to Pi's words, and whether they already reached out.
        fit_score: r.type === 'renter' ? (fitById.get(r._real) as any)?.score ?? null : null,
        interested: r.type === 'renter' ? interestedIds.has(r._real) : false,
        reason: r.reason || 'Potential fit based on budget and preferences',
        suggested_action: r.suggested_action || r.action || 'Review their profile',
      }));
    if (result.market_insight && !validatePiOutput({ m: result.market_insight }, { m: 'string' }, 400)) result.market_insight = null;

    await Promise.all([
      supabase.from('pi_host_recommendations').insert({
        host_id: user.id,
        listing_id: listingId,
        recommendations: result.recommendations,
        market_insight: result.market_insight || null,
        model_used: PI_SONNET_MODEL,
      }),
      supabase.from('pi_usage_log').insert({
        user_id: user.id,
        feature: 'host_matchmaker',
        tokens_used: tokensUsed,
        model_used: PI_SONNET_MODEL,
      }),
    ]);

    return jsonResponse({
      recommendations: result.recommendations,
      market_insight: result.market_insight || null,
      cached: false,
    });
  } catch (err: any) {
    console.error('pi-host-matchmaker error:', err);
    return errorResponse('Matchmaker analysis failed', 500);
  }
});

function validPiRec(r: unknown): boolean {
  return !!validatePiOutput(r, {
    type: 'string', target_id: 'string', match_strength: 'string', reason: 'string', suggested_action: 'string',
  }, 400);
}
