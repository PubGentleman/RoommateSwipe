import { HAIKU_MODEL } from '../_shared/models.ts';
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  sanitizeValue, CORS_HEADERS, errorResponse, jsonResponse,
  PI_PARSE_PERSONA, logPiPayload,
} from '../_shared/pi-utils.ts';
import { scrubFreeText, filterHardNos, mentionsProtectedCharacteristic } from '../_shared/matching/index.ts';

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY')!;
import { renterPiDailyLimit } from '../_shared/pricing.ts';
import { gateRenterFeature } from '../_shared/renterPaywallServer.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.replace('Bearer ', '');
    const { data: { user } } = await supabase.auth.getUser(token);
    if (!user) return errorResponse('Unauthorized', 401);
    // Paid renter plans (RENTER_PAYWALL_ENABLED, server switch app_config.renter_paywall_enabled; OFF = no-op).
    const renterGate = await gateRenterFeature(supabase, user.id, 'pi', CORS_HEADERS);
    if (renterGate.blocked) return renterGate.blocked;

    const body = await req.json();
    const text = body.text;
    if (!text || typeof text !== 'string' || text.trim().length < 10) {
      return errorResponse('Text must be at least 10 characters', 400);
    }

    const trimmedText = text.length > 500 ? text.substring(0, 500) : text;
    // R7: drop sentences that mention a protected characteristic before the model sees them.
    const sanitizedText = sanitizeValue(scrubFreeText(trimmedText, 500) ?? '');
    if (!sanitizedText.trim()) {
      return errorResponse('Please describe habits and the home (schedules, cleaning, guests, noise) rather than who someone is.', 422);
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
      .eq('feature', 'parse_preferences')
      .gte('created_at', `${today}T00:00:00Z`);

    if ((count ?? 0) >= dailyLimit) {
      return errorResponse('Daily Pi limit reached.', 429);
    }

    const prompt = `The user wrote this about their ideal roommate/living situation:

"${sanitizedText}"

Extract structured preferences from this free text. Be thorough but only extract what's actually implied or stated. For each field, use null if the text doesn't give any signal.

Respond with ONLY this JSON:
{
  "vibe": "one-word or short phrase capturing the overall energy (e.g., 'chill', 'social-but-respectful', 'studious-and-quiet', 'active-and-outgoing')",
  "schedule_hints": ["any time-related preferences, e.g., 'early riser', 'works nights', '9-5 schedule'"],
  "social_style": "introvert/extrovert/ambivert/null based on signals",
  "hard_nos": ["absolute dealbreakers mentioned, e.g., 'no smoking', 'no parties', 'no pets'"],
  "soft_preferences": ["nice-to-haves that aren't dealbreakers, e.g., 'prefers someone who cooks', 'likes movie nights'"],
  "personality_signals": ["inferred personality traits, e.g., 'organized', 'creative', 'easy-going'"],
  "cleanliness_hints": "any cleanliness-related signals (e.g., 'neat freak', 'clean but not obsessive', null)",
  "noise_hints": "noise preference signals (e.g., 'needs quiet for work', 'doesn't mind noise', null)",
  "guest_hints": "guest policy signals (e.g., 'loves hosting', 'prefers no overnight guests', null)",
  "budget_hints": "any budget signals (e.g., 'looking to save money', 'willing to pay more for quality', null)",
  "location_hints": ["any location preferences mentioned, e.g., 'near the L train', 'wants to be in Brooklyn'"]
}`;

    logPiPayload('parse_preferences', prompt);
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: HAIKU_MODEL,
        max_tokens: 768,
        system: PI_PARSE_PERSONA,
        messages: [{ role: 'user', content: prompt }],
      }),
    });

    if (!response.ok) {
      console.error('Claude API error:', response.status, await response.text());
      return errorResponse('AI analysis temporarily unavailable', 503);
    }

    const claudeData = await response.json();
    const rawText = claudeData.content?.[0]?.text ?? '';
    const tokensUsed = (claudeData.usage?.input_tokens ?? 0) + (claudeData.usage?.output_tokens ?? 0);

    let parsed: any = null;
    try {
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (jsonMatch) parsed = JSON.parse(jsonMatch[0]);
    } catch {}

    if (!parsed) {
      return errorResponse('Could not parse preferences from text', 500);
    }

    const cleanParsed = {
      vibe: typeof parsed.vibe === 'string' && !mentionsProtectedCharacteristic(parsed.vibe) ? parsed.vibe : null,
      schedule_hints: filterHardNos(parsed.schedule_hints),
      social_style: typeof parsed.social_style === 'string' && !mentionsProtectedCharacteristic(parsed.social_style) ? parsed.social_style : null,
      // R7 post-parse filter: never store protected-class content as hard_nos or soft prefs.
      hard_nos: filterHardNos(parsed.hard_nos),
      soft_preferences: filterHardNos(parsed.soft_preferences),
      personality_signals: filterHardNos(parsed.personality_signals),
      cleanliness_hints: typeof parsed.cleanliness_hints === 'string' && !mentionsProtectedCharacteristic(parsed.cleanliness_hints) ? parsed.cleanliness_hints : null,
      noise_hints: typeof parsed.noise_hints === 'string' && !mentionsProtectedCharacteristic(parsed.noise_hints) ? parsed.noise_hints : null,
      guest_hints: typeof parsed.guest_hints === 'string' && !mentionsProtectedCharacteristic(parsed.guest_hints) ? parsed.guest_hints : null,
      budget_hints: typeof parsed.budget_hints === 'string' && !mentionsProtectedCharacteristic(parsed.budget_hints) ? parsed.budget_hints : null,
      location_hints: filterHardNos(parsed.location_hints),
    };

    await Promise.all([
      supabase
        .from('profiles')
        .update({
          ideal_roommate_text: trimmedText,
          pi_parsed_preferences: cleanParsed,
        })
        .eq('user_id', user.id),
      supabase.from('pi_usage_log').insert({
        user_id: user.id,
        feature: 'parse_preferences',
        tokens_used: tokensUsed,
        model_used: HAIKU_MODEL,
      }),
    ]);

    return jsonResponse(cleanParsed);
  } catch (err: any) {
    console.error('pi-parse-preferences error:', err);
    return errorResponse('Preference parsing failed', 500);
  }
});


