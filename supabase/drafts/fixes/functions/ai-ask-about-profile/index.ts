import { HAIKU_MODEL } from '../_shared/models.ts';
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import Anthropic from 'https://esm.sh/@anthropic-ai/sdk@0.24.0';
import { eitherRestricted } from '../_shared/restricted.ts';
import { gateRenterFeature } from '../_shared/renterPaywallServer.ts';
import { scrubFreeText } from '../_shared/matching/pi.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};

function generateFallbackAnswer(
  question: string,
  myProfile: any,
  targetProfile: any,
  matchScore: any
): string {
  const name = targetProfile?.first_name || 'this person';
  const q = question.toLowerCase();
  const score = matchScore?.overall_score;

  if (q.includes('compatible') || q.includes('match') || q.includes('good fit')) {
    const parts: string[] = [];
    if (score) parts.push(`Your compatibility score with ${name} is ${score}%.`);
    if (myProfile?.budget_min && targetProfile?.budget_min) {
      const budgetOverlap = myProfile.budget_max >= targetProfile.budget_min && targetProfile.budget_max >= myProfile.budget_min;
      parts.push(budgetOverlap
        ? `Your budgets overlap ($${myProfile.budget_min}-$${myProfile.budget_max} vs $${targetProfile.budget_min}-$${targetProfile.budget_max}).`
        : `Your budgets don't overlap well ($${myProfile.budget_min}-$${myProfile.budget_max} vs $${targetProfile.budget_min}-$${targetProfile.budget_max}).`);
    }
    if (myProfile?.sleep_schedule && targetProfile?.sleep_schedule) {
      parts.push(myProfile.sleep_schedule === targetProfile.sleep_schedule
        ? `You both have ${myProfile.sleep_schedule} sleep schedules.`
        : `Sleep schedules differ: you're ${myProfile.sleep_schedule}, ${name} is ${targetProfile.sleep_schedule}.`);
    }
    return parts.join(' ') || `Based on available data, ${name} could be a match worth exploring.`;
  }

  if (q.includes('red flag') || q.includes('concern') || q.includes('worry') || q.includes('dealbreaker')) {
    const concerns: string[] = [];
    if (myProfile?.cleanliness_level && targetProfile?.cleanliness_level) {
      const diff = Math.abs(myProfile.cleanliness_level - targetProfile.cleanliness_level);
      if (diff >= 2) concerns.push(`cleanliness expectations differ (you: ${myProfile.cleanliness_level}/5, ${name}: ${targetProfile.cleanliness_level}/5)`);
    }
    if (myProfile?.noise_level && targetProfile?.noise_level) {
      const diff = Math.abs(myProfile.noise_level - targetProfile.noise_level);
      if (diff >= 2) concerns.push(`noise preferences differ (you: ${myProfile.noise_level}/5, ${name}: ${targetProfile.noise_level}/5)`);
    }
    if (myProfile?.smoking_preference && targetProfile?.smoking_preference && myProfile.smoking_preference !== targetProfile.smoking_preference) {
      concerns.push(`smoking preferences differ (you: ${myProfile.smoking_preference}, ${name}: ${targetProfile.smoking_preference})`);
    }
    return concerns.length > 0
      ? `Potential concerns: ${concerns.join('; ')}.`
      : `No obvious red flags based on ${name}'s profile data. Their cleanliness is ${targetProfile?.cleanliness_level || '?'}/5 and noise level is ${targetProfile?.noise_level || '?'}/5.`;
  }

  if (q.includes('schedule') || q.includes('sleep') || q.includes('routine')) {
    return `${name}'s sleep schedule is ${targetProfile?.sleep_schedule || 'not specified'}, work style is ${targetProfile?.work_style || 'not specified'}. ${myProfile?.sleep_schedule === targetProfile?.sleep_schedule ? 'You share similar schedules.' : 'Your schedules differ, which is worth discussing.'}`;
  }

  if (q.includes('common') || q.includes('share') || q.includes('similar')) {
    const shared: string[] = [];
    if (myProfile?.sleep_schedule === targetProfile?.sleep_schedule) shared.push(`${myProfile.sleep_schedule} sleep schedules`);
    if (myProfile?.work_style === targetProfile?.work_style) shared.push(`${myProfile.work_style} work styles`);
    if (myProfile?.guest_preference === targetProfile?.guest_preference) shared.push(`similar guest preferences`);
    if (myProfile?.pet_preference === targetProfile?.pet_preference) shared.push(`same pet preferences`);
    return shared.length > 0
      ? `You and ${name} share: ${shared.join(', ')}.`
      : `Based on profiles, you and ${name} have different preferences in most categories, but that's not necessarily a dealbreaker.`;
  }

  if (q.includes('message') || q.includes('say') || q.includes('start') || q.includes('draft')) {
    const topics: string[] = [];
    if (targetProfile?.neighborhoods?.length) topics.push(`the ${targetProfile.neighborhoods[0]} area`);
    return `Try opening with something specific about ${topics.length > 0 ? topics[0] : `${name}'s profile`}. People respond better to personalized messages than generic greetings.`;
  }

  if (q.includes('budget') || q.includes('price') || q.includes('rent') || q.includes('afford')) {
    return `${name}'s budget range is $${targetProfile?.budget_min || '?'}-$${targetProfile?.budget_max || '?'}/mo. ${myProfile?.budget_min ? `Yours is $${myProfile.budget_min}-$${myProfile.budget_max}/mo.` : ''}`;
  }

  const details: string[] = [];
  if (targetProfile?.sleep_schedule) details.push(`${targetProfile.sleep_schedule} schedule`);
  if (targetProfile?.cleanliness_level) details.push(`cleanliness ${targetProfile.cleanliness_level}/5`);
  if (targetProfile?.budget_min) details.push(`budget $${targetProfile.budget_min}-$${targetProfile.budget_max}`);
  if (score) details.push(`${score}% compatible with you`);
  return `Here's what I know about ${name}: ${details.join(', ') || 'limited profile data available'}. Try asking something more specific for a better answer.`;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing authorization header' }), {
        status: 401, headers: corsHeaders,
      });
    }

    const { data: { user } } = await supabase.auth.getUser(authHeader.replace('Bearer ', ''));
    if (!user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401, headers: corsHeaders,
      });
    }

    // Paid renter plans (RENTER_PAYWALL_ENABLED, server switch app_config.renter_paywall_enabled; OFF = no-op).
    const renterGate = await gateRenterFeature(supabase, user.id, 'pi', corsHeaders);
    if (renterGate.blocked) return renterGate.blocked;

    const { targetProfileId, userMessage, conversationHistory, entryPoint } = await req.json();

    if (!targetProfileId || !userMessage) {
      return new Response(JSON.stringify({ error: 'Missing targetProfileId or userMessage' }), {
        status: 400, headers: corsHeaders,
      });
    }

    // Paused (restricted) accounts neither ask about, nor can be asked about (residual 3).
    if (await eitherRestricted(supabase, user.id, targetProfileId)) {
      return new Response(JSON.stringify({ error: 'This person is not available.' }), { status: 403, headers: corsHeaders });
    }

    // Dec 24 2026 (cleanup 1224f): select only real profiles columns. Legal: never put the other person's
    // age, birthday, occupation, what_i_do, gender or zodiac in the prompt, so none of those are read.
    const PROFILE_FIELDS = `
          user_id, sleep_schedule, cleanliness, noise_tolerance, guests, guest_policy, work_location,
          smoking, pets, dealbreakers, budget_min, budget_max, preferred_neighborhoods, move_in_date,
          instagram_verified, profile_note
        `;
    const [{ data: myProfileRow }, { data: targetProfileRow }, { data: nameRows }] = await Promise.all([
      supabase
        .from('profiles')
        .select(PROFILE_FIELDS)
        .eq('user_id', user.id)
        .maybeSingle(),
      supabase
        .from('profiles')
        .select(PROFILE_FIELDS)
        .eq('user_id', targetProfileId)
        .maybeSingle(),
      // First names only, for natural wording.
      supabase
        .from('users')
        .select('id, first_name')
        .in('id', [user.id, targetProfileId]),
    ]);
    const firstNameOf = (id: string) => (nameRows || []).find((u: any) => u.id === id)?.first_name || null;
    const normalizeProfile = (p: any, id: string) => p ? {
      ...p,
      first_name: firstNameOf(id),
      cleanliness_level: p.cleanliness,
      noise_level: p.noise_tolerance,
      guest_preference: p.guests ?? p.guest_policy,
      work_style: p.work_location,
      smoking_preference: p.smoking === true ? 'smokes' : p.smoking === false ? 'does not smoke' : null,
      pet_preference: p.pets,
      neighborhoods: p.preferred_neighborhoods,
      // profile_note is public ("In their own words" on roommate cards); scrub contact details / protected-class sentences like other Pi functions.
      profile_note: scrubFreeText(p.profile_note) ?? null,
    } : null;
    const myProfile = normalizeProfile(myProfileRow, user.id);
    const targetProfile = normalizeProfile(targetProfileRow, targetProfileId);

    const { data: aiMemory } = await supabase
      .from('user_ai_memory')
      .select('memory_notes')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(10);

    // match_scores columns: user_id, target_id, score, breakdown (no overall_score / explanation).
    const { data: matchScoreRow } = await supabase
      .from('match_scores')
      .select('score, breakdown')
      .eq('user_id', user.id)
      .eq('target_id', targetProfileId)
      .maybeSingle();
    const matchScore = matchScoreRow ? { overall_score: matchScoreRow.score, category_scores: matchScoreRow.breakdown } : null;

    let recentMessages = '';
    if (entryPoint === 'chat_screen') {
      // conversations is a view over matches (match_id = matches.id, status 'matched'); messages link by match_id.
      // Only the matched conversation where BOTH the caller and the target are participants.
      const { data: conversation } = await supabase
        .from('conversations')
        .select('match_id')
        .or(
          `and(user_id_1.eq.${user.id},user_id_2.eq.${targetProfileId}),and(user_id_1.eq.${targetProfileId},user_id_2.eq.${user.id}) `
        )
        .limit(1)
        .maybeSingle();

      if (conversation?.match_id) {
        const { data: messages } = await supabase
          .from('messages')
          .select('sender_id, content, created_at')
          .eq('match_id', conversation.match_id)
          .in('sender_id', [user.id, targetProfileId])
          .is('deleted_at', null)
          .order('created_at', { ascending: false })
          .limit(10);

        if (messages && messages.length > 0) {
          recentMessages = messages
            .reverse()
            .map(m => `${m.sender_id === user.id ? myProfile?.first_name : targetProfile?.first_name}: ${m.content}`)
            .join('\n');
        }
      }
    }

    const compatibilityContext = matchScore
      ? `Compatibility score: ${matchScore.overall_score}%${matchScore.category_scores ? `. Breakdown: ${JSON.stringify(matchScore.category_scores)}` : ''}`
      : 'Compatibility score: not yet calculated';

    const myProfileSummary = myProfile ? `
USER'S OWN PROFILE (${myProfile.first_name}):
- Budget: $${myProfile.budget_min}-$${myProfile.budget_max}/mo
- Sleep: ${myProfile.sleep_schedule}, Cleanliness: ${myProfile.cleanliness_level}/5
- Noise: ${myProfile.noise_level}/5, Guests: ${myProfile.guest_preference}
- Work style: ${myProfile.work_style}
- Smoking: ${myProfile.smoking_preference}, Pets: ${myProfile.pet_preference}
- Dealbreakers: ${myProfile.dealbreakers?.join(', ') || 'none'}
- Neighborhoods: ${myProfile.neighborhoods?.join(', ') || 'flexible'}
- Move-in: ${myProfile.move_in_date || 'flexible'}
`.trim() : '';

    const targetProfileSummary = targetProfile ? `
PROFILE BEING ASKED ABOUT (${targetProfile.first_name}):
- Budget: $${targetProfile.budget_min}-$${targetProfile.budget_max}/mo
- Sleep: ${targetProfile.sleep_schedule}, Cleanliness: ${targetProfile.cleanliness_level}/5
- Noise: ${targetProfile.noise_level}/5, Guests: ${targetProfile.guest_preference}
- Work style: ${targetProfile.work_style}
- Smoking: ${targetProfile.smoking_preference}, Pets: ${targetProfile.pet_preference}
- Neighborhoods: ${targetProfile.neighborhoods?.join(', ') || 'flexible'}
- Move-in: ${targetProfile.move_in_date || 'flexible'}
- Instagram verified: ${targetProfile.instagram_verified ? 'yes' : 'no'}${targetProfile.profile_note ? `\n- In their own words: "${targetProfile.profile_note}"` : ''}`.trim() : '';

    // user_ai_memory.memory_notes is text[] (prod has no memory_text column); same convention as ai-assistant / generate-daily-question.
    const memoryContext = aiMemory?.flatMap(m => m.memory_notes ?? []).join('\n') || '';

    const entryPointContext: Record<string, string> = {
      swipe_card: `The user is currently viewing ${targetProfile?.first_name}'s profile on the swipe screen and hasn't decided whether to like or pass yet.`,
      match_screen: `The user has just matched with ${targetProfile?.first_name} and is deciding whether to send the first message.`,
      chat_screen: `The user is currently in an active conversation with ${targetProfile?.first_name}.${recentMessages ? `\n\nRecent messages:\n${recentMessages}` : ''}`,
    };

    const systemPrompt = `You are Pi, a smart roommate matching assistant. A user is asking you about a specific person they're considering as a roommate.

${entryPointContext[entryPoint] || ''}

${myProfileSummary}

${targetProfileSummary}

${compatibilityContext}

What you know about the user from memory:
${memoryContext}

YOUR ROLE:
- Answer questions about compatibility honestly — including concerns, not just positives
- Help the user think through whether this could be a good match
- Suggest specific questions they could ask the person directly
- If in chat context, help draft messages or navigate awkward topics
- Be conversational and direct — not a formal report
- Never reveal exact private data (handle, phone, specific address) that should stay private
- Keep responses concise — 2-4 sentences unless a longer answer is genuinely needed
- Use the person's first name naturally (${targetProfile?.first_name})
- If the profile has an "In their own words" note, treat it as the most authentic source of information about this person — they wrote it themselves to describe how they actually live. Reference it directly when answering questions about their habits or vibe.
- Distinguish between structured profile data (what they answered in the questionnaire) and their personal note (what they chose to say in their own voice). The note often has nuance the questionnaire misses.

Do NOT be a yes-machine. If there's a real compatibility concern based on the data, say so clearly.`;

    const messages: { role: 'user' | 'assistant'; content: string }[] = [
      ...(conversationHistory || []),
      { role: 'user', content: userMessage },
    ];

    let reply: string;

    try {
      const anthropic = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY')! });
      const response = await anthropic.messages.create({
        model: HAIKU_MODEL,
        max_tokens: 500,
        system: systemPrompt,
        messages,
      });

      reply = response.content[0].type === 'text' ? response.content[0].text : '';
    } catch (aiError) {
      console.error('Claude API error, using fallback:', aiError);
      reply = generateFallbackAnswer(userMessage, myProfile, targetProfile, matchScore);
    }

    if (!reply) {
      reply = generateFallbackAnswer(userMessage, myProfile, targetProfile, matchScore);
    }

    return new Response(JSON.stringify({
      reply,
      targetName: targetProfile?.first_name,
      compatibilityScore: matchScore?.overall_score || null,
    }), { headers: corsHeaders });

  } catch (error) {
    console.error('ai-ask-about-profile error:', error);

    const fallback = 'I can still help based on the profile data available. Try asking about compatibility, budget, schedule, or what you have in common.';

    return new Response(JSON.stringify({
      reply: fallback,
      targetName: null,
      compatibilityScore: null,
    }), { headers: corsHeaders });
  }
});
