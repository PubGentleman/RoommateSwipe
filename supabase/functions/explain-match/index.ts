import { HAIKU_MODEL } from '../_shared/models.ts';
/**
 * explain-match — Layer 3 "why you match".
 *
 * 1. The deterministic scorer (_shared/matching) produces 2–3 reasons from
 *    allow-listed lifestyle categories only.
 * 2. Optionally, the model rewrites those bullets for tone. It receives ONLY the
 *    bullets — no profile rows, names, ids, age, birthday, zodiac, gender,
 *    occupation or bios — and acceptPolish() rejects any rewrite that adds a
 *    number, proper noun, protected characteristic, or changes the line count.
 * 3. The conversation starter is built from the same reasons (no model input).
 * Previously this function sent full names, occupation and bios to the model and
 * asked for "occupation compatibility" (Legal R4/R5).
 */
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  fromDbRow, scoreMatch, whyYouMatch, buildPolishPrompt, acceptPolish, FAIR_HOUSING_PROMPT_RULE,
  type WhyYouMatch,
} from '../_shared/matching/index.ts'
import { logPiPayload } from '../_shared/pi-utils.ts'
import { eitherRestricted } from '../_shared/restricted.ts';
import { gateRenterFeature } from '../_shared/renterPaywallServer.ts';

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY') || ''

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

export function buildExplanation(why: WhyYouMatch, score: number, lines?: string[]) {
  const reasons = lines ?? [...why.reasons, ...(why.concern ? [`Consider: ${why.concern}`] : [])]
  const top = reasons.filter((r) => !r.startsWith('Consider:'))
  const concerns = reasons.filter((r) => r.startsWith('Consider:')).map((r) => r.replace(/^Consider:\s*/, ''))
  const headline = score >= 75
    ? 'This looks like a strong match on the things that matter day to day.'
    : score >= 55
      ? 'You have some good overlap in how you like to live — worth a chat.'
      : 'You differ on a few things, but it could still work if you\u2019re both flexible.'
  const starter = why.reasons[0]
    ? `Hi! Rhome says we match on this: "${why.reasons[0]}". Want to compare notes on what you're looking for?`
    : "Hi! I saw we're both looking for a place — want to compare notes?"
  return {
    headline,
    compatibilityScore: Math.round(score),
    topReasons: top.slice(0, 3),
    concerns: concerns.slice(0, 1),
    conversationStarter: starter,
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )

    const authHeader = req.headers.get('Authorization') || ''
    const token = authHeader.replace('Bearer ', '')
    const { data: { user } } = await supabase.auth.getUser(token)
    if (!user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Paid renter plans (RENTER_PAYWALL_ENABLED, server switch app_config.renter_paywall_enabled; OFF = no-op).
    const renterGate = await gateRenterFeature(supabase, user.id, 'pi', corsHeaders);
    if (renterGate.blocked) return renterGate.blocked;

    const body = await req.json()
    const targetProfileId = body.matchedProfileId || body.targetProfileId
    // Paused (restricted) accounts neither get, nor can be the subject of, an explanation (residual 3).
    if (targetProfileId && await eitherRestricted(supabase, user.id, targetProfileId)) {
      return new Response(JSON.stringify({ error: 'This person is not available.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }
    if (!targetProfileId) {
      return new Response(JSON.stringify({ error: 'Missing matchedProfileId' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }
    const requesterId = user.id

    const { data: cached } = await supabase
      .from('match_explanations')
      .select('*')
      .eq('requester_id', requesterId)
      .eq('target_profile_id', targetProfileId)
      .single()
    if (cached && cached.model_version === 'smart-v1') {
      return new Response(JSON.stringify({
        headline: cached.explanation,
        compatibilityScore: cached.compatibility_score,
        topReasons: cached.top_reasons,
        concerns: cached.concerns,
        conversationStarter: cached.conversation_starter || '',
        id: cached.id,
      }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    const [requesterResult, targetResult] = await Promise.all([
      supabase.from('profiles').select('*').eq('user_id', requesterId).single(),
      supabase.from('profiles').select('*').eq('user_id', targetProfileId).single(),
    ])
    const myProfile = requesterResult.data
    const theirProfile = targetResult.data
    if (!myProfile || !theirProfile) {
      return new Response(JSON.stringify({ error: 'Profiles not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const match = scoreMatch(fromDbRow({ id: requesterId }, myProfile), fromDbRow({ id: targetProfileId }, theirProfile))
    const why = whyYouMatch(match)
    let lines: string[] | undefined

    if (ANTHROPIC_API_KEY && !match.dealbreaker) {
      try {
        const prompt = buildPolishPrompt(why)
        logPiPayload('explain_match_polish', prompt)
        const response = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'x-api-key': ANTHROPIC_API_KEY,
            'anthropic-version': '2023-06-01',
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            model: HAIKU_MODEL,
            max_tokens: 300,
            system: `You polish short UI copy for a roommate app. ${FAIR_HOUSING_PROMPT_RULE}`,
            messages: [{ role: 'user', content: prompt }],
          }),
        })
        if (response.ok) {
          const ai = await response.json()
          const text = ai.content?.[0]?.type === 'text' ? ai.content[0].text : null
          const jsonMatch = text?.match(/\{[\s\S]*\}/)
          if (jsonMatch) lines = acceptPolish(why, JSON.parse(jsonMatch[0]))
        }
      } catch {
        // fall back to deterministic lines
      }
    }

    const result: any = buildExplanation(why, match.score, lines)

    try {
      const { data: saved } = await supabase
        .from('match_explanations')
        .upsert({
          requester_id: requesterId,
          target_profile_id: targetProfileId,
          explanation: result.headline,
          compatibility_score: result.compatibilityScore,
          top_reasons: result.topReasons,
          concerns: result.concerns,
          conversation_starter: result.conversationStarter,
          model_version: 'smart-v1',
        }, { onConflict: 'requester_id,target_profile_id' })
        .select()
        .single()
      if (saved) result.id = saved.id
    } catch {
      // cache save failed — not critical
    }

    return new Response(JSON.stringify(result), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  } catch {
    return new Response(JSON.stringify({
      headline: 'These profiles have some overlap worth exploring.',
      compatibilityScore: 50,
      topReasons: ['Both actively looking for a roommate'],
      concerns: [],
      conversationStarter: "Hi! I saw we're both looking for a place — want to compare notes?",
    }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  }
})
