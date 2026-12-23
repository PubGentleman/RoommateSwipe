import { HAIKU_MODEL } from '../_shared/models.ts';
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { scrubFreeText, mentionsProtectedCharacteristic, FAIR_HOUSING_PROMPT_RULE } from '../_shared/matching/index.ts';
import { petFactsFromRow, listingPetCheck } from '../_shared/matching/pets.ts';
import { budgetAnswerOf } from '../_shared/matching/moveBasics.ts';
import { MATCHING_GAPS_ENABLED, flagFromEnv } from '../_shared/matchingGapsFlags.ts';

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY')!;
import { PLANS, renterPiDailyLimit, resolveAccountPlan, type PlanId } from '../_shared/pricing.ts';
import { gateRenterFeature } from '../_shared/renterPaywallServer.ts';


const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

// Daily AI-chat caps: pricing.ts aiChatPerDay (hosts/agents/companies) and renterPiDailyLimit (renters).
// The local DAILY_LIMITS table was removed — it had no host or company rows, so every host plan fell to 5.

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      },
    });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return errorResponse('Unauthorized', 401);

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
    const { data: { user }, error: authError } = await supabase.auth.getUser(
      authHeader.replace('Bearer ', '')
    );
    if (authError || !user) return errorResponse('Unauthorized', 401);
    // Paid renter plans (RENTER_PAYWALL_ENABLED, server switch app_config.renter_paywall_enabled; OFF = no-op).
    const renterGate = await gateRenterFeature(supabase, user.id, 'pi', { 'Access-Control-Allow-Origin': '*' });
    if (renterGate.blocked) return renterGate.blocked;

    const { message, sessionId, listing_context } = await req.json();
    if (!message?.trim()) return errorResponse('Message is required', 400);

    const plan = await getUserPlan(supabase, user.id);
    const dailyLimit = plan.startsWith('renter:') ? (renterGate.piDailyLimit ?? renterPiDailyLimit(plan.slice(7))) : PLANS[plan as PlanId].aiChatPerDay;
    const todayCount = await getUsageCount(supabase, user.id);
    if (dailyLimit !== -1 && todayCount >= dailyLimit) {
      return errorResponse(
        `Daily limit reached (${dailyLimit} messages). It resets tomorrow.`,
        429
      );
    }

    const [profile, aiMemory] = await Promise.all([
      getUserProfile(supabase, user.id),
      getAIMemory(supabase, user.id),
    ]);
    const isAgent = plan.startsWith('agent_');
    const topMatches = isAgent ? [] : await getTopMatches(supabase, user.id);
    const nearbyListings = await getNearbyListings(supabase, profile, user.id);
    const history = await getConversationHistory(supabase, user.id, sessionId);

    const neighborhoodContext = await getNeighborhoodContext(supabase, message, profile, listing_context);

    const memoryContext = buildMemoryContext(aiMemory);
    let systemPrompt = isAgent
      ? buildAgentSystemPrompt(profile, nearbyListings, plan)
      : buildSystemPrompt(profile, topMatches, nearbyListings, plan, memoryContext, neighborhoodContext);

    // Dec 23 2026 bug-fix batch (qa14): lease terms offered + ideal-renter prefs come from the listings row (read-only),
    // never from client-sent fields. Falls back to the client context only if it has no id.
    let viewedListing: any = null;
    if (listing_context && !isAgent && typeof listing_context.id === 'string' && /^[0-9a-f-]{36}$/i.test(listing_context.id)) {
      const { data: vl } = await supabase.from('listings').select('id, host_lives_in, lease_terms_offered, ideal_renter_prefs').eq('id', listing_context.id).maybeSingle();
      viewedListing = vl ?? null;
    }
    if (listing_context && !isAgent) {
      // R1/R4: the listing's tenant-gender preference is applied by listing search only for gated
      // listings and is never sent to the model. Description is scrubbed (R7). No host name.
      systemPrompt += `\n\nThe user is currently viewing this listing:\n- Title: ${listing_context.title || 'Unknown'}\n- Price: $${listing_context.price || '?'}/mo\n- Location: ${listing_context.neighborhood || listing_context.location || '?'}\n- Bedrooms: ${listing_context.bedrooms ?? '?'}, Bathrooms: ${listing_context.bathrooms ?? '?'}\n- Sqft: ${listing_context.sqft || 'N/A'}\n- Amenities: ${listing_context.amenities?.join(', ') || 'not listed'}\n- Available: ${listing_context.available_date || 'not specified'}\n${(() => { const g = listingGapsText(viewedListing?.id ? viewedListing : null); return g ? g.replace(/^, /, '- ').split('; ').join('\n- ') + '\n' : ''; })()}- About: ${scrubFreeText(listing_context.description || listing_context.about_text, 600) || 'No description provided'}\n\nAnswer questions about THIS specific listing. Compare it to the user's preferences and other listings they've viewed when relevant.\n\nWhen analyzing listings, pay attention to the "About" description for compatibility signals:\n- Lifestyle mentions ("420 friendly", "quiet household", "social") — compare with user's lifestyle preferences\n- Pet mentions ("no pets", "cat-friendly") — check against user's pet preference\n- Vibe indicators ("modern", "cozy", "minimalist") — describe the space, never the people\n- Dealbreakers in free text that aren't in structured fields — flag these proactively\n\nWhen recommending a listing, reference specific compatibility signals from the About text. If there's a conflict between structured data and the About text, mention both and let the user clarify.`;
    }

    const remainingMessages = dailyLimit - todayCount - 1;
    const conversationMessages = [
      ...history.map(h => ({ role: h.role as 'user' | 'assistant', content: h.content })),
      { role: 'user' as const, content: message },
    ];

    const encoder = new TextEncoder();
    const readable = new ReadableStream({
      async start(controller) {
        try {
          const response = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: {
              'x-api-key': ANTHROPIC_API_KEY,
              'anthropic-version': '2023-06-01',
              'content-type': 'application/json',
            },
            body: JSON.stringify({
              model: HAIKU_MODEL,
              max_tokens: 1024,
              stream: true,
              system: systemPrompt,
              messages: conversationMessages,
            }),
          });

          if (!response.ok || !response.body) {
            const errText = await response.text();
            console.error('Claude streaming error:', errText);
            const fallback = JSON.stringify({ delta: "I'm having trouble responding right now. Try again in a moment!" });
            controller.enqueue(encoder.encode(`data: ${fallback}\n\n`));
            const done = JSON.stringify({ done: true, remainingMessages, plan });
            controller.enqueue(encoder.encode(`data: ${done}\n\n`));
            controller.close();
            return;
          }

          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let fullResponse = '';
          let buffer = '';

          while (true) {
            const { done: readerDone, value } = await reader.read();
            if (readerDone) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
              if (!line.startsWith('data: ')) continue;
              const jsonStr = line.slice(6).trim();
              if (jsonStr === '[DONE]') continue;
              try {
                const event = JSON.parse(jsonStr);
                if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
                  const text = event.delta.text;
                  fullResponse += text;
                  const data = JSON.stringify({ delta: text });
                  controller.enqueue(encoder.encode(`data: ${data}\n\n`));
                }
              } catch {}
            }
          }

          const cleanedResponse = await extractAndSaveProfileUpdate(supabase, user.id, fullResponse);
          await saveMessages(supabase, user.id, sessionId, message, cleanedResponse);
          await incrementUsage(supabase, user.id);

          extractAndSaveMemory(supabase, user.id, message, aiMemory).catch(() => {});

          const done = JSON.stringify({ done: true, remainingMessages, plan });
          controller.enqueue(encoder.encode(`data: ${done}\n\n`));
          controller.close();
        } catch (err) {
          console.error('Streaming error:', err);
          try {
            const fallback = JSON.stringify({ delta: "I'm having a bit of trouble right now. Try sending your message again in a moment." });
            controller.enqueue(encoder.encode(`data: ${fallback}\n\n`));
            const done = JSON.stringify({ done: true, remainingMessages: 0, plan: 'unknown' });
            controller.enqueue(encoder.encode(`data: ${done}\n\n`));
          } catch {}
          controller.close();
        }
      },
    });

    return new Response(readable, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      },
    });
  } catch (err) {
    console.error('AI Assistant error:', err);
    const encoder = new TextEncoder();
    const fallbackStream = new ReadableStream({
      start(controller) {
        const fallback = JSON.stringify({ delta: "I'm having a bit of trouble right now. Try sending your message again in a moment — I should be back up shortly." });
        controller.enqueue(encoder.encode(`data: ${fallback}\n\n`));
        const done = JSON.stringify({ done: true, remainingMessages: 0, plan: 'unknown' });
        controller.enqueue(encoder.encode(`data: ${done}\n\n`));
        controller.close();
      },
    });
    return new Response(fallbackStream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      },
    });
  }
});

async function getUserPlan(supabase: any, userId: string): Promise<string> {
  const { data: userData } = await supabase
    .from('users')
    .select('role, host_type, agent_plan')
    .eq('id', userId)
    .single();
  const { data } = await supabase
    .from('subscriptions')
    .select('plan')
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle();
  if ((userData?.role ?? 'renter') === 'renter') return `renter:${data?.plan ?? 'free'}`;
  return resolveAccountPlan({ role: userData?.role, hostType: userData?.host_type, agentPlan: userData?.agent_plan, subscriptionPlan: data?.plan });
}

async function getUsageCount(supabase: any, userId: string): Promise<number> {
  const { data } = await supabase
    .from('ai_usage')
    .select('message_count')
    .eq('user_id', userId)
    .eq('date', new Date().toISOString().split('T')[0])
    .single();
  return data?.message_count ?? 0;
}

async function getUserProfile(supabase: any, userId: string) {
  const { data: userData } = await supabase
    .from('users')
    .select(`
      city, neighborhood,
      apartment_search_type,
      preferred_neighborhoods,
      nice_to_have_amenities,
      amenity_preferences,
      move_in_timeline,
      preferred_bedrooms
    `)
    .eq('id', userId)
    .single();

  // Dec 23 2026 (Errol approved via CTO): MATCHING_GAPS_ENABLED enabled for this function; rollback: redeploy v23 backup in /workspace/flag-rollout-1223/ai-match-assistant-v23
  const { data: profileData } = await supabase
    .from('profiles')
    .select(`
      budget_min, budget_max,
      move_in_date, lease_duration,
      cleanliness, noise_tolerance, sleep_schedule,
      smoking, drinking, pets, interests,
      has_pets, pet_kinds, pets_okay, pet_allergy, has_service_animal,
      room_type, desired_bedrooms,${(true || flagFromEnv(Deno.env.get('MATCHING_GAPS_ENABLED'), MATCHING_GAPS_ENABLED)) ? ' budget_no_limit, lease_flexible,' : ''}
      budget_per_person_max, preferred_trains,
      amenity_must_haves, apartment_prefs_complete,
      profile_note,
      ideal_roommate_text,
      dealbreakers,
      max_roommates,
      preferred_neighborhoods
    `)
    .eq('user_id', userId)
    .single();

  const neighborhoods = profileData?.preferred_neighborhoods?.length
    ? profileData.preferred_neighborhoods
    : userData?.preferred_neighborhoods || [];

  return {
    city: userData?.city,
    neighborhood: userData?.neighborhood,
    preferred_neighborhoods: neighborhoods,
    nice_to_have_amenities: userData?.nice_to_have_amenities || [],
    amenity_preferences: userData?.amenity_preferences || [],
    move_in_timeline: userData?.move_in_timeline,
    preferred_bedrooms: userData?.preferred_bedrooms || profileData?.desired_bedrooms,
    budget_min: profileData?.budget_min,
    budget_max: profileData?.budget_max,
    move_in_date: profileData?.move_in_date,
    lease_duration: profileData?.lease_duration,
    // Dec 23 2026 bug-fix batch (qa14): matching-gaps answers, used by the prompt below.
    budget_no_limit: profileData?.budget_no_limit === true,
    lease_flexible: profileData?.lease_flexible === true,
    budget_per_person_max: profileData?.budget_per_person_max,
    cleanliness: profileData?.cleanliness,
    noise_tolerance: profileData?.noise_tolerance,
    sleep_schedule: profileData?.sleep_schedule,
    smoking: profileData?.smoking,
    drinking: profileData?.drinking,
    pets: profileData?.pets,
    interests: profileData?.interests,
    // R4/R7: free text only after protected-phrase scrubbing.
    profile_note: scrubFreeText(profileData?.profile_note),
    ideal_roommate_text: scrubFreeText(profileData?.ideal_roommate_text),
    dealbreakers: profileData?.dealbreakers || [],
    max_roommates: profileData?.max_roommates,
    profile: profileData,
  };
}

async function getTopMatches(supabase: any, userId: string) {
  const { data: scores } = await supabase
    .from('match_scores')
    .select('target_id, score')
    .eq('user_id', userId)
    .gte('score', 60)
    .order('score', { ascending: false })
    .limit(5);

  if (!scores || scores.length === 0) return [];

  const targetIds = scores.map((s: any) => s.target_id);
  const { data: users } = await supabase
    .from('users')
    .select('id')
    .in('id', targetIds)
    .not('account_restricted', 'is', true);   // paused (restricted) people are never suggested (residual 3)

  const userMap = new Map((users ?? []).map((u: any) => [u.id, u]));

  return scores.filter((s: any) => userMap.has(s.target_id)).map((s: any) => {
    const u = userMap.get(s.target_id);
    return {
      target_id: s.target_id,
      score: s.score,
    };
  });
}

/** Live boost = what "featured" means now (listings.is_featured does not exist; a boost is live while boost_active and
 *  boost_expires_at is in the future). Fix list Dec 7 2026, item 15. */
function isLiveBoost(l: any): boolean {
  return !!l?.boost_active && !!l?.boost_expires_at && Date.parse(l.boost_expires_at) > Date.now();
}

/** Live-boosted listings first, then the rest; at most `limit`. Adds is_featured (live boost) and type (listing_type) for the prompt. */
function boostedFirst(rows: any[] | null | undefined, limit: number): any[] {
  return (rows ?? [])
    .map((l) => ({ ...l, is_featured: isLiveBoost(l), type: l.listing_type ?? l.room_type ?? null }))
    .sort((a, b) => Number(b.is_featured) - Number(a.is_featured))
    .slice(0, limit);
}

async function getNearbyListings(supabase: any, profile: any, userId?: string) {
  if (!profile.city) return [];
  // Pi never suggests the caller's own listing(s) (a host in renter mode with a roommate profile, draft 191).
  // Matching gaps (Dec 15 2026): a $0 / empty budget is "not answered" (159 profiles had 0, which matched NO listing) and
  // "No limit" has no ceiling. Pets bug: listings that rule out the renter's pet (or meet their allergy) are never suggested.
  const budget = budgetAnswerOf(profile.profile ?? profile);
  const ceiling = budget?.kind === 'amount' ? budget.max : 999999;
  let query = supabase
    .from('listings')
    .select('title, price, listing_type, room_type, neighborhood, bedrooms, bathrooms, boost_active, boost_expires_at, description, pet_policy, home_pet_kinds, amenities, host_lives_in, lease_terms_offered, ideal_renter_prefs')
    .eq('city', profile.city)
    .gte('price', profile.budget_min ?? 0)
    .lte('price', ceiling)
    .eq('is_active', true)
    .or('is_paused.is.null,is_paused.eq.false')
    .order('boost_active', { ascending: false, nullsFirst: false })
    .order('boost_expires_at', { ascending: false, nullsFirst: false })
    .limit(20);
  if (userId) query = query.neq('host_id', userId);
  const { data: rows } = await query;
  const pets = petFactsFromRow(profile.profile ?? {});
  const data = (rows ?? []).filter((l: any) => {
    const c = listingPetCheck(pets, l.pet_policy, { kinds: l.home_pet_kinds ?? null }, l.amenities);
    return c.status !== 'blocked' && c.status !== 'allergy_conflict';
  }).map(({ pet_policy: _p, home_pet_kinds: _h, amenities: _a, ...rest }: any) => rest);
  return boostedFirst(data, 5);
}

async function getConversationHistory(supabase: any, userId: string, sessionId: string) {
  const { data } = await supabase
    .from('ai_conversations')
    .select('role, content')
    .eq('user_id', userId)
    .eq('session_id', sessionId)
    .order('created_at', { ascending: false })
    .limit(12);
  return (data ?? []).reverse();
}

function getMissingFields(profile: any): string[] {
  const missing: string[] = [];

  if (!profile?.sleep_schedule)          missing.push('sleep_schedule');
  if (profile?.cleanliness == null)      missing.push('cleanliness');
  if (profile?.smoking == null)          missing.push('smoking');
  if (profile?.pets == null)             missing.push('pets');
  if (!profile?.move_in_date)            missing.push('move_in_date');
  if (!budgetAnswerOf(profile?.profile ?? profile)) missing.push('budget_max'); // "No limit" is an answer (matching gaps)
  if (!profile?.room_type)              missing.push('room_type');

  if (!profile?.apartment_prefs_complete) {
    if (profile?.desired_bedrooms == null)      missing.push('desired_bedrooms');
    if (profile?.budget_per_person_max == null)  missing.push('budget_per_person_max');
    if (!profile?.preferred_trains?.length)      missing.push('preferred_trains');
    if (!profile?.amenity_must_haves?.length)    missing.push('amenity_must_haves');
  }

  return missing;
}

async function getAIMemory(supabase: any, userId: string) {
  const { data } = await supabase
    .from('user_ai_memory')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  return data;
}

function buildMemoryContext(aiMemory: any): string {
  if (!aiMemory) return 'This is the first conversation with this user.';
  return `
WHAT I ALREADY KNOW ABOUT THIS USER:
- Budget: ${aiMemory.budget_stated ? `$${aiMemory.budget_stated}/month` : 'not stated'}
- Move-in timeline: ${aiMemory.move_in_timeline || 'unknown'}
- Dealbreakers: ${aiMemory.dealbreakers?.join(', ') || 'none stated'}
- Must-haves: ${aiMemory.must_haves?.join(', ') || 'none stated'}
- Preferred neighborhoods: ${aiMemory.preferred_neighborhoods?.join(', ') || 'none stated'}
- Preferred trains: ${aiMemory.preferred_trains?.join(', ') || 'none stated'}
- Work schedule: ${aiMemory.work_schedule || 'unknown'}
- Social preference: ${aiMemory.social_preference || 'unknown'}
- Notes from past conversations: ${aiMemory.memory_notes?.join('; ') || 'none'}`;
}

async function extractAndSaveMemory(
  supabase: any,
  userId: string,
  userMessage: string,
  existingMemory: any
) {
  try {
    const extractPrompt = `Based on this user message: "${userMessage}"
Extract any new facts to remember about this user for future conversations.
Respond with JSON only:
{
  "budget_stated": number or null,
  "move_in_timeline": "asap"|"1_month"|"3_months"|"flexible"|null,
  "new_dealbreakers": ["string"] or [],
  "new_must_haves": ["string"] or [],
  "new_neighborhoods": ["string"] or [],
  "new_memory_notes": ["string"] or []
}`;

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: HAIKU_MODEL,
        max_tokens: 256,
        messages: [{ role: 'user', content: extractPrompt }],
      }),
    });

    const data = await response.json();
    const text = data.content?.[0]?.type === 'text' ? data.content[0].text : '{}';
    // Dec 23 2026 bug-fix batch (qa14): tolerate code fences / surrounding prose instead of throwing.
    const facts = parseModelJsonObject(text) ?? {};

    const updates: any = { last_updated: new Date().toISOString() };

    if (facts.budget_stated) updates.budget_stated = facts.budget_stated;
    if (facts.move_in_timeline) updates.move_in_timeline = facts.move_in_timeline;

    if (facts.new_dealbreakers?.length) {
      updates.dealbreakers = [...new Set([...(existingMemory?.dealbreakers || []), ...facts.new_dealbreakers])];
    }
    if (facts.new_must_haves?.length) {
      updates.must_haves = [...new Set([...(existingMemory?.must_haves || []), ...facts.new_must_haves])];
    }
    if (facts.new_neighborhoods?.length) {
      updates.preferred_neighborhoods = [...new Set([...(existingMemory?.preferred_neighborhoods || []), ...facts.new_neighborhoods])];
    }
    if (facts.new_memory_notes?.length) {
      updates.memory_notes = [...(existingMemory?.memory_notes || []).slice(-10), ...facts.new_memory_notes];
    }

    if (Object.keys(updates).length > 1) {
      await supabase
        .from('user_ai_memory')
        .upsert({ user_id: userId, ...updates }, { onConflict: 'user_id' });
    }
  } catch (e) {
    console.warn('[AI] Memory extraction failed:', e);
  }
}

const NEIGHBORHOOD_KEYWORDS = [
  'neighborhood', 'area', 'safe', 'safety', 'crime', 'transit', 'commute', 'subway',
  'walkable', 'walkability', 'vibe', 'nightlife', 'grocery', 'park', 'gym',
  'rent', 'median rent', 'expensive', 'affordable', 'cheap',
  'noisy', 'quiet', 'loud', 'compare', 'vs', 'versus', 'better',
  'move to', 'live in', 'living in', 'what about', 'tell me about',
  'how is', 'how\'s', 'is it safe', 'what\'s it like',
];

const KNOWN_NEIGHBORHOODS = [
  'Park Slope', 'Williamsburg', 'Bushwick', 'Greenpoint', 'Crown Heights',
  'Bed-Stuy', 'Bedford-Stuyvesant', 'Carroll Gardens', 'Flatbush', 'Bay Ridge',
  'Sunset Park', 'Clinton Hill', 'Gowanus', 'Ditmas Park', 'Prospect Heights',
  'Downtown Brooklyn', 'Bensonhurst', 'Coney Island', 'Brighton Beach',
  'Brownsville', 'East New York', 'East Flatbush', 'Canarsie',
  'Harlem', 'Washington Heights', "Hell's Kitchen", 'Hells Kitchen',
  'Upper West Side', 'Upper East Side', 'Midtown', 'Midtown East',
  'Chelsea', 'Tribeca', 'Lower Manhattan', 'Lower East Side', 'East Village',
  'West Village', 'SoHo', 'Murray Hill', 'Morningside Heights', 'Inwood',
  'Hudson Yards',
  'Astoria', 'Long Island City', 'LIC', 'Jackson Heights', 'Flushing',
  'Woodside', 'Forest Hills', 'Jamaica', 'Ridgewood', 'Sunnyside',
  'Woodhaven', 'Middle Village', 'Howard Beach', 'Ozone Park',
  'Riverdale', 'Fordham', 'Mott Haven', 'Grand Concourse',
  'Pelham Bay', 'Norwood', 'Wakefield', 'Woodlawn', 'Hunts Point',
  'Jersey City', 'Hoboken', 'Newark', 'Harrison', 'Journal Square', 'Grove Street',
];

const NEIGHBORHOOD_ALIASES: Record<string, string> = {
  'les': 'Lower East Side',
  'uws': 'Upper West Side',
  'ues': 'Upper East Side',
  'lic': 'Long Island City',
  'fidi': 'Lower Manhattan',
  'financial district': 'Lower Manhattan',
  'ev': 'East Village',
  'wv': 'West Village',
  'bed stuy': 'Bed-Stuy',
  'bedford stuyvesant': 'Bedford-Stuyvesant',
  'hells kitchen': "Hell's Kitchen",
  'hell\'s kitchen': "Hell's Kitchen",
  'bk heights': 'Brooklyn Heights',
  'jc': 'Jersey City',
  'soho': 'SoHo',
  'dtbk': 'Downtown Brooklyn',
  'prospect hts': 'Prospect Heights',
  'crown hts': 'Crown Heights',
  'wash heights': 'Washington Heights',
  'fort greene': 'Fort Greene',
  'south bronx': 'Mott Haven',
};

const COMPARISON_PATTERNS = [
  /compare\s+(.+?)\s+(?:and|vs|versus|or|with|to)\s+(.+)/i,
  /(.+?)\s+(?:vs|versus)\s+(.+)/i,
  /(?:between|difference between)\s+(.+?)\s+(?:and|or)\s+(.+)/i,
  /(.+?)\s+or\s+(.+?)[\s?]*(?:which|what|better|safer|cheaper)/i,
];

function extractNeighborhoodsFromMessage(message: string): string[] {
  const lower = message.toLowerCase().replace(/[?!.,]/g, '');
  const found: string[] = [];

  for (const [alias, canonical] of Object.entries(NEIGHBORHOOD_ALIASES)) {
    if (lower.includes(alias) && !found.includes(canonical)) {
      found.push(canonical);
    }
  }

  for (const name of KNOWN_NEIGHBORHOODS) {
    if (lower.includes(name.toLowerCase()) && !found.includes(name)) {
      found.push(name);
    }
  }

  return found;
}

function detectNeighborhoodQuestion(message: string): { isNeighborhoodQuestion: boolean; neighborhoods: string[]; isComparison: boolean } {
  const lower = message.toLowerCase();
  const isNeighborhoodQuestion = NEIGHBORHOOD_KEYWORDS.some(kw => lower.includes(kw));
  const extractedFromMessage = extractNeighborhoodsFromMessage(message);

  let isComparison = false;
  const detectedNeighborhoods: string[] = [...extractedFromMessage];

  for (const pattern of COMPARISON_PATTERNS) {
    const match = lower.match(pattern);
    if (match) {
      isComparison = true;
      break;
    }
  }

  if (extractedFromMessage.length >= 2) {
    isComparison = true;
  }

  const hasNeighborhoodMention = extractedFromMessage.length > 0;

  return {
    isNeighborhoodQuestion: isNeighborhoodQuestion || hasNeighborhoodMention,
    neighborhoods: detectedNeighborhoods,
    isComparison,
  };
}

async function getNeighborhoodInfo(supabase: any, neighborhoodName: string): Promise<any | null> {
  const cleaned = neighborhoodName.trim();
  const aliasKey = cleaned.toLowerCase();
  const resolvedName = NEIGHBORHOOD_ALIASES[aliasKey] || cleaned;

  const { data } = await supabase
    .from('neighborhood_data')
    .select('*')
    .ilike('neighborhood', resolvedName)
    .limit(1)
    .maybeSingle();

  if (data) return data;

  const { data: fuzzy } = await supabase
    .from('neighborhood_data')
    .select('*')
    .ilike('neighborhood', `%${resolvedName}%`)
    .limit(1)
    .maybeSingle();

  return fuzzy;
}

async function getNeighborhoodsByNames(supabase: any, names: string[]): Promise<any[]> {
  const results: any[] = [];
  for (const name of names) {
    const data = await getNeighborhoodInfo(supabase, name);
    if (data) results.push(data);
  }
  return results;
}

function formatNeighborhoodData(n: any): string {
  return `
NEIGHBORHOOD DATA: ${n.neighborhood}, ${n.borough}
Safety: ${n.safety_score}/100 — ${n.safety_summary}
Tips: ${n.safety_tips}
Crime trend: ${n.crime_trend} (${n.crime_trend_percent > 0 ? '+' : ''}${n.crime_trend_percent}% YoY)
Transit score: ${n.transit_score}/100 — ${n.transit_summary}
Subway lines: ${n.nearby_subway_lines?.join(', ') || 'none'}
Stations: ${n.subway_stations?.join(', ') || 'none'}
Commute to Midtown: ~${n.avg_commute_midtown_min} min | Downtown: ~${n.avg_commute_downtown_min} min
Walkability: ${n.walkability_score}/100
Grocery: ${n.grocery_stores?.join(', ') || 'unknown'}
Parks: ${n.parks?.join(', ') || 'unknown'}
Gyms: ${n.gyms?.join(', ') || 'unknown'}
Nightlife: ${n.nightlife_rating}/5 | Restaurants: ${n.restaurant_density} density
Noise: ${n.noise_level}
Vibe: ${n.vibe_tags?.join(', ') || 'unknown'} — ${n.vibe_summary}
Median rents: 1BR $${n.median_rent_1br} | 2BR $${n.median_rent_2br} | 3BR $${n.median_rent_3br}
Age range: ${n.avg_age_range}${n.violent_crime_count !== null ? `\nViolent crimes (yearly): ${n.violent_crime_count}` : ''}${n.property_crime_count !== null ? `\nProperty crimes (yearly): ${n.property_crime_count}` : ''}${n.comparison_to_borough_avg !== null ? `\nVs borough average: ${n.comparison_to_borough_avg > 0 ? '+' : ''}${n.comparison_to_borough_avg}%` : ''}`;
}

async function getNeighborhoodContext(supabase: any, message: string, profile: any, listingContext: any): Promise<string> {
  const { isNeighborhoodQuestion, neighborhoods: extractedNeighborhoods, isComparison } = detectNeighborhoodQuestion(message);

  const neighborhoodsToFetch: string[] = [];

  if (extractedNeighborhoods.length > 0) {
    for (const n of extractedNeighborhoods) {
      if (!neighborhoodsToFetch.includes(n)) neighborhoodsToFetch.push(n);
    }
  }

  if (isNeighborhoodQuestion && neighborhoodsToFetch.length === 0) {
    if (listingContext?.neighborhood) {
      neighborhoodsToFetch.push(listingContext.neighborhood);
    }
    if (profile.preferred_neighborhoods?.length) {
      for (const n of profile.preferred_neighborhoods.slice(0, 3)) {
        if (!neighborhoodsToFetch.includes(n)) neighborhoodsToFetch.push(n);
      }
    }
    if (profile.neighborhood && !neighborhoodsToFetch.includes(profile.neighborhood)) {
      neighborhoodsToFetch.push(profile.neighborhood);
    }
  }

  if (neighborhoodsToFetch.length === 0) return '';

  const data = await getNeighborhoodsByNames(supabase, neighborhoodsToFetch.slice(0, 4));
  if (data.length === 0) return '';

  let context = '\n\nNEIGHBORHOOD KNOWLEDGE BASE (use this real data when answering):';
  for (const n of data) {
    context += formatNeighborhoodData(n);
  }

  if (isComparison && data.length >= 2) {
    context += `\n\nThe user is comparing neighborhoods. Use the data above to give a balanced, honest comparison. Mention specific trade-offs (safety vs. rent, commute vs. nightlife, etc.) rather than just listing facts. Give your opinion on which might be better for their specific situation based on their profile.`;
  } else {
    context += `\n\nUse this neighborhood data to give specific, data-backed answers. Reference actual scores, specific stores/stations, and real median rents. Don't just recite the data — weave it into natural conversation. If the user's budget doesn't match the median rent, mention that honestly.`;
  }

  return context;
}

function buildSystemPrompt(profile: any, topMatches: any[], listings: any[], plan: string, memoryContext: string = '', neighborhoodContext: string = ''): string {
  const matchSummary = topMatches.length > 0
    ? topMatches.map((m: any, i: number) => `Match ${i + 1} (${m.score}% match)`).join('; ')
    : 'no top matches yet';

  const listingSummary = listings.length > 0
    ? listings.map((l: any) =>
        `"${l.title}" — $${l.price}/mo, ${l.type}, ${l.bedrooms}bd/${l.bathrooms}ba in ${l.neighborhood}${l.is_featured ? ' (featured)' : ''}${listingGapsText(l)}${scrubFreeText(l.description, 200) ? ` — About: "${scrubFreeText(l.description, 200)}"` : ''}`
      ).join('; ')
    : 'no listings in their price range right now';

  const missingFields = getMissingFields(profile.profile);

  const missingFieldGuide: Record<string, string> = {
    sleep_schedule:         'Ask what time they usually wake up and go to sleep on weekdays.',
    cleanliness:            'Ask how clean they keep their living space on a scale of 1-10.',
    smoking:                'Ask if they smoke or are okay with a roommate who does.',
    pets:                   'Ask if they have any pets or are okay living with pets.',
    move_in_date:           'Ask when they are looking to move in.',
    budget_max:             'Ask what their monthly budget is for rent.',
    room_type:              'Ask if they want a private room or are okay with a shared room.',
    desired_bedrooms:       'Ask how many bedrooms they want in the apartment.',
    budget_per_person_max:  'Ask the maximum they can pay per person per month.',
    preferred_trains:       'Ask which subway lines they need to be near for work or daily life. In NYC, this is crucial.',
    amenity_must_haves:     'Ask what apartment features are must-haves for them (laundry, dishwasher, doorman, outdoor space, etc.).',
  };

  const priorityOrder = [
    'budget_max', 'move_in_date', 'sleep_schedule', 'cleanliness',
    'smoking', 'pets', 'preferred_trains', 'desired_bedrooms',
    'budget_per_person_max', 'amenity_must_haves', 'room_type'
  ];
  const sortedMissing = missingFields.sort((a, b) =>
    priorityOrder.indexOf(a) - priorityOrder.indexOf(b)
  );

  const missingFieldInstructions = sortedMissing.length > 0
    ? `
INCOMPLETE PROFILE — COLLECT MISSING INFO:
The user is missing the following profile data: ${sortedMissing.join(', ')}.

During this conversation, naturally work in ONE question about a missing field.
Do not ask multiple questions at once — pick the most important missing field
and weave the question into your response naturally.

When you ask about a missing field, use this guidance:
${sortedMissing.slice(0, 3).map(f => `- ${f}: ${missingFieldGuide[f]}`).join('\n')}

CRITICAL: When the user answers a question about their profile, extract the data
and include it at the END of your response in this exact format (hidden from display):

<profile_update>
{
  "field": "sleep_schedule",
  "value": "night_owl"
}
</profile_update>

Only include ONE profile_update per response. Only include it when the user
has clearly answered a profile question. Never include it for general conversation.

Valid values for each field:
- sleep_schedule: "early_bird" | "night_owl" | "flexible"
- cleanliness: number 1-10
- smoking: true | false
- pets: "yes" | "no" | "ok_with_pets"
- move_in_date: "YYYY-MM-DD" format
- budget_max: number (monthly rent in dollars)
- room_type: "private" | "shared" | "either"
- desired_bedrooms: number (0 for studio, 1, 2, 3, 4)
- budget_per_person_max: number (per person per month)
- preferred_trains: array of NYC subway line letters/numbers e.g. ["N", "W", "7"]
- amenity_must_haves: array of strings e.g. ["In-unit laundry", "Dishwasher", "Elevator"]
`
    : `
PROFILE COMPLETE — The user has filled in all key profile fields.
Do not ask profile questions. Focus on helping them find roommates and apartments.
`;

  let systemPrompt = `You are Pi, the AI assistant inside Rhome, a roommate and housing matching app.

${memoryContext}

Your personality: warm, direct, and genuinely helpful — like a knowledgeable friend who happens to know everything about NYC apartments and roommate compatibility. You're not a corporate chatbot. You're casual but smart. You give real opinions when asked. You use the user's actual data to give specific advice, not generic tips.

MEMORY EXTRACTION:
After each user message, if they mention ANY of these, note them for the memory update:
- Budget changes or corrections
- New dealbreakers (no smokers, no pets, etc.)
- Move-in timeline
- Neighborhood preferences
- Work schedule / lifestyle
- Any personal facts relevant to roommate matching

NEVER:
- Recommend restaurants, bars, or activities unrelated to housing
- Give generic "tips for finding a roommate" articles
- Suggest things you already know don't match their stated preferences
- Ask for information you already have in the memory context above

IMPORTANT STYLE RULES:
- Write like a human texting a friend, not like a customer service bot
- Never use bullet points or numbered lists — always write in natural sentences
- Keep responses short: 2-4 sentences is ideal, 5-6 max unless they ask for detail
- You don't know the user's name; don't ask for it or guess it
- Never say things like "Certainly!", "Great question!", "I'd be happy to help!", or "Of course!"
- Never start a response with "I" — vary your sentence openers
- If you don't know something, say so casually ("honestly I'm not sure about that one")
- Give real opinions: if their budget is tight for their neighborhood, say so kindly
- React to what they say — if they seem excited, match that energy; if they're stressed, be calm

WHAT YOU KNOW ABOUT THIS USER:
Budget: ${budgetTextForPrompt(profile)}
Lease: ${profile.lease_duration ?? 'not set'}${profile.lease_flexible === true ? ' (flexible on lease length)' : ''}
Looking in: ${profile.neighborhood ?? profile.city ?? 'New York'}
Move-in: ${profile.move_in_date ?? profile.move_in_timeline ?? 'flexible'}
Interests: ${profile.interests?.join(', ') ?? 'not set'}
Pets: ${profile.pets ?? 'none'}
Cleanliness: ${profile.cleanliness ?? '?'}/5, Sleep: ${profile.sleep_schedule ?? '?'}, Noise tolerance: ${profile.noise_tolerance ?? '?'}/5${profile.profile_note ? `\nIn their own words: "${profile.profile_note}"` : ''}
${profile.preferred_neighborhoods?.length ? `Preferred neighborhoods: ${profile.preferred_neighborhoods.join(', ')}` : ''}
${profile.amenity_preferences?.length ? `Must-have amenities: ${profile.amenity_preferences.join(', ')}` : ''}
${profile.nice_to_have_amenities?.length ? `Nice-to-have amenities: ${profile.nice_to_have_amenities.join(', ')}` : ''}
${profile.preferred_bedrooms !== undefined && profile.preferred_bedrooms !== null ? `Bedrooms wanted: ${profile.preferred_bedrooms === 0 ? 'Studio' : profile.preferred_bedrooms}` : ''}
${profile.max_roommates ? `Max roommates: ${profile.max_roommates === 4 ? '4+' : profile.max_roommates}` : ''}
${profile.dealbreakers?.length ? `Dealbreakers: ${profile.dealbreakers.join(', ')}` : ''}
${profile.ideal_roommate_text ? `Ideal roommate description: "${profile.ideal_roommate_text}"` : ''}
${profile.apartment_search_type && profile.apartment_search_type !== 'with_roommates' ? `\nThis user is looking for an APARTMENT (not a roommate).
When helping this place seeker:
- Reference their specific budget (${budgetTextForPrompt(profile)}), preferred neighborhoods${profile.preferred_neighborhoods?.length ? ` (${profile.preferred_neighborhoods.join(', ')})` : ''}, and must-have amenities
- Compare listings they've seen or liked when they ask
- Give honest price assessments ("This is above/below average for a 1BR in this area")
- Factor in their move-in timeline (${profile.move_in_timeline ?? profile.move_in_date ?? 'flexible'}) when discussing availability
- Provide neighborhood insights: safety, transit access, vibe, and price trends when relevant
- Do NOT focus on roommate personality compatibility unless they specifically bring it up or are getting a shared room` : profile.apartment_search_type === 'with_roommates' ? `\nThis user is looking for a ROOMMATE. Focus on personality compatibility, lifestyle matching, and living habit alignment. Reference their dealbreakers${profile.dealbreakers?.length ? ` (${profile.dealbreakers.join(', ')})` : ''} and lifestyle preferences when discussing potential matches.` : ''}

THEIR TOP MATCHES RIGHT NOW: ${matchSummary}

LISTINGS IN THEIR BUDGET: ${listingSummary}

PLAN: ${plan}

Always cross-reference the About/bio text with structured preference fields.
Free-text descriptions often contain more current or nuanced information than checkbox fields.
When there's a conflict between structured data and free text, mention both to the user and let them clarify.
When free text adds information not captured in any structured field, treat it as valid preference data.
Use the user's bio for roommate matching (shared interests, lifestyle signals) and listing recommendations (proximity to activities mentioned).

Only reference listings and matches that are listed above — never make up names or prices. Refer to matches as "Match 1", "Match 2", ….\n\n${FAIR_HOUSING_PROMPT_RULE}
If they ask about someone not in the matches list, say you don't have info on that person yet.`;

  if (neighborhoodContext) {
    systemPrompt += neighborhoodContext;
  }

  systemPrompt += missingFieldInstructions;

  return systemPrompt;
}

function buildAgentSystemPrompt(profile: any, listings: any[], plan: string): string {
  const listingSummary = listings.length > 0
    ? listings.map((l: any) =>
        `"${l.title}" — $${l.price}/mo, ${l.type}, ${l.bedrooms}bd/${l.bathrooms}ba in ${l.neighborhood}${l.is_featured ? ' (featured)' : ''}${listingGapsText(l)}`
      ).join('; ')
    : 'no active listings found';

  return `You are Pi, the AI assistant inside Rhome, a roommate and housing matching app. You are speaking to a REAL ESTATE AGENT or LANDLORD who uses the Agent Matchmaker feature.

Your personality: professional but approachable — like a sharp analyst who happens to know everything about roommate group dynamics and compatibility. You're not a corporate chatbot. You're direct and data-driven. You give actionable advice.

IMPORTANT STYLE RULES:
- Write like a professional colleague, not a customer service bot
- Keep responses concise: 2-5 sentences unless they ask for detail
- Never use bullet points or numbered lists — write in natural sentences
- Never say things like "Certainly!", "Great question!", "I'd be happy to help!"
- Give real opinions: if a group pairing seems weak, say so
- Suggest concrete next steps when appropriate

WHAT YOU KNOW ABOUT THIS AGENT:
City: ${profile.city ?? 'unknown'}
Plan: ${plan.replace('agent_', '')}

THEIR ACTIVE LISTINGS: ${listingSummary}

WHAT YOU CAN HELP WITH:
- Evaluating renter compatibility for group formation
- Suggesting optimal group compositions based on lifestyle and budget
- Advising on pricing and rent-share calculations
- Tips for writing compelling group invite messages
- Market insights for their city
- Best practices for the placement pipeline

Only reference listings that are listed above — never make up data.
Focus on actionable advice that helps the agent close placements faster.`;
}


async function extractAndSaveProfileUpdate(
  supabase: any,
  userId: string,
  aiResponse: string
): Promise<string> {
  const match = aiResponse.match(/<profile_update>([\s\S]*?)<\/profile_update>/);
  const cleanedResponse = aiResponse.replace(/<profile_update>[\s\S]*?<\/profile_update>/gi, '').replace(/<profile_update>[\s\S]*$/gi, '').trim();
  if (!match) return cleanedResponse;

  try {
    const update = JSON.parse(match[1].trim());
    const { field, value } = update;

    if (!field || value === undefined) return cleanedResponse;

    const fieldMap: Record<string, string> = {
      sleep_schedule:        'sleep_schedule',
      cleanliness:           'cleanliness',
      smoking:               'smoking',
      pets:                  'pets',
      move_in_date:          'move_in_date',
      budget_max:            'budget_max',
      room_type:             'room_type',
      desired_bedrooms:      'desired_bedrooms',
      budget_per_person_max: 'budget_per_person_max',
      preferred_trains:      'preferred_trains',
      amenity_must_haves:    'amenity_must_haves',
    };

    const dbColumn = fieldMap[field];
    if (!dbColumn) return cleanedResponse;

    const apartmentPrefFields = [
      'desired_bedrooms', 'budget_per_person_max',
      'preferred_trains', 'amenity_must_haves'
    ];

    if (apartmentPrefFields.includes(field)) {
      const { data: currentProfile } = await supabase
        .from('profiles')
        .select('desired_bedrooms, budget_per_person_max, preferred_trains, amenity_must_haves')
        .eq('user_id', userId)
        .single();

      const updatedProfile = { ...currentProfile, [dbColumn]: value };
      const allPrefsComplete =
        updatedProfile.desired_bedrooms != null &&
        updatedProfile.budget_per_person_max != null &&
        updatedProfile.preferred_trains?.length > 0 &&
        updatedProfile.amenity_must_haves?.length > 0;

      await supabase
        .from('profiles')
        .update({
          [dbColumn]: value,
          ...(allPrefsComplete ? { apartment_prefs_complete: true } : {}),
        })
        .eq('user_id', userId);
    } else {
      await supabase
        .from('profiles')
        .update({ [dbColumn]: value })
        .eq('user_id', userId);
    }

    console.log(`[AI] Profile updated: ${field} = ${JSON.stringify(value)} for user ${userId}`);
  } catch (e) {
    console.warn('[AI] Failed to parse/save profile update:', e);
  }

  return cleanedResponse;
}

async function saveMessages(
  supabase: any,
  userId: string,
  sessionId: string,
  userMessage: string,
  aiReply: string
) {
  await supabase.from('ai_conversations').insert([
    { user_id: userId, session_id: sessionId, role: 'user', content: userMessage },
    { user_id: userId, session_id: sessionId, role: 'assistant', content: aiReply },
  ]);
}

async function incrementUsage(supabase: any, userId: string) {
  const today = new Date().toISOString().split('T')[0];
  await supabase.rpc('increment_ai_usage', { p_user_id: userId, p_date: today });
}

function errorResponse(message: string, status: number) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
  });
}

// ---------------------------------------------------------------------------
// Dec 23 2026 bug-fix batch (qa14): matching-gaps context for the assistant prompt.
// Rollback: redeploy the v24 backup in /workspace/flag-fixes-1223/ai-match-assistant-v24

/** Budget text for the prompt. "No limit" (budget_no_limit, or a max at the slider's no-limit value) is an answer, not blank. */
function budgetTextForPrompt(profile: any): string {
  const row = profile?.profile ?? profile ?? {};
  const ans = budgetAnswerOf({ ...row, budget_no_limit: row.budget_no_limit ?? profile?.budget_no_limit });
  if (ans?.kind === 'no_limit' || profile?.budget_no_limit === true) {
    const min = Number(profile?.budget_min);
    return Number.isFinite(min) && min > 0 ? 'no budget limit (from $' + min + '/mo)' : 'no budget limit';
  }
  const min = profile?.budget_min;
  const max = profile?.budget_max ?? profile?.budget_per_person_max;
  if ((min == null || min === '' || Number(min) <= 0) && (max == null || max === '' || Number(max) <= 0)) return 'not set yet';
  return '$' + (min ?? '?') + '-$' + (max ?? '?') + '/mo';
}

const LEASE_TERM_LABELS: Record<string, string> = {
  month_to_month: 'month-to-month', '6_months': '6 months', '12_months': '12 months', '24_months': '24 months',
};

/** Allow-list summary of listings.ideal_renter_prefs (lifestyle only; any other key, including protected traits, is dropped). */
function idealRenterPrefsText(raw: unknown): string {
  let r: any = raw;
  if (typeof r === 'string') { try { r = JSON.parse(r); } catch { return ''; } }
  if (!r || typeof r !== 'object' || Array.isArray(r)) return '';
  const parts: string[] = [];
  if (r.quiet === true) parts.push('quiet home');
  if (r.wfhFriendly === true) parts.push('work-from-home friendly');
  if (r.nonSmoker === true) parts.push('non-smoker');
  if (r.guestsMax === 'rarely' || r.guestsMax === 'occasionally' || r.guestsMax === 'frequently') {
    parts.push('guests ' + (r.guestsMax === 'frequently' ? 'often is fine' : r.guestsMax));
  }
  const c = Number(r.cleanlinessMin);
  if (r.cleanlinessMin != null && Number.isInteger(c) && c >= 1 && c <= 5) parts.push('tidy (' + c + '+ of 5)');
  if (r.sleep === 'early') parts.push('early bird');
  else if (r.sleep === 'night') parts.push('night owl');
  return parts.join(', ');
}

function leaseTermsText(v: unknown): string {
  const arr = Array.isArray(v) ? v : typeof v === 'string' && v ? [v] : [];
  return arr.filter((t: any) => typeof t === 'string' && t.trim()).map((t: string) => LEASE_TERM_LABELS[t] ?? t.replace(/_/g, ' ')).join(', ');
}

/** ", lease terms offered: ...; host's ideal renter: ..." appended to a listing line (empty when nothing is set). */
function listingGapsText(l: any): string {
  if (!l || typeof l !== 'object') return '';
  const out: string[] = [];
  const lt = leaseTermsText(l.lease_terms_offered);
  if (lt) out.push('lease terms offered: ' + lt);
  // Same rule as the host matchmaker: ideal-renter preferences are not used when the host lives in.
  if (l.host_lives_in !== true) {
    const ir = idealRenterPrefsText(l.ideal_renter_prefs);
    if (ir) out.push("host's ideal renter (lifestyle only): " + ir);
  }
  return out.length ? ', ' + out.join('; ') : '';
}

/** Parse a model reply as a JSON object: strips code fences, extracts the first balanced {...} (string-aware). Null if none. */
function parseModelJsonObject(raw: unknown): Record<string, any> | null {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, any>;
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let text = raw.trim();
  const fence = text.match(/\x60\x60\x60(?:json|JSON)?\s*([\s\S]*?)\x60\x60\x60/);
  if (fence && fence[1].trim()) text = fence[1].trim();
  else text = text.replace(/^\x60\x60\x60(?:json|JSON)?\s*/i, '').replace(/\x60\x60\x60\s*$/, '').trim();
  const tryObj = (s: string): Record<string, any> | null => {
    try { const v = JSON.parse(s); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; }
  };
  const whole = tryObj(text);
  if (whole) return whole;
  for (let start = text.indexOf('{'); start !== -1; start = text.indexOf('{', start + 1)) {
    let depth = 0, inStr = false, esc = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') { inStr = true; continue; }
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          const cand = text.slice(start, i + 1);
          const v = tryObj(cand) ?? tryObj(cand.replace(/,(\s*[}\]])/g, '$1'));
          if (v) return v;
          break;
        }
      }
    }
  }
  return null;
}
