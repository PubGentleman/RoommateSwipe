/**
 * livein-host-score: "You & the host" (renter side) and "You & them" (host side) for live-in listings, plus learning signals from
 * live-in reactions (Errol, Dec 14-15 2026). Scores use the shared roommate algorithm (../_shared/matching scoreMatch via
 * ../_shared/liveInHost.ts) with the VIEWER's sliders x learned model, exactly like the roommate deck. Only score bands and the
 * "why you match" lines leave this function: never the other person's raw answers, never anyone's gender.
 *
 * POST body (signed-in user's JWT):
 *   { action: 'renter_scores', listing_ids: string[] }            -> { scores: { [listing_id]: HouseholdScorePayload | null } }
 *   { action: 'host_scores', pairs: [{ listing_id, renter_id }] }  -> { scores: { ["listing_id:renter_id"]: payload | null } }
 *   { action: 'signal', event, listing_id?, card_id?, breakdown_viewed? } -> { recorded: boolean, reason?: string }
 *
 * Off unless LIVE_IN_HOST_MATCHING_ENABLED (shared constant or function env). Deploy only after draft 192 is applied.
 */
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { fromDbRow, sliderMultipliers, combineMultipliers, learnPreferenceModel, MATCHING_MODEL_VERSION, type PreferenceModel } from '../_shared/matching/index.ts';
import { LIVE_IN_HOST_MATCHING_ENABLED, GENDER_PREFERENCES_ENABLED } from '../_shared/featureFlags.ts';
import { restrictedIdSet } from '../_shared/restricted.ts';
import {
  liveInServerEnabled, isLiveInHostListing, hostAnsweredAboutYou, scoreHouseholdMembers, householdPayload, householdGenderOk,
  liveInSignalType, householdFeatureVector, LIVE_IN_EVENTS, type LiveInEvent, type HouseholdScorePayload,
} from '../_shared/liveInHost.ts';

// Dec 22 2026 preview test (Errol approved): live-in scoring on for THIS function only. Edge secrets are project-wide, so no
// secret was set. Rollback: redeploy the v1 source (backup /workspace/flaglivein1222/livein-fn-v1-backup).
const ENABLED = true || liveInServerEnabled(LIVE_IN_HOST_MATCHING_ENABLED, (globalThis as any).Deno?.env?.get('LIVE_IN_HOST_MATCHING_ENABLED'));
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// Gender columns are read ONLY for the roommate pair rule (householdGenderOk) and are never returned or scored.
const USER_COLS = 'id, role, host_type, city, gender, account_restricted, is_deleted';
const LISTING_COLS = 'id, host_id, host_lives_in, room_type, listing_type, is_active, is_paused, is_rented, is_archived';

type Person = { user: any; profile: any };

async function loadPeople(db: any, ids: string[]): Promise<Map<string, Person>> {
  const out = new Map<string, Person>();
  const uniq = [...new Set(ids)].filter((x) => UUID.test(x));
  if (!uniq.length) return out;
  const [{ data: users }, { data: profiles }] = await Promise.all([
    db.from('users').select(USER_COLS).in('id', uniq),
    db.from('profiles').select('*').in('user_id', uniq),
  ]);
  const pById = new Map<string, any>((profiles ?? []).map((p: any) => [p.user_id, p]));
  for (const u of users ?? []) {
    if (u.is_deleted || u.account_restricted) continue;
    out.set(u.id, { user: u, profile: pById.get(u.id) ?? null });
  }
  return out;
}

/** The viewer's own weighting: their match-priority sliders x their learned model (same as the roommate deck). */
async function viewerMultipliers(db: any, userId: string) {
  const [{ data: wp }, { data: model }] = await Promise.all([
    db.from('match_weight_profiles').select('*').eq('user_id', userId).maybeSingle(),
    db.from('match_preference_models').select('adjustments, signal_count, model_version').eq('user_id', userId).maybeSingle(),
  ]);
  const m: PreferenceModel | null = model ? { adjustments: model.adjustments, signalCount: model.signal_count ?? 0, version: model.model_version ?? MATCHING_MODEL_VERSION } : null;
  return combineMultipliers(sliderMultipliers(wp as any), m);
}

const genderSide = (p: Person) => ({ gender: p.user?.gender, household_gender_preference: p.profile?.household_gender_preference, gender_filter_opt_in: p.profile?.gender_filter_opt_in });

/** The score shown to the viewer, or null (host has not answered About you, the roommate gender rule, or too few shared answers). */
function pairScore(host: Person, renter: Person, viewerIsHost: boolean, mult: any): HouseholdScorePayload | null {
  if (!hostAnsweredAboutYou(host.profile)) return null;
  if (!householdGenderOk(genderSide(host), genderSide(renter), GENDER_PREFERENCES_ENABLED)) return null;
  const viewer = viewerIsHost ? host : renter;
  const other = viewerIsHost ? renter : host;
  const result = scoreHouseholdMembers(fromDbRow(viewer.user, viewer.profile), [{ kind: 'host', profile: fromDbRow(other.user, other.profile) }], mult);
  return result ? householdPayload(result) : null;
}

function eligibleListing(l: any, host: Person | undefined): boolean {
  return !!l && !!host && l.is_archived !== true && isLiveInHostListing({ ...l, host_type: host.user?.host_type });
}

/** Same as services/matchLearningService.refreshPreferenceModel, run with the service role after a live-in signal. */
async function refreshModel(db: any, userId: string, priority: any) {
  const { data } = await db.from('match_learning_signals').select('target_user_id, signal_type, features, created_at')
    .eq('user_id', userId).order('created_at', { ascending: false }).limit(300);
  const model = learnPreferenceModel((data ?? []) as any, priority);
  await db.from('match_preference_models').upsert({
    user_id: userId, adjustments: model.adjustments, signal_count: model.signalCount, model_version: model.version, updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' });
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (!ENABLED) return json({ disabled: true, scores: {} });
  try {
    const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
    if (!token) return json({ error: 'Missing authorization' }, 401);
    const url = Deno.env.get('SUPABASE_URL')!;
    const auth = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!);
    const { data: { user }, error: authErr } = await auth.auth.getUser(token);
    if (authErr || !user) return json({ error: 'Invalid or expired token' }, 401);
    const me = user.id;
    const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    if ((await restrictedIdSet(db, [me])).has(me)) return json({ scores: {}, reason: 'restricted' });
    const body = await req.json().catch(() => ({}));

    if (body.action === 'renter_scores') {
      const ids: string[] = (Array.isArray(body.listing_ids) ? body.listing_ids : []).filter((x: unknown) => typeof x === 'string' && UUID.test(x)).slice(0, 60);
      const scores: Record<string, HouseholdScorePayload | null> = {};
      if (!ids.length) return json({ scores });
      const { data: listings } = await db.from('listings').select(LISTING_COLS).in('id', ids);
      const hostIds = (listings ?? []).map((l: any) => l.host_id).filter((h: string) => h && h !== me);
      const people = await loadPeople(db, [me, ...hostIds]);
      const viewer = people.get(me);
      const mult = viewer ? await viewerMultipliers(db, me) : undefined;
      for (const l of listings ?? []) {
        const host = people.get(l.host_id);
        scores[l.id] = viewer && l.host_id !== me && eligibleListing(l, host) ? pairScore(host!, viewer, false, mult) : null;
      }
      return json({ scores });
    }

    if (body.action === 'host_scores') {
      const pairs: Array<{ listing_id: string; renter_id: string }> = (Array.isArray(body.pairs) ? body.pairs : [])
        .filter((p: any) => p && UUID.test(String(p.listing_id)) && UUID.test(String(p.renter_id))).slice(0, 100);
      const scores: Record<string, HouseholdScorePayload | null> = {};
      if (!pairs.length) return json({ scores });
      const { data: listings } = await db.from('listings').select(LISTING_COLS).in('id', [...new Set(pairs.map((p) => p.listing_id))]).eq('host_id', me);
      const own = new Map<string, any>((listings ?? []).map((l: any) => [l.id, l]));
      // Only renters who actually reached out to me (an interest card addressed to me) can be scored for me.
      const renterIds = [...new Set(pairs.map((p) => p.renter_id))];
      const { data: cards } = await db.from('interest_cards').select('sender_id').eq('recipient_id', me).in('sender_id', renterIds);
      const reached = new Set((cards ?? []).map((c: any) => c.sender_id));
      const people = await loadPeople(db, [me, ...renterIds.filter((r) => reached.has(r))]);
      const host = people.get(me);
      const mult = host ? await viewerMultipliers(db, me) : undefined;
      for (const p of pairs) {
        const l = own.get(p.listing_id);
        const renter = people.get(p.renter_id);
        scores[p.listing_id + ':' + p.renter_id] = host && renter && reached.has(p.renter_id) && eligibleListing(l, host) ? pairScore(host, renter, true, mult) : null;
      }
      return json({ scores });
    }

    if (body.action === 'signal') {
      const event = String(body.event) as LiveInEvent;
      if (!LIVE_IN_EVENTS.includes(event)) return json({ error: 'bad event' }, 400);
      let listingId: string | null = typeof body.listing_id === 'string' && UUID.test(body.listing_id) ? body.listing_id : null;
      let hostId = ''; let renterId = '';
      if (event === 'host_accept' || event === 'host_decline') {
        // From the interest card the host just answered: it must be addressed to the caller and tied to a listing.
        if (typeof body.card_id !== 'string') return json({ recorded: false, reason: 'no_card' });
        const { data: card } = await db.from('interest_cards').select('sender_id, recipient_id, listing_id').eq('id', body.card_id).maybeSingle();
        if (!card || card.recipient_id !== me || !card.listing_id) return json({ recorded: false, reason: 'not_listing_card' });
        listingId = card.listing_id; hostId = me; renterId = card.sender_id;
      } else {
        if (!listingId) return json({ recorded: false, reason: 'no_listing' });
        renterId = me;
      }
      const { data: l } = await db.from('listings').select(LISTING_COLS).eq('id', listingId).maybeSingle();
      if (!l) return json({ recorded: false, reason: 'no_listing' });
      if (!hostId) hostId = l.host_id;
      if (l.host_id !== hostId || hostId === renterId) return json({ recorded: false, reason: 'mismatch' });
      const people = await loadPeople(db, [hostId, renterId]);
      const host = people.get(hostId), renter = people.get(renterId);
      if (!host || !renter || !eligibleListing(l, host) || !hostAnsweredAboutYou(host.profile)) return json({ recorded: false, reason: 'not_live_in' });
      if (!householdGenderOk(genderSide(host), genderSide(renter), GENDER_PREFERENCES_ENABLED)) return json({ recorded: false, reason: 'not_live_in' });
      const signal = liveInSignalType(event, { breakdownViewed: body.breakdown_viewed === true });
      if (!signal) return json({ recorded: false, reason: 'not_lifestyle' });
      const isHost = event === 'host_accept' || event === 'host_decline';
      const actor = isHost ? host : renter;
      const target = isHost ? renter : host;
      // One swipe-type signal per pair (a save then an interest, or a deck swipe on the same person, is not counted twice).
      const { data: prior } = await db.from('match_learning_signals').select('id').eq('user_id', actor.user.id).eq('target_user_id', target.user.id)
        .in('signal_type', ['like', 'super_like', 'pass']).limit(1);
      if (prior && prior.length) return json({ recorded: false, reason: 'already_counted' });
      const actorProfile = fromDbRow(actor.user, actor.profile);
      const result = scoreHouseholdMembers(actorProfile, [{ kind: 'host', profile: fromDbRow(target.user, target.profile) }]);
      if (!result) return json({ recorded: false, reason: 'not_enough_answers' });
      const { error } = await db.from('match_learning_signals').insert({
        user_id: actor.user.id, target_user_id: target.user.id, signal_type: signal, features: householdFeatureVector(result),
        score: Math.round(result.score), confidence: result.confidence, explore: false, model_version: MATCHING_MODEL_VERSION,
      });
      if (error) return json({ recorded: false, reason: 'insert_failed' });
      await refreshModel(db, actor.user.id, actorProfile.priority).catch(() => undefined);
      return json({ recorded: true, signal });
    }

    return json({ error: 'unknown action' }, 400);
  } catch (err: any) {
    return json({ error: err?.message || 'error' }, 500);
  }
});
