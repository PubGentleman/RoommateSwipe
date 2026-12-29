import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { createAiClient, extractJsonObject } from '../_shared/ai.ts';
import { CORS_HEADERS, errorResponse, jsonResponse, verifyCronAuth } from '../_shared/pi-utils.ts';
import { isPiProfileCollectionActive } from '../_shared/piProfileConfig.ts';
import { ALLOWED_VIEWED_USER_TRAITS, checkPiProfileSummaryOutput } from '../_shared/piProfileFilter.ts';
import {
  buildGrokSummaryUserMessage,
  buildRulesBasedProfileData,
  buildRulesBasedSummary,
  PI_PROFILE_GROK_SYSTEM_PROMPT,
  renderPiProfileMarkdown,
} from '../_shared/piProfileBuilder.ts';

const EXPLICIT_PROFILE_COLS = [
  'budget_min','budget_max','budget_per_person_min','budget_per_person_max','budget_no_limit',
  'move_in_date','lease_duration','lease_flexible','room_type','looking_for',
  'preferred_neighborhoods','preferred_trains','desired_bedrooms','desired_bathrooms',
  'amenity_must_haves','cleanliness','noise_tolerance','sleep_schedule','pets','has_pets',
  'pet_kinds','pets_okay','smoking','guests','guest_policy','wfh','wfh_days',
  'home_during_day','work_hours','dealbreakers',
].join(',');

function nyHourNow(): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', hour12: false }).formatToParts(new Date());
  return Number(parts.find((p) => p.type === 'hour')?.value ?? -1);
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (!verifyCronAuth(req)) return errorResponse('Unauthorized', 401);

  let body: any = {};
  try { body = await req.json(); } catch { body = {}; }

  // Dual UTC cron (06:00 and 07:00 UTC) runs only at 2:00 AM America/New_York.
  if (body?.scheduled === true && body?.force !== true && nyHourNow() !== 2) {
    return jsonResponse({ ok: true, skipped: 'not_2am_et' });
  }

  const url = Deno.env.get('SUPABASE_URL') || '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!url || !serviceKey) return errorResponse('Server not configured', 500);
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  // 1. Always run retention purge (14d pending events, 180d inactive profiles) and clean expired ZIPs.
  const { data: purgeRes } = await admin.rpc('pi_profile_purge');
  const { data: expiredExports } = await admin.rpc('pi_profile_exports_to_clean');
  let cleanedExports = 0;
  if (Array.isArray(expiredExports) && expiredExports.length) {
    const paths = expiredExports.map((e: any) => e.object_path).filter(Boolean);
    if (paths.length) {
      await admin.storage.from('pi-profile-exports').remove(paths).catch(() => {});
      cleanedExports = paths.length;
    }
  }

  if (!isPiProfileCollectionActive()) {
    return jsonResponse({ ok: true, skipped: 'before_effective_date', purge: purgeRes, cleanedExports });
  }

  const ai = createAiClient();
  const maxUsers = Math.min(Math.max(Number(body?.limit ?? 15), 1), 25);
  let processed = 0;
  let llmUsedCount = 0;
  let zdrAbortedCount = 0;
  let failedCount = 0;

  for (let i = 0; i < maxUsers; i++) {
    const { data: claim, error: claimErr } = await admin.rpc('pi_profile_claim');
    if (claimErr || !claim) break;

    const userId = String(claim.user_id);
    const generation = Number(claim.generation);
    const leaseToken = String(claim.lease_token);
    const aiAllowed = claim.ai_summary_allowed === true;
    const events: Array<{ id: number; type: string; payload: Record<string, unknown>; created_at: string }> = Array.isArray(claim.events) ? claim.events : [];

    try {
      const [{ data: explicitProfile }, { data: explicitUserPrefs }, { data: savedSearches }] = await Promise.all([
        admin.from('profiles').select(EXPLICIT_PROFILE_COLS).eq('user_id', userId).maybeSingle(),
        admin.from('users').select('preferred_neighborhoods,amenity_preferences,nice_to_have_amenities').eq('id', userId).maybeSingle(),
        admin.from('saved_searches').select('filters').eq('user_id', userId).limit(20),
      ]);

      const listingIds = Array.from(new Set(events.map((e) => e.payload?.listing_id).filter((x): x is string => typeof x === 'string' && x.length > 0))).slice(0, 100);
      const targetUserIds = Array.from(new Set(events.map((e) => e.payload?.target_user_id).filter((x): x is string => typeof x === 'string' && x.length > 0))).slice(0, 100);

      const resolvedListings: Record<string, any> = {};
      if (listingIds.length) {
        const { data: lRows } = await admin.from('listings').select('id,neighborhood,borough,amenities,rent').in('id', listingIds);
        for (const row of lRows ?? []) resolvedListings[String(row.id)] = row;
      }

      // NEVER select gender, age, or protected traits of viewed/liked/passed people — lifestyle/logistics only.
      const resolvedViewedUsers: Record<string, any> = {};
      if (targetUserIds.length) {
        const { data: uRows } = await admin.from('profiles').select('user_id,' + ALLOWED_VIEWED_USER_TRAITS.join(',')).in('user_id', targetUserIds);
        for (const row of (uRows ?? []) as any[]) resolvedViewedUsers[String(row.user_id)] = row;
      }

      const { data: mergedData, piChatExcerpts } = buildRulesBasedProfileData({
        explicitProfile: explicitProfile as Record<string, unknown> | null,
        explicitUserPrefs,
        savedSearches: savedSearches ?? [],
        events,
        resolvedListings,
        resolvedViewedUsers,
        aiSummaryAllowed: aiAllowed,
      });

      let summary = buildRulesBasedSummary(mergedData);
      let modelUsed = 'rules-v1';
      let usedLlm = false;

      if (aiAllowed) {
        const userMsg = buildGrokSummaryUserMessage(mergedData, piChatExcerpts);
        const runGrok = async (extraReminder?: string) =>
          ai.complete({
            feature: 'pi-profile-rollup',
            tier: 'fast',
            reasoningEffort: 'none',
            requireZdrHeader: true,
            disableFallback: true,
            json: true,
            maxTokens: 300,
            system: extraReminder ? PI_PROFILE_GROK_SYSTEM_PROMPT + '\n' + extraReminder : PI_PROFILE_GROK_SYSTEM_PROMPT,
            messages: [{ role: 'user', content: userMsg }],
          });

        const first = await runGrok();
        if (first.failure === 'zdr_missing') {
          // HARD fail-closed: abort and discard immediately; never commit an unverified AI call.
          zdrAbortedCount++;
          await admin.rpc('pi_profile_fail', { p_user: userId, p_lease: leaseToken });
          continue;
        }

        let grokSummary: string | null = null;
        if (first.ok) {
          const obj = extractJsonObject(first.text) as { summary?: unknown } | null;
          const candidate = typeof obj?.summary === 'string' ? obj.summary.trim() : '';
          if (checkPiProfileSummaryOutput(candidate).ok) {
            grokSummary = candidate;
          } else {
            // Output filter rejected: one regeneration attempt with stricter reminder.
            const retry = await runGrok('STRICT REMINDER: Your previous output violated Fair Housing rules. Mention ONLY housing logistics, areas by name only, budget, amenities, and habits. Zero demographics or protected traits.');
            if (retry.failure === 'zdr_missing') {
              zdrAbortedCount++;
              await admin.rpc('pi_profile_fail', { p_user: userId, p_lease: leaseToken });
              continue;
            }
            if (retry.ok) {
              const obj2 = extractJsonObject(retry.text) as { summary?: unknown } | null;
              const cand2 = typeof obj2?.summary === 'string' ? obj2.summary.trim() : '';
              if (checkPiProfileSummaryOutput(cand2).ok) grokSummary = cand2;
            }
          }
        }

        if (grokSummary) {
          summary = grokSummary;
          modelUsed = first.model || 'grok-4.3';
          usedLlm = true;
          llmUsedCount++;
        }
      }

      const updatedAtIso = new Date().toISOString();
      const documentMd = renderPiProfileMarkdown(summary, mergedData, { updatedAtIso, modelUsed, aiSummaryUsed: usedLlm });
      const inputHash = await sha256Hex(JSON.stringify({ mergedData, usedLlm }));
      const eventIds = events.map((e) => e.id);

      const { error: commitErr } = await admin.rpc('pi_profile_commit', {
        p_user: userId,
        p_generation: generation,
        p_lease: leaseToken,
        p_event_ids: eventIds,
        p_summary: summary,
        p_data: mergedData,
        p_sources: { events_processed: eventIds.length, ai_summary_allowed: aiAllowed },
        p_document_md: documentMd,
        p_model: modelUsed,
        p_input_hash: inputHash,
        p_used_llm: usedLlm,
      });
      if (commitErr) throw commitErr;
      processed++;
    } catch (err: any) {
      failedCount++;
      console.error(JSON.stringify({ piProfileRollup: true, ok: false, code: err?.code ?? 'worker_error' }));
      try { await admin.rpc('pi_profile_fail', { p_user: userId, p_lease: leaseToken }); } catch { /* best effort */ }
    }
  }

  // Never log profile content — counts only.
  console.info(JSON.stringify({ piProfileRollup: true, processed, llmUsedCount, zdrAbortedCount, failedCount, cleanedExports }));
  return jsonResponse({ ok: true, processed, llmUsedCount, zdrAbortedCount, failedCount, cleanedExports, purge: purgeRes });
});
